// Comedy Harness Terminal UI: zero-dependency ANSI theme, pixel-art mascot, framed prompt,
// live spinner, streaming Markdown renderer, tool cards, and context meter.
// Palette matches public/style.css (#ed2553 pink-red, #f4678a rose-pink, charcoal grays).
import os from 'node:os';
import { isUiFence, withoutUi } from '../public/genui.js';
import { plainPictures } from '../public/webpics.js';
import { EMOJI } from '../public/emoji.js';
import { charWidth } from '../public/term.js';
import { hideLine, showFaces } from '../public/faces.js';
import { searchList } from '../public/searchwords.js';
import { commandsFor, describe, namesOf, groupCommands } from '../public/commands.js';
import { providerDisplayName } from '../public/providers.js';
import { isLocalProvider } from './localengines.js';

export const CLI_TAGLINES = [
  'Like a real harness, minus the safety certification.',
  'No sign-in. No account. No idea what it\u2019s doing (it does, mostly).',
  'Your chats travel by file, like it\u2019s 1999.',
  'Now with 40% more punchlines per token.',
  'Approved by zero safety inspectors.',
  'Runs locally. Laughs globally.',
  'Hand-crafted artisanal tokens, locally sourced.',
  'Your data stays home. It\u2019s grounded.',
  'Keep arms and legs inside the harness at all times.',
  'Don’t operate heavy machinery while using this harness.',
  'Warning: may contain traces of sarcasm.',
  'Free hand warmer included (it\u2019s your GPU).',
  'Works on my machine. Now your machine is the cloud.',
  'The rubber duck got promoted.',
  'No airbags. Plenty of punchlines.',
  'Has an undo button. Life doesn\u2019t.',
];

// ANSI stripping (CSI and OSC sequences).
const ANSI_RE = /\x1b(?:\[[0-9;?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[78])/g;
export const stripAnsi = (s) => String(s ?? '').replace(ANSI_RE, '');
export const visLen = (s) => stripAnsi(s).length;

export function truncateVis(s, max) {
  const str = String(s ?? '');
  if (max <= 0) return '';
  if (visLen(str) <= max) return str;
  const target = Math.max(0, max - 1);
  let out = '';
  let vis = 0;
  let i = 0;
  while (i < str.length && vis < target) {
    if (str[i] === '\x1b') {
      const m = /^(?:\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[78])/.exec(str.slice(i));
      if (m) { out += m[0]; i += m[0].length; continue; }
    }
    out += str[i++];
    vis++;
  }
  const hasAnsi = /\x1b/.test(out);
  return `${out}\u2026${hasAnsi ? theme.reset : ''}`;
}

export function termWidth() {
  const raw = process.stdout?.columns || Number(process.env.COLUMNS) || 100;
  // Leave a 1-column margin on Windows terminals so filling the exact right edge never auto-wraps.
  return Math.max(40, Math.min(raw - 1, 139));
}

export function detectColorMode() {
  if ((process.env.NO_COLOR !== undefined && process.env.NO_COLOR !== '') || process.env.COMEDY_NO_COLOR === '1') return 'none';
  const forced = process.env.FORCE_COLOR;
  const tty = !!process.stdout?.isTTY;
  if (forced === '0') return 'none';
  if (!forced && process.env.TERM === 'dumb') return 'none';
  if (!tty && (!forced || forced === '')) return 'none';
  const ct = String(process.env.COLORTERM || '').toLowerCase();
  if (ct === 'truecolor' || ct === '24bit' || process.env.WT_SESSION || process.env.TERM_PROGRAM || process.platform === 'win32') return 'truecolor';
  return '256';
}

const PALETTE_24 = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  italic: '\x1b[3m',
  underline: '\x1b[4m',
  strike: '\x1b[9m',
  accent: '\x1b[38;2;237;37;83m',       // #ed2553
  accentSoft: '\x1b[38;2;244;103;138m', // #f4678a
  accentDeep: '\x1b[38;2;168;21;60m',   // #a8153c
  accentBg: '\x1b[48;2;237;37;83m\x1b[38;2;255;255;255m',
  pillBg: '\x1b[48;2;42;42;42m',        // #2a2a2a
  text: '\x1b[38;2;226;226;226m',       // #e2e2e2
  muted: '\x1b[38;2;163;163;163m',      // #a3a3a3
  faint: '\x1b[38;2;111;111;111m',      // #6f6f6f
  rule: '\x1b[38;2;68;68;68m',          // #444444
  ok: '\x1b[38;2;60;207;130m',          // #3ccf82
  bad: '\x1b[38;2;255;90;106m',         // #ff5a6a
  warn: '\x1b[38;2;255;123;156m',       // #ff7b9c
};

const PALETTE_256 = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  italic: '\x1b[3m',
  underline: '\x1b[4m',
  strike: '\x1b[9m',
  accent: '\x1b[38;5;197m',
  accentSoft: '\x1b[38;5;211m',
  accentDeep: '\x1b[38;5;125m',
  accentBg: '\x1b[48;5;197m\x1b[38;5;231m',
  pillBg: '\x1b[48;5;235m',
  text: '\x1b[38;5;254m',
  muted: '\x1b[38;5;248m',
  faint: '\x1b[38;5;242m',
  rule: '\x1b[38;5;238m',
  ok: '\x1b[38;5;78m',
  bad: '\x1b[38;5;204m',
  warn: '\x1b[38;5;211m',
};

const PALETTE_NONE = Object.fromEntries(Object.keys(PALETTE_24).map((k) => [k, '']));

export function createTheme(mode = detectColorMode()) {
  if (mode === 'none') return { ...PALETTE_NONE };
  return mode === '256' ? { ...PALETTE_256 } : { ...PALETTE_24 };
}

let colorMode = detectColorMode();
export const theme = createTheme(colorMode);

export function isColorEnabled() {
  return colorMode !== 'none';
}

export function setColorEnabled(enabled, preferredMode) {
  colorMode = enabled ? (preferredMode || (detectColorMode() === 'none' ? 'truecolor' : detectColorMode())) : 'none';
  Object.assign(theme, createTheme(colorMode));
  return theme;
}

export function setTerminalTitle(title) {
  if (!process.stdout?.isTTY || !isColorEnabled()) return;
  const clean = String(title || '').replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 120);
  process.stdout.write(`\x1b]0;${clean}\x07`);
}

// 18x16 pixel art jester hat matching public/icon.png, rendered as 8 rows of Unicode half-blocks
// with 100% transparent background on empty cells.
const JESTER_GRID = [
  '........DD........',
  '........DD........',
  '.......DHRD.......',
  '.......DHRD.......',
  '.......DHRD.......',
  '...DDD.DHRD.DDD...',
  '..DHHHDDHRDDRRRD..',
  '.DHRRRHDHRDRRRRRD.',
  'DHRRRRRRRRRRRRSSSD',
  'DHDDHRRRRRRRRSDDSD',
  '.D..DHRRRRRRSD..D.',
  'DRD.DHRRRRRRSD.DRD',
  '.D..DHDDDDDDSD..D.',
  '...DHRRRRRSSSSD...',
  '...DHRDDDDDDSSD...',
  '....DDDDDDDDDD....',
];

const RGB_24 = {
  H: [243, 104, 138], // #f3688a highlight rose-pink
  R: [237, 37, 83],   // #ed2553 primary pink-red (--accent)
  D: [168, 22, 60],   // #a8163c crimson outline & headband
  S: [122, 14, 44],   // #7a0e2c deep wine-crimson shadow
};

const IDX_256 = { H: 211, R: 197, D: 125, S: 89 };

function fgCode(ch) {
  if (colorMode === '256') return `\x1b[38;5;${IDX_256[ch]}m`;
  const [r, g, b] = RGB_24[ch];
  return `\x1b[38;2;${r};${g};${b}m`;
}

function bgCode(ch) {
  if (colorMode === '256') return `\x1b[48;5;${IDX_256[ch]}m`;
  const [r, g, b] = RGB_24[ch];
  return `\x1b[48;2;${r};${g};${b}m`;
}

export function renderJesterHat(colored = isColorEnabled()) {
  if (!colored) return [];
  const rows = [];
  for (let y = 0; y < JESTER_GRID.length; y += 2) {
    const top = JESTER_GRID[y];
    const bot = JESTER_GRID[y + 1];
    let line = '';
    for (let x = 0; x < top.length; x++) {
      const t = top[x];
      const b = bot[x];
      if (t === '.' && b === '.') line += ' ';
      else if (t !== '.' && b === '.') line += `${fgCode(t)}\u2580${theme.reset}`;
      else if (t === '.' && b !== '.') line += `${fgCode(b)}\u2584${theme.reset}`;
      else if (t === b) line += `${fgCode(t)}\u2588${theme.reset}`;
      else line += `${fgCode(t)}${bgCode(b)}\u2580${theme.reset}`;
    }
    rows.push(line);
  }
  return rows;
}

export function shortenHome(p) {
  const str = String(p || '');
  if (!str) return '';
  const home = os.homedir();
  if (home && str.toLowerCase().startsWith(home.toLowerCase()) && /^(?:[\\/]|$)/.test(str.slice(home.length))) {
    const rest = str.slice(home.length);
    return rest ? `~${rest}` : '~';
  }
  return str;
}

function middleEllipsis(str, max) {
  if (str.length <= max || max < 8) return str.slice(0, Math.max(0, max));
  const head = Math.ceil((max - 1) * 0.45);
  const tail = max - 1 - head;
  return `${str.slice(0, head)}\u2026${str.slice(str.length - tail)}`;
}

export function pickTagline(seed) {
  const idx = typeof seed === 'number' && Number.isFinite(seed)
    ? Math.abs(Math.floor(seed)) % CLI_TAGLINES.length
    : Math.floor(Math.random() * CLI_TAGLINES.length);
  return CLI_TAGLINES[idx];
}

export function renderHints(cols = termWidth()) {
  const T = theme;
  const b = `${T.accent}\u2022${T.reset}`;
  const k = (s) => `${T.accentSoft}${s}${T.reset}`;
  const m = (s) => `${T.muted}${s}${T.reset}`;
  const f = (s) => `${T.faint}${s}${T.reset}`;
  const dot = f('\u00b7'); const line = (...parts) => truncateVis(`  ${b} ${parts.join(` ${dot} `)}`, cols); const say = (keys, what) => `${k(keys)} ${m(what)}`;
  // The first line: writing. The second: what the AI may do, and getting out.
  if (cols >= 94) return [line(say('Shift+Enter', 'new line'), say('/', 'commands'), say('@file', 'mentions one'), say('Tab', 'takes the gray text')), line(say('Shift+Tab', 'mode'), say('Alt+P', 'permissions'), say('Esc', 'stops an answer'), say('/help', 'everything'), say('/exit', 'quits'))];
  if (cols >= 68) return [line(say('Shift+Enter', 'new line'), say('/', 'commands'), say('@file', ''), say('Tab', 'takes gray text')), line(say('Shift+Tab', 'mode'), say('Alt+P', 'permissions'), say('Esc', 'stop'), say('/help', ''), say('/exit', ''))];
  return [truncateVis(`${b} ${[k('/help'), k('@file'), k('Tab'), k('/exit')].join(` ${dot} `)}`, cols)];
}

const MODE_DISPLAY = { agent: 'Agent', plan: 'Plan', goal: 'Goal', boost: 'Boost', chat: 'Chat' };
const PERM_DISPLAY = { all: 'Turbo', turbo: 'Turbo', workspace: 'Workspace', reads: 'Auto-Read', ask: 'Ask', sandbox: 'Sandbox', auto: 'Auto', dontask: 'Don’t Ask' };
const EFFORT_DISPLAY = { off: 'Off', on: 'Auto', auto: 'Auto', low: 'Low', medium: 'Medium', high: 'High' };
export const modeDisplay = (m) => MODE_DISPLAY[String(m || 'agent').toLowerCase()] || String(m || 'Agent');
export const permDisplay = (p) => PERM_DISPLAY[String(p || 'reads').toLowerCase()] || String(p || '');
export const effortDisplay = (e) => EFFORT_DISPLAY[String(e || 'on').toLowerCase()] || String(e || '');

export function renderBanner({
  version = '1.0.0',
  model = null,
  workspace = '',
  mode = 'agent',
  perm = 'reads',
  effort = 'on',
  gitBranch = '',
  skillsCount = 0,
  reaReady = false,
  mcpCount = 0,
  mcpWaiting = 0,
  pluginsCount = null,
  updateCommand = '',
  offline = false,
  resumedTitle = '',
  tagline = '',
  cols = termWidth(),
} = {}) {
  const T = theme;
  const colored = isColorEnabled();
  const modeText = modeDisplay(mode);
  const permText = permDisplay(perm);
  const effText = effort === 'on' ? '' : effortDisplay(effort);
  const lineTag = resumedTitle
    ? `Continuing “${resumedTitle}”`
    : (tagline || pickTagline());

  const isLocal = !!model && (model.local === true || isLocalProvider(model.provider));
  const isRouter = !!model && (model.virtual === true || model.provider === 'router');
  const badge = !model
    ? `${T.pillBg}${T.bad} No Model ${T.reset}`
    : isLocal
      ? `${T.accentBg}${T.bold} Local ${T.reset}`
      : isRouter
        ? `${T.pillBg}${T.accentSoft}${T.bold} Router ${T.reset}`
        : `${T.accentBg}${T.bold} Cloud ${T.reset}`; // (the same colour as Local: where a model runs is one kind of label)

  const modelText = model ? (model.label || model.name) : 'No active model';
  const provText = model ? (model.providerName || providerDisplayName(model.provider)) : 'configure in UI';
  const branchSeg = gitBranch ? ` ${T.faint}\u00b7${T.reset} ${T.accentSoft}\u2387 ${gitBranch}${T.reset}` : '';
  const modelLine = provText && provText !== modelText
    ? `${T.text}${modelText}${T.reset} ${T.faint}\u00b7${T.reset} ${T.muted}${provText}${T.reset}${branchSeg}`
    : `${T.text}${modelText}${T.reset}${branchSeg}`;

  const caps = [];
  if (skillsCount > 0) caps.push(`${skillsCount} skills`);
  // REA is an MCP server too, shown by name: the others count after it as "+N MCP" (REA + CodeGraph = "REA ready ·
  // +1 MCP"). Servers a project lists (.mcp.json) that still wait for the user's Allow are named
  // apart, since their tools are not loaded yet.
  if (reaReady) caps.push('REA ready');
  const waitNote = mcpWaiting > 0 ? ` (${mcpWaiting} to allow)` : '';
  if (mcpCount > 0) caps.push(`${reaReady ? '+' : ''}${mcpCount} MCP${waitNote}`);
  else if (mcpWaiting > 0) caps.push(`${mcpWaiting} MCP to allow`);
  if (pluginsCount !== null) caps.push(`${pluginsCount} plugin${pluginsCount === 1 ? '' : 's'}`);
  // A newer Comedy Harness release on GitHub with every check green (lib/selfupdate.js); and no internet.
  if (updateCommand) caps.push(`${T.reset}${T.bold}${T.accent}Update Now${T.reset}${T.faint} (run '${updateCommand}' to update version)`);
  if (offline) caps.push(`${T.reset}${T.bad}offline${T.reset}${T.faint} (/offline: what won’t work)`);
  const dot = model ? `${T.ok}\u25cf${T.reset}` : `${T.bad}\u25cf${T.reset}`;
  const statusRight = caps.length ? caps.join(' \u00b7 ') : 'ready';

  const wsShort = shortenHome(workspace || process.cwd());

  if (cols >= 68 && colored) {
    const hat = renderJesterHat(true);
    const metaMax = Math.max(24, cols - 23);
    const wsFitted = middleEllipsis(wsShort, metaMax);
    const tagFitted = truncateVis(lineTag, Math.max(12, metaMax - 2));
    const effSeg = effText ? ` ${T.faint}\u00b7${T.reset} ${T.muted}Effort: ${effText}${T.reset}` : '';
    const info = [
      `${T.bold}${T.accent}Comedy Harness${T.reset} ${T.muted}v${version}${T.reset} ${badge}`,
      modelLine,
      `${T.muted}${wsFitted}${T.reset}`,
      `${T.bold}${T.accent}${modeText}${T.reset} ${T.faint}\u00b7${T.reset} ${T.text}${permText}${T.reset}${effSeg} ${T.faint}\u00b7 chats sync with app${T.reset}`,
      `${T.accent}\u2502${T.reset} ${T.italic}${T.muted}${tagFitted}${T.reset}`,
      `${dot} ${T.faint}${statusRight}${T.reset}`,
    ];
    const lines = [''];
    for (let i = 0; i < hat.length; i++) {
      const right = i >= 1 && i <= info.length ? info[i - 1] : '';
      const row = right ? `  ${hat[i] || ' '.repeat(18)}   ${right}` : `  ${hat[i] || ''}`;
      lines.push(truncateVis(row, cols));
    }
    lines.push('', ...renderHints(cols), '');
    return lines.join('\n');
  }

  // Compact layout for narrow terminals or plain/no-color output.
  const wsCompact = middleEllipsis(wsShort, Math.max(16, cols - 4));
  const compact = [
    truncateVis(`${T.bold}${T.accent}\u25c6 Comedy Harness${T.reset} ${T.muted}v${version}${T.reset} ${badge}`, cols),
    truncateVis(modelLine, cols),
    truncateVis(`${T.muted}${wsCompact}${T.reset}`, cols),
    truncateVis(`${T.bold}${T.accent}${modeText}${T.reset} ${T.faint}\u00b7${T.reset} ${T.text}${permText}${T.reset}${effText ? ` ${T.faint}\u00b7${T.reset} ${T.muted}${effText}${T.reset}` : ''} ${T.faint}\u00b7 ${statusRight}${T.reset}`, cols),
    truncateVis(`${T.accent}\u2502${T.reset} ${T.italic}${T.muted}${lineTag}${T.reset}`, cols),
    '',
    ...renderHints(cols),
  ];
  return `\n${compact.join('\n')}\n`;
}

export function renderRule(cols = termWidth(), accent = false) {
  const T = theme;
  const w = Math.max(20, cols);
  return `${accent ? T.accent : T.rule}${'\u2500'.repeat(w)}${T.reset}`;
}

function modeBadge(mode) {
  const T = theme;
  const m = String(mode || 'agent').toLowerCase();
  if (m === 'plan') return `${T.bold}${T.accentSoft}\u25c8 Plan${T.reset}`;
  if (m === 'goal') return `${T.bold}${T.accent}\u25ce Goal${T.reset}`;
  if (m === 'boost') return `${T.bold}${T.bad}\u2726 Boost${T.reset}`;
  if (m === 'chat') return `${T.bold}${T.muted}\u25cb Chat${T.reset}`;
  if (m === 'agent') return `${T.bold}${T.accent}\u25b8\u25b8 Agent${T.reset}`;
  return `${T.bold}${T.accent}\u25b8\u25b8 ${mode}${T.reset}`;
}

export function renderStatusBar({
  mode = 'agent',
  perm = 'reads',
  model = null,
  routedLabel = '',
  effort = 'on',
  countdown = '',
  vim = false,
  vimNormal = false,
  fast = false,
  busy = false,
  cols = termWidth(),
} = {}) {
  const T = theme;
  const permText = permDisplay(perm);
  const effText = effortDisplay(effort);
  // ("hf.co/somebody/Model-Name-GGUF:Q4": the part that tells it apart, and no longer than there is room for)
  const fullName = String(routedLabel || (model ? (model.label || model.name) : 'No Model')); const ownName = fullName.length > 28 && fullName.includes('/') && !routedLabel ? fullName.split('/').pop().replace(/^(.{6,})-GGUF:.*$/i, '$1') : fullName; const modelName = ownName.length > 34 ? `${ownName.slice(0, 33)}\u2026` : ownName;
  const vimTag = vim ? ` ${T.faint}\u00b7${T.reset} ${vimNormal ? `${T.accent}[Vim: Normal]${T.reset}` : `${T.muted}[Vim: Insert]${T.reset}`}` : '';
  const fastTag = fast ? ` ${T.accentSoft}[Fast]${T.reset}` : '';

  // Try full two-sided bar first, then drop secondary hints gracefully on narrow terminals.
  const leftFull = `${modeBadge(mode)} ${T.faint}(Shift+Tab)${T.reset} ${T.faint}\u00b7${T.reset} ${T.text}${permText}${T.reset} ${T.faint}(Alt+P)${T.reset}${fastTag}${vimTag}`;
  const leftMid = `${modeBadge(mode)} ${T.faint}\u00b7${T.reset} ${T.text}${permText}${T.reset}${fastTag}${vimTag}`;
  const end = busy ? 'Esc stops it' : '/help'; // (while the AI works)
  const rightFull = `${T.muted}${modelName}${T.reset} ${T.faint}\u00b7 ${effText}${countdown ? ` \u00b7 ${countdown}` : ''} \u00b7 ${end}${T.reset}`;
  const rightMid = `${T.muted}${modelName}${T.reset} ${T.faint}\u00b7 ${end}${T.reset}`;

  const candidates = [
    [leftFull, rightFull],
    [leftMid, rightFull],
    [leftMid, rightMid],
    [modeBadge(mode), rightMid],
  ];
  for (const [l, r] of candidates) {
    const gap = cols - visLen(l) - visLen(r);
    if (gap >= 2) return `${l}${' '.repeat(gap)}${r}`;
  }
  return truncateVis(leftMid, cols);
}

export function promptString() {
  const T = theme;
  return isColorEnabled() ? `${T.bold}${T.accent}\u276f${T.reset} ` : 'comedy> ';
}

export function continuationPrompt() {
  const T = theme;
  return isColorEnabled() ? `${T.accentSoft}\u00b7\u00b7\u00b7${T.reset} ` : '... ';
}

// Framed prompt helpers for interactive TTY sessions.
// Layout:
//   row N:   topRule
//   row N+1: ❯ <user types here>
//   row N+2: bottomRule
//   row N+3: statusBar
export function openPromptFrame(state, write = (s) => process.stdout.write(s)) {
  if (!process.stdout?.isTTY || !isColorEnabled()) return false;
  const cols = termWidth();
  const top = renderRule(cols);
  const bot = renderRule(cols);
  const bar = renderStatusBar({ ...state, cols });
  write(`${top}\n\n${bot}\n${bar}\x1b[2A\r`);
  return true;
}

export function updateStatusBarInPlace(state, write = (s) => process.stdout.write(s)) {
  if (!process.stdout?.isTTY || !isColorEnabled()) return;
  const cols = termWidth();
  const bar = renderStatusBar({ ...state, cols });
  write(`\x1b7\x1b[2B\r\x1b[2K${bar}\x1b8`);
}

export function closePromptFrame(write = (s) => process.stdout.write(s)) {
  if (!process.stdout?.isTTY || !isColorEnabled()) return;
  const cols = termWidth();
  const bot = renderRule(cols);
  // After Enter on row N+1, cursor sits at column 0 of row N+2 (bottomRule).
  // Rewrite row N+2 cleanly and clear row N+3 (statusBar) below it.
  write(`\r\x1b[2K${bot}\n\x1b[0J`);
}

const SPIN_FRAMES = ['\u280b', '\u2819', '\u2839', '\u2838', '\u283c', '\u2834', '\u2826', '\u2827', '\u2807', '\u280f'];

export function createSpinner(initialLabel = 'Thinking\u2026', { tty = !!process.stdout?.isTTY && isColorEnabled(), write = (s) => process.stdout.write(s), tip = '' } = {}) {
  let label = initialLabel;
  let extra = '';
  let idx = 0;
  let timer = null;
  let active = false;
  const startedAt = Date.now();

  const draw = () => {
    if (!tty || !active) return;
    const T = theme;
    const sec = Math.floor((Date.now() - startedAt) / 1000);
    const timePart = (sec >= 2 ? ` ${T.faint}${sec}s${extra ? ` \u00b7 ${extra}` : ''}${T.reset}` : (extra ? ` ${T.faint}${extra}${T.reset}` : '')) + (tip && sec >= 5 ? ` ${T.faint}\u00b7 ${tip}${T.reset}` : '');
    const frame = SPIN_FRAMES[idx % SPIN_FRAMES.length];
    idx++;
    write(`\r\x1b[2K${T.accent}${frame}${T.reset} ${T.accentSoft}${label}${T.reset}${timePart}`);
  };

  const start = () => {
    if (!tty || timer) return;
    active = true;
    draw();
    timer = setInterval(draw, 85);
    timer.unref?.();
  };

  start();

  return {
    set(nextLabel, nextExtra = '') {
      label = nextLabel || label;
      extra = nextExtra || '';
      if (tty) {
        if (!active) start();
        else draw();
      }
    },
    stop() {
      if (timer) { clearInterval(timer); timer = null; }
      if (active && tty) write('\r\x1b[2K');
      active = false;
    },
    get active() { return active; },
  };
}

export function renderAssistantHeader() {
  const T = theme;
  if (!isColorEnabled()) return '\nComedy: ';
  return `\n${T.accent}\u25c6${T.reset} ${T.bold}${T.text}Comedy Harness${T.reset}\n`;
}

// Lightweight syntax highlighter for fenced code blocks in the terminal.
const KW_RE = /\b(const|let|var|function|async|await|return|if|else|for|while|switch|case|break|continue|try|catch|finally|throw|new|class|extends|import|export|from|default|def|elif|pass|with|as|lambda|yield|true|false|null|undefined|None|True|False)\b/g;
const STR_RE = /(`[^`]*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g;

function highlightCodeLine(line, lang) {
  const T = theme;
  if (!isColorEnabled()) return line;
  const l = String(line ?? '');
  const trimmed = l.trimStart();
  if (/^(?:\/\/|#(?!!)|--(?=\s))/.test(trimmed) && !/^#include|^#!/.test(trimmed)) {
    return `${T.faint}${l}${T.reset}`;
  }
  const tokens = [];
  const hold = (s) => { const id = `\x00H${tokens.length}\x00`; tokens.push(s); return id; };
  let out = l.replace(STR_RE, (m) => hold(`${T.ok}${m}${T.reset}`));
  if (/\b(?:js|jsx|ts|tsx|mjs|cjs|javascript|typescript|py|python|sh|bash|ps1|powershell|json|go|rs|rust|java|c|cpp|cs)\b/i.test(lang || 'js')) {
    out = out.replace(/(\s\/\/.*$)/, (m) => hold(`${T.faint}${m}${T.reset}`));
    out = out.replace(KW_RE, (m) => hold(`${T.accentSoft}${m}${T.reset}`)); // (held back too: the numbers in a colour's code are not the code's numbers)
    out = out.replace(/\b(\d+(?:\.\d+)?)\b/g, (m) => `${T.text}${m}${T.reset}`);
  }
  for (let i = 0; i < 3; i++) out = out.replace(/\x00H(\d+)\x00/g, (_, n) => tokens[Number(n)]); // (a string inside a comment is held back twice)
  return `${T.text}${out}${T.reset}`;
}

// The app draws a reply's formatting (public/markdown.js); this is the closest a terminal can do. A low or raised part
// uses the small characters Unicode has (H₂O, x²).
const pairs = (from, to) => Object.fromEntries([...from].map((c, i) => [c, [...to][i]]));
const LOW = pairs('0123456789+-−=()aehijklmnoprstuvx', '₀₁₂₃₄₅₆₇₈₉₊₋₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ');
const HIGH = pairs('0123456789+-−=()abcdefghijklmnoprstuvwxyz', '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻⁼⁽⁾ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻ');
const small = (map, mark, s) => ([...s].every((c) => map[c]) ? [...s].map((c) => map[c]).join('') : `${mark}${s}`);
const cells = (s) => [...stripAnsi(s)].reduce((n, c) => n + charWidth(c), 0); // how many columns a text takes
const NAMED = { tip: 'Tip', note: 'Note', info: 'Info', important: 'Important', warning: 'Warning', caution: 'Caution', danger: 'Danger', success: 'Success', question: 'Question', example: 'Example', quote: 'Quote', todo: 'To-Do', bug: 'Bug', failure: 'Failure', abstract: 'Summary', summary: 'Summary', details: 'Details' };

export function renderInlineMarkdown(line) {
  const T = theme;
  if (!isColorEnabled()) return String(line ?? '');
  const spans = [];
  const hold = (s) => { const id = `\x00S${spans.length}\x00`; spans.push(s); return id; };
  // A style around text that has styled parts of its own goes on after each of them.
  const wrap = (style, s) => `${style}${s.replaceAll(T.reset, `${T.reset}${style}`)}${T.reset}`;
  const link = (label, url) => (label === url ? hold(`${T.underline}${T.accentSoft}${url}${T.reset}`) : hold(`${T.underline}${T.accentSoft}${label}${T.reset} ${T.faint}(${url})${T.reset}`));
  const pill = (s) => hold(`${T.pillBg}${T.accentSoft} ${s} ${T.reset}`);
  let out = String(line ?? '');
  // Inline code first so formatting inside backticks is preserved literally.
  out = out.replace(/`(<\/?[a-z][\w-]*)`>/gi, '`$1>`').replace(/`([^`\n]+)`/g, (_, code) => pill(code)); // ("`<div`>": a slip of small models)
  out = out.replace(/\\([\\`*_{}[\]()#+\-.!|~=^<>:])/g, (_, c) => hold(c)); // \* is a star
  out = out.replace(/<!--.*?-->/g, '');
  // Links: [label](url), <a href="url">label</a> and pictures
  out = out.replace(/!\[([^\]]*)\]\((https?:\/\/[^)\s]+)[^)]*\)/g, (_, label, url) => link(label || url, url));
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)(?:\s+"[^"]*")?\)/g, (_, label, url) => link(label, url));
  out = out.replace(/<a\s[^<>]*?href=["']?(https?:\/\/[^"'\s<>]+)["']?[^<>]*>([^<]*)<\/a>/gi, (_, url, label) => link(label, url));
  out = out.replace(/<(https?:\/\/[^\s<>]+)>/g, (_, url) => link(url, url));
  // The HTML tags models use, the innermost first
  const TAG = { b: T.bold, strong: T.bold, big: T.bold, i: T.italic, em: T.italic, cite: T.italic, dfn: T.italic, var: T.italic, u: T.underline, ins: T.underline, s: T.strike + T.muted, del: T.strike + T.muted, strike: T.strike + T.muted, mark: T.pillBg + T.accentSoft, small: T.faint };
  for (let i = 0, was = ''; i < 8 && was !== out; i++) {
    was = out;
    out = out.replace(/<(b|strong|big|i|em|cite|dfn|var|u|ins|s|del|strike|mark|small|sub|sup|kbd|code|samp|tt|q)(?:\s[^<>]*)?>([^<]*)<\/\1>/gi, (_, tag, s) => {
      const k = tag.toLowerCase();
      return k === 'sub' ? small(LOW, '_', s) : k === 'sup' ? small(HIGH, '^', s) : k === 'q' ? `“${s}”` : TAG[k] ? wrap(TAG[k], s) : pill(s);
    });
  }
  out = out.replace(/<br\s*\/?>/gi, '\n').replace(/<\/?(?:span|font|abbr|center|details|summary|ruby|rt|rp|wbr|p)(?:\s[^<>]*)?>/gi, '').replace(/<div\s[^<>]*>/gi, '');
  // ***both***, **bold** or __bold__
  out = out.replace(/\*\*\*([^*\n]+)\*\*\*/g, (_, b) => wrap(T.bold + T.italic + T.text, b));
  out = out.replace(/\*\*((?:[^*\n]|\*(?!\*))+)\*\*/g, (_, b) => wrap(`${T.bold}${T.text}`, italic(b)));
  out = out.replace(/(^|[^\w])__([^_\n]+)__(?!\w)/g, (_, pre, b) => `${pre}${wrap(`${T.bold}${T.text}`, b)}`);
  // Strikethrough ~~text~~, ==marked==, ++underlined++
  out = out.replace(/~~([^~\n]+)~~/g, (_, s) => wrap(`${T.strike}${T.muted}`, s));
  out = out.replace(/==(?!\s)([^=\n]+?)(?<!\s)==/g, (_, s) => wrap(T.pillBg + T.accentSoft, s));
  out = out.replace(/(^|[^\w+])\+\+(?=[^\s+])([^+\n]*[^\s+])\+\+(?![\w+])/g, (_, pre, s) => `${pre}${wrap(T.underline, s)}`);
  // H~2~O, x^2^, a footnote's number, :emoji: names, ||spoilers|| (a terminal has nothing to click, so they are shown)
  out = out.replace(/([A-Za-z)\]])~([\d+\-−]{1,6}|[A-Za-z\d]{1,4})~(?!~)/g, (_, pre, s) => pre + small(LOW, '_', s));
  out = out.replace(/([\p{L}\p{N})\]])\^([+\-−]?[\p{L}\p{N}]{1,8}[+\-−]?)\^(?![\p{L}\p{N}^])/gu, (_, pre, s) => pre + small(HIGH, '^', s));
  out = out.replace(/\[\^(\d{1,3})\]/g, (_, n) => `${T.faint}[${n}]${T.reset}`);
  out = out.replace(/(?<![\w:]):([a-z0-9_+-]{1,40}):(?!\w)/g, (all, n) => (Object.hasOwn(EMOJI, n) ? EMOJI[n] : all));
  out = out.replace(/(?<![\w|])\|\|(?=[^\s|])([^|\n]*\p{L}{3}[^|\n]*[^\s|]|\p{L}{3})\|\|(?!\|)/gu, (_, s) => wrap(T.muted, s)).replace(/>!(?=\S)([^\n]*?\S)!</g, (_, s) => wrap(T.muted, s));
  out = italic(out);
  return out.replace(/\x00S(\d+)\x00/g, (_, n) => spans[Number(n)]).replace(/\x00S(\d+)\x00/g, (_, n) => spans[Number(n)]);
  // Italic *text* or _text_ (avoid matching bullet markers or mid-identifier underscores)
  function italic(s) {
    return s.replace(/(^|[^*\w])\*([^*\n]+)\*(?=[^*\w]|$)/g, (_, pre, it) => `${pre}${wrap(`${T.italic}${T.text}`, it)}`)
      .replace(/(^|[^\p{L}\p{N}_\x00])_(?=[^\s_])([^_\n]*[^\s_])_(?![\p{L}\p{N}_])/gu, (_, pre, it) => `${pre}${wrap(`${T.italic}${T.text}`, it)}`);
  }
}

// A table, once all of it is there: columns lined up, or (when it is wider than the window) one row after the other.
const isRow = (line) => /^\s*\|.*\S/.test(line);
const rowCells = (line) => line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, ' '));
function tableLines(rows, cols) {
  const T = theme;
  const marks = rows[1] ? rowCells(rows[1]) : [];
  if (!marks.length || !marks.every((c) => /^:?-+:?$/.test(c))) return rows.map(renderInlineMarkdown);
  const head = rowCells(rows[0]).map((c) => renderInlineMarkdown(c)); const n = head.length;
  const body = rows.slice(2).map((r) => { const c = rowCells(r).map((x) => renderInlineMarkdown(x)); return Array.from({ length: n }, (_, i) => c[i] ?? ''); });
  const w = head.map((h, i) => Math.max(3, cells(h), ...body.map((r) => cells(r[i]))));
  if (w.reduce((x, y) => x + y, 0) + 2 * (n - 1) > cols - 1) {
    return body.flatMap((r, i) => [...(i ? [''] : []), ...r.map((c, j) => `${j ? '  ' : `${T.accent}\u2022${T.reset} `}${stripAnsi(head[j]) ? `${T.bold}${T.text}${stripAnsi(head[j])}:${T.reset} ` : ''}${c}`)]);
  }
  const put = (c, i) => { const gap = w[i] - cells(c); const right = /-:$/.test(marks[i] || ''); const left = right ? (/^:/.test(marks[i]) ? Math.floor(gap / 2) : gap) : 0; return ' '.repeat(left) + c + ' '.repeat(gap - left); };
  return [head.map((h, i) => `${T.bold}${T.text}${put(h, i)}${T.reset}`).join('  ').trimEnd(), `${T.rule}${w.map((x) => '\u2500'.repeat(x)).join('  ')}${T.reset}`, ...body.map((r) => r.map(put).join('  ').trimEnd())];
}

// One line of a reply: the lines to print for it (none while a table is still being written).
// A callout's first line: its short title, and the text when the whole tip stands on that line (as titleAndText in public/markdown.js).
function titleAndText(line) {
  const lead = /^\*\*([^*\n]{1,60})\*\*[ \t]*[:：]?[ \t]*(\S.*)$/.exec(line);
  if (lead && (/[:：.!?。！？]$/.test(lead[1].trim()) || /^\*\*[^*\n]+\*\*[ \t]*[:：]/.test(line) || line.length > 60)) return [lead[1].trim().replace(/[:：.]$/, ''), lead[2]];
  return line.length > 60 ? ['', line] : [line, ''];
}

// A line of an answer that is longer than the window goes on below at a space, under its own text. The terminal itself breaks in the middle
// of a word. (Only on a screen: what is sent to a file or another program stays as it is.)
const SEQ = /(\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\))/;
export function wrapLine(s, cols) {
  if (cells(s) <= cols || cols < 20) return [s]; const lead = /^(?:\u2502 |\s*(?:[\u2022\u25e6\u25aa\u25b8*-]|\d{1,3}[.)]|\[[ x]\])?\s+)/.exec(stripAnsi(s))?.[0] || ''; const hang = cells(lead) <= 14 ? lead.replace(/[^\u2502]/g, ' ') : ''; const rows = []; let cur = ''; let w = 0; let at = -1;
  for (const part of String(s).split(SEQ)) { if (!part) continue; if (part[0] === '\x1b') { cur += part; continue; } for (const c of part) { const n = charWidth(c); if (w + n > cols && c !== ' ') { if (at > 0) { const rest = cur.slice(at + 1); rows.push(cur.slice(0, at)); cur = hang + rest; } else { rows.push(cur); cur = hang; } w = cells(cur); at = -1; } if (c === ' ' && w > cells(hang)) at = cur.length; cur += c; w += n; } }
  rows.push(cur); return rows;
}
function mdLines(line, state, cols = termWidth()) {
  if (!isColorEnabled()) return [line];
  if (!state.inCode && !/^\s*(?:`{3,}|~{3,})/.test(line)) line = hideLine(line); // (a kaomoji is no formatting: public/faces.js)
  if (!state.inCode && isRow(line)) { (state.table ||= []).push(line); return []; }
  const whole = state.inCode || /^\s*(?:`{3,}|~{3,})/.test(line) || !(state.wrap ?? process.stdout.isTTY); const made = renderMdLine(line, state, cols).map((l) => showFaces(l));
  return [...endTable(state, cols), ...(whole ? made : made.flatMap((l) => wrapLine(l, cols - 1)))];
}
function endTable(state, cols) { const rows = state.table; state.table = null; return rows ? tableLines(rows, cols).map((l) => showFaces(l)) : []; }

function renderMdLine(line, state, cols) {
  const T = theme; const prev = state.prev || ''; state.prev = line;
  const fence = /^(\s*)(`{3,}|~{3,})(.*)$/.exec(line);
  if (fence && (!state.inCode || (fence[2].startsWith(state.fence || fence[2]) && !fence[3].trim()))) {
    const boxW = Math.min(cols - 2, 58);
    if (!state.inCode) {
      state.inCode = true;
      state.fence = fence[2];
      state.lang = fence[3].trim();
      const label = state.lang ? ` ${state.lang} ` : '';
      const fill = Math.max(4, boxW - 2 - label.length);
      return [`${T.rule}\u256d\u2500${T.reset}${label ? `${T.accentSoft}${T.bold}${label}${T.reset}` : ''}${T.rule}${'\u2500'.repeat(fill)}${T.reset}`];
    }
    state.inCode = false;
    state.lang = '';
    return [`${T.rule}\u2570${'\u2500'.repeat(Math.max(5, boxW - 1))}${T.reset}`];
  }
  if (state.inCode) {
    return [`${T.rule}\u2502${T.reset} ${highlightCodeLine(line, state.lang)}`];
  }
  if (/^\s*(?:---+|===+|\*\*\*+)\s*$/.test(line)) {
    return [`${T.rule}${'\u2500'.repeat(Math.min(cols - 2, 56))}${T.reset}`];
  }
  // Lines that only open or close something in HTML, or hold a comment, have nothing to show.
  if (/^\s*(?:<!--.*-->|<\/?(?:details|div|center|p|span|font)(?:\s[^<>]*)?>|:::+)\s*$/i.test(line)) return [];
  const boxed = /^\s*(?:>\s*\[!([\w-]+)\][+-]?|:::+[ \t]*([a-z][\w-]*))[ \t]*(.*)$/i.exec(line);
  if (boxed) { // a callout: "> [!tip] Title" or ":::tip Title"
    const kind = (boxed[1] || boxed[2]).toLowerCase(); const [head, text] = titleAndText(boxed[3].replace(/^\[(.*)\]$/, '$1').trim()); const title = head || NAMED[kind] || kind; state.box = !!boxed[1];
    return [`${T.accent}\u2502 ${T.bold}${renderInlineMarkdown(title).replaceAll(T.reset, `${T.reset}${T.accent}${T.bold}`)}${T.reset}`, ...(text ? mdLines(`> ${text}`, state, cols) : [])];
  }
  const h = /^(#{1,6})\s+(.+)$/.exec(line);
  if (h) {
    const lvl = h[1].length;
    const body = renderInlineMarkdown(h[2]);
    if (lvl === 1) return [`${T.bold}${T.accent}${body}${T.reset}`];
    if (lvl === 2) return [`${T.bold}${T.accentSoft}${body}${T.reset}`];
    return [`${T.bold}${T.text}${body}${T.reset}`];
  }
  const sum = /^\s*<summary>(.*?)<\/summary>\s*$/i.exec(line);
  if (sum) return [`${T.accent}\u25be${T.reset} ${T.bold}${T.text}${renderInlineMarkdown(sum[1])}${T.reset}`];
  const fine = /^-#\s+(.+)$/.exec(line); // a small line
  if (fine) return [`${T.faint}${stripAnsi(renderInlineMarkdown(fine[1]))}${T.reset}`];
  const note = /^\[\^([^\]\s]+)\]:\s*(.*)$/.exec(line); // a footnote
  if (note) return [`${T.faint}[${note[1]}]${T.reset} ${T.muted}${renderInlineMarkdown(note[2])}${T.reset}`];
  const means = /^:[ \t]+(\S.*)$/.exec(line); // "Term" and under it ": what it means"
  if (means && prev.trim()) return [`    ${renderInlineMarkdown(means[1])}`];
  const bq = /^(\s*)>\s?(.*)$/.exec(line);
  if (bq && state.box) bq[2] = bq[2].replace(/^>\s?(?!\s*\[!)/, ''); else state.box = false; // (a box's text quoted once more is still its text)
  if (bq) {
    return [`${bq[1]}${T.accent}\u2502${T.reset} ${T.italic}${T.muted}${renderInlineMarkdown(bq[2])}${T.reset}`];
  }
  const ul = /^(\s*)[-*+]\s+(.+)$/.exec(line);
  if (ul) {
    const task = /^\[([ xX])\]\s+(.*)$/.exec(ul[2]);
    if (task) return [`${ul[1]}${task[1] === ' ' ? T.muted : T.accent}${task[1] === ' ' ? '\u2610' : '\u2611'}${T.reset} ${renderInlineMarkdown(task[2])}`];
    return [`${ul[1]}${T.accent}\u2022${T.reset} ${renderInlineMarkdown(ul[2])}`];
  }
  const ol = /^(\s*)(\d+[.)])\s+(.+)$/.exec(line);
  if (ol) {
    return [`${ol[1]}${T.accentSoft}${ol[2]}${T.reset} ${renderInlineMarkdown(ol[3])}`];
  }
  return [renderInlineMarkdown(line)];
}

export function renderMarkdown(text, { cols = termWidth() } = {}) {
  const src = plainPictures(withoutUi(String(text ?? '')));
  if (!isColorEnabled()) return src;
  const state = { inCode: false, lang: '' };
  const lines = [...src.split('\n').flatMap((l) => mdLines(l, state, cols)), ...endTable(state, cols)];
  if (state.inCode) lines.push(`${theme.rule}\u2570${'\u2500'.repeat(Math.max(5, Math.min(cols - 2, 58) - 1))}${theme.reset}`);
  return lines.join('\n');
}

// onPending(lines): the paragraph that is still being written, for a place that can show it meanwhile (the message box, above its line).
export function createMarkdownStream(write = (s) => process.stdout.write(s), { color = isColorEnabled(), cols = termWidth(), wrap, onPending = null } = {}) {
  let pending = '';
  const state = { inCode: false, lang: '', ...(wrap === undefined ? {} : { wrap }) };
  const peek = () => { if (!onPending) return; onPending(color && !ui && pending.trim() && !/^\s*[`~]/.test(pending) && !(/^\s*\|/.test(pending) || state.table) ? mdLines(pending, { ...state, table: null }, cols) : []); };
  // A ```ui block is kept back until it is whole, then printed as plain Markdown.
  let ui = null;
  const print = (line) => {
    if (ui) { ui.push(line); if (/^[ \t]*(?:`{3,}|~{3,})[ \t]*$/.test(line)) endUi(); return; }
    const fence = !state.inCode && /^[ \t]*(?:`{3,}|~{3,})[ \t]*([^`]+)$/.exec(line);
    if (fence && isUiFence(fence[1])) { ui = [line]; return; }
    if (!color) { write(`${line}\n`); return; } // plain text: no Markdown styling, but ui blocks are still read like renderMarkdown reads them
    for (const l of mdLines(line, state, cols)) write(`${l}\n`);
  };
  const endUi = () => {
    const block = ui.join('\n'); ui = null;
    if (!color) { write(`${withoutUi(block).trimEnd()}\n`); return; }
    for (const l of withoutUi(block).trimEnd().split('\n')) for (const x of mdLines(l, state, cols)) write(`${x}\n`);
  };
  return {
    push(chunk) {
      const s = String(chunk ?? '');
      if (!s) return;
      pending += s;
      let idx;
      while ((idx = pending.indexOf('\n')) >= 0) {
        const line = pending.slice(0, idx).replace(/\r$/, '');
        pending = pending.slice(idx + 1);
        onPending?.([]); print(line);
      }
      peek();
    },
    flush() {
      onPending?.([]);
      if (ui) { ui.push(pending.replace(/\r$/, '')); pending = ''; endUi(); }
      if (!color) { if (pending) { write(pending); pending = ''; } return; }
      const last = pending ? mdLines(pending.replace(/\r$/, ''), state, cols) : null; const table = endTable(state, cols);
      if (last || table.length) write([...(last || []), ...table].join('\n') + (last ? '' : '\n'));
      pending = '';
      if (state.inCode) {
        write(`\n${theme.rule}\u2570${'\u2500'.repeat(Math.max(5, Math.min(cols - 2, 58) - 1))}${theme.reset}`);
        state.inCode = false;
      }
    },
  };
}

export function summarizeToolArgs(name, args = {}) {
  const a = args && typeof args === 'object' ? args : {};
  const clip = (v, n = 90) => {
    const s = String(v ?? '').replace(/\s+/g, ' ').trim();
    return s.length > n ? `${s.slice(0, n - 1)}\u2026` : s;
  };
  if (name === 'read_file' && a.path) {
    const rng = a.offset || a.limit ? ` (${a.offset || 1}${a.limit ? `:+${a.limit}` : ''})` : '';
    return `${clip(a.path, 76)}${rng}`;
  }
  if (['write_file', 'edit_file', 'multi_edit', 'notebook_edit'].includes(name) && a.path) return clip(a.path, 86);
  if (name === 'list_dir') return clip(a.path || '.', 80) + (a.depth ? ` (depth ${a.depth})` : '');
  if (name === 'find_files') return `${clip(a.pattern || '', 48)}${a.path ? ` in ${clip(a.path, 36)}` : ''}`;
  if (name === 'search_files') return `/${clip(a.pattern || '', 48)}/${a.path ? ` in ${clip(a.path, 36)}` : ''}`;
  if (name === 'run_command' && a.command) return `${a.cwd ? `(in ${clip(a.cwd, 30)}) ` : ''}${clip(a.command, a.cwd ? 62 : 96)}`; // (the folder it runs in, when that isn't the working folder)
  if (name === 'move_file' || name === 'copy_file') return `${clip(a.path, 42)} \u2192 ${clip(a.to, 42)}`;
  if (['delete_file', 'edit_document', 'read_database'].includes(name) && a.path) return clip(a.path, 86);
  if (name === 'rename_symbol') return `${clip(a.symbol || `line ${a.line}`, 34)} \u2192 ${clip(a.new_name, 34)}${a.path ? ` in ${clip(a.path, 24)}` : ''}`;
  if (name === 'edit_media' || name === 'edit_image') return [a.action, clip(a.source, 60)].filter(Boolean).join(' ');
  if (name === 'http_request' && a.url) return clip(`${String(a.method || (a.json || a.form || a.body ? 'POST' : 'GET')).toUpperCase()} ${a.url}`, 90);
  if (name === 'ask_secret') return clip(a.name, 60);
  if (name === 'manage_automations') return [a.action, clip(a.id || '', 50)].filter(Boolean).join(' ');
  if (name === 'manage_chats') return [a.action, clip([a.chats, a.chat, a.query].flat().filter(Boolean).join(', '), 50), a.title && `\u2192 ${clip(a.title, 50)}`].filter(Boolean).join(' ');
  if (name === 'change_setting') return [clip(a.setting || a.action || 'list', 50), a.value !== undefined && `\u2192 ${clip(a.value, 40)}`].filter(Boolean).join(' ');
  if (name === 'remind_me') return [a.action, clip(a.text || a.id || '', 50), clip(a.when || '', 30)].filter(Boolean).join(' \u00b7 ');
  if (name === 'zip_files') return [a.action, clip(a.path, 50)].filter(Boolean).join(' ');
  if (name === 'download_file') return clip(a.url, 80);
  if (name === 'note_edit') return [a.action, clip(a.note || '', 50), (a.to || a.folder) && `\u2192 ${clip(a.to || a.folder, 40)}`].filter(Boolean).join(' ');
  if (name === 'project_memory') return [a.action, a.name && clip(a.name, 40), a.description && `(${clip(a.description, 60)})`].filter(Boolean).join(' ');
  if (name === 'web_search' && searchList(a).length) return searchList(a).map((q) => `"${clip(q, 80)}"`).join(', ');
  if (name === 'find_images' && a.query) return `"${clip(a.query, 80)}"`;
  if (name === 'web_fetch' && a.url) return clip(a.url, 90);
  if (name === 'web_interact') return [a.action, a.url || a.target].filter(Boolean).map((x) => clip(x, 60)).join(' ');
  if (name === 'user_browser') return [a.action, a.url || a.selector || a.target_text || (a.tab != null ? `tab ${a.tab}` : '')].filter(Boolean).map((x) => clip(x, 60)).join(' ');
  if (name === 'read_chat_notes') return clip(a.chat || a.query || 'notes of earlier chats', 80);
  if (name === 'enter_worktree') return clip(a.label || 'chat', 60);
  if (name === 'exit_worktree') return a.discard ? 'discard the changes' : clip(a.message || 'keep the changes on a branch', 70);
  if ((name === 'find_guide' || name === 'find_tool') && (a.query || a.name)) return clip(a.query || a.name, 80);
  if (name === 'manage_task') return [a.action, a.task_id || clip(a.command || '', 60)].filter(Boolean).join(' ');
  if (name === 'read_tasks') return a.task_id ? clip(a.task_id, 60) : a.find ? `"${clip(a.find, 60)}"` : 'what ran before';
  if (name === 'enter_plan_mode') return clip(a.reason || '', 80);
  if (name === 'exit_plan_mode') return clip(a.title || 'plan ready', 80);
  if (name === 'list_agents' || name === 'stop_agent') return clip(a.agent || '', 60);
  if (name === 'count_and_sort') return [a.action, a.of && clip(a.of, 40), a.from != null && a.to != null && `${a.from} to ${a.to}`].filter(Boolean).join(' ');
  if (name === 'make_password') return [a.kind, a.length].filter(Boolean).join(' ');
  if (name === 'make_qr') return clip(a.text || (a.wifi?.name ? `Wi-Fi ${a.wifi.name}` : ''), 80);
  if (name === 'check_packages') return clip([a.package || a.path, a.only && a.only !== 'all' && `only ${a.only}`].filter(Boolean).join(' '), 80);
  if (name === 'calculate_with_code') return clip(a.code, 90);
  if (name === 'delegate_task') return clip(`${a.background ? '[background] ' : ''}${a.agent ? `${a.agent}: ${a.task || ''}` : (a.task || '')}`, 86);
  const s = JSON.stringify(a);
  return s === '{}' ? '' : clip(s, 100);
}

export function formatToolCall(name, args = {}) {
  const T = theme;
  const summary = summarizeToolArgs(name, args);
  return `  ${T.accent}\u25cf${T.reset} ${T.bold}${T.text}${name}${T.reset}${summary ? ` ${T.muted}${summary}${T.reset}` : ''}`;
}

export function formatToolResult(content, ok = true, meta = null) {
  const T = theme;
  const first = String(content ?? '').split(/\r?\n/).find((x) => x.trim()) || String(content ?? '').split(/\r?\n/)[0] || '';
  const clipped = first.length > 110 ? `${first.slice(0, 109)}\u2026` : first;
  let diffStat = '';
  if (Array.isArray(meta?.fileChanges) && meta.fileChanges.length) {
    const adds = meta.fileChanges.reduce((n, f) => n + (Number(f.added) || 0), 0);
    const dels = meta.fileChanges.reduce((n, f) => n + (Number(f.removed) || 0), 0);
    if (adds || dels) diffStat = ` ${T.ok}+${adds}${T.reset} ${T.bad}-${dels}${T.reset}`;
  }
  if (!ok) {
    return `  ${T.rule}\u2570\u2500${T.reset} ${T.bad}\u2715 ${clipped}${T.reset}`;
  }
  return `  ${T.rule}\u2570\u2500${T.reset} ${T.muted}${clipped}${T.reset}${diffStat}`;
}

// Formats an approval box above the prompt while preserving the exact "[reason] Allow tool? (y/N): "
// string contract that automated CLI drivers match on (or "(y/a/N): " when allowAlways is enabled and not a download).
// body: what it does in full, line by line (a tool that an AI made or wants to make: all of it has to be seen before a yes).
export function formatApprovalBox({ reason = 'NEEDS YOUR OK', tool = '', args = {}, note = '', allowAlways = false, alwaysLabel = '', body = '' } = {}, cols = termWidth()) {
  const T = theme;
  const isDl = /DOWNLOAD/i.test(reason);
  const canAlways = !!allowAlways && !isDl;
  const borderColor = isDl ? T.bad : T.accent;
  const w = Math.max(36, Math.min(cols - 2, 76));
  const detail = body ? '' : summarizeToolArgs(tool, args);
  const lines = []; const shown = body ? stripAnsi(String(body)).replace(/\t/g, '  ').split('\n').flatMap((l) => { const out = []; let cur = ''; let n = 0; for (const c of l) { const k = charWidth(c); if (n + k > w - 6) { out.push(cur); cur = ''; n = 0; } cur += c; n += k; } out.push(cur); return out; }) : [];
  if (isColorEnabled()) {
    const title = ` ${reason} `;
    const fill = Math.max(2, w - 3 - title.length);
    lines.push(`  ${borderColor}\u256d\u2500${T.bold}${title}${T.reset}${borderColor}${'\u2500'.repeat(fill)}\u256e${T.reset}`);
    lines.push(`  ${borderColor}\u2502${T.reset} ${T.bold}${T.text}${tool}${T.reset}${detail ? ` ${T.muted}${truncateVis(detail, w - tool.length - 6)}${T.reset}` : ''}`);
    for (const l of shown) lines.push(`  ${borderColor}\u2502${T.reset}   ${T.text}${l}${T.reset}`);
    if (note) lines.push(`  ${borderColor}\u2502${T.reset} ${T.faint}${truncateVis(note, w - 4)}${T.reset}`);
    if (canAlways && alwaysLabel) lines.push(`  ${borderColor}\u2502${T.reset} ${T.faint}${truncateVis(alwaysLabel, w - 4)}${T.reset}`);
    lines.push(`  ${borderColor}\u2570${'\u2500'.repeat(w - 2)}\u256f${T.reset}`);
  } else {
    for (const l of shown) lines.push(`    ${l}`);
    if (note) lines.push(`  (${note})`);
    if (canAlways && alwaysLabel) lines.push(`  (${alwaysLabel})`);
  }
  const ask = `  ${isDl ? T.bad : T.warn}[${reason}] Allow ${tool}? ${canAlways ? '(y/a/N)' : '(y/N)'}: ${T.reset}`;
  return { banner: lines.join('\n'), ask };
}

export function formatTodoList(todos = []) {
  const T = theme;
  const mark = {
    completed: `${T.ok}\u2713${T.reset}`,
    in_progress: `${T.accent}\u25b8${T.reset}`,
    pending: `${T.faint}\u25cb${T.reset}`,
    skipped: `${T.faint}\u2013${T.reset}`,
  };
  const style = (t) => (t.status === 'completed' ? T.faint : t.status === 'skipped' ? T.faint : t.status === 'in_progress' ? `${T.bold}${T.text}` : T.muted);
  return todos.map((t) => `    ${mark[t.status] || mark.pending} ${style(t)}${t.content}${t.status === 'skipped' && t.reason ? ` ${T.muted}(${t.reason})${T.reset}` : ''}${T.reset}`).join('\n');
}

export function renderContextBar(used, limit, width = 28) {
  const T = theme;
  const safeLimit = Math.max(1, Number(limit) || 1);
  const ratio = Math.max(0, Math.min(1, (Number(used) || 0) / safeLimit));
  const filled = Math.round(ratio * width);
  const empty = Math.max(0, width - filled);
  const pct = Math.round(ratio * 100);
  const fillCol = ratio >= 0.8 ? T.bad : T.accent;
  const k = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
  return `${fillCol}${'\u2588'.repeat(filled)}${T.rule}${'\u2591'.repeat(empty)}${T.reset} ${T.bold}${T.text}${pct}%${T.reset} ${T.muted}(${k(used)} / ${k(limit)} tokens)${T.reset}`;
}

// All seven permission presets for /perm and Alt+P cycling (internal name 'all' displays as 'turbo').
export const PERM_CYCLE = ['ask', 'reads', 'workspace', 'sandbox', 'auto', 'dontask', 'all'];
export const PERM_NAMES = ['ask', 'reads', 'workspace', 'sandbox', 'auto', 'dontask', 'turbo'];
export const permLabel = (p) => (p === 'all' ? 'turbo' : p);
export function parsePerm(raw) {
  const v = String(raw || '').trim().toLowerCase();
  if (!v) return null;
  if (v === 'turbo' || v === 'all') return 'all';
  if (['dont-ask', 'dontask', 'dont_ask'].includes(v)) return 'dontask';
  return ['ask', 'reads', 'workspace', 'sandbox', 'auto'].includes(v) ? v : null;
}

// Tab completion candidates for "/": every name (including aliases) from public/commands.js, plus saved prompts,
// plugin commands and extension commands. Commands with need/next get a trailing space.
export function slashCompletions({ savedPrompts = [], pluginCommands = [], extensionCommands = [], mcpPrompts = [], place = 'terminal' } = {}) {
  const out = [];
  const seen = new Set();
  const add = (name, space = false) => {
    const clean = String(name || '').trim();
    if (!clean) return;
    const withSlash = clean.startsWith('/') ? clean : `/${clean}`;
    const key = withSlash.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(space ? `${withSlash} ` : withSlash);
  };
  for (const c of commandsFor(place)) {
    const space = Boolean(c.need || describe(c, place).next);
    for (const n of namesOf(c)) add(n, space);
  }
  for (const k of savedPrompts || []) add(k?.name, false);
  for (const k of pluginCommands || []) add(k?.name, false);
  for (const k of extensionCommands || []) add(k?.name, false);
  for (const k of mcpPrompts || []) add(k?.c, true); // an MCP server's prompt: /mcp__<server>__<prompt> (public/mcpprompts.js)
  return out;
}

function wrapWords(text, width) {
  const w = Math.max(16, width);
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines = [];
  let cur = '';
  for (const word of words) {
    if (!cur) { cur = word; continue; }
    if (cur.length + 1 + word.length <= w) cur += ` ${word}`;
    else { lines.push(cur); cur = word; }
  }
  if (cur) lines.push(cur);
  return lines;
}

// Grouped slash command list from public/commands.js, wrapped cleanly for 80 columns (or plain Markdown for IDEs).
export function renderSlashHelp({
  place = 'terminal',
  savedPrompts = [],
  pluginCommands = [],
  extensionCommands = [],
  mcpPrompts = [],
  cols = termWidth(),
  markdown = false,
} = {}) {
  const groups = groupCommands(commandsFor(place));
  const extras = [
    ['Saved Prompts', (savedPrompts || []).filter((k) => k?.name).map((k) => ({ c: `/${String(k.name).replace(/^\//, '')}`, d: k.description || 'Saved prompt' }))],
    ['Plugin Commands', (pluginCommands || []).filter((k) => k?.name).map((k) => ({ c: `/${String(k.name).replace(/^\//, '')}`, d: k.description || (k.plugin ? `From plugin ${k.plugin}` : 'Plugin command') }))],
    ['Extension Commands', (extensionCommands || []).filter((k) => k?.name).map((k) => ({ c: `/${String(k.name).replace(/^\//, '')}`, d: k.description || (k.extension ? `From extension ${k.extension}` : 'Extension command') }))],
    ['MCP Prompts', (mcpPrompts || []).filter((k) => k?.c).map((k) => ({ c: k.c, d: k.d || `From MCP server ${k.server}` }))],
  ].filter(([, items]) => items.length);

  if (markdown) {
    const out = ['**Commands**'];
    for (const g of groups) {
      out.push('', `### ${g.title}`);
      for (const x of g.items) {
        const also = x.also?.length ? ` (${x.also.map((a) => `\`${a}\``).join(', ')})` : '';
        out.push(`- \`${x.c}\`${also}: ${describe(x, place).text}`);
      }
    }
    for (const [title, items] of extras) {
      out.push('', `### ${title}`);
      for (const x of items) out.push(`- \`${x.c}\`: ${x.d}`);
    }
    return out.join('\n');
  }

  const T = theme;
  const cmd = (c) => `${T.accentSoft}${c}${T.reset}`;
  const width = Math.max(40, cols || 80);
  const col = Math.min(26, Math.max(16, Math.floor(width * 0.34)));
  const descW = Math.max(20, width - 4 - col);
  const indent = ' '.repeat(4 + col);
  const lines = [];
  const pushEntry = (c, alsoList, desc) => {
    const also = alsoList?.length ? ` (${alsoList.join(', ')})` : '';
    const labelPlain = `${c}${also}`;
    const labelStyled = `${cmd(c)}${also ? `${T.faint}${also}${T.reset}` : ''}`;
    const wrapped = wrapWords(desc || '', descW);
    if (labelPlain.length <= col - 2) {
      lines.push(`    ${labelStyled}${' '.repeat(col - labelPlain.length)}${T.muted}${wrapped[0]}${T.reset}`);
      for (let i = 1; i < wrapped.length; i++) lines.push(`${indent}${T.muted}${wrapped[i]}${T.reset}`);
    } else {
      lines.push(`    ${labelStyled}`);
      for (const w of wrapped) lines.push(`${indent}${T.muted}${w}${T.reset}`);
    }
  };

  for (const g of groups) {
    if (lines.length) lines.push('');
    lines.push(`  ${T.bold}${T.text}${g.title}${T.reset}`);
    for (const x of g.items) pushEntry(x.c, x.also, describe(x, place).text);
  }
  for (const [title, items] of extras) {
    if (lines.length) lines.push('');
    lines.push(`  ${T.bold}${T.text}${title}${T.reset}`);
    for (const x of items) pushEntry(x.c, null, x.d);
  }
  return lines.join('\n');
}

export function renderHelp(version = '1.0.0', opts = {}) {
  const T = theme;
  const cmd = (c) => `${T.accentSoft}${c}${T.reset}`;
  const sec = (s) => `${T.bold}${T.accent}${s}${T.reset}`;
  const slashSection = renderSlashHelp({
    place: 'terminal',
    savedPrompts: opts?.savedPrompts,
    pluginCommands: opts?.pluginCommands,
    extensionCommands: opts?.extensionCommands,
    mcpPrompts: opts?.mcpPrompts,
    cols: opts?.cols ?? termWidth(),
  });
  return `
${T.bold}${T.accent}\u25c6 Comedy Harness CLI${T.reset} ${T.muted}v${version}${T.reset}
${T.muted}Zero-dependency local AI agent harness (Interactive Browser + Reverse Engineer Anything built in)${T.reset}

${sec('Usage')}
  comedy [command] [options]
  node cli.js [command] [options]

${sec('Commands')}
  ${cmd('chat')}                Start interactive AI terminal session (default)
  ${cmd('run "<prompt>"')}      Run one prompt non-interactively with tools
  ${cmd('serve [--port N]')}    Start the web UI server (default port 7777)
  ${cmd('projects [sub]')}      Projects: list, add, show, set, rename or remove <name>
  ${cmd('prompts [sub]')}       Your own “/” prompts: list, show, add, change, delete
  ${cmd('settings [name]')}     See or change what the Settings window sets
  ${cmd('keys [sub]')}          Saved API keys: list [--all], add or remove <provider>
  ${cmd('providers [sub]')}     Cloud providers: list, add or remove <provider>
  ${cmd('skills [sub]')}        List SKILL.md & slash skills; on or off <name>, doctor
  ${cmd('tools [sub]')}         The tools AIs made: show, on, off, undo or delete <name>
  ${cmd('benchmark <…>')}       How fast is it? "node a.js" "node b.js", --against "last commit", --model, --open
  ${cmd('doctor')}              Setup check: tools, Git, GitHub and environments
  ${cmd('env [sub]')}           List saved environments, discover hosts, or test one
  ${cmd('env add <name> <…>')}  Save a folder, ssh:// or wsl:// place (default, remove)
  ${cmd('models')}              List the models this PC can use now (--json)
  ${cmd('models pull <name>')}  Ollama models: pull, delete or unload one
  ${cmd('models servers')}      Other model servers: list, add, remove; start, stop <name>
  ${cmd('providers check')}     Check cloud providers with a key (real requests)
  ${cmd('fetch <url>')}         Fetch a URL as Markdown + numbered interactive links
  ${cmd('pr [list|N|status]')}  GitHub pull requests: list, one number or status
  ${cmd('ci-init [--dry-run]')} Write a GitHub Actions workflow for /comedy mentions
  ${cmd('rea <file>')}          Open a file or app with REA (Reverse Engineer Anything)
  ${cmd('mcp [connect <name>]')} List or connect MCP servers; ${cmd('mcp serve')} exposes tools on stdio
  ${cmd('mcp add <name> <…>')}  Add one by address or command line; also remove, on, off
  ${cmd('sessions [sub]')}      List, search, pin, archive, delete or restore chats
  ${cmd('memory [sub]')}        What is kept between chats: list, add, edit, delete, on, off, history…
  ${cmd('schedule [sub]')}      Automations: list, add, show, change, on, off, run, delete
  ${cmd('rewind [chat]')}       Undo file changes the AI made in a chat
  ${cmd('lsp [install]')}       Show or install TypeScript/Python language servers
  ${cmd('rtk [on|off]')}        Show or turn RTK command output compression on/off
  ${cmd('codegraph [sub]')}     This folder’s CodeGraph code index: index (build or update), rebuild
  ${cmd('test [spec]')}         Run end-to-end specs in .comedy/tests (--base url, --headed)
  ${cmd('sandbox [sub]')}       OS sandbox status, install, uninstall, or test
  ${cmd('browser [sub]')}       Bridge to your own browser: status, setup [name], remove
  ${cmd('trust [sub]')}         Folder trust: list, allow, session, restrict or revoke
  ${cmd('export-all [file]')}   Everything in one ZIP: --only chats,…, --keys, --vault
  ${cmd('import-all <file>')}   Bring such a file in; what is here stays
  ${cmd('storage [clean]')}     How much room everything takes; tidy up old copies
  ${cmd('crash-log')}           What happened when Comedy Harness stopped by itself
  ${cmd('support-bundle')}      Save a support zip (versions, sanitized settings, logs)
  ${cmd('plugin \u2026')}            list | install <src> | remove|enable|disable <name> | market | eval
  ${cmd('update')}              Update every plugin and restart every MCP server (REA, CodeGraph, yours)
  ${cmd('upgrade')}             Update Comedy Harness to the newest verified release
  ${cmd('acp')}                 Talk ACP on stdio, so an IDE (Zed, JetBrains, VS Code, Obsidian, T3 Code) can use the agent
  ${cmd('setup-ide [sub]')}     Connect the IDEs on this PC to Comedy Harness: --dry-run, --uninstall, --doctor
  ${cmd('agents')}              Background agents: list | logs | attach | stop | respawn | rm
  ${cmd('"<prompt>"')}          Start chat with this prompt (with -p: answer and exit)

${sec('Options')}
  --mode <agent|plan|goal|boost|chat|custom>  Execution mode (custom: .comedy/modes/*.md)
  --perm <turbo|workspace|reads|ask|sandbox|auto|dontask>  Permission preset (downloads ALWAYS ask)
  --yes, -y                             Approve every action without asking (downloads still ask)
  --model <provider:name>               Override model (e.g. ollama:qwen3:8b, router:auto)
  --attach <file>                       Attach image, PDF, audio or text file (repeatable)
  --effort <off|auto|low|medium|high>   Thinking effort
  --dir <path>, -C <path>               Working folder or project path
  -c, --continue                        Continue the newest chat in this folder
  -r, --resume [id]                     Continue a chat (without id: pick one)
  -p, --print                           Answer the prompt and exit (like run)
  --output-format <text|json|stream-json>  Structured JSON output for scripts
  --max-turns <n>                       Most model steps in one answer (default 25)
  --trace <file.jsonl>                  Write the turn’s reasoning trace (think/act/observe/final) as JSONL
  --no-save                             Don’t save this chat
  --allow / --ask / --deny "<rule>"     Per-run permission rule (repeatable)
  --allowedTools / --disallowedTools a,b  Allow or deny whole tools for this run
  --fallback-model <a,b>                Fallback models on provider failure
  --max-budget-usd <n>                  Stop when run cost exceeds budget
  --json-schema <file|json>             Require structured JSON matching schema
  --advisor <provider:model>            Second model reviews finished work once
  --fast                                Use Settings\u2019 fast model (or thinking off)
  --bg                                  Run in background (see "comedy agents")
  --session-id <id>                     Use or continue a specific chat id
  --fork-session                        Continue in a copy with -c / --resume
  --from-pr <number|url>                Start from a GitHub pull request
  --input-format stream-json            Read turns as JSON lines on stdin
  --permission-prompt-tool <stdio|tool> Programmatic approval handler
  --include-partial-messages            stream-json: emit text/thinking deltas
  --include-hook-events                 stream-json: emit hook events
  --bare | --safe-mode | --restricted   Minimal / sandboxed execution profiles
  -                                     Read prompt from piped stdin
  -h, --help  |  -v, --version          Show help or version

${sec('Interactive Slash Commands')}
${slashSection}

${sec('Keyboard Shortcuts')}
  ${T.text}Shift+Tab${T.reset}  Cycle mode        ${T.text}Alt+P${T.reset}   Cycle permission preset
  ${T.text}Tab${T.reset}        Complete / @path  ${T.text}Ctrl+C${T.reset}  Stop reply (twice to quit)
  ${T.text}\\${T.reset} or ${T.text}"""${T.reset}   Multiline input
`;
}
