// Runs the setup's code tools step in a process of its own (lib/setup/toolsworker.js), so the setup window's process
// only reads what it says and keeps answering its window. In the desktop app that is Electron's utilityProcess
// (lib/nodeproc.js); under plain Node, a node. Takes the same (dataDir, options) as ensureCodeTools and answers the same
// { ok, results }; onReport gets { tools, downloads } as they change.
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath } from 'node:url';
import { spawnNodeScript } from '../nodeproc.js';

const WORKER = fileURLToPath(new URL('./toolsworker.js', import.meta.url));

export async function ensureToolsApart(dataDir, { skip = [], onReport = () => {}, script = WORKER, env = process.env, spawn = spawnNodeScript } = {}) {
  const failed = (error) => ({ ok: false, results: [{ ok: false, name: '', error: String(error || 'the tools didn’t start').slice(0, 400) }] });
  let child;
  try { child = await spawn(script, [], { env: { ...env, CH_TOOLS_DATA: dataDir, CH_TOOLS_SKIP: skip.join(',') } }); } catch (e) { return failed(e.message); }
  // The setup closed half-way: what it started goes with it.
  const stop = () => { try { child.kill(); } catch { /* gone */ } };
  process.once('exit', stop);
  return new Promise((resolve) => {
    const dec = new StringDecoder('utf8');
    let buf = ''; let err = ''; let result = null; let ended = false;
    const handleLine = (raw) => {
      const line = raw.trim();
      if (!line) return;
      let m; try { m = JSON.parse(line); } catch { return; } // (anything else a tool printed)
      if (m?.done) result = m.result || null;
      else if (m && typeof m === 'object') { try { onReport(m); } catch { /* the page reads it next time */ } }
    };
    const end = (r) => { if (ended) return; ended = true; process.removeListener('exit', stop); resolve(r); };
    child.stdout?.on('data', (d) => {
      buf += Buffer.isBuffer(d) ? dec.write(d) : String(d);
      for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
        handleLine(buf.slice(0, i));
        buf = buf.slice(i + 1);
      }
    });
    child.stderr?.on('data', (d) => { err = (err + d).slice(-2000); });
    child.on('error', (e) => end(failed(e.message)));
    child.on('close', (code) => {
      buf += dec.end();
      if (buf.trim()) handleLine(buf);
      end(result || failed(err.trim().split(/\r?\n/).pop() || `it ended with code ${code}`));
    });
  });
}
