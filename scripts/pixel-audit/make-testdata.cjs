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
  // A model that can't see pictures, so the built-in vision offer shows on a pasted picture.
  id: 'tplan-0001', title: 'Plan test', created: now - 3600e3, updated: now - 60e3, model: { provider: 'ollama', name: 'qwen2.5:3b' }, mode: 'agent', think: false,
  permission: 'read', teamwork: false, workspace: 'C:\\Users\\VICTUS\\Downloads\\Epik Project\\Comedy Harness',
  messages: [
    { role: 'user', content: 'Clean up the README and add a changelog.', ts: now - 3000e3 },
    { role: 'assistant', content: 'Working through the plan in the Tasks pane.', ts: now - 2990e3 },
  ],
  todos: [
    { content: 'Read the README and list outdated parts', status: 'completed' },
    { content: 'Rewrite the install section', status: 'completed' },
    { content: 'Translate it', status: 'skipped', reason: 'Not asked for' },
    { content: 'Add a CHANGELOG.md with the last three versions', status: 'in_progress' },
    { content: 'Check every link in the README', status: 'pending' },
    { content: 'Summarize the changes', status: 'pending' },
  ],
  allowedTools: [], pinned: false,
};
fs.writeFileSync(path.join(out, 'sessions', plan.id + '.json'), JSON.stringify(plan, null, 2));
const empty = { ...plan, id: 'tplan-0002', title: 'No plan test', todos: [], updated: now - 120e3 };
fs.writeFileSync(path.join(out, 'sessions', empty.id + '.json'), JSON.stringify(empty, null, 2));
// A chat with the built-in vision card (a model that can't see looked at a picture with look_at_image).
const vision = {
  ...plan, id: 'tvision-0001', title: 'Vision test', todos: [], updated: now - 30e3,
  messages: [
    { role: 'user', content: 'What is in this screenshot?', ts: now - 900e3 },
    { role: 'event', kind: 'studio', what: 'vision', ts: now - 899e3, studio: { kind: 'vision', images: [{ name: 'screen.png', summary: '1280 × 720, mostly dark gray with a pink-red button in the middle', colors: [{ hex: '#1f1f1f', name: 'dark gray', share: 0.7 }, { hex: '#ed2553', name: 'pink-red', share: 0.2 }, { hex: '#e6e6e6', name: 'light gray', share: 0.1 }], points: [{ x: 640, y: 360, hex: '#ed2553' }, { x: 20, y: 20, hex: '#1f1f1f' }], text: ['Comedy Harness', 'New chat'] }] } },
    { role: 'assistant', content: 'A dark window with one pink-red button in the middle that says “New chat”.', ts: now - 898e3 },
  ],
};
fs.writeFileSync(path.join(out, 'sessions', vision.id + '.json'), JSON.stringify(vision, null, 2));
// A finished chess game (Morphy's Opera Game) for the game review.
const chess = import('../../public/chess/game.js').then((G) => {
  const g = G.startGame(G.newGame({ color: 'w', time: '0' }));
  'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#'.split(' ').forEach((m, i) => G.play(g, m, i % 2 ? 'model' : 'user'));
  const chat = { ...plan, id: 'tchess-0001', title: 'Chess test', todos: [], updated: now - 20e3, messages: [{ role: 'user', content: '/chess', ts: now - 900e3 }, { role: 'event', kind: 'chess', content: 'Chess game', ts: now - 899e3, chess: g }] };
  fs.writeFileSync(path.join(out, 'sessions', chat.id + '.json'), JSON.stringify(chat, null, 2));
});
// settings: copy the user's (minus nothing secret is needed; keys live server-side, so drop them)
try {
  const st = JSON.parse(fs.readFileSync(path.join(src, 'settings.json'), 'utf8'));
  for (const k of Object.keys(st)) if (/key|token|secret/i.test(k)) delete st[k];
  if (st.providers) delete st.providers;
  // Nothing here may write outside the throwaway folder: no project notes into the user's vault.
  st.obsidianVault = '';
  // A made-up vault for Export All, and never the user's own.
  const vault = path.join(path.dirname(out), 'Garden'); const listed = path.join(path.dirname(out), 'appdata', 'obsidian'); // (test-server.mjs says Obsidian keeps its list there)
  fs.mkdirSync(listed, { recursive: true }); fs.writeFileSync(path.join(listed, 'obsidian.json'), JSON.stringify({ vaults: { garden: { path: vault } } }));
  for (const f of ['Welcome.md', 'Plants/Rose.md', 'Plants/Fern.md', 'DO NOT READ/diary.md', '.obsidian/app.json']) { fs.mkdirSync(path.dirname(path.join(vault, f)), { recursive: true }); fs.writeFileSync(path.join(vault, f), '{}'); }
  st.codeToolsAuto = false; // and no code-intelligence downloads (test-server.mjs turns them off too)
  // Two saved environments and two MCP servers, so the Environments dialog and the MCP tab have cards to measure.
  const ws = plan.workspace;
  st.environments = [
    { id: 'env-audit-1', name: 'Comedy Harness', type: 'local', workspace: ws, localPath: ws, envVars: { NODE_ENV: 'test' }, setupScript: 'npm install', pinned: true, folders: [], internetPolicy: 'inherit', defaultPermission: 'inherit' },
    { id: 'env-audit-2', name: 'Worktree test', type: 'worktree', workspace: ws, localPath: ws, baseBranch: 'main', envVars: {}, folders: [path.join(ws, 'docs')], internetPolicy: 'off', defaultPermission: 'inherit' },
  ];
  st.customizations = { ...(st.customizations || {}), mcpServers: [
    { name: 'pantry', command: 'node', args: ['scripts/checks/fixtures/mcp-pantry.mjs'], disabled: true },
    { name: 'notes-http', url: 'http://127.0.0.1:7799/mcp', disabled: true },
  ] };
  // Made-up memories of every kind (never the user's own), so each tab of the Memory window has rows and a page.
  Object.assign(st, { memoryKinds: 1, memSaved: true, memChats: true, memProject: true, autoMemory: true,
    personalization: { style: 'ta', tones: [{ id: 'ta', name: 'Blunt', text: 'Says it straight, no sugar coating.' }], emoji: 'less', nickname: 'Sam' }, instructions: 'Answer briefly.',
    savedInfo: [{ id: 'sc', text: 'Lives in Utrecht', by: 'auto', section: 'you', created: now - 9 * 864e5, seen: 3 }, { id: 'sd', text: 'Writes a schoolbook about plants that grow on walls, together with a friend who draws all of its pictures by hand', by: 'auto', section: 'work', created: now - 5 * 864e5 }, { id: 'se', text: `Talk about moss on ${new Date(now + 5 * 864e5).toISOString().slice(0, 10)}`, by: 'auto', section: 'now', created: now - 864e5 }, { id: 'sa', text: 'Short answers, please.', created: now - 864e5 }, { id: 'sb', text: 'When you write code for me:\n- plain JavaScript\n- tests next to the file', created: now - 9 * 864e5 }],
    memories: [{ id: 'ma', text: 'Teaches biology at a school in Utrecht', category: 'fact', source: 'auto', created: now - 2 * 864e5, chats: ['tplan-0001'] }, { id: 'mb', text: 'Prefers one example instead of three', category: 'preference', source: 'auto', core: true, created: now - 3 * 864e5 }] });
  fs.writeFileSync(path.join(out, 'settings.json'), JSON.stringify(st, null, 2));
} catch (e) { console.log('settings not copied', e.message); }
// Two tools an AI made (public/owntools.js), one on and changed once, one off and failed: the group "Made by AI" of the Tools window.
fs.mkdirSync(path.join(out, 'own-tools'), { recursive: true }); const made = { format: 1, kind: 'code', made: { by: 'ollama gemma4:e4b', at: Date.now() - 864e5 } };
fs.writeFileSync(path.join(out, 'own-tools', 'count_vowels.json'), JSON.stringify({ ...made, name: 'count_vowels', about: 'Counts the vowels in a text', inputs: [{ name: 'text', type: 'string', required: true }], code: 'return text.match(/[aeiou]/gi)?.length || 0;', on: true, changed: { by: 'ollama comedy:4b', at: Date.now() - 36e5 }, history: [{ at: Date.now() - 864e5, by: 'ollama gemma4:e4b', was: { about: 'Counts the vowels in a text', inputs: [{ name: 'text', type: 'string', required: true }], kind: 'code', code: 'return 0;' } }], uses: 4, last: { at: Date.now() - 6e5, ok: true } }));
fs.writeFileSync(path.join(out, 'own-tools', 'lamp.json'), JSON.stringify({ ...made, name: 'lamp', about: 'Turns the lamp in the living room on or off and says what it does now, with its brightness and colour', inputs: [], kind: 'web', url: 'http://192.168.1.20/lamp', on: false, history: [], uses: 1, last: { at: Date.now() - 9e5, ok: false, error: 'HTTP 404' } }));
const notes = Promise.all([import('../../lib/projectmemory.js'), import('../../lib/memoryhistory.js')]).then(async ([{ createProjectMemory }, { createMemoryHistory }]) => {
  const pm = createProjectMemory({ dataDir: out, history: createMemoryHistory({ dataDir: out }) }); const at = { workspace: plan.workspace };
  await pm.save(at, { name: 'stock-file', kind: 'place', description: 'The stock list is in data/stock.json', text: 'Only `store.js` writes it.' }, { by: 'agent' });
  await pm.save(at, { name: 'stock-file', kind: 'place', description: 'The stock list is in data/stock.json', text: 'Only `store.js` writes it. It keeps a copy first.' }, { by: 'agent' });
  await pm.save(at, { name: 'no-build', kind: 'decision', description: 'No build step', text: 'On purpose. See [[stock-file]].' }, { by: 'you' });
});
Promise.all([chess, notes]).then(() => console.log('ok', fs.readdirSync(path.join(out, 'sessions'))));
