// The menus of "/" and "@" above the message box: what they list, what fits what you typed, and commands of mods,
// extensions and MCP servers. Moved out of public/app.js.
import { skillAbout } from '/toolabout.js';
import { commandsFor, findCommand, commandOf, isToneTag, searchCommands, groupCommands } from '/commands.js';
import { mentionAt, mentionKind, matching } from '/mentions.js';
import { phoneCommands, phonePrompts, phoneSkills } from '/phone.js';
import { t as T, many } from '/i18n.js';
import { numberImages } from '/plugins/imagetags.js';
import { chatView } from '/mods.js';
import { mcpPromptCmd, mcpPromptLine, mcpPromptArgs, mcpPromptMissing } from '/mcpprompts.js';

export function createSlashMenu({
  $, $$, agoText, api, baseName, commandGroups, commandRow, esc, extByWs, formDialog, hideSlash, hookLists, ic,
  isRunning, keepDraft, loadExtensions, MID_REPLY, mods, pickMention, renderMessages, send, shownTitle, state, toast,
  TOOL_DEFS, touch, uid, updateComposer, wsKey, wsName, live,
}) {
  const extCommandsOf = (s) => extByWs.get(wsKey(s?.workspace))?.commands || [];

  async function skillDoctor(s) {
    let r;
    try { r = await api(`/api/skills/doctor?workspace=${encodeURIComponent(s.workspace || '')}&tools=${encodeURIComponent(Object.keys(TOOL_DEFS).join(','))}`); } catch (e) { toast(e.message, true); return; }
    const LEVEL = { problem: T('Problem'), warning: T('Warning'), note: T('Note') };
    const by = new Map();
    for (const f of r.findings || []) (by.get(f.skill) || by.set(f.skill, []).get(f.skill)).push(f);
    const problems = (r.findings || []).filter((f) => f.level === 'problem').length;
    const lines = [`**${T('Skill Check-Up')}** · ${many(r.skills, '1 skill', '{0} skills')} · ${many((r.findings || []).length, '1 finding', '{0} findings')} · ${many(problems, '1 problem', '{0} problems')}`, ''];
    for (const [name, list] of by) lines.push(`- \`${name}\``, ...list.map((f) => `  - **${Object.hasOwn(LEVEL, f.level) ? LEVEL[f.level] : f.level}:** ${T(f.text, ...(f.args || []))}`));
    if (!by.size) lines.push(T('Every skill looks fine.'));
    s.messages.push({ id: uid(), role: 'assistant', content: lines.join('\n'), toolCalls: [], model: { name: 'skill-doctor' }, ts: Date.now() });
    touch(s); renderMessages();
  }

  // Everything that runs as /name in this chat: the app's commands (public/commands.js), your saved prompts, and what
  // plugins, mods, extensions and MCP servers add. own: its description is somebody's own words, never translated (the prompts that come with the app are).
  const ARGS_RE = /\$ARGUMENTS\b/;
  const savedCommand = (g) => (k) => ({ c: `/${k.name}`, g, d: k.description || (k.plugin ? T('A command from the plugin {0}', k.plugin) : T('Saved Prompt')), own: !!k.plugin, skill: true, ...(ARGS_RE.test(k.prompt || '') ? { need: true, next: 'what goes into the prompt' } : { next: 'anything to add' }) });
  const allCommands = () => [...phoneCommands(commandsFor('app')), ...phonePrompts(state.settings.skills || []).map(savedCommand('saved')),
    ...(state.customizations?.pluginCommands || []).map(savedCommand('plugins')),
    ...[...(state.modCommands || new Map())].map(([c, x]) => ({ c: `/${c}`, g: 'plugins', d: x.description || T('A command from the mod {0}', x.mod), own: true })),
    ...(state.current ? extCommandsOf(state.current).map((c) => ({ c: `/${c.name}`, g: 'plugins', d: c.description || '', own: true })) : []),
    ...(state.current ? mcpPromptList(state.current.workspace).map((p) => ({ c: mcpPromptCmd(p), g: 'mcp', d: p.description || T('A prompt from the MCP server {0}', p.server), own: true })) : [])];

  // How often each command was used, on this device: the ones you use most come first in the menu.
  const CMD_USE_KEY = 'ch.commands';
  let cmdUse = null;
  const commandUse = () => { if (!cmdUse) { try { cmdUse = JSON.parse(localStorage.getItem(CMD_USE_KEY) || '{}') || {}; } catch { cmdUse = {}; } } return cmdUse; };
  function noteCommand(name) {
    const x = name && findCommand(name, allCommands());
    if (!x) return;
    const u = commandUse(); u[x.c] = (Number(u[x.c]) || 0) + 1;
    try { localStorage.setItem(CMD_USE_KEY, JSON.stringify(u)); } catch { /* storage full or blocked */ }
  }

  // After "/calc " and nothing else yet: what can come next, shown in grey behind the caret.
  function commandHint(text) {
    if (!/^\/\S+ $/.test(text)) return '';
    const x = findCommand(text.trim(), allCommands());
    return x?.next ? T(x.next) : '';
  }
  // "/cmopact …" is no command here: the menu says so, with the ones it may have meant and a way to send it as it is.
  // Not for tone tags at the start (/s, /j), a path (/etc/hosts) or the name of one of your guides, which the AI knows.
  function looksUnknown(text) {
    const cmd = commandOf(text);
    if (!cmd || cmd.name.startsWith('/mcp__') || isToneTag(cmd.name)) return false;
    return !findCommand(cmd.name, allCommands()) && !(state.customizations?.skills || []).some((k) => `/${k.name}`.toLowerCase() === cmd.name.toLowerCase());
  }

  // MCP servers' prompts as commands: /mcp__<server>__<prompt> (lib/mcpservers.js mcpPrompts), per folder, read again
  // every 30 seconds at most.
  const mcpPromptCache = new Map(); // folder -> { at, list }
  function mcpPromptList(ws) {
    const k = wsKey(ws); const have = mcpPromptCache.get(k);
    if (!have || Date.now() - have.at > 30000) {
      mcpPromptCache.set(k, { at: Date.now(), list: have?.list || [] });
      api(`/api/mcp/prompts?workspace=${encodeURIComponent(ws || '')}`).then((r) => {
        const list = r.prompts || []; const news = JSON.stringify(list) !== JSON.stringify(have?.list || []);
        mcpPromptCache.set(k, { at: Date.now(), list });
        // The open list is drawn again only for new prompts (your place in it stays), and never over the "did you mean" note.
        if (news && /^\/\S*$/.test($('#input').value) && !$('#slash-menu:not(.hidden) [data-anyway]')) showSlash();
      }).catch(() => {});
    }
    return have?.list || [];
  }
  // The prompt's text for "/mcp__server__prompt …": its arguments as key=value, or the words in order (the last one
  // takes the rest); missing required ones are asked for. null: not an MCP prompt; '': nothing to send.
  async function mcpPromptText(s, text) {
    const m = mcpPromptLine(text);
    if (!m) return null;
    const p = mcpPromptList(s.workspace).find((x) => mcpPromptCmd(x) === m[0]);
    if (!p) { toast(T('There is no MCP prompt called {0} here.', m[0]), true); return ''; }
    const params = p.arguments || [];
    const args = mcpPromptArgs(m[1], params);
    const missing = mcpPromptMissing(params, args);
    if (missing.length) {
      const v = await formDialog(m[0], missing.map((a) => ({ key: a.name, label: a.description ? `${a.name}: ${a.description}` : a.name, required: true })), T('Use'));
      if (!v) return '';
      Object.assign(args, v);
    }
    const r = await api('/api/mcp/prompt', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, server: p.server, name: p.name, args }) }).catch((e) => ({ error: e.message }));
    if (r.error || !r.text) { toast(T('The MCP prompt didn’t load: {0}', r.error || T('it was empty')), true); return ''; }
    return r.text;
  }
  function findSkill(text) {
    const cmd = text.split(/\s+/)[0];
    if (!cmd.startsWith('/')) return null;
    return (state.settings.skills || []).find((k) => `/${k.name}` === cmd) || (state.customizations?.pluginCommands || []).find((k) => `/${k.name}` === cmd) || null;
  }

  // A mod's slash command: its answer is the prompt to send, or { reply } shown without the AI. null: not one.
  async function modCommand(s, text) {
    const m = String(text).match(/^\/([\w-]+)(?:\s+([\s\S]*))?$/);
    const c = m && state.modCommands?.get(m[1]);
    if (!c) return null;
    const ans = await mods.emit(`command:${m[1]}`, { args: (m[2] || '').trim(), chat: chatView(s) }, { wait: 8000, only: c.mod });
    const v = ans[0]?.value;
    if (typeof v === 'string' && v.trim()) return v;
    if (v && typeof v === 'object' && v.reply) { s.messages.push({ id: uid(), role: 'assistant', content: String(v.reply).slice(0, 20000), toolCalls: [], model: { name: c.mod }, ts: Date.now() }); touch(s); renderMessages(); }
    return '';
  }
  // Server extension slash commands & /reload (Step 31, lib/extensions.js).
  async function extCommand(s, text) {
    const m = String(text).match(/^\/([a-zA-Z0-9_:-]+)(?:\s+([\s\S]*))?$/);
    if (!m) return null;
    if (m[1] === 'reload') {
      const r = await api('/api/reload', { method: 'POST', body: JSON.stringify({ workspace: s.workspace || '' }) }).catch(() => null);
      hookLists.clear();
      extByWs.clear();
      if (r?.customizations) state.customizations = r.customizations;
      await loadExtensions(s.workspace || '');
      return '';
    }
    const have = extByWs.get(wsKey(s.workspace));
    if (!have) await loadExtensions(s.workspace || '');
    const c = extCommandsOf(s).find((x) => x.name === m[1]);
    if (!c) return null;
    const r = await api('/api/extensions/command', { method: 'POST', body: JSON.stringify({ name: c.name, args: (m[2] || '').trim(), workspace: s.workspace || '', sessionId: s.id }) }).catch(() => null);
    if (!r?.found) return null;
    if (typeof r.prompt === 'string' && r.prompt.trim()) return r.prompt;
    if (r.reply) { s.messages.push({ id: uid(), role: 'assistant', content: String(r.reply).slice(0, 20000), toolCalls: [], model: { name: c.extension || 'extension' }, ts: Date.now() }); touch(s); renderMessages(); }
    return '';
  }
  function showSlash() {
    const input = $('#input');
    const v = input.value;
    const menu = $('#slash-menu');
    // (a name with spaces: the words after "@" count as long as the menu still found something for them, and after "@chat:")
    const at = state.current ? mentionAt(v, input.selectionStart) : null;
    const picked = at && live.pickedAt?.start === at.start && v.startsWith(live.pickedAt.text, at.start) && input.selectionStart >= at.start + live.pickedAt.text.length; // what follows a picked name is your sentence
    if (at && !picked && (!at.spaced || live.menuOpen?.start === at.start || mentionKind(at.q).kind)) { showMentions(at); return; }
    if (!/^\/\S*$/.test(v)) { hideSlash(); return; }
    live.mentionSeq++; live.menuOpen = null;
    const all = allCommands();
    const q = v.slice(1);
    if (q) {
      const items = searchCommands(all, q, { tr: T, used: commandUse() });
      if (!items.length) { hideSlash(); return; }
      menu.innerHTML = items.map((x) => commandRow(x)).join('');
    } else { // everything, in groups, with the ones you use most on top
      const used = all.filter((x) => commandUse()[x.c] > 0).sort((a, b) => commandUse()[b.c] - commandUse()[a.c]).slice(0, 5);
      const now = state.current && isRunning(state.current.id) ? MID_REPLY.map((c) => findCommand(c)).filter(Boolean) : [];
      const groups = [...(now.length ? [{ title: 'While the AI Works', items: now }] : []), ...(used.length ? [{ title: 'You use these most', items: used }] : []), ...groupCommands(all, commandGroups())];
      menu.innerHTML = groups.map((g) => `<div class="m-group"><span>${esc(T(g.title))}</span><small>${g.items.length}</small></div>${g.items.map((x) => commandRow(x)).join('')}`).join('');
    }
    menu.scrollTop = 0;
    $('.m-item', menu)?.classList.add('sel');
    menu.classList.remove('hidden');
  }

  // How many of each group the "@" menu shows at first, and how many more each press of Show more brings.
  const MENTION_STEP = { file: [10, 20], folder: [5, 10], image: [5, 10], artifact: [5, 10], note: [5, 10], skill: [5, 10], rule: [5, 10], terminal: [5, 10], chat: [5, 5] };
  async function showMentions(at, grown = '') {
    const seq = ++live.mentionSeq;
    const menu = $('#slash-menu');
    const s = state.current;
    if (!s) return;
    const { kind, needle } = mentionKind(at.q);
    if (!live.menuOpen || live.menuOpen.start !== at.start || live.menuOpen.q !== at.q) live.menuOpen = { start: at.start, q: at.q, shown: {} };
    const here = live.menuOpen;
    const most = (k) => here.shown[k] || (kind === k ? 20 : MENTION_STEP[k][0]);
    const want = (k) => !kind || kind === k;
    const wantTerms = kind === 'terminal' || (!kind && (!needle || 'terminal'.startsWith(needle)));
    const [fsRes, termRes, noteRes] = await Promise.all([
      !kind && s.mode !== 'chat' ? api('/api/fs/files', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, q: needle, files: most('file'), folders: most('folder') }) }).catch(() => null) : null,
      // @terminal: the last lines of one of your terminals (the Terms pane), ANSI codes removed (lib/terms.js recent).
      wantTerms ? api('/api/terms').catch(() => null) : null,
      want('note') ? api(`/api/obsidian/names?workspace=${encodeURIComponent(s.workspace || '')}&q=${encodeURIComponent(needle)}&limit=${most('note')}`).catch(() => null) : null,
    ]);
    if (seq !== live.mentionSeq || state.current?.id !== s.id) return;
    const cust = state.customizations || {};
    const listed = (k, list, nameOf) => { const hits = want(k) ? matching(list, needle, nameOf) : []; return { rows: hits.slice(0, most(k)), total: hits.length }; };
    const pics = [...numberImages(s.messages)].map(([a, no]) => ({ a, no })).sort((a, b) => b.no - a.no);
    const groups = [
      { k: 'folder', title: T('Folders'), rows: fsRes?.folders || [], total: fsRes?.folderCount || 0, row: (d) => ({ val: d, icon: 'folder', text: d }) },
      { k: 'file', title: T('Files in {0}', wsName(s.workspace)), rows: fsRes?.files || [], total: fsRes?.fileCount || 0, row: (f) => ({ val: f, text: f }) },
      { k: 'image', title: T('Pictures in This Chat (@image)'), ...listed('image', pics, (x) => `${x.no} image ${T('Image {0}', x.no)} ${x.a.name}`), row: (x) => ({ val: String(x.no), img: x.a, text: T('Image {0}', x.no), small: x.a.name }) },
      { k: 'artifact', title: T('Artifacts (@artifact:)'), ...listed('artifact', [...(s.artifacts || [])].reverse().map((a) => ({ a })), (x) => x.a.title), row: (x) => ({ val: String(s.artifacts.indexOf(x.a)), label: x.a.title, icon: 'sparkles', text: x.a.title, small: x.a.type === 'file' ? x.a.fileType || 'file' : x.a.type }) },
      { k: 'note', title: T('Notes in {0} (@note:)', noteRes?.vault || 'Obsidian'), rows: noteRes?.notes || [], total: noteRes?.total || 0, row: (n) => ({ val: n.rel, label: n.name, icon: 'note', text: n.name, small: n.folder }) },
      { k: 'skill', title: T('Skills (@skill:)'), ...listed('skill', phoneSkills(cust.skills || []), (k) => k.name), row: (k) => ({ val: k.name, icon: 'zap', text: `skill:${k.name}`, small: skillAbout(k, T), tip: true }) },
      { k: 'rule', title: T('Rules (@rule:)'), ...listed('rule', cust.rules || [], (r) => r.name), row: (r) => ({ val: r.name, icon: 'bookmark', text: `rule:${r.name}` }) },
      { k: 'terminal', title: T('Terminals (@terminal)'), ...listed('terminal', wantTerms && !(kind || !needle) ? (termRes?.terms || []).map((t) => ({ ...t, any: true })) : termRes?.terms || [], (t) => (t.any ? needle : t.name || t.id)), row: (t) => ({ val: t.id, label: t.name || t.id, icon: 'terminal', text: `terminal:${t.name || t.id}`, small: t.cwd || '' }) },
      { k: 'chat', title: T('Past Chats (@chat:)'), ...listed('chat', (state.sessions || []).filter((x) => x.id !== s.id), (c) => shownTitle(c.title) || T('Untitled')), row: (c) => ({ val: c.id, label: shownTitle(c.title) || T('Untitled'), icon: 'layers', text: `chat:${shownTitle(c.title) || T('Untitled')}`, small: c.updated ? agoText(c.updated) : '' }) },
    ].filter((g) => g.rows.length);
    // "@app.js " typed to the end: that is the name, and the sentence goes on.
    const whole = !at.quoted && needle && /\s$/.test(at.q) && groups.some((g) => g.rows.some((x) => { const r = g.row(x); return [r.val, r.label, baseName(r.val)].some((v) => v && String(v).toLowerCase() === needle); }));
    if (!groups.length || whole) { menu.classList.add('hidden'); live.menuOpen = null; return; }
    const wasAt = grown ? menu.scrollTop : 0;
    const before = grown ? $$(`.m-item[data-mtype="${grown}"]`, menu).length : 0;
    menu.innerHTML = groups.map((g) => `<div class="m-group"><span class="notranslate">${esc(g.title)}</span><small class="notranslate">${esc(g.rows.length < g.total ? T('{0} of {1}', g.rows.length, g.total) : String(g.total))}</small></div>`
      + g.rows.map((x) => { const r = g.row(x); return `<div class="m-item" data-mtype="${g.k}" data-mval="${esc(r.val)}"${r.label ? ` data-mlabel="${esc(r.label)}"` : ''}><span class="notranslate">${r.img ? `<img class="m-pic" src="data:${esc(r.img.mime)};base64,${esc(r.img.data)}" alt=""> ` : r.icon ? `${ic(r.icon, 'inl')} ` : ''}${esc(r.text)}</span>${r.small ? `<small class="notranslate"${r.tip ? ` data-tip="${esc(r.small)}"` : ''}>${esc(r.small)}</small>` : ''}</div>`; }).join('')
      + (g.rows.length < g.total ? `<div class="m-item m-more" data-more="${g.k}"><span>${esc(T('Show {0} More', Math.min(MENTION_STEP[g.k][1], g.total - g.rows.length)))}</span></div>` : '')).join('');
    // After Show more, the first new one is marked and the list stays where it was.
    const sel = grown ? $$(`.m-item[data-mtype="${grown}"]`, menu)[before] : null;
    (sel || $('.m-item', menu))?.classList.add('sel');
    menu.classList.remove('hidden');
    menu.scrollTop = wasAt;
    sel?.scrollIntoView({ block: 'nearest' });
  }

  // Whether a row of the "@" menu still fits what is typed now: the list comes a moment after the letters, and a fast
  // "@app.js please fix" + Enter is a message then, not a pick from the list for "@app.js".
  function stillFits(it) {
    if (!it.dataset.mval) return true;
    const input = $('#input'); const at = mentionAt(input.value, input.selectionStart);
    if (!at) return false;
    const { kind, needle } = mentionKind(at.q);
    if (kind && kind !== it.dataset.mtype) return false;
    const name = `${it.dataset.mtype} ${it.dataset.mval} ${it.dataset.mlabel || ''} ${it.textContent}`.toLowerCase();
    return needle.split(/\s+/).every((w) => name.includes(w));
  }
  // What picking a row of the "/" or "@" menu does. how: 'enter', 'tab' or 'click'.
  function pickMenuItem(it, how) {
    const input = $('#input');
    if (it.dataset.more) {
      const k = it.dataset.more; const at = mentionAt(input.value, input.selectionStart);
      if (!live.menuOpen || !at || !Object.hasOwn(MENTION_STEP, k)) { hideSlash(); return; }
      live.menuOpen.shown[k] = $$(`.m-item[data-mtype="${k}"]`).length + MENTION_STEP[k][1];
      showMentions(at, k); input.focus(); return;
    }
    if (it.dataset.anyway) { hideSlash(); send({ anyway: true, queue: true }); return; }
    if (it.dataset.mval) { pickMention(it); return; }
    const x = findCommand(it.dataset.cmd, allCommands());
    if (!x) return;
    // One that needs more words waits in the box with a grey hint of what comes next. So does every one picked with Tab,
    // or while a reply is being written (so nothing is stopped). The others run at once.
    if (how === 'tab' || x.need || it.dataset.rest || (state.current && isRunning(state.current.id))) {
      input.value = `${x.c} ${it.dataset.rest || ''}`; input.selectionStart = input.selectionEnd = input.value.length;
      hideSlash(); input.focus(); updateComposer(); keepDraft(); return;
    }
    input.value = x.c; hideSlash(); send({ queue: true });
  }

  return {
    allCommands, commandHint, extCommand, findSkill, looksUnknown, mcpPromptText, modCommand, noteCommand, pickMenuItem,
    showSlash, skillDoctor, stillFits,
  };
}
