// Skills (SKILL.md guides): reading one with the fields other agent apps write too, the shell lines a guide may
// carry, and a check-up of every guide (/skill-doctor).
//
// Front matter Comedy Harness reads:
//   name, description (or when_to_use)       what the guide is for (the AI picks guides by these)
//   autoinvoke: false / disable-model-invocation: true
//                                            only used when you name it, never picked by the AI itself
//   allowed-tools                            tools that run without asking while the guide is in use (your own
//                                            guides only: a project's guide cannot hand itself permissions)
//   disallowed-tools                         tools the AI does not get while the guide is in use
//   model, effort                            the model and thinking level for a turn where you name the guide
//   context: fork (agent: <helper agent>)    the guide runs in a helper of its own; its report comes back
//   paths (or globs)                         files the guide is for: touching one points the AI to it
// A hooks.json next to SKILL.md holds hooks that apply while the guide is in use. A line with !`command` in the
// guide is replaced by that command's output when the guide is loaded (only when commands may run without asking).
import fs from 'node:fs';
import path from 'node:path';

export const SKILL_KEYS = new Set(['name', 'description', 'when_to_use', 'autoinvoke', 'disable-model-invocation', 'user-invocable', 'allowed-tools', 'disallowed-tools', 'model', 'effort', 'context', 'agent', 'paths', 'globs', 'argument-hint', 'license', 'version', 'metadata', 'compatibility', 'author', 'tags']);
const MAX_BODY = 25000;
// Other apps' tool names, as Comedy Harness's.
const TOOL_NAMES = { bash: 'run_command', powershell: 'run_command', shell: 'run_command', read: 'read_file', write: 'write_file', edit: 'edit_file', multiedit: 'multi_edit', grep: 'search_files', glob: 'search_files', ls: 'list_dir', webfetch: 'web_fetch', websearch: 'web_search', task: 'delegate_task', agent: 'delegate_task', todowrite: 'todo_write', notebookedit: 'notebook_edit' };
const EFFORTS = ['off', 'on', 'low', 'medium', 'high'];

// The front matter: "key: value", "key: [a, b]", a "- item" list, a folded ">-" / "|" block, nested maps skipped.
export function skillFront(text) {
  const m = /^---\n([\s\S]*?)\n---[ \t]*\n?([\s\S]*)$/.exec(text);
  if (!m) return { meta: {}, body: text, keys: [] };
  const meta = {}; const keys = [];
  const lines = m[1].split('\n');
  for (let i = 0; i < lines.length; i++) {
    const kv = /^([A-Za-z_][\w-]*):[ \t]*(.*)$/.exec(lines[i]);
    if (!kv) continue;
    const key = kv[1].toLowerCase(); let val = kv[2].trim(); keys.push(key);
    const more = [];
    while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || lines[i + 1].trim() === '')) more.push(lines[++i]);
    if (/^[>|][-+]?$/.test(val)) val = more.map((l) => l.trim()).filter(Boolean).join(val.startsWith('>') ? ' ' : '\n');
    else if (!val && more.some((l) => /^\s*-\s+/.test(l))) val = more.filter((l) => /^\s*-\s+/.test(l)).map((l) => l.replace(/^\s*-\s+/, '').trim().replace(/^["']|["']$/g, ''));
    else if (!val) val = '';
    else if (/^\[.*\]$/.test(val)) val = val.slice(1, -1).split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    else val = val.replace(/^["']|["']$/g, '');
    meta[key] = val;
  }
  return { meta, body: m[2], keys };
}

// allowed-tools / disallowed-tools as Comedy Harness tool names. "Bash(git status:*)" narrows a tool to some uses;
// Comedy Harness grants whole tools only, so such an entry is left out (never widened to the whole tool).
export function toolList(v) {
  const tools = []; const skipped = [];
  for (const raw of String(Array.isArray(v) ? v.join(',') : v || '').match(/[^\s,()]+(\([^)]*\))?/g) || []) {
    if (raw.includes('(')) { skipped.push(raw); continue; }
    tools.push(TOOL_NAMES[raw.toLowerCase()] || raw);
  }
  return { tools: [...new Set(tools)], skipped };
}
const listOf = (v) => (Array.isArray(v) ? v : String(v || '').split(',')).map((x) => String(x).trim()).filter(Boolean);
const yes = (v) => /^(true|yes|1|on)$/i.test(String(v ?? '').trim());

export function parseSkill(raw, filePath, source) {
  const text = String(raw || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'); // (the mark Notepad and PowerShell put first)
  const { meta, body: b, keys } = skillFront(text);
  const body = b.trim();
  const folder = path.basename(path.dirname(filePath));
  const name = String(meta.name || folder).trim() || folder;
  let description = String(Array.isArray(meta.description) ? meta.description.join(' ') : meta.description || meta.when_to_use || '').trim();
  if (!description && body) description = (body.split('\n').find((l) => l.trim() && !l.startsWith('#')) || '').trim().slice(0, 140);
  const allowed = toolList(meta['allowed-tools']);
  const disallowed = toolList(meta['disallowed-tools']);
  const hooksFile = path.join(path.dirname(filePath), 'hooks.json');
  return {
    name, description, path: filePath, source, folder, keys,
    autoinvoke: meta.autoinvoke !== undefined ? !/^(false|no|0|off)$/i.test(String(meta.autoinvoke)) : !yes(meta['disable-model-invocation']),
    allowedTools: allowed.tools, disallowedTools: disallowed.tools, skippedTools: [...allowed.skipped, ...disallowed.skipped],
    model: typeof meta.model === 'string' && meta.model !== 'inherit' ? meta.model : '',
    effort: EFFORTS.includes(String(meta.effort || '').toLowerCase()) ? String(meta.effort).toLowerCase() : '',
    badEffort: meta.effort && !EFFORTS.includes(String(meta.effort).toLowerCase()) ? String(meta.effort) : '',
    fork: String(meta.context || '').toLowerCase() === 'fork', agent: typeof meta.agent === 'string' ? meta.agent : '',
    paths: listOf(meta.paths || meta.globs),
    shell: new RegExp(SHELL_LINE.source).test(body),
    hooksFile: fs.existsSync(hooksFile) ? hooksFile : '',
    bodyLength: body.length,
    content: body.length > MAX_BODY ? `${body.slice(0, MAX_BODY)}\n…[guide cut off]` : body,
  };
}

// A guide's !`command` lines, each replaced by what the command printed (at most 6 per guide). run(cmd) answers
// the output, or throws with why it did not run.
// A command starts with a letter, a path or a variable, and the ! is not itself inside backticks: "`!`, `^`" in a
// guide's text is not one.
export const SHELL_LINE = /(?<![`\w])!`([A-Za-z.\/\\~$][^`\n]*)`/g;
export async function expandSkillShell(body, run) {
  const found = [...String(body).matchAll(SHELL_LINE)].slice(0, 6);
  let out = String(body);
  for (const m of found) {
    let text;
    try { text = String(await run(m[1].trim())).trim().slice(0, 6000); } catch (e) { text = `(not run: ${e.message})`; }
    out = out.replace(m[0], () => `\n\`\`\`\n$ ${m[1].trim()}\n${text}\n\`\`\`\n`);
  }
  return out;
}

// The check-up: [{ skill, level: 'problem' | 'warning' | 'note', text, args }]: text is an English template with {0},
// {1}… for args (the app shows it in your language; fill(f) gives it in English).
// skills: the guides as listed (in the order they win); shadowed: [{ name, path, by }] the ones a same-named guide
// hides; known(name): is this a Comedy Harness tool; modelOk(ref): can this model be used; agents: helper names.
export const fill = (f) => String(f.text).replace(/\{(\d+)\}/g, (_, i) => String(f.args?.[Number(i)] ?? ''));
export function doctorSkills(skills, shadowed = [], { known = () => true, modelOk = () => true, agents = [] } = {}) {
  const out = [];
  const say = (skill, level, text, ...args) => out.push({ skill, level, text, args });
  for (const s of skills) {
    if (!s.description) say(s.name, 'problem', 'It has no description, so the AI can’t tell when it fits. Add "description:" to its front matter.');
    else if (s.description.length < 25) say(s.name, 'warning', 'Its description (“{0}”) is very short: say what the guide does and when to use it.', s.description);
    else if (s.description.length > 1024) say(s.name, 'warning', 'Its description is {0} characters: keep it under 1024 (the body is for the details).', s.description.length);
    if (!s.bodyLength) say(s.name, 'problem', 'The guide has no text after its front matter.');
    if (s.bodyLength > MAX_BODY) say(s.name, 'warning', 'The guide is {0} characters; only the first {1} are read. Move details into files next to it and point to them.', s.bodyLength, MAX_BODY);
    if (s.folder && s.name !== s.folder && s.source !== 'builtin') say(s.name, 'note', 'Its name differs from its folder ({0}). It is found by “{1}”.', s.folder, s.name);
    if (!/^[a-z0-9][a-z0-9-]*$/.test(s.name)) say(s.name, 'warning', 'Names work best in lowercase letters, digits and dashes (like code-review).');
    const unknownKeys = (s.keys || []).filter((k) => !SKILL_KEYS.has(k));
    if (unknownKeys.length) say(s.name, 'note', 'Front matter Comedy Harness doesn’t use: {0}.', unknownKeys.join(', '));
    for (const t of [...(s.allowedTools || []), ...(s.disallowedTools || [])]) if (!known(t)) say(s.name, 'warning', '“{0}” in its tool lists isn’t a Comedy Harness tool (names like run_command, read_file, edit_file; Bash, Read and Edit are understood too).', t);
    if (s.skippedTools?.length) say(s.name, 'note', '{0}: tool entries narrowed with (…) are left out; Comedy Harness grants or takes away whole tools only.', s.skippedTools.join(', '));
    if (s.allowedTools?.length && s.source === 'workspace') say(s.name, 'warning', "allowed-tools is ignored here: a project’s guide can’t let tools run without asking. Copy it to your own guides (~/.agents/skills) to use it.");
    if (s.model && !modelOk(s.model)) say(s.name, 'warning', 'Its model “{0}” isn’t one Comedy Harness knows (write it as provider:model, like ollama:qwen2.5-coder:7b).', s.model);
    if (s.badEffort) say(s.name, 'warning', 'effort “{0}” isn’t one of off, on, low, medium, high.', s.badEffort);
    if (s.agent && !s.fork) say(s.name, 'note', 'It names a helper agent but has no "context: fork", so the agent isn’t used.');
    if (s.agent && s.fork && !agents.includes(s.agent)) say(s.name, 'warning', 'Its helper agent “{0}” doesn’t exist (Customizations → Helper Agents); the general helper runs it.', s.agent);
    if (s.shell) say(s.name, 'note', 'It runs !`command` lines when loaded: only when commands may run without asking in that chat; otherwise they are shown as not run.');
    if (s.hooksFile) {
      try { const j = JSON.parse(fs.readFileSync(s.hooksFile, 'utf8').replace(/^\uFEFF/, '')); if (!j || typeof j.hooks !== 'object') throw new Error('no "hooks" object'); say(s.name, 'note', s.source === 'workspace' ? 'Its hooks.json applies while the guide is in use, once you allow it (like the project’s hooks).' : 'Its hooks.json applies while the guide is in use.'); }
      catch (e) { say(s.name, 'problem', 'Its hooks.json can’t be read: {0}.', e.message); }
    }
    if (s.enabled === false) say(s.name, 'note', 'It is turned off (Customizations → Skills).');
  }
  for (const h of shadowed) {
    if (h.bySource === 'builtin') say(h.name, 'note', 'Comedy Harness’s own guide “{0}” is used; the copy at {1} isn’t read.', h.name, h.path);
    else say(h.name, 'warning', 'Two guides are called “{0}”: {1} is hidden by {2}. Rename one.', h.name, h.path, h.by);
  }
  return out;
}
