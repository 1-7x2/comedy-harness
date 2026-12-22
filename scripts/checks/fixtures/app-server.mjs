// The app's own server in the check's process, away from the real data: its tools run in a folder of the check's own, and
// what is deleted goes to a stand-in for the Recycle Bin. Used with `const app = await startServer('name')`.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

export async function startServer(name, { env = {}, settings = {} } = {}) {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `comedy-${name}-`))); const dir = (n) => { const p = path.join(tmp, n); fs.mkdirSync(p, { recursive: true }); return p; };
  const ws = dir('ws');
  Object.assign(process.env, {
    COMEDY_DATA: dir('data'), COMEDY_OUTPUT_DIR: dir('out'), COMEDY_PROJECTS_DIR: dir('projects'), COMEDY_SCRATCH_DIR: dir('scratch'), COMEDY_TRASH_DIR: dir('trash'), COMEDY_OBSIDIAN_DATA_BASE: dir('obs'), COMEDY_OBSIDIAN_APP: 'missing',
    COMEDY_POLICY_FILE: path.join(tmp, 'no-policy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'not-managed'), COMEDY_FFMPEG: path.join(tmp, 'no', 'ffmpeg'), COMEDY_NO_LISTEN: '1', COMEDY_PLAIN_KEYS: '1', COMEDY_NO_REVEAL: '1',
    COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_LSP_WARM: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_IDE_AUTO: '0', COMEDY_WAKE_TASK: '0', ...env,
  });
  fs.writeFileSync(path.join(process.env.COMEDY_DATA, 'settings.json'), JSON.stringify({ projectsSeeded: true, projects: [{ path: ws, name: 'check' }], ideAutoConnect: false, automationWake: false, obsidianVault: '', customizations: { rtk: { enabled: false } }, autoFormat: false, ...settings }));
  const srv = await import(pathToFileURL(path.join(ROOT, 'server.js')).href); await srv.ready;
  let turn = 0;
  return {
    srv, tmp, ws, trash: process.env.COMEDY_TRASH_DIR,
    // One turn of a chat: what it changed is undone together.
    ctx: (more = {}) => ({ sessionId: 'check-chat', turn: { chat: 'check-chat', id: `t${++turn}`, asked: '' }, ...more }),
    text: (r) => String(typeof r === 'string' ? r : r?.text ?? ''),
    file: (p, content) => { const f = path.join(ws, p); if (content !== undefined) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, content); } return f; },
    has: (p) => fs.existsSync(path.join(ws, p)),
    // The browsers and language servers a tool may have started go first: they hold the folder (and this process) open.
    async stop() {
      globalThis.electronBrowser?.destroy?.(); srv.stopMcp?.(); srv.stopRea?.(); (await import('../../../lib/lsp.js')).stopLsp(); await (await import('../../../lib/media/renderhost.js')).closeRenderHost();
      for (let i = 0; i < 20; i++) { try { fs.rmSync(tmp, { recursive: true, force: true }); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
    },
  };
}
