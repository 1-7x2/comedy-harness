// Lightweight shell tokenizer & AST parser for PowerShell and POSIX sh/bash (Step 36).
// Pure ESM JavaScript with zero Node built-ins so both server.js/cli.js (via lib/shellast.js) and the browser
// (via public/permrules.js and public/app.js) evaluate the exact same parsed subcommand tree.
//
// Extracts:
//   - simple commands (argv, raw tokens, quoting metadata, baseName, canonical alias)
//   - pipeline segments (| and |&) and chains (&&, ||, ;, &, newline)
//   - subshells (...), command substitutions $(...) and `...`, PowerShell $(), script blocks {...}, process subs <(...)/(...)
//   - redirections (>, >>, <, 2>, 2>>, &>, &>>, 1>, *>, <<, <<<) and their targets
//   - environment assignments (FOO=bar cmd, export FOO=bar, set FOO=bar, $env:FOO = 'bar')
//   - nested shell invocations (cmd /c, sh/bash/zsh -c, powershell/pwsh -Command/-EncodedCommand/-enc, iex, eval)
//   - common PowerShell & POSIX aliases (iwr/curl/wget -> Invoke-WebRequest, irm -> Invoke-RestMethod, iex -> Invoke-Expression, ...)

export const COMMAND_ALIASES = {
  // PowerShell web & execution aliases
  iwr: 'invoke-webrequest',
  wget: 'invoke-webrequest',
  curl: 'invoke-webrequest',
  irm: 'invoke-restmethod',
  iex: 'invoke-expression',
  icm: 'invoke-command',
  saps: 'start-process',
  start: 'start-process',
  sal: 'set-alias',
  // PowerShell filesystem & registry aliases
  del: 'remove-item',
  erase: 'remove-item',
  rd: 'remove-item',
  ri: 'remove-item',
  rm: 'remove-item',
  rmdir: 'remove-item',
  sp: 'set-itemproperty',
  rp: 'remove-itemproperty',
  gp: 'get-itemproperty',
  ni: 'new-item',
  rni: 'rename-item',
  ren: 'rename-item',
  cp: 'copy-item',
  cpi: 'copy-item',
  copy: 'copy-item',
  mv: 'move-item',
  mi: 'move-item',
  move: 'move-item',
  gc: 'get-content',
  cat: 'get-content',
  type: 'get-content',
  sc: 'set-content',
  ac: 'add-content',
  sl: 'set-location',
  cd: 'set-location',
  chdir: 'set-location',
  dir: 'get-childitem',
  ls: 'get-childitem',
  gci: 'get-childitem',
  // PowerShell process & service aliases
  ps: 'get-process',
  gps: 'get-process',
  kill: 'stop-process',
  spps: 'stop-process',
  sasv: 'start-service',
  spsv: 'stop-service',
  gsv: 'get-service',
  '%': 'foreach-object',
  foreach: 'foreach-object',
  '?': 'where-object',
  where: 'where-object',
};

const CONTROL_KEYWORDS = new Set([
  'if', 'then', 'elif', 'elseif', 'else', 'fi', 'for', 'in', 'do', 'done',
  'while', 'until', 'case', 'esac', 'time', '!', 'coproc', 'try', 'catch', 'finally', 'function',
]);

const ENV_ASSIGN_RE = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/s;
const PS_ENV_VAR_RE = /^\$env:([A-Za-z_][A-Za-z0-9_]*)$/i;

export function baseCommandName(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const tail = s.split(/[\\/]/).pop() || s;
  return tail.replace(/\.(exe|cmd|bat|ps1|com)$/i, '').toLowerCase();
}

export function resolveAlias(raw) {
  const base = baseCommandName(raw);
  return Object.hasOwn(COMMAND_ALIASES, base) ? COMMAND_ALIASES[base] : base;
}

// Decode PowerShell -EncodedCommand (UTF-16LE base64, with UTF-8 fallback if ASCII-encoded).
export function decodeEncodedCommand(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  if (!clean || clean.length < 2 || !/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) return null;
  try {
    const bin = atob(clean);
    if (!bin.length) return null;
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (bytes.length % 2 === 0 && bytes.length >= 2) {
      let zeroHigh = 0;
      for (let i = 1; i < bytes.length; i += 2) if (bytes[i] === 0) zeroHigh++;
      if (zeroHigh >= Math.floor(bytes.length / 4)) {
        let out = '';
        for (let i = 0; i < bytes.length; i += 2) out += String.fromCharCode(bytes[i] | (bytes[i + 1] << 8));
        return out.replace(/^\uFEFF/, '');
      }
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return null;
  }
}

// Scan balanced delimiter starting at index of opening char ('(' or '{').
// Respects single/double quotes, escapes, and nested delimiters. Returns { text, end, closed }.
function scanBalanced(src, start, openChar, closeChar, shell) {
  let depth = 0;
  let quote = '';
  let i = start;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (quote === "'") {
      if (c === "'") {
        if (shell !== 'posix' && src[i + 1] === "'") { i += 2; continue; }
        quote = '';
      }
      i++;
      continue;
    }
    if (quote === '"') {
      if (c === '\\' && i + 1 < n && (src[i + 1] === '"' || src[i + 1] === '\\' || src[i + 1] === '$' || src[i + 1] === '`')) { i += 2; continue; }
      if (shell !== 'posix' && c === '`' && i + 1 < n && (src[i + 1] === '"' || src[i + 1] === '`' || src[i + 1] === '$')) { i += 2; continue; }
      if (c === '$' && src[i + 1] === '(') {
        const inner = scanBalanced(src, i + 1, '(', ')', shell);
        i = inner.end;
        continue;
      }
      if (c === '"') quote = '';
      i++;
      continue;
    }
    if (c === '#' && (i === start || /\s/.test(src[i - 1]))) {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (c === '<' && src[i + 1] === '#') {
      const endBlock = src.indexOf('#>', i + 2);
      i = endBlock >= 0 ? endBlock + 2 : n;
      continue;
    }
    if (c === "'" || c === '"') { quote = c; i++; continue; }
    if (c === '\\' && i + 1 < n && /[\s"'`$;|&<>(){}]/.test(src[i + 1])) { i += 2; continue; }
    if (c === openChar) depth++;
    else if (c === closeChar) {
      depth--;
      if (depth === 0) return { text: src.slice(start + 1, i), end: i + 1, closed: true };
    }
    i++;
  }
  return { text: src.slice(start + 1), end: n, closed: false };
}

// Scan POSIX backtick command substitution `...` starting at index of opening `.
// Distinguishes PowerShell backtick escapes (`", `n, `t, `r, ``, `$, line continuation) when in auto/powershell mode.
function scanBacktick(src, start, shell) {
  const n = src.length;
  let i = start + 1;
  let body = '';
  while (i < n) {
    const c = src[i];
    if (c === '\\' && i + 1 < n && (src[i + 1] === '`' || src[i + 1] === '\\' || src[i + 1] === '$')) {
      body += src[i + 1];
      i += 2;
      continue;
    }
    if (c === '`') return { text: body, end: i + 1, closed: true };
    if (c === '\n') return { text: body, end: i, closed: false };
    body += c;
    i++;
  }
  return { text: body, end: n, closed: false };
}

function isWindowsPathBackslash(src, wordStart, idx) {
  const next = src[idx + 1];
  if (!next) return false;
  // UNC path \\server\share or drive path C:\... or relative .\ / ..\
  const before = src.slice(wordStart, idx);
  if (/^[A-Za-z]:/.test(before)) return true;
  if (idx === wordStart && next === '\\') return true;
  if (/^\.{1,2}$/.test(before)) return true;
  if (before.includes('\\')) return true;
  // Backslash followed by a normal path character (not shell metachar/space) in auto mode: keep intact
  return /[A-Za-z0-9._-]/.test(next);
}

// Extract $(...) and `...` substitutions embedded inside a double-quoted string.
function extractDoubleQuotedSubs(content, shell) {
  const subs = [];
  let i = 0;
  const n = content.length;
  while (i < n) {
    const c = content[i];
    if (c === '\\' && i + 1 < n) { i += 2; continue; }
    if (c === '$' && content[i + 1] === '(') {
      const bal = scanBalanced(content, i + 1, '(', ')', shell);
      subs.push({ kind: 'cmdsub', raw: bal.text, closed: bal.closed });
      i = bal.end;
      continue;
    }
    if (c === '`') {
      const next = content[i + 1];
      // PowerShell escape inside double quotes: `", ``, `$, `n, `r, `t, `0, `a, `b, `f, `v
      if (shell !== 'posix' && next && ['"', '`', '$', 'n', 'r', 't', '0', 'a', 'b', 'f', 'v', "'"].includes(next)) {
        // Still check if there is a closing backtick forming a real command like `whoami` or `curl ...`
        const rest = content.slice(i + 1);
        const closeIdx = rest.indexOf('`');
        const maybeCmd = closeIdx > 1 ? rest.slice(0, closeIdx) : '';
        if (closeIdx > 1 && /^[a-zA-Z0-9_./\\-]+(?:\s|$)/.test(maybeCmd) && !/^["`$']/.test(maybeCmd)) {
          const bt = scanBacktick(content, i, shell);
          if (bt.closed && bt.text.trim()) {
            subs.push({ kind: 'backtick', raw: bt.text, closed: true });
            i = bt.end;
            continue;
          }
        }
        i += 2;
        continue;
      }
      const bt = scanBacktick(content, i, shell);
      if (bt.closed && bt.text.trim()) {
        subs.push({ kind: 'backtick', raw: bt.text, closed: true });
        i = bt.end;
        continue;
      }
    }
    i++;
  }
  return subs;
}

const REDIR_OPS = ['<<<', '&>>', '2>>', '1>>', '*>>', '>>', '<<', '&>', '2>&1', '1>&2', '2>', '1>', '*>', '>', '<'];

// Tokenize one shell string into structured tokens:
//   { type: 'op', value }
//   { type: 'redir', op, fd }
//   { type: 'group', kind: 'subshell'|'scriptblock', raw, closed }
//   { type: 'word', value, raw, quoted, subs: [{ kind, raw, closed }] }
export function tokenizeShell(input, { shell = 'auto' } = {}) {
  const src = String(input || '');
  const n = src.length;
  const tokens = [];
  let complete = true;
  let i = 0;

  while (i < n) {
    const c = src[i];
    // Whitespace (not newline)
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    // Newline = command separator
    if (c === '\n') { tokens.push({ type: 'op', value: '\n' }); i++; continue; }
    // PowerShell line continuation: backtick right before newline
    if (shell !== 'posix' && c === '`' && (src[i + 1] === '\n' || (src[i + 1] === '\r' && src[i + 2] === '\n'))) {
      i += src[i + 1] === '\r' ? 3 : 2;
      continue;
    }
    // PowerShell block comment <# ... #>
    if (c === '<' && src[i + 1] === '#') {
      const end = src.indexOf('#>', i + 2);
      if (end < 0) { complete = false; break; }
      i = end + 2;
      continue;
    }
    // Line comment (# at start of command or after whitespace/op)
    if (c === '#') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    // Multi-char & single-char operators
    if (c === '&' && src[i + 1] === '&') { tokens.push({ type: 'op', value: '&&' }); i += 2; continue; }
    if (c === '|' && src[i + 1] === '|') { tokens.push({ type: 'op', value: '||' }); i += 2; continue; }
    if (c === '|' && src[i + 1] === '&') { tokens.push({ type: 'op', value: '|&' }); i += 2; continue; }
    if (c === ';') { tokens.push({ type: 'op', value: ';' }); i++; continue; }
    if (c === '|') { tokens.push({ type: 'op', value: '|' }); i++; continue; }

    // Redirections (check before single '&' or '<' or '>' so &>, 2>, >> etc. match first)
    let matchedRedir = '';
    for (const rop of REDIR_OPS) {
      if (src.startsWith(rop, i)) {
        // Avoid matching <( or >( process substitutions as plain redirections
        if ((rop === '<' || rop === '>') && src[i + 1] === '(') break;
        // Avoid matching numeric prefix like "2>" inside a word (we're at token start so safe!)
        matchedRedir = rop;
        break;
      }
    }
    if (matchedRedir) {
      const fd = /^[0-9*&]/.test(matchedRedir) ? matchedRedir[0] : (matchedRedir[0] === '<' ? '0' : '1');
      tokens.push({ type: 'redir', op: matchedRedir, fd });
      i += matchedRedir.length;
      continue;
    }

    // Single '&': PowerShell call operator at command start, or command separator otherwise
    if (c === '&') {
      const prev = tokens[tokens.length - 1];
      const atCmdStart = !prev || prev.type === 'op';
      if (atCmdStart && shell !== 'posix') {
        tokens.push({ type: 'callop', value: '&' });
      } else {
        tokens.push({ type: 'op', value: '&' });
      }
      i++;
      continue;
    }

    // Standalone grouping '(' ... ')' (subshell or PowerShell grouping expression like `iex (iwr ...)`)
    if (c === '(') {
      const bal = scanBalanced(src, i, '(', ')', shell);
      if (!bal.closed) complete = false;
      tokens.push({ type: 'group', kind: 'subshell', raw: bal.text, closed: bal.closed });
      i = bal.end;
      continue;
    }
    // Standalone script block / brace group '{' ... '}'
    if (c === '{') {
      const bal = scanBalanced(src, i, '{', '}', shell);
      if (!bal.closed) complete = false;
      tokens.push({ type: 'group', kind: 'scriptblock', raw: bal.text, closed: bal.closed });
      i = bal.end;
      continue;
    }
    // Stray closing paren/brace: skip safely and mark incomplete
    if (c === ')' || c === '}') { complete = false; i++; continue; }

    // Process substitution <(...) or >(...)
    if ((c === '<' || c === '>') && src[i + 1] === '(') {
      const bal = scanBalanced(src, i + 1, '(', ')', shell);
      if (!bal.closed) complete = false;
      tokens.push({
        type: 'word',
        value: src.slice(i, bal.end),
        raw: src.slice(i, bal.end),
        quoted: '',
        subs: [{ kind: 'procsub', raw: bal.text, closed: bal.closed }],
      });
      i = bal.end;
      continue;
    }

    // Word token (may combine unquoted pieces, quoted segments, $(...), `...`)
    const wordStart = i;
    let value = '';
    const subs = [];
    let sawSingle = false;
    let sawDouble = false;
    let sawUnquoted = false;

    while (i < n) {
      const ch = src[i];
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') break;
      if (ch === ';' || ch === '|' || ch === '&' || ch === '<' || ch === '>' || ch === '(' || ch === ')' || ch === '{' || ch === '}') break;

      // Single-quoted segment
      if (ch === "'") {
        sawSingle = true;
        i++;
        let closed = false;
        while (i < n) {
          if (src[i] === "'") {
            if (shell !== 'posix' && src[i + 1] === "'") { value += "'"; i += 2; continue; }
            closed = true;
            i++;
            break;
          }
          value += src[i++];
        }
        if (!closed) complete = false;
        continue;
      }

      // Double-quoted segment
      if (ch === '"') {
        sawDouble = true;
        i++;
        const qStart = i;
        let closed = false;
        let qRaw = '';
        while (i < n) {
          const qc = src[i];
          if (qc === '\\' && i + 1 < n && (src[i + 1] === '"' || src[i + 1] === '\\' || src[i + 1] === '$' || src[i + 1] === '`')) {
            value += src[i + 1];
            qRaw += qc + src[i + 1];
            i += 2;
            continue;
          }
          if (shell !== 'posix' && qc === '`' && i + 1 < n && (src[i + 1] === '"' || src[i + 1] === '`' || src[i + 1] === '$')) {
            value += src[i + 1];
            qRaw += qc + src[i + 1];
            i += 2;
            continue;
          }
          if (qc === '$' && src[i + 1] === '(') {
            const bal = scanBalanced(src, i + 1, '(', ')', shell);
            if (!bal.closed) complete = false;
            const seg = src.slice(i, bal.end);
            value += seg;
            qRaw += seg;
            i = bal.end;
            continue;
          }
          if (qc === '"') { closed = true; i++; break; }
          value += qc;
          qRaw += qc;
          i++;
        }
        if (!closed) complete = false;
        const innerSubs = extractDoubleQuotedSubs(qRaw, shell);
        for (const s of innerSubs) {
          if (!s.closed) complete = false;
          subs.push(s);
        }
        continue;
      }

      // $(...) command substitution / PowerShell subexpression
      if (ch === '$' && src[i + 1] === '(') {
        sawUnquoted = true;
        const bal = scanBalanced(src, i + 1, '(', ')', shell);
        if (!bal.closed) complete = false;
        subs.push({ kind: 'cmdsub', raw: bal.text, closed: bal.closed });
        value += src.slice(i, bal.end);
        i = bal.end;
        continue;
      }

      // Backtick command substitution `...` (or PowerShell escape)
      if (ch === '`') {
        if (shell !== 'posix' && i + 1 < n && /["'$`nrt0\s]/.test(src[i + 1])) {
          // Check if balanced command substitution exists before assuming escape
          const bt = scanBacktick(src, i, shell);
          if (bt.closed && bt.text.trim() && !/^["'$`]/.test(bt.text) && /[A-Za-z0-9]/.test(bt.text[0])) {
            sawUnquoted = true;
            subs.push({ kind: 'backtick', raw: bt.text, closed: true });
            value += src.slice(i, bt.end);
            i = bt.end;
            continue;
          }
          sawUnquoted = true;
          value += src[i + 1];
          i += 2;
          continue;
        }
        const bt = scanBacktick(src, i, shell);
        if (bt.closed) {
          sawUnquoted = true;
          if (bt.text.trim()) subs.push({ kind: 'backtick', raw: bt.text, closed: true });
          value += src.slice(i, bt.end);
          i = bt.end;
          continue;
        }
        complete = false;
        sawUnquoted = true;
        value += ch;
        i++;
        continue;
      }

      // Backslash escape (preserving Windows paths in auto/powershell mode)
      if (ch === '\\' && i + 1 < n) {
        sawUnquoted = true;
        if (shell === 'posix') {
          value += src[i + 1];
          i += 2;
          continue;
        }
        if (isWindowsPathBackslash(src, wordStart, i)) {
          value += ch;
          i++;
          continue;
        }
        // Escape of shell metacharacter / quote / whitespace
        if (/[\s"'`$;|&<>(){}\\]/.test(src[i + 1])) {
          value += src[i + 1];
          i += 2;
          continue;
        }
        value += ch;
        i++;
        continue;
      }

      sawUnquoted = true;
      value += ch;
      i++;
    }

    const quoted = sawUnquoted ? ((sawSingle || sawDouble) ? 'mixed' : '')
      : (sawSingle && sawDouble) ? 'mixed'
      : sawSingle ? "'" : sawDouble ? '"' : '';

    tokens.push({ type: 'word', value, raw: src.slice(wordStart, i), quoted, subs });
  }

  return { tokens, complete };
}

function findFlagValue(argv, pred) {
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (pred(a)) return { index: i, value: argv[i + 1] ?? '' };
    const eq = /^(--?[A-Za-z-]+)=(.*)$/s.exec(a);
    if (eq && pred(eq[1])) return { index: i, value: eq[2] };
  }
  return null;
}

function isPsEncodedFlag(flag) {
  const f = String(flag || '').toLowerCase();
  if (!/^[-/]e/.test(f)) return false;
  const body = f.slice(1);
  if (body === 'ec') return true;
  return 'encodedcommand'.startsWith(body) && body.length >= 1 && body !== 'executionpolicy' && !'executionpolicy'.startsWith(body.length > 1 ? body : 'xx');
}

function isPsCommandFlag(flag) {
  const f = String(flag || '').toLowerCase();
  if (!/^[-/]c/.test(f)) return false;
  return 'command'.startsWith(f.slice(1));
}

// Parse nested shell invocations from a simple command (cmd /c, sh -c, powershell -c/-enc, iex, eval, wrapper cmds).
function extractNestedInvocations(cmd) {
  const out = [];
  const base = cmd.baseName;
  const canon = cmd.canonical;
  const argv = cmd.argv;

  // cmd /c ... or cmd /k ...
  if (base === 'cmd') {
    for (let i = 1; i < argv.length; i++) {
      if (/^\/[ck]$/i.test(argv[i])) {
        const rest = argv.slice(i + 1).join(' ').trim();
        if (rest) out.push({ kind: 'cmd-c', raw: rest, shell: 'auto' });
        break;
      }
    }
    return out;
  }

  // POSIX sh/bash/zsh/dash/ksh/ash -c/-lc '...'
  if (['sh', 'bash', 'zsh', 'dash', 'ksh', 'ash'].includes(base)) {
    for (let i = 1; i < argv.length; i++) {
      const a = argv[i];
      if (/^-[A-Za-z]*c[A-Za-z]*$/.test(a) && argv[i + 1]) {
        out.push({ kind: 'sh-c', raw: argv[i + 1], shell: 'posix' });
        break;
      }
    }
    return out;
  }

  // powershell / pwsh: -EncodedCommand (-enc/-e/-ec) or -Command (-c)
  if (base === 'powershell' || base === 'pwsh') {
    const enc = findFlagValue(argv, isPsEncodedFlag);
    if (enc && enc.value) {
      const decoded = decodeEncodedCommand(enc.value);
      cmd.encodedCommand = { raw: enc.value, decoded: decoded || '', valid: decoded != null && decoded.trim().length > 0 };
      if (decoded && decoded.trim()) out.push({ kind: 'powershell-enc', raw: decoded, shell: 'powershell', encodedRaw: enc.value });
      return out;
    }
    const cFlag = findFlagValue(argv, isPsCommandFlag);
    if (cFlag) {
      const idx = cFlag.index;
      // PowerShell -Command takes all remaining tokens if unquoted
      const rest = argv[idx].includes('=') ? cFlag.value : argv.slice(idx + 1).join(' ');
      if (rest && rest.trim()) out.push({ kind: 'powershell-c', raw: rest.trim(), shell: 'powershell' });
      return out;
    }
    // Positional command without -Command (skip known switches/value flags; bail on -File or a .ps1 path)
    let idx = 1;
    while (idx < argv.length) {
      const a = argv[idx];
      if (/^-(?:f|file)$/i.test(a)) return out;
      if (/^-(?:ep|executionpolicy|w|windowstyle|if|inputformat|of|outputformat|v|version|configurationname|wd|workingdirectory|settingsfile|custompipename)$/i.test(a)) { idx += 2; continue; }
      if (/^-[a-z]/i.test(a)) { idx++; continue; }
      break;
    }
    if (idx < argv.length && !/\.ps1$/i.test(argv[idx])) {
      const rest = argv.slice(idx).join(' ').trim();
      if (rest) out.push({ kind: 'powershell-c', raw: rest, shell: 'powershell' });
    }
    return out;
  }

  const quoteInner = (toks) => toks.map((x) => (/[\s"'`$|&;<>()]/.test(x) ? `"${x.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"` : x)).join(' ');

  // iex / Invoke-Expression "..." or eval "..."
  if (canon === 'invoke-expression' || base === 'eval') {
    const body = argv.slice(1).filter((a) => !/^-/.test(a) && !/^\(.*\)$/s.test(a) && !/^\{.*\}$/s.test(a)).join(' ').trim();
    if (body && !/^\$\(/.test(body)) {
      out.push({ kind: canon === 'invoke-expression' ? 'iex' : 'eval', raw: body, shell: canon === 'invoke-expression' ? 'powershell' : 'posix' });
    }
    return out;
  }

  // xargs [flags] cmd ...
  if (base === 'xargs' && argv.length > 1) {
    let idx = 1;
    while (idx < argv.length) {
      const a = argv[idx];
      if (a === '--') { idx++; break; }
      if (/^-[nIPLdsE]$/.test(a) || /^--(max-args|replace|max-procs|max-lines|delimiter|max-chars|eof)$/.test(a)) { idx += 2; continue; }
      if (a.startsWith('-')) { idx++; continue; }
      break;
    }
    if (idx < argv.length) {
      const inner = quoteInner(argv.slice(idx));
      if (inner) out.push({ kind: 'wrap-xargs', raw: inner, shell: 'auto' });
    }
    return out;
  }

  // Wrappers that execute a trailing command: env, nohup, nice, timeout, sudo, gsudo, runas, command, exec, xargs
  if (['env', 'nohup', 'nice', 'command', 'exec', 'sudo', 'gsudo'].includes(base) && argv.length > 1) {
    let idx = 1;
    while (idx < argv.length) {
      const a = argv[idx];
      if (a === '--') { idx++; break; }
      if (base === 'env' && ENV_ASSIGN_RE.test(a)) { idx++; continue; }
      if (base === 'env' && (/^-(?:u|C)$/.test(a) || /^--(?:unset|chdir)$/.test(a))) { idx += 2; continue; }
      if (base === 'env' && (a === '-S' || a === '--split-string') && argv[idx + 1]) {
        out.push({ kind: 'wrap-env', raw: argv[idx + 1], shell: 'auto' });
        return out;
      }
      if (base === 'nice' && a === '-n') { idx += 2; continue; }
      if (base === 'sudo' && /^-[uUgCphtrDTR]$/.test(a)) { idx += 2; continue; }
      if (a.startsWith('-')) { idx++; continue; }
      break;
    }
    if (idx < argv.length) {
      const inner = quoteInner(argv.slice(idx));
      if (inner) out.push({ kind: `wrap-${base}`, raw: inner, shell: 'auto' });
    }
  } else if (base === 'timeout' && argv.length > 2) {
    let idx = 1;
    while (idx < argv.length && argv[idx].startsWith('-')) idx += /^-[ks]$/.test(argv[idx]) ? 2 : 1;
    idx++; // duration
    if (idx < argv.length) {
      const inner = quoteInner(argv.slice(idx));
      if (inner) out.push({ kind: 'wrap-timeout', raw: inner, shell: 'auto' });
    }
  } else if (base === 'wsl' && argv.length > 1) {
    let idx = 1;
    while (idx < argv.length) {
      if (argv[idx] === '--' || argv[idx] === '-e' || argv[idx] === '--exec') { idx++; break; }
      if (/^(-d|--distribution|-u|--user|--cd)$/i.test(argv[idx])) { idx += 2; continue; }
      if (argv[idx].startsWith('-')) { idx++; continue; }
      break;
    }
    if (idx < argv.length) {
      const inner = quoteInner(argv.slice(idx));
      if (inner) out.push({ kind: 'wsl', raw: inner, shell: 'posix' });
    }
  }

  return out;
}

export function parseShell(input, { shell = 'auto', maxDepth = 5, _depth = 0, _nestedIn = null } = {}) {
  const raw = String(input || '');
  const { tokens, complete: tokComplete } = tokenizeShell(raw, { shell });
  let complete = tokComplete;

  const commands = [];
  const pipelines = [];
  const chains = [];
  const subshells = [];
  const redirections = [];
  const envAssignments = [];

  const listItems = [];
  let curPipelineSegments = [];
  let curChainOp = null;
  let curCmdTokens = [];
  let curRedirs = [];
  let curGroups = [];

  const parseChild = (childRaw, kind, childShell = shell) => {
    if (_depth >= maxDepth) { complete = false; return; }
    const sub = parseShell(childRaw, { shell: childShell, maxDepth, _depth: _depth + 1, _nestedIn: kind });
    if (!sub.complete) complete = false;
    subshells.push({ kind, raw: childRaw, commands: sub.commands });
    for (const c of sub.commands) commands.push(c);
    for (const s of sub.subshells) subshells.push(s);
    for (const r of sub.redirections) redirections.push(r);
    for (const e of sub.envAssignments) envAssignments.push(e);
  };

  const flushCommand = () => {
    if (!curCmdTokens.length && !curRedirs.length && !curGroups.length) return;

    // Strip leading POSIX/PowerShell control keywords (if, then, do, while, !, time, ...)
    const leading = [...curCmdTokens];
    while (leading.length > 1 && leading[0].type === 'word' && !leading[0].quoted && CONTROL_KEYWORDS.has(leading[0].value.toLowerCase())) {
      leading.shift();
    }

    // PowerShell env assignment: $env:FOO = "bar"
    if (leading.length >= 3 && leading[0].type === 'word' && PS_ENV_VAR_RE.test(leading[0].value) && leading[1].type === 'word' && leading[1].value === '=') {
      const m = PS_ENV_VAR_RE.exec(leading[0].value);
      const val = leading.slice(2).map((t) => t.value).join(' ');
      envAssignments.push({ name: m[1], value: val, kind: 'powershell' });
      for (const t of leading) for (const s of t.subs || []) parseChild(s.raw, s.kind);
      for (const g of curGroups) parseChild(g.raw, g.kind);
      curCmdTokens = []; curRedirs = []; curGroups = [];
      return;
    }

    // Leading POSIX env assignments: FOO=bar BAZ=1 cmd arg. The value may be quoted (BAR="a b"):
    // match on the raw token so only an unquoted NAME= prefix counts, never a quoted "FOO=1" command word.
    const cmdEnv = [];
    while (leading.length && leading[0].type === 'word' && /^[A-Za-z_][A-Za-z0-9_]*=/.test(leading[0].raw)) {
      const m = ENV_ASSIGN_RE.exec(leading[0].value);
      if (!m) break;
      cmdEnv.push({ name: m[1], value: m[2] });
      envAssignments.push({ name: m[1], value: m[2], kind: 'prefix' });
      for (const s of leading[0].subs || []) parseChild(s.raw, s.kind);
      leading.shift();
    }

    // Also capture `export FOO=bar` or `set FOO=bar`
    if (leading.length >= 2 && leading[0].type === 'word' && !leading[0].quoted) {
      const kw = leading[0].value.toLowerCase();
      if (kw === 'export' || kw === 'set') {
        for (let k = 1; k < leading.length; k++) {
          const m = ENV_ASSIGN_RE.exec(leading[k].value);
          if (m) envAssignments.push({ name: m[1], value: m[2], kind: kw });
        }
      }
    }

    // Collect substitutions inside word tokens & redirection targets
    const wordSubs = [];
    for (const t of leading) for (const s of t.subs || []) wordSubs.push(s);
    for (const r of curRedirs) for (const s of r.subs || []) wordSubs.push(s);

    const argv = leading.map((t) => t.value);
    const name = argv[0] || '';
    const baseName = baseCommandName(name);
    const canonical = resolveAlias(name);
    const aliases = canonical && canonical !== baseName ? [baseName, canonical] : baseName ? [baseName] : [];
    const cmdRedirs = curRedirs.map(({ op, fd, target, quoted }) => ({ op, fd, target, quoted }));

    let node = null;
    if (argv.length || cmdRedirs.length) {
      node = {
        type: 'command',
        argv,
        tokens: leading.map((t) => ({ value: t.value, raw: t.raw, quoted: t.quoted, hasSubshell: (t.subs || []).length > 0 })),
        name,
        baseName,
        canonical,
        aliases,
        raw: leading.map((t) => t.raw).join(' '),
        env: cmdEnv,
        redirections: cmdRedirs,
        pipedTo: null,
        pipedFrom: null,
        nestedIn: _nestedIn,
      };
      curPipelineSegments.push(node);
      commands.push(node);
      for (const r of cmdRedirs) redirections.push({ ...r, command: name });
    }

    // Parse nested command substitutions, groups (subshells / script blocks), and nested shell invocations
    const groupKind = node && (node.canonical === 'invoke-expression' || node.baseName === 'eval') ? (node.canonical === 'invoke-expression' ? 'iex' : 'eval') : null;
    for (const s of wordSubs) parseChild(s.raw, s.kind);
    for (const g of curGroups) parseChild(g.raw, groupKind || g.kind);
    if (node) {
      for (const nested of extractNestedInvocations(node)) {
        parseChild(nested.raw, nested.kind, nested.shell);
      }
    }

    curCmdTokens = [];
    curRedirs = [];
    curGroups = [];
  };

  const flushPipeline = (nextOp) => {
    flushCommand();
    if (curPipelineSegments.length) {
      for (let k = 0; k < curPipelineSegments.length; k++) {
        if (k > 0) curPipelineSegments[k].pipedFrom = curPipelineSegments[k - 1].baseName || curPipelineSegments[k - 1].canonical;
        if (k + 1 < curPipelineSegments.length) curPipelineSegments[k].pipedTo = curPipelineSegments[k + 1].baseName || curPipelineSegments[k + 1].canonical;
      }
      const pipe = { type: 'pipeline', segments: curPipelineSegments };
      pipelines.push(pipe);
      listItems.push({ op: curChainOp, pipeline: pipe });
      chains.push({ op: curChainOp, commands: curPipelineSegments });
      curPipelineSegments = [];
    }
    curChainOp = nextOp;
  };

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === 'callop') continue; // PowerShell `&` call operator before executable
    if (t.type === 'op') {
      if (t.value === '|' || t.value === '|&') {
        flushCommand();
      } else {
        flushPipeline(t.value);
      }
      continue;
    }
    if (t.type === 'redir') {
      if (t.op === '2>&1' || t.op === '1>&2') {
        curRedirs.push({ op: t.op, fd: t.fd, target: t.op.slice(-1), quoted: '', subs: [] });
        continue;
      }
      const next = tokens[i + 1];
      if (next && next.type === 'word') {
        curRedirs.push({ op: t.op, fd: t.fd, target: next.value, quoted: next.quoted, subs: next.subs || [] });
        i++;
      } else {
        complete = false;
        curRedirs.push({ op: t.op, fd: t.fd, target: '', quoted: '', subs: [] });
      }
      continue;
    }
    if (t.type === 'group') {
      // Group attached to a command (e.g. `iex (iwr ...)` or `ForEach-Object { ... }`) or standalone `(a && b)`
      curGroups.push(t);
      if (curCmdTokens.length) {
        // Also record placeholder in argv so flags/structure stay readable
        curCmdTokens.push({ type: 'word', value: t.kind === 'subshell' ? `(${t.raw})` : `{${t.raw}}`, raw: t.kind === 'subshell' ? `(${t.raw})` : `{${t.raw}}`, quoted: '', subs: [] });
      }
      continue;
    }
    if (t.type === 'word') {
      // PowerShell dot-sourcing: `. ./script.ps1` -> drop bare leading `.` only if followed by a command
      if (!curCmdTokens.length && t.value === '.' && !t.quoted && tokens[i + 1]?.type === 'word') continue;
      curCmdTokens.push(t);
    }
  }
  flushPipeline(null);

  return {
    raw,
    shell,
    complete,
    ast: { type: 'list', items: listItems },
    pipelines,
    chains,
    commands,
    subshells,
    redirections,
    envAssignments,
  };
}

// ---------------------------------------------------------------- AST policy evaluators

const LOCAL_URL_RE = /^https?:\/\/(?:localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0)(?::\d+)?(?:\/|$)/i;
const EXT_URL_RE = /https?:\/\/(?!(?:localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0)(?::\d+)?(?:[\/\s'")]|$))/i;
const EXEC_PIPE_TARGETS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'pwsh', 'powershell', 'iex', 'invoke-expression', 'python', 'python3', 'py', 'node', 'deno', 'bun', 'perl', 'ruby', 'cmd']);
const NULL_TARGETS = new Set(['/dev/null', 'nul', 'nul:', '$null']);

function isExternalUrlArg(s) {
  return EXT_URL_RE.test(String(s || ''));
}

function hasOutputRedir(cmd) {
  return (cmd.redirections || []).some((r) => /^([1*]?>>?|&>>?)$/.test(r.op) && r.target && !NULL_TARGETS.has(r.target.toLowerCase()));
}

function cmdDownloads(cmd) {
  const base = cmd.baseName;
  const canon = cmd.canonical;
  const args = cmd.argv.slice(1);
  const lowArgs = args.map((a) => a.toLowerCase());
  const joined = cmd.argv.join(' ');
  const pipedToExec = !!cmd.pipedTo && EXEC_PIPE_TARGETS.has(cmd.pipedTo.toLowerCase());
  const insideExec = ['iex', 'eval', 'powershell-enc'].includes(cmd.nestedIn || '');

  // Opaque/undecodable PowerShell -EncodedCommand hides what runs
  if (cmd.encodedCommand && !cmd.encodedCommand.valid) return true;

  // Always-download tools
  if (['start-bitstransfer', 'bitsadmin', 'aria2c', 'axel', 'youtube-dl', 'yt-dlp', 'install-module', 'install-package', 'install-script', 'save-module', 'update-module'].includes(base)) {
    return true;
  }

  // certutil -urlcache
  if (base === 'certutil' && lowArgs.some((a) => /^-urlcache$/i.test(a) || /^\/urlcache$/i.test(a))) return true;

  // wget (both GNU wget and PowerShell alias for Invoke-WebRequest)
  if (base === 'wget') {
    if (lowArgs.every((a) => ['--version', '-v', '--help', '-h'].includes(a))) return false;
    return args.some((a) => !a.startsWith('-') && !LOCAL_URL_RE.test(a)) || lowArgs.some((a) => a === '-o' || a === '-outfile' || a.startsWith('--output'));
  }

  // PowerShell Invoke-WebRequest / iwr
  if (base === 'invoke-webrequest' || base === 'iwr') {
    if (lowArgs.some((a) => a === '-outfile' || a === '-o') || pipedToExec || insideExec || hasOutputRedir(cmd)) return true;
    return args.some((a) => isExternalUrlArg(a));
  }

  // PowerShell Invoke-RestMethod / irm
  if (base === 'invoke-restmethod' || base === 'irm') {
    if (lowArgs.some((a) => a === '-outfile') || pipedToExec || insideExec || hasOutputRedir(cmd)) return true;
    return args.some((a) => isExternalUrlArg(a));
  }

  // curl (real curl or PowerShell alias): download if writing to file, piped to shell/iex, inside iex/eval/cmd-c/enc with remote URL, or PowerShell -OutFile
  if (base === 'curl') {
    const writesFile = lowArgs.some((a) => /^-[a-z]*[oO]$/.test(a) || a === '--output' || a.startsWith('--output=') || a === '--remote-name' || a === '-outfile') || hasOutputRedir(cmd);
    if (writesFile || pipedToExec || insideExec) return true;
    if ((cmd.nestedIn === 'cmd-c' || cmd.nestedIn === 'sh-c' || cmd.nestedIn === 'powershell-c' || cmd.nestedIn === 'cmdsub' || cmd.nestedIn === 'backtick' || cmd.nestedIn === 'subshell') && args.some((a) => isExternalUrlArg(a))) return true;
    return false;
  }

  // Package managers & VCS / model pullers
  const firstSub = lowArgs.find((a) => !a.startsWith('-')) || '';
  const nonFlags = lowArgs.filter((a) => !a.startsWith('-'));
  if (['npm', 'pnpm', 'yarn', 'bun'].includes(base) && ['install', 'i', 'add', 'dlx', 'create', 'update', 'upgrade', 'up', 'x'].includes(firstSub)) return true;
  if (['npx', 'pnpx', 'bunx', 'uvx'].includes(base) && args.length > 0 && !lowArgs.every((a) => ['--version', '-v', '--help', '-h'].includes(a))) return true;
  if (['pip', 'pip3'].includes(base) && ['install', 'download'].includes(firstSub)) return true;
  if (['python', 'python3', 'py'].includes(base)) {
    const mi = lowArgs.indexOf('-m');
    if (mi >= 0 && lowArgs[mi + 1] === 'pip' && ['install', 'download'].includes(lowArgs[mi + 2])) return true;
    const ci = lowArgs.indexOf('-c');
    if (ci >= 0 && /\b(urlretrieve|urlopen|requests\.get|httpx\.get|pip)\b/i.test(args[ci + 1] || '')) return true;
  }
  if (['winget', 'choco', 'scoop', 'gem', 'conda'].includes(base) && firstSub === 'install') return true;
  if (base === 'ollama' && firstSub === 'pull') return true;
  if (['docker', 'podman', 'docker-compose', 'podman-compose'].includes(base) && nonFlags.includes('pull') && !['run', 'exec', 'create'].some((s) => nonFlags.includes(s) && nonFlags.indexOf(s) < nonFlags.indexOf('pull'))) return true; // (docker run: lib/dockerimages.js looks whether the image is here)
  if (base === 'git') {
    let gi = 0;
    while (gi < lowArgs.length) {
      const a = lowArgs[gi];
      if (['-c', '--git-dir', '--work-tree', '--namespace', '--config-env'].includes(a) || a === '-c') { gi += 2; continue; }
      if (a.startsWith('-')) { gi++; continue; }
      break;
    }
    const gitSub = lowArgs[gi] || '';
    if (['clone', 'pull', 'fetch'].includes(gitSub)) return true;
  }
  if (base === 'cargo' && ['install', 'update', 'fetch', 'add'].includes(firstSub)) return true;
  if (base === 'dotnet' && (firstSub === 'restore' || (nonFlags[0] === 'add' && nonFlags[1] === 'package') || (nonFlags[0] === 'tool' && nonFlags[1] === 'install'))) return true;
  if (base === 'go' && (['get', 'install'].includes(firstSub) || (nonFlags[0] === 'mod' && nonFlags[1] === 'download'))) return true;
  if (base === 'flutter' && nonFlags[0] === 'pub' && ['get', 'upgrade'].includes(nonFlags[1])) return true;
  if (base === 'composer' && ['install', 'update', 'require'].includes(firstSub)) return true;
  if (base === 'deno' && ['install', 'add'].includes(firstSub)) return true;
  if (['uv', 'pipx', 'poetry', 'pdm', 'rye'].includes(base) && (['add', 'install', 'sync'].includes(firstSub) || (nonFlags[0] === 'tool' && nonFlags[1] === 'install') || (firstSub === 'run' && lowArgs.includes('--with')))) return true;
  if (['apt', 'apt-get', 'dnf', 'yum', 'pacman', 'brew', 'zypper', 'apk'].includes(base) && (['install', 'add', 'upgrade'].includes(firstSub) || lowArgs.some((a) => /^-S/.test(a)))) return true;

  // One-line node/deno/bun fetch + write/exec
  if (['node', 'deno', 'bun'].includes(base)) {
    const ei = lowArgs.findIndex((a) => ['-e', '--eval', '-p', '--print', 'eval'].includes(a));
    if (ei >= 0) {
      const code = args[ei + 1] || '';
      if (EXT_URL_RE.test(code) && /\b(writeFile|createWriteStream|pipe|exec|spawn|eval|Function|runInThisContext|runInNewContext|import)\b/.test(code)) return true;
    }
  }

  // .NET WebClient / HttpClient download method calls in PowerShell expressions
  if (/\b(Net\.WebClient|System\.Net\.WebClient|WebClient\]|HttpClient)\b/i.test(joined) && /\b(Download(File|String|Data)(Async)?|GetAsync|GetByteArrayAsync|GetStreamAsync)\b/i.test(joined)) return true;
  if (/\bDownload(File|String|Data)(Async)?\s*\(/i.test(joined)) return true;
  if (canon === 'invoke-expression' && /\b(Invoke-WebRequest|iwr|Invoke-RestMethod|irm|DownloadString|curl|wget)\b/i.test(joined)) return true;

  return false;
}

// Pure AST Download Guard check across every parsed subcommand.
export function astIsDownload(command, opts = {}) {
  const parsed = typeof command === 'string' ? parseShell(command, opts) : command;
  if (!parsed?.commands?.length) return false;
  return parsed.commands.some(cmdDownloads);
}

// Normalize rm-style combined short flags (-rf -> -r, -f) for denylist matching.
function expandShortFlags(tokens) {
  const out = [];
  for (const t of tokens) {
    if (/^-[a-zA-Z]{2,}$/.test(t)) {
      for (const ch of t.slice(1)) out.push(`-${ch}`);
    } else {
      out.push(t);
    }
  }
  return out;
}

// Pure AST denylist check: evaluates every parsed subcommand against each denylist phrase.
export function astDeniedBy(command, list = [], opts = {}) {
  if (!Array.isArray(list) || !list.length) return '';
  const parsed = typeof command === 'string' ? parseShell(command, opts) : command;
  if (!parsed?.commands?.length) return '';

  for (const rawEntry of list) {
    const entry = String(rawEntry || '').trim();
    if (!entry) continue;
    const entryParsed = parseShell(entry, opts);
    const entryArgv = (entryParsed.commands[0]?.argv || entry.split(/\s+/)).map((x) => x.toLowerCase());
    if (!entryArgv.length) continue;
    const entryBase = baseCommandName(entryArgv[0]);
    const entryCanon = resolveAlias(entryArgv[0]);
    const entryFlagsExpanded = expandShortFlags(entryArgv.slice(1));

    for (const cmd of parsed.commands) {
      if (!cmd.argv.length) continue;
      const names = new Set([cmd.baseName, cmd.canonical, cmd.name.toLowerCase()].filter(Boolean));
      const cmdMatchesHead = names.has(entryBase) || (entryCanon && names.has(entryCanon));
      if (!cmdMatchesHead) continue;

      if (entryArgv.length === 1) return rawEntry; // single-word denylist entry like "format"

      const cmdArgs = cmd.argv.slice(1).map((x) => x.toLowerCase());
      // Exact contiguous subsequence match on args
      const exactRest = entryArgv.slice(1);
      if (exactRest.every((tok, idx) => cmdArgs[idx] === tok)) return rawEntry;
      // Flag-normalized match (catches `rm -r -f /` and `rm -fr /` against `rm -rf /`)
      const cmdExpanded = expandShortFlags(cmdArgs);
      const wantFlags = entryFlagsExpanded.filter((x) => x.startsWith('-'));
      const wantPos = entryFlagsExpanded.filter((x) => !x.startsWith('-'));
      const gotFlags = new Set(cmdExpanded.filter((x) => x.startsWith('-')));
      const gotPos = cmdExpanded.filter((x) => !x.startsWith('-'));
      if (wantFlags.every((f) => gotFlags.has(f)) && wantPos.every((p) => gotPos.includes(p))) return rawEntry;
    }
  }
  return '';
}

// Pure AST sandbox refusal/containment check across every parsed subcommand, redirection, and env assignment.
const AST_SANDBOX_REFUSE = [
  [/\b(runas|sudo|gsudo)\b|-Verb\s+['"]?RunAs\b/i, 'run as administrator'],
  [/\breg(\.exe)?\s+(add|delete|import|load|restore|copy)\b|\b(Set|New|Remove|Rename)-Item(Property)?\b[^\n]*\b(HK(LM|CU|CR|U|CC)|Registry::)/i, 'change the registry'],
  [/\b(schtasks(\.exe)?\s+\/(create|change|delete)|Register-ScheduledTask|Unregister-ScheduledTask)\b/i, 'change scheduled tasks'],
  [/\b(sc(\.exe)?\s+(create|config|delete|stop)|New-Service|Set-Service|Remove-Service|Stop-Service)\b/i, 'change Windows services'],
  [/\b(netsh|bcdedit|diskpart|Set-MpPreference|Add-MpPreference|New-NetFirewallRule|Set-NetFirewallProfile|Set-ExecutionPolicy|Disable-ComputerRestore|vssadmin)\b/i, 'change system settings'],
  [/\b(Stop-Computer|Restart-Computer|shutdown(\.exe)?\s+\/[srh])\b/i, 'shut the PC down'],
];
const AST_HOME_REF_RE = /(\$env:(USERPROFILE|HOMEPATH|APPDATA|LOCALAPPDATA|TEMP|TMP|OneDrive|PUBLIC|ALLUSERSPROFILE)|%(USERPROFILE|HOMEPATH|APPDATA|LOCALAPPDATA|TEMP|TMP|OneDrive|PUBLIC)%|\$HOME\b|\$\{HOME\}|(^|[\s"'=(])~(?:[\\/]|$)|\[Environment\]::GetFolderPath)/i;
const AST_WIN_ABS_RE = /^(?:[A-Za-z]:[\\/]|\\\\)/;
const AST_MSYS_ABS_RE = /^\/([a-zA-Z])(\/.*)$/;
const AST_TRAVERSAL_RE = /(^|[\\/])\.\.([\\/]|$)/;

// macOS and Linux: what is only the system's, where nobody but root can write. Reading it is no way out, as with Windows and
// Program Files there. And the folders programs are in, for the program a command starts, not for what it is given.
export const unixSystemDirs = (root = false) => (root ? [] : ['/usr/bin', '/usr/sbin', '/usr/lib', '/usr/lib64', '/usr/libexec', '/usr/include', '/usr/share', '/bin', '/sbin', '/lib', '/lib64', '/System/Library']); // (not /System: /System/Volumes/Data leads to everybody's files)
export const UNIX_PROGRAM_DIRS = ['/usr', '/bin', '/sbin', '/opt', '/nix/store', '/run/current-system', '/snap', '/System/Library', '/System/Applications', '/Library', '/Applications', '/home/linuxbrew/.linuxbrew'];
const UNIX_DEVICES = /^\/dev\/(?:null|zero|u?random|std(?:in|out|err)|fd\/\d+|tty)$/; // (not /dev/tcp: bash makes a connection of it)

function extractAbsPathsFromValue(val, platform) {
  const s = String(val || '').trim();
  if (!s) return [];
  const out = [];
  if (AST_WIN_ABS_RE.test(s)) out.push(s.replace(/[\\/]+$/, '') || s);
  // Key=Path or --flag=C:\...
  const eq = /^[^=]+=(.+)$/.exec(s);
  if (eq && AST_WIN_ABS_RE.test(eq[1])) out.push(eq[1].replace(/[\\/]+$/, '') || eq[1]);
  // MSYS/Git-Bash drive path /c/Users/... on Windows
  if (platform === 'win32') {
    for (const x of [s, eq?.[1] || '']) {
      const mm = AST_MSYS_ABS_RE.exec(x);
      if (mm) out.push(`${mm[1].toUpperCase()}:${mm[2].replace(/\//g, '\\')}`);
    }
  } else {
    // (--out=/somewhere too, as with C:\ above; collapse leading //etc/passwd to /etc/passwd while skipping "// comment")
    for (const x of [s, eq?.[1] || '']) {
      if (!x.startsWith('/') || x.length <= 1 || /^\/\/+(?:\s|$)/.test(x)) continue;
      const norm = x.replace(/^\/+/, '/');
      if (!UNIX_DEVICES.test(norm)) out.push(norm.replace(/\/+$/, '') || norm);
    }
  }
  return out;
}

export function astSandboxProblem(command, { root = '', systemDirs = [], programDirs = [], insideDir, platform = 'win32' } = {}) {
  const parsed = typeof command === 'string' ? parseShell(command) : command;
  if (!parsed) return '';

  const checkInside = insideDir || ((dir, p) => {
    const d = String(dir || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    const t = String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    return !!d && (t === d || t.startsWith(`${d}/`));
  });

  // Check every parsed simple command (including decoded -EncodedCommand, subshells, pipes, cmd /c)
  for (const cmd of parsed.commands) {
    if (cmd.encodedCommand && !cmd.encodedCommand.valid) {
      return 'Sandbox: obfuscated or unreadable PowerShell -EncodedCommand is not allowed in the Sandbox preset.';
    }
    const forms = [cmd.argv.join(' ')];
    if (cmd.canonical && cmd.canonical !== cmd.baseName) forms.push([cmd.canonical, ...cmd.argv.slice(1)].join(' '));
    for (const form of forms) {
      for (const [re, what] of AST_SANDBOX_REFUSE) {
        if (re.test(form)) {
          return `Sandbox: commands may not ${what}. This chat uses the Sandbox permission preset, which keeps every command inside the working folder. Tell the user, or ask them to pick another preset if they want this.`;
        }
      }
    }
    if (['runas', 'sudo', 'gsudo'].includes(cmd.baseName)) {
      return 'Sandbox: commands may not run as administrator. This chat uses the Sandbox permission preset, which keeps every command inside the working folder. Tell the user, or ask them to pick another preset if they want this.';
    }
    if (cmd.canonical === 'start-process' && cmd.argv.some((a) => /^-verb$/i.test(a)) && cmd.argv.some((a) => /^runas$/i.test(a))) {
      return 'Sandbox: commands may not run as administrator. This chat uses the Sandbox permission preset, which keeps every command inside the working folder. Tell the user, or ask them to pick another preset if they want this.';
    }

    // Inspect argv tokens, env values, and redirection targets for home refs, "..", and outside paths
    const valuesToInspect = [
      ...cmd.argv,
      ...(cmd.redirections || []).map((r) => r.target),
      ...(cmd.env || []).map((e) => e.value),
    ];
    for (const [i, val] of valuesToInspect.entries()) {
      if (!val) continue;
      const allowed = i === 0 && cmd.argv.length ? [...systemDirs, ...programDirs] : systemDirs; // (the first is the program itself)
      if (AST_HOME_REF_RE.test(val)) {
        return 'Sandbox: commands may not reach the home folder or other places outside the working folder. Use paths inside the working folder.';
      }
      if (AST_TRAVERSAL_RE.test(val) || /^[^=]+=(?:.*[\\/])?\.\.(?:[\\/]|$)/.test(val)) {
        return 'Sandbox: commands may not use ".." to leave the working folder. Use paths inside it.';
      }
      if (root) {
        for (const abs of extractAbsPathsFromValue(val, platform)) {
          if (checkInside(root, abs) || allowed.some((d) => checkInside(d, abs))) continue;
          return `Sandbox: ${abs} is outside the working folder (${root}), and commands in this chat stay inside it. Use a path inside the working folder.`;
        }
      }
    }
  }

  for (const e of parsed.envAssignments || []) {
    if (!e.value) continue;
    if (AST_HOME_REF_RE.test(e.value)) {
      return 'Sandbox: commands may not reach the home folder or other places outside the working folder. Use paths inside the working folder.';
    }
    if (AST_TRAVERSAL_RE.test(e.value) || /^[^=]+=(?:.*[\\/])?\.\.(?:[\\/]|$)/.test(e.value)) {
      return 'Sandbox: commands may not use ".." to leave the working folder. Use paths inside it.';
    }
    if (root) {
      for (const abs of extractAbsPathsFromValue(e.value, platform)) {
        if (checkInside(root, abs) || systemDirs.some((d) => checkInside(d, abs))) continue;
        return `Sandbox: ${abs} is outside the working folder (${root}), and commands in this chat stay inside it. Use a path inside the working folder.`;
      }
    }
  }

  return '';
}

// Reconstruct clean command text for each parsed subcommand (for permission rule matching).
export function subcommandStrings(command, opts = {}) {
  const parsed = typeof command === 'string' ? parseShell(command, opts) : command;
  if (!parsed?.commands?.length) return [];
  return parsed.commands.map((c) => {
    const argvText = c.argv.join(' ').trim();
    const canonText = c.canonical && c.canonical !== c.baseName ? [c.canonical, ...c.argv.slice(1)].join(' ').trim() : '';
    return {
      text: argvText,
      canonicalText: canonText,
      raw: c.raw.trim(),
      baseName: c.baseName,
      canonical: c.canonical,
      redirections: c.redirections,
    };
  }).filter((x) => x.text);
}
