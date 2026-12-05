// Opening apps by name (lib/apps.js) and the words that load open_application and computer (public/toolrepair.js).
// gemma4:e4b was asked "Open my Discord and write test." and failed: it called open_application with {"app_name"} and was
// told it "needs target", then decided it needed a project folder. Nothing here starts a real app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normName, matchStartApp, nearStartApps, windowMatches, processGuess, openApp } from '../../lib/apps.js';
import { TOOL_TRIGGERS, OPEN_APP, APP_WORK, repairToolCall } from '../../public/toolrepair.js';
import { EXTRA_TOOL_DEFS } from '../../public/extra-tools.js';

const START = [
  { Name: 'Discord', AppID: 'com.squirrel.Discord.Discord' },
  { Name: 'Discord PTB', AppID: 'com.squirrel.DiscordPTB.DiscordPTB' },
  { Name: 'Uninstall Discord', AppID: 'C:\\Users\\x\\AppData\\Local\\Discord\\Update.exe' },
  { Name: 'Calculator', AppID: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' },
  { Name: 'Paint', AppID: 'Microsoft.Paint_8wekyb3d8bbwe!App' },
  { Name: 'Paint Studio', AppID: 'C:\\Program Files\\Paint Studio\\Paint Studio.exe' },
  { Name: 'Visual Studio Code', AppID: 'Microsoft.VisualStudioCode' },
  { Name: 'Google Chrome', AppID: 'Chrome' },
  { Name: 'OpenCode', AppID: 'ai.opencode.desktop' },
  { Name: 'Spotify', AppID: 'SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify' },
];
const pick = (q) => matchStartApp(q, START)?.Name ?? null;

test('names are matched the way people say them', () => {
  assert.equal(normName('Discord.exe'), 'discord');
  assert.equal(normName('Visual Studio Code'), 'visualstudiocode');
  assert.equal(pick('Discord'), 'Discord');
  assert.equal(pick('my discord'), 'Discord');
  assert.equal(pick('the Discord app'), 'Discord');
  assert.equal(pick('discord ptb'), 'Discord PTB');
  assert.equal(pick('vscode'), 'Visual Studio Code'); // aliases
  assert.equal(pick('chrome'), 'Google Chrome');
  assert.equal(pick('calc'), 'Calculator');
  assert.equal(pick('paint'), 'Paint'); // the exact name, not "Paint Studio"
  assert.equal(pick('spotify'), 'Spotify');
  assert.equal(pick('uninstall discord'), 'Uninstall Discord'); // junk only when asked for
  assert.equal(pick('notepad'), null);
  assert.equal(pick(''), null);
  assert.deepEqual(nearStartApps('discrod', START).slice(0, 1), ['Discord']);
});

test('a window belongs to an app by its program, or by a title that ends with the app\'s name', () => {
  assert.equal(windowMatches({ process: 'Discord', title: '#general | Friends - Discord' }, ['Discord']), 'process');
  assert.equal(windowMatches({ process: 'CalculatorApp', title: 'Calculator' }, ['Calculator']), 'process');
  assert.equal(windowMatches({ process: 'Discord64.exe', title: 'x' }, ['Discord']), 'process');
  assert.equal(windowMatches({ process: 'PaintStudio', title: 'Untitled' }, ['Paint']), ''); // another word, not a suffix
  assert.equal(windowMatches({ process: 'ApplicationFrameHost', title: 'Calculator' }, ['Calculator']), 'title'); // a Store app
  assert.equal(windowMatches({ process: 'ApplicationFrameHost', title: 'Settings - Paint' }, ['Paint']), 'title');
  assert.equal(windowMatches({ process: 'chrome', title: 'Discord | Your Place to Talk - Google Chrome' }, ['Discord']), ''); // a browser tab about it
  assert.equal(windowMatches({ process: 'x', title: 'y' }, ['a']), ''); // one-letter names never match
});

test('the program a Start menu entry runs as', () => {
  assert.equal(processGuess({ AppID: 'com.squirrel.Discord.Discord' }), 'Discord');
  assert.equal(processGuess({ AppID: 'C:\\Program Files\\Paint Studio\\Paint Studio.exe' }), 'Paint Studio');
  assert.equal(processGuess({ AppID: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' }), ''); // Store app: by title
  assert.equal(processGuess({ AppID: 'ai.opencode.desktop' }), 'opencode');
  assert.equal(processGuess(null), '');
});

test('an app that is already open comes to the front instead of failing or starting twice', { skip: process.platform !== 'win32' }, async () => {
  const calls = [];
  const fakeWin = { hwnd: 4242, title: 'Inbox - ZzQuuxApp', process: 'ZzQuuxApp', pid: 99999991, visible: true, minimized: true };
  const helper = async (cmd, args) => {
    calls.push([cmd, args?.op || '']);
    if (cmd === 'windows') return { windows: [fakeWin, { hwnd: 1, title: 'Comedy Harness', process: 'electron', pid: process.pid, visible: true }] };
    if (cmd === 'window') return { focused: true };
    throw new Error(`unexpected ${cmd}`);
  };
  const r = await openApp('ZzQuuxApp', { helper });
  assert.equal(r.started, false);
  assert.equal(r.focused, true);
  assert.match(r.text, /already open: brought its window to the front/);
  assert.deepEqual(calls, [['windows', ''], ['window', 'restore'], ['window', 'focus']]); // restored first: it was minimised
});

test('open_application gets its argument whatever the model named it', () => {
  const defs = EXTRA_TOOL_DEFS;
  for (const k of ['app_name', 'application_name', 'program']) {
    const r = repairToolCall({ name: 'open_application', args: { [k]: 'Discord' } }, defs);
    assert.equal(r.error, undefined, k);
    assert.equal(r.args.target, 'Discord', k);
  }
  const both = repairToolCall({ name: 'open_application', args: { foo: 'Discord', bar: 'x' } }, defs);
  assert.match(both.error, /needs "target"/); // two strangers: not guessed
  const def = defs.find((d) => d.name === 'open_application');
  assert.deepEqual(def.parameters.properties.if_running.enum, ['focus', 'restart', 'new']);
  assert.ok(defs.find((d) => d.name === 'computer').parameters.properties.action.enum.includes('open_app'));
});

test('asking to open an app or work in it loads open_application and computer', () => {
  const hit = (s) => TOOL_TRIGGERS.filter(([, re]) => re.test(s)).map(([n]) => n).filter((n) => n === 'open_application' || n === 'computer');
  assert.deepEqual(hit('Open my Discord and write test.'), ['open_application', 'computer']);
  assert.deepEqual(hit('launch spotify'), ['open_application']);
  assert.deepEqual(hit('open the calculator app'), ['open_application']);
  assert.deepEqual(hit('restart discord please'), ['open_application']);
  assert.deepEqual(hit('type hello in notepad'), ['computer']);
  assert.deepEqual(hit('close spotify'), ['computer']);
  for (const s of ['open the project folder', 'run the tests', 'start the server', 'open my notes', 'open the file app.js', 'build the app', 'open a pr'])
    assert.deepEqual(hit(s), [], s);
  assert.ok(OPEN_APP.test('fire up OBS') && APP_WORK.test('open discord then send a message'));
});
