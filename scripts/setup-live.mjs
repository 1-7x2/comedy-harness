// Installs the setup checklist's programs for real, the way the setup window does (lib/setup/apps.js), and checks that
// each one is then found. For GitHub's throwaway machines only (.github/workflows/setup-live.yml): it downloads and
// installs real programs. Never run it on a PC of yours.
//   node scripts/setup-live.mjs ollama obsidian git gh
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

if (process.env.GITHUB_ACTIONS !== 'true' && process.env.COMEDY_SETUP_LIVE !== '1') {
  console.error('This installs real programs. It runs on GitHub\'s throwaway machines (or with COMEDY_SETUP_LIVE=1).');
  process.exit(2);
}
const ids = process.argv.slice(2);
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-live-data-'));
const { setToolsHome } = await import('../lib/toolhome.js');
setToolsHome(data);
const { installApp, findApp, planApp } = await import('../lib/setup/apps.js');
let failed = 0;
for (const id of ids) {
  const plan = await planApp(id);
  const t0 = Date.now();
  const r = await installApp(id, { dataDir: data, onStep: (s) => console.log(`  ${id}: ${s}`) });
  const found = await findApp(id);
  const ok = r.ok && found.found;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${id} (${plan.how}${plan.admin ? ', as administrator' : ''}) in ${Math.round((Date.now() - t0) / 1000)} s: ${r.ok ? `installed${r.version ? ` ${r.version}` : ''}` : r.error}; found: ${found.path || 'no'}`);
}
process.exit(failed ? 1 : 0);
