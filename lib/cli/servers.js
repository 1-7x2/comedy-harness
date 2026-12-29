// comedy models servers | start | stop, and /models the same in a chat: the model servers on this PC besides Ollama (LM
// Studio, llama.cpp, vLLM, Strata), as Settings → Models & Keys → Model Servers on This PC in the app.
//
// A server that Comedy Harness starts stops with it (lib/enginestop.js). So comedy models start stays open and keeps it
// running until you press Enter or Ctrl+C. Is the app or a terminal chat open, too, it hands the server over and ends.
import { theme as C } from '../cli-ui.js';

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const USAGE = 'Usage: comedy models servers [add <name> <address> ["<command that starts it>"] | remove <name>], comedy models start <name>, comedy models stop <name>';
export const SERVER_WORDS = ['servers', 'start', 'stop'];

export async function manageServers(srv, args, { say = (p, s) => console.log(s ?? p), sayErr = (m) => console.error(`${C.bad}Error:${C.reset} ${m}`), chat = false, stdin = process.stdin } = {}) {
  const ok = (p, s) => ({ ok: true, out: say(p, s) }); const bad = (m) => ({ ok: false, out: sayErr(m) });
  const [word = 'servers', ...rest] = args; const sub = String(word).toLowerCase(); const cmd = chat ? '/models' : 'comedy models';
  const look = async () => { const r = await srv.callApi('GET', '/api/local-engines?force=1'); const saved = r.configured || []; return { running: r.engines || [], saved, by: (list, name) => list.find((e) => e.id === name.toLowerCase() || e.name.toLowerCase() === name.toLowerCase()) }; };
  try {
    if (sub === 'servers') {
      const [what = '', name = '', url = '', ...line] = rest; const mine = srv.settings.localEngines || [];
      if (what === 'add') {
        const command = line.join(' ').trim(); if (!name || !/^https?:\/\//i.test(url)) return bad(USAGE);
        if (mine.some((e) => e.name.toLowerCase() === name.toLowerCase())) return bad(`There is a server “${name}” already.`);
        await srv.callApi('PUT', '/api/settings', { localEngines: [...mine, { name, url, ...(command ? { start: { command }, autoStart: false } : {}) }] });
        if (!(srv.settings.localEngines || []).some((e) => e.name === name)) return bad(`${url} isn’t an address on this PC (like http://127.0.0.1:8080).`);
        return ok(`Added ${name}${command ? `. Start it with: ${cmd} start ${/\s/.test(name) ? `"${name}"` : name}` : ''}`);
      }
      if (what === 'remove') {
        const fullName = [name, url, ...line].join(' ').trim();
        const hit = mine.find((e) => e.name.toLowerCase() === fullName.toLowerCase()); if (!hit) return bad(`There is no saved server “${fullName}”. ${cmd} servers lists them.`);
        await srv.callApi('PUT', '/api/settings', { localEngines: mine.filter((e) => e !== hit) }); return ok(`Removed ${hit.name}. If it runs, it goes on.`);
      }
      if (what && what !== 'list') return bad(USAGE);
      const { running, saved } = await look(); const all = [...running.map((e) => ({ ...e, on: true })), ...saved.filter((s) => s.custom && !running.some((e) => e.id === s.id))];
      if (!all.length) return ok(`No model server is running on this PC besides Ollama, and none is saved. ${USAGE}`);
      const row = (e) => { const n = (e.models || []).length; return [e.on ? `running${n ? ` · ${n} model${n === 1 ? '' : 's'}` : ''}` : e.startError ? `didn’t start: ${e.startError}` : 'not running', e.url, !e.on && saved.find((s) => s.id === e.id)?.line && `${cmd} start ${e.name}`].filter(Boolean).join(' · '); };
      return ok(all.map((e) => `  ${e.name} · ${row(e)}`).join('\n'), all.map((e) => `  ${e.on ? `${C.ok}●${C.reset}` : `${C.faint}○${C.reset}`} ${C.accentSoft}${e.name}${C.reset} ${C.muted}· ${row(e)}${C.reset}`).join('\n'));
    }

    const name = rest.join(' ').trim(); if (!name) return bad(USAGE); const now = await look(); const on = now.by(now.running, name);
    if (sub === 'stop') {
      if (!on) return bad(`No model server “${name}” is running on this PC.`);
      const r = await srv.callApi('POST', '/api/local-engines/stop', { engine: on.id }); return r.ok ? ok(`Stopped ${on.name}`) : bad(String(r.error || '{0} didn’t stop.').replaceAll('{0}', on.name).replaceAll('{1}', r.by || 'Another program')); // (lib/serverstop.js STOP_ERRORS)
    }
    if (sub !== 'start') return bad(USAGE);
    if (on) return ok(`${on.name} is running already: ${on.url}`);
    const it = now.by(now.saved, name); if (!it?.line) return bad(it ? `I don’t know how ${it.name} is started. Save it with its command: ${cmd} servers add <name> ${it.url} "<command>"` : `There is no saved server “${name}”. ${cmd} servers lists them.`);
    // It is ours from now on: nobody else who closes may stop it.
    let joined = false;
    try {
      srv.engineKeeper.join(); joined = true;
      await srv.callApi('POST', '/api/local-engines/start', { engine: it.id, url: it.url }); const began = Date.now(); const tty = process.stdout.isTTY;
      if (!tty) say(`Starting ${it.name}…`);
      for (;;) {
        if (tty) process.stdout.write(`\r${C.dim}Starting ${it.name}… ${Math.round((Date.now() - began) / 1000)}s${C.reset}\x1b[K`);
        await wait(700); const r = await look(); const s = r.by(r.saved, it.id); const up = r.by(r.running, it.id);
        if (up || s?.startError || !s) { if (tty) process.stdout.write('\r\x1b[K'); if (up) break; srv.engineKeeper.leave(); joined = false; return bad(`${it.name} didn’t start: ${s?.startError || 'it isn’t saved any more'}`); }
      }
      if (chat) return ok(`${it.name} is running: ${it.url}. It stops when Comedy Harness closes.`, `${C.ok}${it.name} is running${C.reset}: ${it.url}. It stops when Comedy Harness closes.`);
      if (srv.engineKeeper.others()) return ok(`${it.name} is running: ${it.url}. It stops when Comedy Harness closes.`);
      say(`${it.name} is running: ${it.url}. Enter or Ctrl+C stops it.`, `${C.ok}${it.name} is running${C.reset}: ${it.url}. ${C.dim}Enter or Ctrl+C stops it.${C.reset}`);
      await new Promise((done) => {
        const finish = () => { stdin.off('data', finish); stdin.off('end', finish); process.off('SIGINT', finish); done(); };
        stdin.once('data', finish); stdin.once('end', finish); process.once('SIGINT', finish); stdin.resume();
      });
      // (somebody else opened Comedy Harness meanwhile: it is theirs now)
      const kept = srv.engineKeeper.others() > 0; srv.engineKeeper.leave(); joined = false; return ok(kept ? `${it.name} goes on, because Comedy Harness is open` : `Stopped ${it.name}`);
    } catch (e) {
      if (joined) srv.engineKeeper.leave();
      throw e;
    }
  } catch (e) { return bad(e.message); }
}
