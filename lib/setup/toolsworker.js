// The setup window's "Its built-in tools" step, in a process of its own (lib/setup/toolsapart.js starts it). Checking
// and installing the code tools runs programs and waits for each one (node --version, java -version,
// dotnet --list-sdks), and in the window's own process that stopped the window from answering: Windows then called it
// "Not responding". Told by CH_TOOLS_DATA (the data folder) and CH_TOOLS_SKIP (ids, comma-separated). Prints one JSON
// line whenever the list or its downloads change, and { done, result } at the end.
import { setToolsHome, offerOwnNode } from '../toolhome.js';
import { ensureCodeTools, codeToolsStatus } from '../codetools.js';
import { downloadsState } from '../downloads.js';

const dataDir = process.env.CH_TOOLS_DATA || '';
const skip = String(process.env.CH_TOOLS_SKIP || '').split(',').map((s) => s.trim()).filter(Boolean);
const say = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);

if (!dataDir) { say({ done: true, result: { ok: false, results: [{ ok: false, error: 'the tools did not start' }] } }); process.exit(1); }
setToolsHome(dataDir);
offerOwnNode();

let last = '';
function report() {
  let tools = null;
  try {
    tools = codeToolsStatus(dataDir).tools.filter((t) => !skip.includes(t.id) && t.state !== 'not-needed' && t.state !== 'optional' && t.state !== 'comes-with')
      .map((t) => ({ id: t.id, name: t.name, state: t.state, error: t.error || '' }));
  } catch { /* said next time */ }
  const downloads = downloadsState().active.filter((x) => x.kind === 'code-tools').map((x) => ({ name: x.name, got: x.received, total: x.total, step: x.step }));
  const line = JSON.stringify({ tools, downloads });
  if (line !== last) { last = line; process.stdout.write(`${line}\n`); }
}

report();
const timer = setInterval(report, 1000);
const result = await ensureCodeTools(dataDir, { skip }).catch((e) => ({ ok: false, results: [{ ok: false, error: e.message }] }));
clearInterval(timer);
report();
say({ done: true, result });
process.exit(0);
