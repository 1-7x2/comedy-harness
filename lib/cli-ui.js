// Comedy Harness Terminal UI: zero-dependency ANSI theme, pixel-art mascot, framed prompt,
// live spinner, streaming Markdown renderer, tool cards, and context meter.
// Palette matches public/style.css (#ed2553 pink-red, #f4678a rose-pink, charcoal grays).
import os from 'node:os';
import { isUiFence, withoutUi } from '../public/genui.js';
import { plainPictures } from '../public/webpics.js';

export const CLI_TAGLINES = [
  'Like a real harness, minus the safety certification.',
  'No sign-in. No cloud account. No idea what it\u2019s doing (it does, mostly).',
  'Your conversations travel by file, like it\u2019s 1999.',
  'Now with 40% more punchlines per token.',
  'Approved by zero safety inspectors.',
  'Runs locally. Laughs globally.',
  'Hand-crafted artisanal tokens, locally sourced.',
  'Your data stays home. It\u2019s grounded.',
  'Keep arms and legs inside the harness at all times.',
  'Do not operate heavy machinery while using this harness.',
  'Warning: may contain traces of sarcasm.',
  'Free hand warmer included (it\u2019s your GPU).',
  'Works on my machine. Your machine is the cloud now.',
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
  if (home && str.toLowerCase().startsWith(home.toLowerCase())) {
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
  if (cols >= 94) {
    return [
      truncateVis(`  ${b} ${m('Use')} ${k('/help')} ${m('to find commands & guides,')} ${k('/model')} ${m('to switch,')} ${k('@file')} ${m('for paths,')} ${k('Tab')} ${m('to complete')}`, cols),
      truncateVis(`  ${b} ${k('Shift+Tab')} ${f('cycles mode')} ${f('\u00b7')} ${k('Alt+P')} ${f('cycles permissions')} ${f('\u00b7')} ${k('Ctrl+C')} ${f('stops a reply')} ${f('\u00b7')} ${k('/exit')} ${f('to quit')}`, cols),
    ];
  }
  if (cols >= 68) {
    return [
      truncateVis(`  ${b} ${m('Use')} ${k('/help')} ${m('to find commands')} ${f('\u00b7')} ${k('/model')} ${m('to switch')} ${f('\u00b7')} ${k('@file')} ${m('for paths')} ${f('\u00b7')} ${k('Tab')} ${m('to complete')}`, cols),
      truncateVis(`  ${b} ${k('Shift+Tab')} ${f('mode')} ${f('\u00b7')} ${k('Alt+P')} ${f('perms')} ${f('\u00b7')} ${k('Ctrl+C')} ${f('stop')} ${f('\u00b7')} ${k('/exit')} ${f('quit')}`, cols),
    ];
  }
  return [
    truncateVis(`${b} ${m('Use')} ${k('/help')} ${m('for commands')} ${f('\u00b7')} ${k('@file')} ${f('\u00b7')} ${k('Tab')} ${f('\u00b7')} ${k('/exit')}`, cols),
  ];
}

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
  const permLabel = perm === 'all' ? 'turbo' : perm;
  const effLabel = effort === 'on' ? '' : effort;
  const lineTag = resumedTitle
    ? `Continuing "${resumedTitle}"`
    : (tagline || pickTagline());

  const badge = !model
    ? `${T.pillBg}${T.bad} no model ${T.reset}`
    : model.provider === 'ollama'
      ? `${T.accentBg}${T.bold} local ${T.reset}`
      : `${T.pillBg}${T.accentSoft}${T.bold} cloud ${T.reset}`;

  const modelText = model ? `${model.name}` : 'No active model';
  const provText = model ? model.provider : 'configure in UI';
  const branchSeg = gitBranch ? ` ${T.faint}\u00b7${T.reset} ${T.accentSoft}\u2387 ${gitBranch}${T.reset}` : '';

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
  if (offline) caps.push(`${T.reset}${T.bad}offline${T.reset}${T.faint} (/offline: what won't work)`);
  const dot = model ? `${T.ok}\u25cf${T.reset}` : `${T.bad}\u25cf${T.reset}`;
  const statusRight = caps.length ? caps.join(' \u00b7 ') : 'ready';

  const wsShort = shortenHome(workspace || process.cwd());

  if (cols >= 68 && colored) {
    const hat = renderJesterHat(true);
    const metaMax = Math.max(24, cols - 23);
    const wsFitted = middleEllipsis(wsShort, metaMax);
    const tagFitted = truncateVis(lineTag, Math.max(12, metaMax - 2));
    const effSeg = effLabel ? ` ${T.faint}\u00b7${T.reset} ${T.muted}effort: ${effLabel}${T.reset}` : '';
    const info = [
      `${T.bold}${T.accent}Comedy Harness${T.reset} ${T.muted}v${version}${T.reset} ${badge}`,
      `${T.text}${modelText}${T.reset} ${T.faint}\u00b7${T.reset} ${T.muted}${provText}${T.reset}${branchSeg}`,
      `${T.muted}${wsFitted}${T.reset}`,
      `${T.bold}${T.accent}${mode}${T.reset} ${T.faint}\u00b7${T.reset} ${T.text}${permLabel}${T.reset}${effSeg} ${T.faint}\u00b7 chats sync with app${T.reset}`,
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
    truncateVis(`${T.text}${modelText}${T.reset} ${T.faint}\u00b7${T.reset} ${T.muted}${provText}${T.reset}${branchSeg}`, cols),
    truncateVis(`${T.muted}${wsCompact}${T.reset}`, cols),
    truncateVis(`${T.bold}${T.accent}${mode}${T.reset} ${T.faint}\u00b7${T.reset} ${T.text}${permLabel}${T.reset}${effLabel ? ` ${T.faint}\u00b7${T.reset} ${T.muted}${effLabel}${T.reset}` : ''} ${T.faint}\u00b7 ${statusRight}${T.reset}`, cols),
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
  if (m === 'plan') return `${T.bold}${T.accentSoft}\u25c8 plan${T.reset}`;
  if (m === 'goal') return `${T.bold}${T.accent}\u25ce goal${T.reset}`;
  if (m === 'boost') return `${T.bold}${T.bad}\u2726 boost${T.reset}`;
  if (m === 'chat') return `${T.bold}${T.muted}\u25cb chat${T.reset}`;
  return `${T.bold}${T.accent}\u25b8\u25b8 agent${T.reset}`;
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
  cols = termWidth(),
} = {}) {
  const T = theme;
  const permLabel = perm === 'all' ? 'turbo' : perm;
  const effLabel = effort === 'on' ? 'auto' : effort;
  const modelName = routedLabel || (model ? model.name : 'no model');
  const vimTag = vim ? ` ${T.faint}\u00b7${T.reset} ${vimNormal ? `${T.accent}[VIM:NORMAL]${T.reset}` : `${T.muted}[VIM:INSERT]${T.reset}`}` : '';
  const fastTag = fast ? ` ${T.accentSoft}[FAST]${T.reset}` : '';

  // Try full two-sided bar first, then drop secondary hints gracefully on narrow terminals.
  const leftFull = `${modeBadge(mode)} ${T.faint}(shift+tab)${T.reset} ${T.faint}\u00b7${T.reset} ${T.text}${permLabel}${T.reset} ${T.faint}(alt+p)${T.reset}${fastTag}${vimTag}`;
  const leftMid = `${modeBadge(mode)} ${T.faint}\u00b7${T.reset} ${T.text}${permLabel}${T.reset}${fastTag}${vimTag}`;
  const rightFull = `${T.muted}${modelName}${T.reset} ${T.faint}\u00b7 ${effLabel}${countdown ? ` \u00b7 ${countdown}` : ''} \u00b7 /help${T.reset}`;
  const rightMid = `${T.muted}${modelName}${T.reset} ${T.faint}\u00b7 /help${T.reset}`;

  const candidates = [
    [leftFull, rightFull],
    [leftMid, rightFull],
    [leftMid, rightMid],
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

export function createSpinner(initialLabel = 'Thinking\u2026', { tty = !!process.stdout?.isTTY && isColorEnabled(), write = (s) => process.stdout.write(s) } = {}) {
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
    const timePart = sec >= 2 ? ` ${T.faint}${sec}s${extra ? ` \u00b7 ${extra}` : ''}${T.reset}` : (extra ? ` ${T.faint}${extra}${T.reset}` : '');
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
    out = out.replace(KW_RE, (m) => `${T.accentSoft}${m}${T.reset}`);
    out = out.replace(/\b(\d+(?:\.\d+)?)\b/g, (m) => `${T.text}${m}${T.reset}`);
  }
  out = out.replace(/\x00H(\d+)\x00/g, (_, n) => tokens[Number(n)]);
  return `${T.text}${out}${T.reset}`;
}

export function renderInlineMarkdown(line) {
  const T = theme;
  if (!isColorEnabled()) return String(line ?? '');
  const spans = [];
  const hold = (s) => { const id = `\x00S${spans.length}\x00`; spans.push(s); return id; };
  let out = String(line ?? '');
  // Inline code first so formatting inside backticks is preserved literally.
  out = out.replace(/`([^`\n]+)`/g, (_, code) => hold(`${T.pillBg}${T.accentSoft} ${code} ${T.reset}`));
  // Links: [label](url)
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, label, url) => hold(`${T.underline}${T.accentSoft}${label}${T.reset} ${T.faint}(${url})${T.reset}`));
  // Bold **text** or __text__
  out = out.replace(/\*\*([^*\n]+)\*\*/g, (_, b) => `${T.bold}${T.text}${b}${T.reset}`);
  out = out.replace(/__([^_\n]+)__/g, (_, b) => `${T.bold}${T.text}${b}${T.reset}`);
  // Strikethrough ~~text~~
  out = out.replace(/~~([^~\n]+)~~/g, (_, s) => `${T.strike}${T.muted}${s}${T.reset}`);
  // Italic *text* (avoid matching bullet markers or mid-identifier underscores)
  out = out.replace(/(^|[^*\w])\*([^*\n]+)\*(?=[^*\w]|$)/g, (_, pre, it) => `${pre}${T.italic}${T.text}${it}${T.reset}`);
  out = out.replace(/\x00S(\d+)\x00/g, (_, n) => spans[Number(n)]);
  return out;
}

function renderMdLine(line, state, cols = termWidth()) {
  const T = theme;
  if (!isColorEnabled()) return line;
  const fence = /^(\s*)```(.*)$/.exec(line);
  if (fence) {
    const boxW = Math.min(cols - 2, 58);
    if (!state.inCode) {
      state.inCode = true;
      state.lang = fence[2].trim();
      const label = state.lang ? ` ${state.lang} ` : '';
      const fill = Math.max(4, boxW - 2 - label.length);
      return `${T.rule}\u256d\u2500${T.reset}${label ? `${T.accentSoft}${T.bold}${label}${T.reset}` : ''}${T.rule}${'\u2500'.repeat(fill)}${T.reset}`;
    }
    state.inCode = false;
    state.lang = '';
    return `${T.rule}\u2570${'\u2500'.repeat(Math.max(5, boxW - 1))}${T.reset}`;
  }
  if (state.inCode) {
    return `${T.rule}\u2502${T.reset} ${highlightCodeLine(line, state.lang)}`;
  }
  if (/^\s*(?:---+|===+|\*\*\*+)\s*$/.test(line)) {
    return `${T.rule}${'\u2500'.repeat(Math.min(cols - 2, 56))}${T.reset}`;
  }
  const h = /^(#{1,4})\s+(.+)$/.exec(line);
  if (h) {
    const lvl = h[1].length;
    const body = renderInlineMarkdown(h[2]);
    if (lvl === 1) return `${T.bold}${T.accent}${body}${T.reset}`;
    if (lvl === 2) return `${T.bold}${T.accentSoft}${body}${T.reset}`;
    return `${T.bold}${T.text}${body}${T.reset}`;
  }
  const bq = /^(\s*)>\s?(.*)$/.exec(line);
  if (bq) {
    return `${bq[1]}${T.accent}\u2502${T.reset} ${T.italic}${T.muted}${renderInlineMarkdown(bq[2])}${T.reset}`;
  }
  const ul = /^(\s*)[-*+]\s+(.+)$/.exec(line);
  if (ul) {
    return `${ul[1]}${T.accent}\u2022${T.reset} ${renderInlineMarkdown(ul[2])}`;
  }
  const ol = /^(\s*)(\d+\.)\s+(.+)$/.exec(line);
  if (ol) {
    return `${ol[1]}${T.accentSoft}${ol[2]}${T.reset} ${renderInlineMarkdown(ol[3])}`;
  }
  return renderInlineMarkdown(line);
}

export function renderMarkdown(text, { cols = termWidth() } = {}) {
  const src = plainPictures(withoutUi(String(text ?? '')));
  if (!isColorEnabled()) return src;
  const state = { inCode: false, lang: '' };
  const lines = src.split('\n').map((l) => renderMdLine(l, state, cols));
  if (state.inCode) lines.push(`${theme.rule}\u2570${'\u2500'.repeat(Math.max(5, Math.min(cols - 2, 58) - 1))}${theme.reset}`);
  return lines.join('\n');
}

export function createMarkdownStream(write = (s) => process.stdout.write(s), { color = isColorEnabled(), cols = termWidth() } = {}) {
  let pending = '';
  const state = { inCode: false, lang: '' };
  // A ```ui block is kept back until it is whole, then printed as plain Markdown.
  let ui = null;
  const print = (line) => {
    if (ui) { ui.push(line); if (/^[ \t]*(?:`{3,}|~{3,})[ \t]*$/.test(line)) endUi(); return; }
    const fence = !state.inCode && /^[ \t]*(?:`{3,}|~{3,})[ \t]*([^`]+)$/.exec(line);
    if (fence && isUiFence(fence[1])) { ui = [line]; return; }
    write(`${renderMdLine(line, state, cols)}\n`);
  };
  const endUi = () => { const block = ui.join('\n'); ui = null; for (const l of withoutUi(block).trimEnd().split('\n')) write(`${renderMdLine(l, state, cols)}\n`); };
  return {
    push(chunk) {
      const s = String(chunk ?? '');
      if (!s) return;
      if (!color) { write(s); return; }
      pending += s;
      let idx;
      while ((idx = pending.indexOf('\n')) >= 0) {
        const line = pending.slice(0, idx).replace(/\r$/, '');
        pending = pending.slice(idx + 1);
        print(line);
      }
    },
    flush() {
      if (!color) { pending = ''; return; }
      if (ui) { ui.push(pending.replace(/\r$/, '')); pending = ''; endUi(); }
      if (pending) {
        write(`${renderMdLine(pending.replace(/\r$/, ''), state, cols)}`);
        pending = '';
      }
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
  if (name === 'search_files') return `/${clip(a.pattern || '', 48)}/${a.path ? ` in ${clip(a.path, 36)}` : ''}`;
  if (name === 'run_command' && a.command) return clip(a.command, 96);
  if ((name === 'web_search' || name === 'find_images') && a.query) return `"${clip(a.query, 80)}"`;
  if (name === 'web_fetch' && a.url) return clip(a.url, 90);
  if (name === 'web_interact') return [a.action, a.url || a.target].filter(Boolean).map((x) => clip(x, 60)).join(' ');
  if ((name === 'find_guide' || name === 'find_tool') && (a.query || a.name)) return clip(a.query || a.name, 80);
  if (name === 'manage_task') return [a.action, a.task_id || clip(a.command || '', 60)].filter(Boolean).join(' ');
  if (name === 'delegate_task') return clip(a.agent ? `${a.agent}: ${a.task || ''}` : (a.task || ''), 86);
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
// string contract that automated CLI drivers match on.
export function formatApprovalBox({ reason = 'NEEDS YOUR OK', tool = '', args = {}, note = '' } = {}, cols = termWidth()) {
  const T = theme;
  const isDl = /DOWNLOAD/i.test(reason);
  const borderColor = isDl ? T.bad : T.accent;
  const w = Math.max(36, Math.min(cols - 2, 76));
  const detail = summarizeToolArgs(tool, args);
  const lines = [];
  if (isColorEnabled()) {
    const title = ` ${reason} `;
    const fill = Math.max(2, w - 3 - title.length);
    lines.push(`  ${borderColor}\u256d\u2500${T.bold}${title}${T.reset}${borderColor}${'\u2500'.repeat(fill)}\u256e${T.reset}`);
    lines.push(`  ${borderColor}\u2502${T.reset} ${T.bold}${T.text}${tool}${T.reset}${detail ? ` ${T.muted}${truncateVis(detail, w - tool.length - 6)}${T.reset}` : ''}`);
    if (note) lines.push(`  ${borderColor}\u2502${T.reset} ${T.faint}${truncateVis(note, w - 4)}${T.reset}`);
    lines.push(`  ${borderColor}\u2570${'\u2500'.repeat(w - 2)}\u256f${T.reset}`);
  } else {
    if (note) lines.push(`  (${note})`);
  }
  const ask = `  ${isDl ? T.bad : T.warn}[${reason}] Allow ${tool}? (y/N): ${T.reset}`;
  return { banner: lines.join('\n'), ask };
}

export function formatTodoList(todos = []) {
  const T = theme;
  const mark = {
    completed: `${T.ok}\u2713${T.reset}`,
    in_progress: `${T.accent}\u25b8${T.reset}`,
    pending: `${T.faint}\u25cb${T.reset}`,
  };
  return todos.map((t) => `    ${mark[t.status] || mark.pending} ${t.status === 'completed' ? T.faint : t.status === 'in_progress' ? `${T.bold}${T.text}` : T.muted}${t.content}${T.reset}`).join('\n');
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

export function renderHelp(version = '1.0.0') {
  const T = theme;
  const cmd = (c) => `${T.accentSoft}${c}${T.reset}`;
  const sec = (s) => `${T.bold}${T.accent}${s}${T.reset}`;
  return `
${T.bold}${T.accent}\u25c6 Comedy Harness CLI${T.reset} ${T.muted}v${version}${T.reset}
${T.muted}Zero-dependency local AI agent harness (Interactive Browser + Reverse Engineer Anything built in)${T.reset}

${sec('USAGE')}
  comedy [command] [options]
  node cli.js [command] [options]

${sec('COMMANDS')}
  ${cmd('chat')}                Start interactive AI terminal session (default)
  ${cmd('run "<prompt>"')}      Run one prompt non-interactively with tools
  ${cmd('serve [--port N]')}    Start the web UI server (default port 7777)
  ${cmd('projects')}            List configured Projects and workspaces
  ${cmd('skills [doctor]')}     List discovered SKILL.md & slash skills (or run doctor)
  ${cmd('fetch <url>')}         Fetch a URL as Markdown + numbered interactive links
  ${cmd('rea <file>')}          Open a file or app with REA (Reverse Engineer Anything)
  ${cmd('mcp [connect <name>]')} List or connect MCP servers; ${cmd('mcp serve')} exposes tools on stdio
  ${cmd('sessions [--archived]')} List chats in this folder (app + terminal; --archived: the archived ones)
  ${cmd('rewind [chat]')}       Undo file changes the AI made in a chat
  ${cmd('lsp [install]')}       Show or install TypeScript/Python language servers
  ${cmd('rtk [on|off]')}        Show or turn RTK command output compression on/off
  ${cmd('codegraph [sub]')}     This folder's CodeGraph code index: index (build or update), rebuild
  ${cmd('test [spec]')}         Run end-to-end specs in .comedy/tests (--base url, --headed)
  ${cmd('sandbox [sub]')}       OS sandbox status, install, uninstall, or test
  ${cmd('browser [sub]')}       Bridge to your own browser: status, setup, remove
  ${cmd('support-bundle')}      Save a support zip (versions, sanitized settings, logs)
  ${cmd('plugin \u2026')}            list | install <src> | remove|enable|disable <name> | market | eval
  ${cmd('update')}              Update every plugin and restart every MCP server (REA, CodeGraph, yours)
  ${cmd('upgrade')}             Update Comedy Harness itself to GitHub's main branch (only when every check passed)
  ${cmd('acp')}                 Talk ACP on stdio, so an IDE (Zed, JetBrains, VS Code, Obsidian, T3 Code) can use the agent
  ${cmd('setup-ide [sub]')}     Connect the IDEs on this PC to Comedy Harness: --dry-run, --uninstall, --doctor
  ${cmd('agents')}              Background agents: list | logs | attach | stop | respawn | rm
  ${cmd('"<prompt>"')}          Start chat with this prompt (with -p: answer and exit)

${sec('OPTIONS')}
  --mode <agent|plan|goal|boost|chat|custom>  Execution mode (custom: .comedy/modes/*.md)
  --perm <turbo|workspace|reads|ask|sandbox|auto|dontask>  Permission preset (downloads ALWAYS ask)
  --yes, -y                             Approve every action without asking (downloads still ask)
  --model <provider:name>               Override model (e.g. ollama:qwen3:8b, router:auto)
  --attach <file>                       Attach image, PDF, audio or text file (repeatable)
  --effort <off|auto|low|medium|high>   Thinking effort
  --dir <path>, -C <path>               Working folder / Project path
  -c, --continue                        Continue the newest chat in this folder
  -r, --resume [id]                     Continue a chat (without id: pick one)
  -p, --print                           Answer the prompt and exit (like run)
  --output-format <text|json|stream-json>  Structured JSON output for scripts
  --max-turns <n>                       Most model steps in one answer (default 25)
  --trace <file.jsonl>                  Write the turn's reasoning trace (think/act/observe/final) as JSONL
  --no-save                             Do not save this chat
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

${sec('INTERACTIVE SLASH COMMANDS')}
  ${cmd('/mode')} <agent|plan|goal|boost|chat>   ${cmd('/perm')} <turbo|workspace|reads|ask|sandbox|auto|dontask>
  ${cmd('/model')} [provider:model]              ${cmd('/effort')} <off|auto|low|medium|high>
  ${cmd('/projects')} | ${cmd('/skills')} | ${cmd('/sessions')}     ${cmd('/resume')} <id> | ${cmd('/rewind')} | ${cmd('/diff')}
  ${cmd('/tag')} <name> | ${cmd('/archive')} | ${cmd('/unarchive')}   Label this chat, hide it from the lists (or bring it back)
  ${cmd('/tree')} [n | summarize <n>] | ${cmd('/edit')} <prompt> | ${cmd('/retry')}   Branches: list/switch, edit last message, retry reply (old ones kept)
  ${cmd('/trace')} [save [file]]                 Show the last turn's reasoning trace; save writes it as JSONL in this folder
  ${cmd('/context')} | ${cmd('/cost')} | ${cmd('/compact')} [focus]  ${cmd('/recap')} | ${cmd('/insights')} [days] | ${cmd('/btw')} <question>
  ${cmd('/attach')} <file|clear>                   Attach image, PDF, audio or text to next turn
  ${cmd('/ratio')} [16:9|9:16|1:1|…|default]       Picture and video shape for this chat (default: the AI picks)
  ${cmd('/steer')} <text> | ${cmd('/inject')} <text>   While the AI works: steer its next step, or add context (other lines wait)
  ${cmd('/fetch')} <url> | ${cmd('/click')} <target>      ${cmd('/rea')} <file> | ${cmd('/skill-doctor')}
  ${cmd('/statusline')} <cmd|off> | ${cmd('/vim')}         ${cmd('/fast')} | ${cmd('/style')} <default|concise|explanatory|learning>
  ${cmd('/update')} (plugins + MCP servers)       ${cmd('/clear')} | ${cmd('/help')} | ${cmd('/exit')}
  ${cmd('/login')} [provider] | ${cmd('/logout')} [provider]   Sign in to a provider with your own OAuth app (set up in Settings)
  ${cmd('/roll')} [2d6+3] | ${cmd('/flip')} [n] | ${cmd('/calc')} <expr>    ${cmd('/palette')} <image> | ${cmd('/ocr')} <image>
  ${cmd('/ppt')} <topic> | ${cmd('/doc')} <topic> | ${cmd('/sheet')} <what it tracks>  (studio: answered by the harness)

${sec('KEYBINDINGS')}
  ${T.text}Shift+Tab${T.reset}  Cycle mode        ${T.text}Alt+P${T.reset}   Cycle permission preset
  ${T.text}Tab${T.reset}        Complete / @path  ${T.text}Ctrl+C${T.reset}  Stop reply (twice to quit)
  ${T.text}\\${T.reset} or ${T.text}"""${T.reset}   Multiline input
`;
}
