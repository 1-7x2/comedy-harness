// Builds a throwaway data folder for UI checks: copies a few of the app's studio chats and adds a chat with a plan.
const fs = require('fs');
const path = require('path');
const out = path.join(require('os').tmpdir(), 'comedy-pixel-audit', 'testdata');
const src = path.join(process.env.APPDATA, 'Comedy Harness', 'data');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'sessions'), { recursive: true });
const ids = ['mwk5rjsw-zbuwk8d9', 'mwk5tkk7-zwyiu6pj', 'mwk5ue8d-20i9yal2', 'mwjys699-woqtv18u'];
for (const id of ids) {
  const f = path.join(src, 'sessions', id + '.json');
  if (fs.existsSync(f)) fs.copyFileSync(f, path.join(out, 'sessions', id + '.json'));
}
const now = Date.now();
const plan = {
  id: 'tplan-0001', title: 'Plan test', created: now - 3600e3, updated: now - 60e3, model: 'qwen2.5:3b', mode: 'agent', think: false,
  permission: 'read', teamwork: false, workspace: 'C:\\Users\\VICTUS\\Downloads\\Epik Project\\Comedy Harness',
  messages: [
    { role: 'user', content: 'Clean up the README and add a changelog.', ts: now - 3000e3 },
    { role: 'assistant', content: 'Working through the plan in the Tasks pane.', ts: now - 2990e3 },
  ],
  todos: [
    { content: 'Read the README and list outdated parts', status: 'completed' },
    { content: 'Rewrite the install section', status: 'completed' },
    { content: 'Add a CHANGELOG.md with the last three versions', status: 'in_progress' },
    { content: 'Check every link in the README', status: 'pending' },
    { content: 'Summarize the changes', status: 'pending' },
  ],
  allowedTools: [], pinned: false,
};
fs.writeFileSync(path.join(out, 'sessions', plan.id + '.json'), JSON.stringify(plan, null, 2));
const empty = { ...plan, id: 'tplan-0002', title: 'No plan test', todos: [], updated: now - 120e3 };
fs.writeFileSync(path.join(out, 'sessions', empty.id + '.json'), JSON.stringify(empty, null, 2));
// settings: copy the user's (minus nothing secret is needed; keys live server-side, so drop them)
try {
  const st = JSON.parse(fs.readFileSync(path.join(src, 'settings.json'), 'utf8'));
  for (const k of Object.keys(st)) if (/key|token|secret/i.test(k)) delete st[k];
  if (st.providers) delete st.providers;
  fs.writeFileSync(path.join(out, 'settings.json'), JSON.stringify(st, null, 2));
} catch (e) { console.log('settings not copied', e.message); }
console.log('ok', fs.readdirSync(path.join(out, 'sessions')));
