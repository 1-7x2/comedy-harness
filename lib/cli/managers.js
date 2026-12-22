// The terminal’s own screens for keys, local models, chats, memories and automations (/keys, /models, /sessions, /memory,
// /schedule), moved out of cli.js.
import readline from 'node:readline';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { formatApprovalBox, theme as C } from '../cli-ui.js';

export function createCliManagers({
  askOn, cliFindSession, cliFmtBytes, cliListChats, readSecretLine, realStdout, srv, live,
}) {
  // API keys: shared handler for `comedy keys`, `comedy providers list|add|remove`, and `/keys` in chat.
  // Never prints a key (shows only that one is saved, like the app) and saves through srv.setApiKey().
  async function cliManageKeys(args, { all = false, yes = false, askConfirm = null, readSecret = readSecretLine, say = (p, s) => console.log(s ?? p), sayErr = (m) => console.error(`${C.bad}Error:${C.reset} ${m}`) } = {}) {
    const [rawSub = 'list', ...rest] = args;
    const sub = String(rawSub || 'list').toLowerCase();
    const list = srv.apiKeySummary();
    const findProvider = (raw) => list.find((p) => p.id.toLowerCase() === String(raw || '').trim().toLowerCase()) || null;

    if (sub === 'list' || sub === 'ls') {
      const showAll = all || rest.includes('--all') || rest.includes('all');
      const items = showAll ? list : list.filter((p) => p.saved || p.signedIn || (p.keyOptional && p.hasUrl));
      if (!items.length) {
        return { ok: true, out: say('No saved API keys yet. Add one with: comedy keys add <provider> (or comedy keys list --all to see every provider).') };
      }
      const plain = [showAll ? 'Providers:' : 'Saved API Keys:'];
      const styled = [`${C.bold}${C.accent}${showAll ? 'Providers:' : 'Saved API Keys:'}${C.reset}`];
      for (const p of items) {
        const tags = [p.saved && 'saved', p.signedIn && 'signed in', p.hasUrl && 'custom URL'].filter(Boolean);
        const statePlain = tags.length ? tags.join(' · ') : 'not set';
        const stateStyled = tags.length ? `${C.ok}${tags.join(' · ')}${C.reset}` : `${C.dim}not set${C.reset}`;
        plain.push(`  ${p.id.padEnd(20)} ${p.name} · ${statePlain}`);
        styled.push(`  ${C.accentSoft}${p.id.padEnd(20)}${C.reset} ${p.name} ${C.dim}·${C.reset} ${stateStyled}`);
      }
      const kr = srv.keyringStatus();
      if (!kr.available && kr.warning) {
        plain.push(kr.warning);
        styled.push(`${C.warn}${kr.warning}${C.reset}`);
      }
      return { ok: true, out: say(plain.join('\n'), styled.join('\n')) };
    }

    if (sub === 'add' || sub === 'set' || sub === 'set-key') {
      const rawId = rest[0] || '';
      if (!rawId) return { ok: false, out: sayErr('Usage: comedy keys add <provider> (run comedy keys list --all to see every provider).') };
      const p = findProvider(rawId);
      if (!p) return { ok: false, out: sayErr(`Unknown provider “${rawId}”. Run comedy keys list --all to see every provider.`) };
      if (rest.length > 1) return { ok: false, out: sayErr(`Don’t pass an API key on the command line (shell history records it). Run comedy keys add ${p.id} and paste it at the hidden prompt or pipe it on stdin.`) };
      const key = await readSecret(`Enter API key for ${p.name} (input hidden): `);
      if (!key) return { ok: false, out: say('No key entered; nothing was saved.') };
      const res = await srv.setApiKey(p.id, key);
      return { ok: true, out: say(`Saved API key for ${res.name} (${res.id})`, `${C.ok}Saved API key for ${res.name} (${res.id})${C.reset}`) };
    }

    if (sub === 'remove' || sub === 'rm' || sub === 'delete' || sub === 'clear' || sub === 'clear-key') {
      const rawId = rest[0] || '';
      if (!rawId) return { ok: false, out: sayErr('Usage: comedy keys remove <provider>') };
      const p = findProvider(rawId);
      if (!p) return { ok: false, out: sayErr(`Unknown provider “${rawId}”. Run comedy keys list --all to see every provider.`) };
      if (!p.saved) return { ok: true, out: say(`No saved API key for ${p.name} (${p.id})`) };
      let ok = yes;
      if (!ok) {
        if (askConfirm) ok = await askConfirm(`Remove the saved API key for ${p.name} (${p.id})? (y/N): `);
        else {
          const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
          ok = await askOn(rl)(`Remove the saved API key for ${p.name} (${p.id})? (y/N): `);
          rl.close();
        }
      }
      if (!ok) return { ok: true, out: say('Cancelled') };
      const res = await srv.setApiKey(p.id, '');
      return { ok: true, out: say(`Removed saved API key for ${res.name} (${res.id})`, `${C.ok}Removed saved API key for ${res.name} (${res.id})${C.reset}`) };
    }

    return { ok: false, out: sayErr('Usage: comedy keys [list [--all] | add <provider> | remove <provider>]') };
  }

  // Local Ollama model management (shared by `comedy models` and `/models` in chat).
  // Mirrors the app's Models screen: list (size + loaded state), pull (Download Guard ask, never skipped by --yes),
  // delete (asks first), unload, and use (in chat).
  async function cliManageOllama(args, { yes = false, askConfirm = null, onUse = null, say = (p, s) => console.log(s ?? p), sayErr = (m) => console.error(`${C.bad}Error:${C.reset} ${m}`) } = {}) {
    const [rawSub = 'list', ...rest] = args;
    const sub = String(rawSub || 'list').toLowerCase();
    const target = rest.join(' ').trim();
    const askOnce = async (q) => {
      if (askConfirm) return askConfirm(q);
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      const ok = await askOn(rl)(q);
      rl.close();
      return ok;
    };

    if (sub === 'list' || sub === 'ls' || sub === 'local' || sub === 'ollama') {
      const r = await srv.ollamaModels();
      if (!r.ok) return { ok: false, out: say(`Can’t reach Ollama at ${r.url} (${r.error}). Start the Ollama app, then try again.`) };
      if (!r.models.length) {
        return { ok: true, out: say(`Ollama is running at ${r.url}.\nNo local models installed. Pull one with: comedy models pull <name>`) };
      }
      const plain = [`Ollama is running at ${r.url}.`];
      const styled = [`${C.muted}Ollama is running at ${r.url}.${C.reset}`];
      for (const m of r.models) {
        const sizeStr = cliFmtBytes(m.size);
        const meta = [m.params, m.quant, sizeStr, m.loaded ? 'loaded' : 'not loaded'].filter(Boolean).join(' · ');
        const badge = m.loaded ? `${C.ok}loaded${C.reset}` : `${C.dim}not loaded${C.reset}`;
        const details = [m.params, m.quant, sizeStr].filter(Boolean).join(' · ');
        plain.push(`  ${m.name} · ${meta}`);
        styled.push(`  ${m.loaded ? `${C.ok}●${C.reset}` : `${C.faint}○${C.reset}`} ${C.accentSoft}${m.name}${C.reset}${details ? ` ${C.muted}${details}${C.reset}` : ''} ${C.faint}·${C.reset} ${badge}`);
      }
      return { ok: true, out: say(plain.join('\n'), styled.join('\n')) };
    }

    if (sub === 'pull' || sub === 'download') {
      if (!target) return { ok: false, out: sayErr('Usage: comedy models pull <name> (for example qwen3:8b)') };
      // Look up local Ollama only (never a network download lookup) to show current size if updating an installed model.
      const existing = (await srv.ollamaModels({ timeout: 2000 })).models.find((m) => m.name === target);
      const sizeText = existing?.size
        ? `currently ${cliFmtBytes(existing.size)} on disk; models are usually several GB`
        : 'size varies, usually several GB';
      const box = formatApprovalBox({
        reason: 'DOWNLOAD DETECTED',
        tool: 'ollama pull',
        args: { model: target },
        note: `Downloads “${target}” from the Ollama library (ollama.com) onto this computer (${sizeText}).`,
      });
      if (box.banner) console.log(box.banner);
      // Download Guard: NEVER skipped by --yes.
      const ok = await askOnce(box.ask);
      if (!ok) return { ok: false, out: say('Not downloaded') };
      let lastStatus = '';
      let lastPct = -1;
      try {
        await srv.ollamaPull(target, {
          onProgress: (j) => {
            const st = String(j.status || '');
            if (j.total > 0) {
              const pct = Math.min(100, Math.round(((j.completed || 0) / j.total) * 100));
              if (st !== lastStatus || pct >= lastPct + 20 || pct === 100) {
                lastStatus = st;
                lastPct = pct;
                console.log(`${C.dim}  ${st} — ${cliFmtBytes(j.completed || 0)} / ${cliFmtBytes(j.total)} (${pct}%)${C.reset}`);
              }
            } else if (st && st !== lastStatus) {
              lastStatus = st;
              lastPct = -1;
              console.log(`${C.dim}  ${st}${C.reset}`);
            }
          },
        });
        return { ok: true, out: say(`${target} is ready.`, `${C.ok}${target} is ready.${C.reset}`) };
      } catch (e) {
        return { ok: false, out: sayErr(`Couldn’t download ${target}: ${e.message}`) };
      }
    }

    if (sub === 'delete' || sub === 'rm' || sub === 'remove') {
      if (!target) return { ok: false, out: sayErr('Usage: comedy models delete <name>') };
      const ok = yes || await askOnce(`Delete “${target}”? The model files will be removed from this computer. You can download it again later. (y/N): `);
      if (!ok) return { ok: true, out: say('Cancelled') };
      try {
        await srv.ollamaDelete(target);
        return { ok: true, out: say(`${target} deleted`, `${C.ok}${target} deleted${C.reset}`) };
      } catch (e) {
        return { ok: false, out: sayErr(`Couldn’t delete ${target}: ${e.message}`) };
      }
    }

    if (sub === 'unload') {
      if (!target) return { ok: false, out: sayErr('Usage: comedy models unload <name>') };
      try {
        await srv.ollamaUnload(target);
        return { ok: true, out: say(`${target} unloaded`, `${C.ok}${target} unloaded${C.reset}`) };
      } catch (e) {
        return { ok: false, out: sayErr(`Couldn’t unload ${target}: ${e.message}`) };
      }
    }

    if (sub === 'use' && onUse) {
      if (!target) return { ok: false, out: sayErr('Usage: /models use <name>') };
      return { ok: true, out: await onUse(target) };
    }

    return { ok: false, out: sayErr(`Usage: ${onUse ? '/models [list | pull <name> | delete <name> | unload <name> | use <name>]' : 'comedy models [list | local | pull <name> | delete <name> | unload <name>]'}`) };
  }

  async function cliManageSessions(args, { workspace, current = null, all = false, archived = false, onCurrentChanged = null, onCurrentDeleted = null, say = (p, s) => console.log(s ?? p), sayErr = (m) => console.error(`${C.bad}Error:${C.reset} ${m}`) } = {}) {
    const [rawSub = '', ...rest] = args;
    const sub = String(rawSub || '').toLowerCase();

    if (!sub || sub === 'list' || sub === 'ls' || sub === 'all' || sub === 'archived') {
      await cliListChats(workspace, current, { archived: archived || sub === 'archived', all: all || sub === 'all' });
      return { ok: true };
    }

    if (sub === 'search' || sub === 'find') {
      const query = rest.map((x) => (/\s/.test(x) && !/^".*"$/.test(x) ? `"${x.replace(/"/g, '')}"` : x)).join(' ').trim();
      if (!query) return { ok: false, out: sayErr('Usage: comedy sessions search <query> (words in any order, "phrases", #tag)') };
      const r = await srv.searchSessions(query, { limit: 50 });
      if (!r.results.length) return { ok: true, out: say(`No chats matched “${query}”`) };
      const plain = [`Found ${r.total} chat${r.total === 1 ? '' : 's'}${r.total > r.results.length ? ` (showing ${r.results.length})` : ''}:`];
      const styled = [`${C.bold}${C.accent}Found ${r.total} chat${r.total === 1 ? '' : 's'}${r.total > r.results.length ? ` (showing ${r.results.length})` : ''}:${C.reset}`];
      for (const s of r.results) {
        const meta = [live.cliAgo(s.updated || 0), s.pinned && 'pinned', s.archived && 'archived', (s.tags || []).length && `tags: ${s.tags.join(', ')}`].filter(Boolean).join(' · ');
        plain.push(`  ${s.id}  ${s.title || 'Chat'} · ${meta}${s.snippet ? `\n    ${s.snippet}` : ''}`);
        styled.push(`  ${C.accentSoft}${s.id}${C.reset}  ${s.title || 'Chat'} ${C.dim}· ${meta}${C.reset}${s.snippet ? `\n    ${C.muted}${s.snippet}${C.reset}` : ''}`);
      }
      return { ok: true, out: say(plain.join('\n'), styled.join('\n')) };
    }

    if (sub === 'trash' || sub === 'deleted') {
      const list = await srv.listTrash();
      if (!list.length) return { ok: true, out: say('Recently Deleted is empty') };
      const plain = ['Recently Deleted (kept for 30 days):'];
      const styled = [`${C.bold}${C.accent}Recently Deleted${C.reset} ${C.dim}(kept for 30 days):${C.reset}`];
      for (const t of list) {
        const daysLeft = Math.max(1, Math.ceil((t.until - Date.now()) / 864e5));
        const meta = `deleted ${live.cliAgo(t.deletedAt)} · ${daysLeft}d left · ${t.messages} message${t.messages === 1 ? '' : 's'}`;
        plain.push(`  ${t.id}  ${t.title || 'Chat'} · ${meta}`);
        styled.push(`  ${C.accentSoft}${t.id}${C.reset}  ${t.title || 'Chat'} ${C.dim}· ${meta}${C.reset}`);
      }
      plain.push('Restore one with: comedy sessions restore <id>');
      styled.push(`${C.dim}Restore one with: comedy sessions restore <id>${C.reset}`);
      return { ok: true, out: say(plain.join('\n'), styled.join('\n')) };
    }

    if (sub === 'restore') {
      const ref = rest[0] || '';
      if (!ref) return { ok: false, out: sayErr('Usage: comedy sessions restore <id> (comedy sessions trash lists them)') };
      const list = await srv.listTrash();
      const hits = list.filter((t) => t.id === ref || t.id.startsWith(ref));
      const exact = hits.find((t) => t.id === ref);
      const hit = exact || (hits.length === 1 ? hits[0] : null);
      if (!hit) return { ok: false, out: sayErr(hits.length > 1 ? `More than one deleted chat starts with “${ref}”: give a longer id.` : `No deleted chat with id “${ref}”`) };
      try {
        const chat = await srv.restoreSession(hit.id);
        return { ok: true, out: say(`Restored “${chat.title || 'Chat'}” (${chat.id})`, `${C.ok}Restored “${chat.title || 'Chat'}” (${chat.id})${C.reset}`) };
      } catch (e) { return { ok: false, out: sayErr(e.message) }; }
    }

    if (sub === 'delete' || sub === 'rm' || sub === 'remove') {
      const ref = rest[0] || current || '';
      if (!ref) return { ok: false, out: sayErr('Usage: comedy sessions delete <id>') };
      const { session, error } = await cliFindSession(ref, workspace);
      if (!session) return { ok: false, out: sayErr(error) };
      const ok = await srv.trashSession(session.id);
      if (!ok) return { ok: false, out: sayErr(`Couldn’t delete “${session.id}”`) };
      if (session.id === current) onCurrentDeleted?.();
      return { ok: true, out: say(`Moved “${session.title || 'Chat'}” (${session.id}) to Recently Deleted (kept for 30 days). Restore it with: comedy sessions restore ${session.id}`) };
    }

    if (sub === 'pin' || sub === 'unpin') {
      const ref = rest[0] || current || '';
      if (!ref) return { ok: false, out: sayErr(`Usage: comedy sessions ${sub} <id>`) };
      const { session, error } = await cliFindSession(ref, workspace);
      if (!session) return { ok: false, out: sayErr(error) };
      const pinned = sub === 'pin';
      const out = await srv.setSessionPinned(session.id, pinned);
      if (!out) return { ok: false, out: sayErr(`No chat with id “${session.id}”`) };
      onCurrentChanged?.(session.id, { pinned: out.pinned, archived: out.archived });
      return { ok: true, out: say(pinned ? `Pinned “${out.title || 'Chat'}” (${out.id})` : `Unpinned “${out.title || 'Chat'}” (${out.id})`) };
    }

    if (sub === 'archive' || sub === 'unarchive') {
      const ref = rest[0] || current || '';
      if (!ref) return { ok: false, out: sayErr(`Usage: comedy sessions ${sub} <id>`) };
      const { session, error } = await cliFindSession(ref, workspace);
      if (!session) return { ok: false, out: sayErr(error) };
      const arch = sub === 'archive';
      const out = await srv.setSessionArchived(session.id, arch);
      if (!out) return { ok: false, out: sayErr(`No chat with id “${session.id}”`) };
      onCurrentChanged?.(session.id, { archived: out.archived, pinned: out.pinned });
      return { ok: true, out: say(arch ? `Archived “${out.title || 'Chat'}” (${out.id})` : `Unarchived “${out.title || 'Chat'}” (${out.id})`) };
    }

    return { ok: false, out: sayErr('Usage: comedy sessions [list | search <query> | delete <id> | trash | restore <id> | pin <id> | unpin <id> | archive <id> | unarchive <id>]') };
  }
  // Shared long-term memory management for `comedy memory` and `/memory` in chat.
  async function cliManageMemory(args, { workspace, category = '', project = false, yes = false, useStdin = false, askConfirm = null, say = (p, s) => console.log(s ?? p), sayErr = (m) => console.error(`${C.bad}Error:${C.reset} ${m}`) } = {}) {
    const [rawSub = 'list', ...rest] = args;
    const sub = String(rawSub || 'list').toLowerCase();
    const baseDir = workspace && !/^(?:ssh|wsl|docker|devcontainer):\/\//i.test(workspace) ? workspace : process.cwd();
    const expandTilde = (p) => (/^~(?:[\\/]|$)/.test(p) ? path.join(os.homedir(), p.slice(1)) : p);
    const askOnce = async (q) => {
      if (askConfirm) return askConfirm(q);
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      const ok = await askOn(rl)(q);
      rl.close();
      return ok;
    };

    if (sub === 'list' || sub === 'ls' || sub === 'search' || sub === 'find') {
      const q = rest.join(' ').trim();
      if ((sub === 'search' || sub === 'find') && !q) return { ok: false, out: sayErr('Usage: comedy memory search <query>') };
      const items = srv.listMemories({ q, kind: category, where: project && workspace ? workspace : '' });
      if (!items.length) {
        return { ok: true, out: say(q ? `No memories matched “${q}”` : 'No memories yet. Add one with: comedy memory add "<fact or preference>"') };
      }
      const plain = [q ? `Matching Memories (${items.length}):` : `Memories (${items.length}):`];
      const styled = [`${C.bold}${C.accent}${q ? `Matching Memories (${items.length}):` : `Memories (${items.length}):`}${C.reset}`];
      for (const m of items) {
        const src = m.source === 'auto' ? 'saved by auto-memory' : m.source === 'agent' ? 'saved by the agent' : 'saved by you';
        const meta = [m.category, src, m.muted && 'paused', m.project && `only ${path.basename(m.project)}`].filter(Boolean).join(' · ');
        plain.push(`  ${m.id}  ${m.text} · ${meta}`);
        styled.push(`  ${C.accentSoft}${m.id}${C.reset}  ${m.text} ${C.dim}· ${meta}${C.reset}`);
      }
      return { ok: true, out: say(plain.join('\n'), styled.join('\n')) };
    }

    if (sub === 'add') {
      let cat = category;
      let scoped = project;
      const words = [];
      for (let i = 0; i < rest.length; i++) {
        if (rest[i] === '--category' && rest[i + 1]) { cat = String(rest[++i]).toLowerCase(); continue; }
        if (rest[i] === '--project') { scoped = true; continue; }
        words.push(rest[i]);
      }
      const text = words.join(' ').trim();
      if (!text) return { ok: false, out: sayErr('Usage: comedy memory add "<text>" [--category preference|fact|project|rule|note] [--project]') };
      const r = await srv.addMemoryItem({ text, category: cat || 'note', source: 'you', project: scoped ? baseDir : '' });
      if (!r.ok) return { ok: false, out: sayErr(`Couldn’t save memory: ${r.error}`) };
      return { ok: true, out: say(`${r.action === 'updated' ? 'Updated' : 'Saved'} memory (${r.entry.id}): ${r.entry.text}`, `${C.ok}${r.action === 'updated' ? 'Updated' : 'Saved'} memory (${r.entry.id}):${C.reset} ${r.entry.text}`) };
    }

    if (sub === 'delete' || sub === 'rm' || sub === 'remove' || sub === 'forget') {
      const ref = rest[0] || '';
      if (!ref) return { ok: false, out: sayErr('Usage: comedy memory delete <id>') };
      const list = srv.settings.memories || [];
      const hits = list.filter((m) => m.id === ref || String(m.id || '').startsWith(ref));
      const hit = hits.find((m) => m.id === ref) || (hits.length === 1 ? hits[0] : null);
      if (!hit) return { ok: false, out: sayErr(hits.length > 1 ? `More than one memory starts with “${ref}”: give a longer id.` : `No memory with id “${ref}”`) };
      const preview = hit.text.length > 80 ? `${hit.text.slice(0, 79)}…` : hit.text;
      const ok = yes || await askOnce(`Delete memory “${preview}”? (y/N): `);
      if (!ok) return { ok: true, out: say('Cancelled') };
      await srv.deleteMemoryItem(hit.id);
      return { ok: true, out: say(`Deleted memory ${hit.id}`, `${C.ok}Deleted memory ${hit.id}${C.reset}`) };
    }

    if (sub === 'export') {
      const payload = srv.exportMemoriesPayload();
      const target = rest.join(' ').trim() || (useStdin ? '-' : '');
      if (target === '-') {
        realStdout(`${JSON.stringify(payload, null, 2)}\n`);
        return { ok: true };
      }
      const stamp = new Date().toISOString().slice(0, 10);
      const file = path.resolve(baseDir, target ? expandTilde(target) : `comedy-harness-memory-${stamp}.json`);
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify(payload, null, 2), 'utf8');
        const n = payload.memories.length;
        return { ok: true, out: say(`Exported ${n} ${n === 1 ? 'memory' : 'memories'} → ${file}`, `${C.ok}Exported ${n} ${n === 1 ? 'memory' : 'memories'} → ${file}${C.reset}`) };
      } catch (e) { return { ok: false, out: sayErr(`Couldn’t export memories: ${e.message}`) }; }
    }

    if (sub === 'import') {
      const target = rest.join(' ').trim() || (useStdin ? '-' : '');
      if (!target) return { ok: false, out: sayErr('Usage: comedy memory import <file>') };
      let raw = '';
      try {
        if (target === '-') {
          raw = await new Promise((resolve) => {
            let buf = '';
            process.stdin.setEncoding('utf8');
            process.stdin.on('data', (c) => { buf += c; });
            process.stdin.on('end', () => resolve(buf));
            process.stdin.resume();
          });
        } else {
          raw = fs.readFileSync(path.resolve(baseDir, expandTilde(target)), 'utf8');
        }
        const r = await srv.importMemoriesText(raw);
        const msg = r.added || r.updated
          ? `Imported memories: ${r.added} new, ${r.updated} updated, ${r.skipped} skipped`
          : 'No new memories in that file';
        return { ok: true, out: say(msg, `${C.ok}${msg}${C.reset}`) };
      } catch (e) { return { ok: false, out: sayErr(`Couldn’t import memories: ${e.message}`) }; }
    }

    return { ok: false, out: sayErr('Usage: comedy memory [list | search <query> | add "<text>" | delete <id> | export [file] | import <file>]') };
  }
  // Shared automation management for `comedy schedule` / `comedy automations` and `/schedule` in chat.
  async function cliManageAutomations(args, { yes = false, askConfirm = null, say = (p, s) => console.log(s ?? p), sayErr = (m) => console.error(`${C.bad}Error:${C.reset} ${m}`) } = {}) {
    const [rawSub = 'list', ...rest] = args;
    const sub = String(rawSub || 'list').toLowerCase();
    const list = srv.automationsView();
    const askOnce = async (q) => {
      if (askConfirm) return askConfirm(q);
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      const ok = await askOn(rl)(q);
      rl.close();
      return ok;
    };
    const findAuto = (ref) => {
      const q = String(ref || '').trim();
      if (!q) return { hit: null, error: 'An automation id or name is required.' };
      const exactId = list.find((a) => a.id === q);
      if (exactId) return { hit: exactId };
      const exactName = list.filter((a) => String(a.name || '').toLowerCase() === q.toLowerCase());
      if (exactName.length === 1) return { hit: exactName[0] };
      const pref = list.filter((a) => String(a.id || '').startsWith(q));
      if (pref.length === 1) return { hit: pref[0] };
      if (pref.length > 1 || exactName.length > 1) return { hit: null, error: `More than one automation matches “${q}”: give its full id.` };
      return { hit: null, error: `No automation matching “${q}”` };
    };

    if (sub === 'list' || sub === 'ls') {
      if (!list.length) return { ok: true, out: say('No scheduled automations yet. Create one in the app (open with: comedy serve).') };
      const lines = ['Scheduled automations:'];
      for (const a of list) {
        const on = a.enabled !== false;
        const sched = a.every === 'cron' ? `cron "${a.cron || ''}"` : a.every === 'daily' ? `daily at ${a.time || '09:00'}` : a.every === 'once' ? `once at ${a.at || '?'}` : `every ${Number(a.every) || 60}m`;
        let nextText = 'paused';
        if (on) {
          if (a.cronError) nextText = `invalid cron (${a.cronError})`;
          else nextText = a.nextRun ? new Date(a.nextRun).toLocaleString() : 'finished';
        }
        const last = a.running ? ' · running' : a.lastResult?.status ? ` · last: ${a.lastResult.status}` : '';
        const label = a.name || String(a.prompt || '').replace(/\s+/g, ' ').slice(0, 50) || a.id;
        lines.push(`  - ${label} [${on ? 'on' : 'paused'}] · ${sched} · next: ${nextText}${last} (id: ${a.id})`);
      }
      lines.push('Manage: on|off|run|delete <id> (or create/edit in the app with: comedy serve).');
      return { ok: true, out: say(lines.join('\n')) };
    }

    if (sub === 'on' || sub === 'enable' || sub === 'resume' || sub === 'off' || sub === 'disable' || sub === 'pause') {
      const ref = rest.join(' ').trim();
      const { hit, error } = findAuto(ref);
      if (!hit) return { ok: false, out: sayErr(error) };
      const enabled = sub === 'on' || sub === 'enable' || sub === 'resume';
      await srv.setAutomationEnabled(hit.id, enabled);
      return { ok: true, out: say(`Automation “${hit.name || hit.id}” is ${enabled ? 'on' : 'off'}.`, `${C.ok}Automation “${hit.name || hit.id}” is ${enabled ? 'on' : 'off'}.${C.reset}`) };
    }

    if (sub === 'run') {
      const ref = rest.join(' ').trim();
      const { hit, error } = findAuto(ref);
      if (!hit) return { ok: false, out: sayErr(error) };
      console.log(`${C.dim}Running automation “${hit.name || hit.id}”…${C.reset}`);
      const r = await srv.runAutomationNow(hit.id, { wait: true });
      if (!r.ok) return { ok: false, out: sayErr(`Automation “${hit.name || hit.id}” failed: ${r.error || 'unknown error'}`) };
      const chatPart = r.result?.sessionId ? ` (chat ${r.result.sessionId})` : '';
      const sumPart = r.result?.summary ? `\n  ${r.result.summary}` : '';
      return { ok: true, out: say(`Automation “${hit.name || hit.id}” finished${chatPart}.${sumPart}`, `${C.ok}Automation “${hit.name || hit.id}” finished${chatPart}.${C.reset}${sumPart}`) };
    }

    if (sub === 'delete' || sub === 'rm' || sub === 'remove') {
      const ref = rest.join(' ').trim();
      const { hit, error } = findAuto(ref);
      if (!hit) return { ok: false, out: sayErr(error) };
      const ok = yes || await askOnce(`Delete automation “${hit.name || hit.id}”? It won’t run anymore. The chats from its earlier runs stay. (y/N): `);
      if (!ok) return { ok: true, out: say('Cancelled') };
      await srv.deleteAutomation(hit.id);
      return { ok: true, out: say(`Deleted automation “${hit.name || hit.id}”`, `${C.ok}Deleted automation “${hit.name || hit.id}”${C.reset}`) };
    }

    return { ok: false, out: sayErr('Usage: comedy schedule [list | on <id> | off <id> | run <id> | delete <id>]') };
  }

  return { cliManageAutomations, cliManageMemory, cliManageSessions, cliManageOllama, cliManageKeys };
}
