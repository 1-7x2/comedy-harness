// "The GitHub page built-in tool call calculation might be wrong, it was 118, not 117, my calculation by reading from Tools" (the user,
// 2027-01-01). Both were counted right: the window listed submit_plan and, outside Plan Mode, its older name exit_plan_mode, too. Now the
// window lists each tool once, so whoever counts there gets the number of the README.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { BADGE, READMES, builtInTools } from '../docs/tools.mjs';
import { OLD_TOOLS, heldBack } from '../../public/toolchoice.js';
import { TOOL_ABOUT } from '../../public/toolabout.js';
import { groupOf } from '../../public/toollist.js';
import { toolSources } from '../../public/toolsview.js';

test('what the Tools window lists under Built-In is the number on the GitHub page', async () => {
  const names = await builtInTools(); const agent = [...names.filter((n) => n !== 'submit_plan'), 'exit_plan_mode']; const held = heldBack(agent, { app: true }); assert.equal(held.get('exit_plan_mode'), 'submit_plan');
  const shown = [...agent.filter((n) => !held.has(n)).map((name) => ({ name, description: 'x', loaded: true })), { name: 'submit_plan', why: 'only in Plan Mode' }]; const builtIn = toolSources({ items: shown.filter((t) => !t.why), off: shown.filter((t) => t.why) }).find((s) => s.kind === 'built-in'); const rows = builtIn.parts.flatMap((p) => p.tools.map((t) => t.name));
  assert.equal(new Set(rows).size, rows.length, 'each one once'); assert.deepEqual([...rows].sort(), names); for (const f of READMES) { BADGE.lastIndex = 0; assert.equal(BADGE.exec(fs.readFileSync(path.join(import.meta.dirname, '..', '..', f), 'utf8'))[2], String(rows.length), f); }
  assert.equal(heldBack(['exit_plan_mode', 'enter_plan_mode']).size, 0, 'the terminal has no submit_plan'); assert.equal(heldBack(['exit_plan_mode'], { app: true }).size, 0, 'a mode of the user that allows just this one');
});
test('each built-in tool has its group and a line that says what it does', async () => { for (const n of await builtInTools()) { assert.notEqual(groupOf(n), 'other', n); assert.ok(TOOL_ABOUT[n], n); } for (const n of OLD_TOOLS) assert.ok(!(await builtInTools()).includes(n), n); });
