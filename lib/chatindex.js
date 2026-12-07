// SQLite (WAL + FTS5) chat search index backed by Node's built-in `node:sqlite`.
// JSON files in DATA/sessions/ remain the single source of truth; the SQLite DB in DATA/
// is a rebuildable cache kept up to date on session save and incremental disk refresh.
// If `node:sqlite` is unavailable, every method degrades gracefully so callers fall back
// to the existing scan/index.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

const SCHEMA_VERSION = 1;
const MAX_BODY_CHARS = 400_000;
const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

async function defaultLoadSqlite() {
  return import('node:sqlite');
}

export function extractSessionText(s) {
  const title = String(s?.title || '').trim();
  const msgs = Array.isArray(s?.messages) ? s.messages : [];
  const parts = [];
  let len = 0;
  for (const m of msgs) {
    if (!m || m.hidden || (m.role !== 'user' && m.role !== 'assistant')) continue;
    const chunks = [];
    if (typeof m.content === 'string' && m.content) chunks.push(m.content);
    if (Array.isArray(m.attachments)) {
      for (const a of m.attachments) if (a?.name) chunks.push(String(a.name));
    }
    if (!chunks.length) continue;
    const joined = chunks.join(' ');
    if (len + joined.length > MAX_BODY_CHARS) {
      parts.push(joined.slice(0, Math.max(0, MAX_BODY_CHARS - len)));
      break;
    }
    parts.push(joined);
    len += joined.length + 1;
  }
  return {
    title,
    body: parts.join('\n'),
    hidden: s?.subagent || s?.automation ? 1 : 0,
    hasUser: msgs.some((m) => m && m.role === 'user') ? 1 : 0,
    updated: Number(s?.updated) || 0,
  };
}

// Sanitize user words into a safe FTS5 MATCH expression ("word"* joined by AND / OR).
export function buildFtsQuery(terms, { anyOf = false } = {}) {
  const raw = terms instanceof Set || Array.isArray(terms) ? [...terms] : [String(terms || '')];
  const tokens = [];
  const seen = new Set();
  for (const item of raw) {
    const matches = String(item || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .match(/[\p{L}\p{N}]+/gu) || [];
    for (const tok of matches) {
      if (tok.length < 2 || seen.has(tok)) continue;
      seen.add(tok);
      tokens.push(`"${tok.replace(/"/g, '')}"*`);
      if (tokens.length >= 24) break;
    }
    if (tokens.length >= 24) break;
  }
  if (!tokens.length) return '';
  return tokens.join(anyOf ? ' OR ' : ' AND ');
}

function unlinkDbFiles(dbPath) {
  for (const suffix of ['', '-wal', '-shm']) {
    try { fs.rmSync(`${dbPath}${suffix}`, { force: true }); } catch { /* ignore */ }
  }
}

export function createSqliteChatIndex(dbPath, sessionsDir, { loadSqlite = defaultLoadSqlite } = {}) {
  let db = null;
  let unavailable = false;
  let initPromise = null;
  let refreshPromise = null;
  let stmts = null;

  function setupSchema(conn) {
    conn.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA busy_timeout = 3000;
    `);
    const curVer = Number(conn.prepare('PRAGMA user_version').get()?.user_version || 0);
    if (curVer !== SCHEMA_VERSION) {
      conn.exec(`
        DROP TABLE IF EXISTS sessions_meta;
        DROP TABLE IF EXISTS sessions_fts;
      `);
    }
    conn.exec(`
      CREATE TABLE IF NOT EXISTS sessions_meta (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL DEFAULT '',
        updated INTEGER NOT NULL DEFAULT 0,
        mtime REAL NOT NULL DEFAULT 0,
        size INTEGER NOT NULL DEFAULT 0,
        hidden INTEGER NOT NULL DEFAULT 0,
        has_user INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_updated ON sessions_meta(updated DESC);
      CREATE VIRTUAL TABLE IF NOT EXISTS sessions_fts USING fts5(
        session_id UNINDEXED,
        title,
        body,
        tokenize = 'porter unicode61 remove_diacritics 2'
      );
      PRAGMA user_version = ${SCHEMA_VERSION};
    `);
    stmts = {
      allMeta: conn.prepare('SELECT id, mtime, size FROM sessions_meta'),
      upsertMeta: conn.prepare(`
        INSERT INTO sessions_meta (id, title, updated, mtime, size, hidden, has_user)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          updated = excluded.updated,
          mtime = excluded.mtime,
          size = excluded.size,
          hidden = excluded.hidden,
          has_user = excluded.has_user
      `),
      deleteFts: conn.prepare('DELETE FROM sessions_fts WHERE session_id = ?'),
      insertFts: conn.prepare('INSERT INTO sessions_fts (session_id, title, body) VALUES (?, ?, ?)'),
      deleteMeta: conn.prepare('DELETE FROM sessions_meta WHERE id = ?'),
      count: conn.prepare('SELECT COUNT(*) AS n FROM sessions_meta'),
      latest: conn.prepare(`
        SELECT id FROM sessions_meta
        WHERE hidden = 0 AND has_user = 1 AND id != ?
        ORDER BY updated DESC
        LIMIT ?
      `),
      candidates: conn.prepare(`
        SELECT m.id
        FROM sessions_fts f
        JOIN sessions_meta m ON m.id = f.session_id
        WHERE sessions_fts MATCH ?
          AND m.id != ?
          AND (? = 1 OR m.hidden = 0)
        ORDER BY bm25(sessions_fts, 4.0, 1.0), m.updated DESC
        LIMIT ?
      `),
      search: conn.prepare(`
        SELECT m.id, m.title, m.updated,
               bm25(sessions_fts, 4.0, 1.0) AS rank,
               snippet(sessions_fts, 2, '', '', '…', 20) AS snippet
        FROM sessions_fts f
        JOIN sessions_meta m ON m.id = f.session_id
        WHERE sessions_fts MATCH ?
          AND m.id != ?
          AND (? = 1 OR m.hidden = 0)
        ORDER BY rank, m.updated DESC
        LIMIT ?
      `),
    };
  }

  async function init() {
    if (db) return true;
    if (unavailable) return false;
    if (initPromise) return initPromise;
    initPromise = (async () => {
      let mod;
      try {
        mod = await loadSqlite();
      } catch {
        unavailable = true;
        return false;
      }
      const DatabaseSync = mod?.DatabaseSync;
      if (typeof DatabaseSync !== 'function') {
        unavailable = true;
        return false;
      }
      try {
        fs.mkdirSync(path.dirname(dbPath), { recursive: true });
      } catch { /* ignore */ }
      for (let attempt = 0; attempt < 2; attempt++) {
        let conn = null;
        try {
          conn = new DatabaseSync(dbPath);
          setupSchema(conn);
          db = conn;
          return true;
        } catch {
          try { conn?.close(); } catch { /* ignore */ }
          if (attempt === 0) unlinkDbFiles(dbPath);
        }
      }
      unavailable = true;
      return false;
    })().finally(() => { initPromise = null; });
    return initPromise;
  }

  function writeDocSync(id, session, mtime = 0, size = 0) {
    const info = extractSessionText(session);
    db.exec('BEGIN');
    try {
      stmts.upsertMeta.run(id, info.title, info.updated, mtime, size, info.hidden, info.hasUser);
      stmts.deleteFts.run(id);
      stmts.insertFts.run(id, info.title, info.body);
      db.exec('COMMIT');
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      throw e;
    }
  }

  async function upsert(session, stat = null) {
    if (!session?.id || !ID_RE.test(String(session.id))) return false;
    if (!(await init())) return false;
    const id = String(session.id);
    let mtime = Number(stat?.mtimeMs) || 0;
    let size = Number(stat?.size) || 0;
    if (!mtime && !size && sessionsDir) {
      try {
        const st = await fsp.stat(path.join(sessionsDir, `${id}.json`));
        mtime = st.mtimeMs;
        size = st.size;
      } catch { /* session might not exist on disk yet */ }
    }
    try {
      writeDocSync(id, session, mtime, size);
      return true;
    } catch {
      return false;
    }
  }

  async function remove(id) {
    if (!id || !(await init())) return false;
    const sid = String(id);
    try {
      db.exec('BEGIN');
      stmts.deleteMeta.run(sid);
      stmts.deleteFts.run(sid);
      db.exec('COMMIT');
      return true;
    } catch {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      return false;
    }
  }

  async function refresh() {
    if (!(await init())) return false;
    if (refreshPromise) return refreshPromise;
    refreshPromise = (async () => {
      let names = [];
      try {
        names = (await fsp.readdir(sessionsDir)).filter((f) => f.endsWith('.json'));
      } catch {
        return true;
      }
      const existing = new Map();
      for (const row of stmts.allMeta.all()) existing.set(row.id, { mtime: row.mtime, size: row.size });
      const seen = new Set();
      const toWrite = [];
      await Promise.all(names.map(async (f) => {
        const id = f.slice(0, -5);
        if (!ID_RE.test(id)) return;
        seen.add(id);
        const full = path.join(sessionsDir, f);
        let st;
        try { st = await fsp.stat(full); } catch { return; }
        const prev = existing.get(id);
        if (prev && prev.mtime === st.mtimeMs && prev.size === st.size) return;
        try {
          const parsed = JSON.parse(await fsp.readFile(full, 'utf8'));
          toWrite.push({ id, parsed, mtime: st.mtimeMs, size: st.size });
        } catch { /* skip corrupt or mid-write JSON */ }
      }));
      const toDelete = [];
      for (const id of existing.keys()) if (!seen.has(id)) toDelete.push(id);
      if (!toWrite.length && !toDelete.length) return true;
      db.exec('BEGIN');
      try {
        for (const item of toWrite) {
          const info = extractSessionText(item.parsed);
          stmts.upsertMeta.run(item.id, info.title, info.updated, item.mtime, item.size, info.hidden, info.hasUser);
          stmts.deleteFts.run(item.id);
          stmts.insertFts.run(item.id, info.title, info.body);
        }
        for (const id of toDelete) {
          stmts.deleteMeta.run(id);
          stmts.deleteFts.run(id);
        }
        db.exec('COMMIT');
      } catch (e) {
        try { db.exec('ROLLBACK'); } catch { /* ignore */ }
        throw e;
      }
      return true;
    })().finally(() => { refreshPromise = null; });
    return refreshPromise;
  }

  async function rebuild() {
    if (!(await init())) return false;
    db.exec('BEGIN');
    try {
      db.exec('DELETE FROM sessions_meta; DELETE FROM sessions_fts;');
      db.exec('COMMIT');
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      throw e;
    }
    return refresh();
  }

  function candidates(terms, { anyOf = false, exclude = '', limit = 400, includeHidden = false } = {}) {
    if (!db || !stmts) return null;
    const q = buildFtsQuery(terms, { anyOf });
    if (!q) return [];
    try {
      return stmts.candidates.all(q, String(exclude || ''), includeHidden ? 1 : 0, Math.max(1, Math.min(2000, Number(limit) || 400))).map((r) => r.id);
    } catch {
      return null;
    }
  }

  function search(query, { exclude = '', limit = 50, includeHidden = false, anyOf = false } = {}) {
    if (!db || !stmts) return null;
    const q = buildFtsQuery(query, { anyOf });
    if (!q) return [];
    try {
      return stmts.search.all(q, String(exclude || ''), includeHidden ? 1 : 0, Math.max(1, Math.min(500, Number(limit) || 50)))
        .map((r) => ({ id: r.id, title: r.title, updated: r.updated, snippet: r.snippet, rank: r.rank }));
    } catch {
      return null;
    }
  }

  function latest(n = 8, exclude = '') {
    if (!db || !stmts) return null;
    try {
      return stmts.latest.all(String(exclude || ''), Math.max(1, Math.min(200, Number(n) || 8))).map((r) => r.id);
    } catch {
      return null;
    }
  }

  function close() {
    if (!db) return;
    try { db.close(); } catch { /* ignore */ }
    db = null;
    stmts = null;
  }

  return {
    init,
    upsert,
    remove,
    refresh,
    rebuild,
    candidates,
    search,
    latest,
    close,
    get available() { return !!db && !unavailable; },
    get size() { return db && stmts ? Number(stmts.count.get()?.n || 0) : 0; },
    get dbPath() { return dbPath; },
  };
}
