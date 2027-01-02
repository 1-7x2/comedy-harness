// The terminal’s own screens for keys, local models, chats and automations (/keys, /models, /sessions, /schedule), moved out
// of cli.js. (The memories' own: lib/cli/memory.js.)
import readline from 'node:readline';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { formatApprovalBox, theme as C } from '../cli-ui.js';
import { howOften, scheduleOf } from '../../public/automationtool.js';
import { limitMinutes, nextRun } from '../../public/schedule.js';
import { SERVER_WORDS, manageServers } from './servers.js';
import { isLocalProvider } from '../localengines.js';

export function createCliManagers({
  askOn, cliFindSession, cliFmtBytes, cliListChats, readSecretLine, srv, live,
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
      const seen = await srv.checkProviderKey(p.id, key); // (as in Settings: a key the provider refuses isn't saved)
      if (seen.state === 'shape') return { ok: false, out: sayErr('That isn’t an API key, so it wasn’t saved. A key is one long word without spaces.') };
      if (seen.state === 'refused') return { ok: false, out: sayErr(`${p.name} refused this key, so it wasn’t saved.`) };
      const res = await srv.setApiKey(p.id, key);
      if (seen.state === 'unknown') return { ok: true, out: say(`Saved API key for ${res.name} (${res.id}). It couldn’t be checked: ${seen.error === 'address' ? 'the address isn’t filled in yet' : seen.error}`) };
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
    if (SERVER_WORDS.includes(sub)) return manageServers(srv, args, { say, sayErr, chat: !!onUse }); // (the servers besides Ollama)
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
        note: `Downloads “${target}” from the Ollama library (ollama.com) onto this PC (${sizeText}).`,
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
                console.log(`${C.dim}  ${st}: ${cliFmtBytes(j.completed || 0)} / ${cliFmtBytes(j.total)} (${pct}%)${C.reset}`);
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
      const ok = yes || await askOnce(`Delete “${target}”? The model files will be removed from this PC. You can download it again later. (y/N): `);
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
      const query = (rest.length <= 1 ? String(rest[0] || '') : rest.map((x) => (/\s/.test(x) && !x.includes('"') ? `"${x}"` : x)).join(' ')).trim();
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

    if (sub === 'import') { // files a chat was saved as, here or on another PC (lib/chatimport.js)
      const names = rest.filter((x) => x.trim()); if (!names.length) return { ok: false, out: (current ? say : sayErr)(`Usage: ${current ? '/import' : 'comedy sessions import'} <file> (a chat saved as JSON, HTML or Markdown, a trace or a chess game)`) };
      const here = workspace && fs.existsSync(workspace) ? workspace : process.cwd(); const lines = []; let bad = 0;
      for (const name of names) {
        const file = path.resolve(here, /^~(?:[\\/]|$)/.test(name) ? path.join(os.homedir(), name.slice(1)) : name);
        try {
          const r = await srv.importFile({ name: path.basename(file), text: fs.readFileSync(file, 'utf8') }); const count = r.added + r.updated;
          if (r.chats.length === 1) lines.push(`${count ? 'Imported' : 'Already here:'} “${r.chats[0].title || 'Chat'}” (${r.chats[0].id})${count ? `. Open it with ${current ? '/resume' : 'comedy --resume'} ${r.chats[0].id}` : ''}`);
          else lines.push(`${path.basename(file)}: ${r.added} new, ${r.updated} updated, ${r.skipped} already up to date${r.invalid ? `, ${r.invalid} not valid` : ''}`);
        } catch (e) { bad++; lines.push(`Couldn’t import ${path.basename(file)}: ${e.code === 'ENOENT' ? 'there is no such file' : e.code === 'EISDIR' ? 'this is a folder' : e.message}`); }
      }
      return { ok: !bad, out: bad === names.length ? sayErr(lines.join('\n')) : say(lines.join('\n')) };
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

    return { ok: false, out: sayErr('Usage: comedy sessions [list | search <query> | delete <id> | trash | restore <id> | pin <id> | unpin <id> | archive <id> | unarchive <id> | import <file>]') };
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
      if (!list.length) return { ok: true, out: say('No scheduled automations yet. Add one: comedy schedule add "daily at 9:00" "What is new in my project?"') };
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
        lines.push(`  - ${label} [${on ? 'on' : a.remind && a.every === 'once' && a.lastResult?.at ? 'done' : 'paused'}] · ${a.remind ? 'reminder, ' : ''}${sched} · next: ${nextText}${last} (id: ${a.id})`);
      }
      lines.push('Manage: add "<when>" "<what>", remind "<when>" "<what of>", show <id>, change <id> <what> <new>, on|off|run|delete <id>.');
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

    // When: the words a model uses for it too (public/automationtool.js), in one piece.
    const LIKE = 'when like: daily at 9:00 · mon, thu at 17:30 · 30 minutes · 2027-01-31T09:00';
    const whenOf = (when) => { const w = when.trim(); const at = /^(.*?)\s+at\s+(\S+(?:\s*[ap]m)?)$/i.exec(w); return scheduleOf(/^\d{4}-\d\d-\d\d/.test(w) ? { every: 'once', at: w } : { every: at ? at[1] : w, ...(at ? { time: at[2] } : {}) }); };
    // comedy schedule show <automation>, change <automation> <what> <new>: the fields of the app's window.
    if (sub === 'show' || sub === 'change' || sub === 'edit') {
      const { hit, error } = findAuto(sub === 'show' ? rest.join(' ') : rest[0]); if (!hit) return { ok: false, out: sayErr(error) };
      const it = (srv.settings.automations || []).find((a) => a.id === hit.id); if (!it) return { ok: false, out: sayErr(`No automation matching “${hit.id}”`) }; const name = it.name || it.id; const EFFORT = ['off', 'low', 'medium', 'high']; const PERMS = ['reads', 'workspace', 'sandbox', 'dontask', 'auto', 'turbo'];
      if (sub === 'show') {
        const rows = [['name', name], ['when', howOften(it)], ['prompt', it.prompt], ['folder', it.workspace || 'none'], ['model', it.model?.name ? `${it.model.provider}:${it.model.name}` : 'the default model'], ['thinking', it.think === 'on' ? 'auto' : it.think || 'as in a new chat'], ['permission', it.permission === 'all' ? 'turbo' : it.permission || 'reads'], ['limit', `${limitMinutes(it)} minutes`]];
        return { ok: true, out: say(rows.map(([k, v]) => `  ${k.padEnd(12)}${v}`).join('\n'), rows.map(([k, v]) => `  ${C.accentSoft}${k.padEnd(12)}${C.reset}${v}`).join('\n')) };
      }
      const [, rawWhat = '', ...more] = rest; const what = String(rawWhat).toLowerCase(); const v = more.join(' ').trim(); const low = v.toLowerCase(); const none = low === 'none' || low === 'default'; let patch = null; let can = '';
      if (what === 'name') { can = 'a name'; if (v) patch = { name: v.slice(0, 80) }; }
      else if (what === 'prompt') { can = 'what to do each time'; if (v) patch = { prompt: v }; }
      else if (what === 'when') { can = LIKE.slice(5); const w = v ? whenOf(v) : { error: 1 }; if (!w.error) patch = { ...w, lastRun: Date.now() }; }
      else if (what === 'folder') { can = 'a folder, or none'; const dir = path.resolve(v.replace(/^~(?=$|[\\/])/, os.homedir())); if (none) patch = { workspace: '' }; else if (v && fs.existsSync(dir) && fs.statSync(dir).isDirectory()) patch = { workspace: dir }; }
      else if (what === 'model') { can = 'provider:model, or default'; const m = /^([^\s:]+):(\S+)$/.exec(v); if (none) patch = { model: null }; else if (m && (m[1] === 'ollama' || m[1] === 'router' || isLocalProvider(m[1]) || srv.PROVIDER_MAP[m[1]])) patch = { model: { provider: m[1], name: m[2] } }; }
      else if (what === 'thinking') { can = `${EFFORT.join(', ')}, auto or default`; if (none) patch = { think: undefined }; else if (low === 'auto' || EFFORT.includes(low)) patch = { think: low === 'auto' ? 'on' : low }; }
      else if (what === 'permission') { can = PERMS.join(', '); if (PERMS.includes(low)) patch = { permission: low === 'turbo' ? 'all' : low }; }
      else if (what === 'limit') { can = 'minutes, 1 to 720'; const n = Number(v); if (/^\d+$/.test(v) && n >= 1 && n <= 720) patch = { limitMin: n }; }
      else return { ok: false, out: sayErr('Usage: comedy schedule change <automation> name|when|prompt|folder|model|thinking|permission|limit <new>') };
      if (!patch) return { ok: false, out: sayErr(`${what} can’t be “${v}”. It can be: ${can}.`) };
      const next = { ...it, ...patch, ...(patch.workspace !== undefined ? { lastResult: undefined } : {}) };
      srv.settings.automations = srv.settings.automations.map((a) => (a === it ? next : a)); await srv.saveSettings(); const t = what === 'when' ? nextRun(next) : 0;
      return { ok: true, out: say(`Changed the ${what} of “${name}”${what === 'when' ? `: ${howOften(next)}${t && next.enabled !== false ? `, next ${new Date(t).toLocaleString()}` : ''}` : ''}`) };
    }
    // comedy schedule remind "<when>" "<what of>": a notification, without any AI (lib/reminders.js)
    if (sub === 'remind' || sub === 'reminder') {
      const [when = '', ...what] = rest; const text = what.join(' ').trim(); if (!when || !text) return { ok: false, out: sayErr('Usage: comedy schedule remind "<when>" "<what to remind you of>", when like: 17:00 · tomorrow 9:00 · friday 15:00 · in 20 minutes · every day at 9:00') };
      try { const r = await srv.reminders.remind_me({ text, when }); return { ok: true, out: say(r.text) }; } catch (e) { return { ok: false, out: sayErr(e.message) }; }
    }
    // comedy schedule add "<when>" "<what to do>"
    if (sub === 'add') {
      const [when = '', ...what] = rest; const prompt = what.join(' ').trim(); const how = `Usage: comedy schedule add "<when>" "<what to do>", ${LIKE}`;
      if (!when || !prompt) return { ok: false, out: sayErr(how) };
      const it = whenOf(when); if (it.error) return { ok: false, out: sayErr(`“${when}” isn’t a time I know. ${how}`) };
      const item = { id: srv.newId(), name: prompt.replace(/\s+/g, ' ').slice(0, 60), prompt, ...it, workspace: '', permission: 'reads', model: null, enabled: true, created: Date.now(), lastRun: Date.now() };
      srv.settings.automations = [...(srv.settings.automations || []), item]; await srv.saveSettings(); const next = nextRun(item);
      return { ok: true, out: say(`Added “${item.name}”: ${howOften(item)}${next ? `, next ${new Date(next).toLocaleString()}` : ''} (id: ${item.id}). It runs while Comedy Harness is open.`) };
    }

    return { ok: false, out: sayErr('Usage: comedy schedule [list | show <id> | add "<when>" "<what>" | remind "<when>" "<what of>" | change <id> <what> <new> | on <id> | off <id> | run <id> | delete <id>]') };
  }

  return { cliManageAutomations, cliManageSessions, cliManageOllama, cliManageKeys };
}
