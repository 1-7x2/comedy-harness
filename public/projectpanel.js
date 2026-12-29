// The project panel at the top of the Tasks tab, after T3 Code's thread details panel (MIT; written anew here):
//   - where the chat runs (this PC's name or the environment) and its workspace (the folder, a worktree, a branch);
//   - Tools: how many the model has in this chat, opening the list of them (public/toolswindow.js);
//   - Open In <editor>, with the editors found on this PC;
//   - project scripts: Run <script>, Add project script, scripts from package.json to import;
//   - the branch, the chat's pull requests (the branch's own first, "Show N more"), Commit & push and its menu;
//   - Changes vs origin/main with + and - counts, opening every changed file's diff.
// Right-click it for "Choose What to Show". The server half is lib/projectpanel.js; app.js gives the context (ctx).

import { many, tl as Tl } from './i18n.js';
import { cursorLater } from './bykeys.js';
import { windowTurn } from './windowturn.js';
const enc = encodeURIComponent;
const TTL = 12000; // the panel's facts are asked again after this long (the Tasks tab redraws often while a job runs)
const cache = new Map(); // workspace -> { at, data, prs, loading }
const expanded = new Map(); // chat id -> the pull request list shows them all
let editors = null; // { at, list, preferred }

export const PANEL_ITEMS = [
  ['environment', 'Environment'], ['tools', 'Tools'], ['openIn', 'Open In'], ['scripts', 'Project Scripts'],
  ['branch', 'Branch'], ['pullRequests', 'Pull Requests'], ['gitActions', 'Git Actions'], ['changes', 'Changes'],
];
const SCRIPT_ICON = { play: 'play', test: 'flask', lint: 'list-check', build: 'hammer', debug: 'bug', configure: 'gear' };
const SCRIPT_ICON_NAMES = { play: 'Run', test: 'Test', lint: 'Lint', build: 'Build', debug: 'Debug', configure: 'Set Up' };
const FILE_MANAGERS = new Set(['File Explorer', 'Finder', 'Files']);
const wsOf = (s) => (s && !s.noFolder ? String(s.workspace || '') : '');
const remoteWs = (ws) => /^(ssh|wsl|docker|devcontainer):/i.test(ws);
const lastScriptKey = (root) => `ch-pp-script:${String(root || '').toLowerCase()}`;

// What the panel knows about a folder is out of date (after a commit, a push, a branch switch…): the next draw asks
// again, showing the old facts until the new ones come (no flicker).
export function forgetProjectPanel(ws) {
  for (const [k, c] of cache) if (!ws || k === ws) cache.set(k, { ...c, at: 0 });
}

// The panel's box for the Tasks tab (filled by renderProjectPanel right after).
export const projectPanelBox = (s) => `<div class="pp-card" id="proj-panel" data-chat="${String(s?.id || '').replace(/"/g, '')}"></div>`;

export async function renderProjectPanel(ctx, { force = false } = {}) {
  const { s } = ctx;
  const ws = wsOf(s);
  const key = ws || '(none)';
  let c = cache.get(key);
  draw(ctx, c?.data || { host: ctx.host?.() || '', loading: true }, c?.prs || []);
  if (!editors || Date.now() - editors.at > 300000) loadEditors(ctx);
  if (!force && c && (c.loading || Date.now() - c.at < TTL)) return;
  const seq = (c?.seq || 0) + 1;
  c = { ...(c || {}), loading: true, seq }; cache.set(key, c);
  const data = await ctx.api(`/api/project/panel?workspace=${enc(ws)}`).catch((e) => ({ host: ctx.host?.() || '', error: e.message }));
  if (cache.get(key)?.seq !== seq) return;
  c = { ...cache.get(key), at: Date.now(), data, loading: false };
  cache.set(key, c);
  draw(ctx, data, c.prs || []);
  if (data.isRepo && data.github) {
    const prs = await loadPrs(ctx, ws, data).catch(() => c.prs || []);
    if (cache.get(key)?.seq !== seq) return;
    c = { ...cache.get(key), prs };
    cache.set(key, c);
    draw(ctx, data, prs);
  }
}

async function loadEditors(ctx) {
  editors = { at: Date.now(), list: editors?.list || [], preferred: editors?.preferred || '' };
  const r = await ctx.api('/api/project/editors').catch(() => null);
  if (r?.editors) { editors = { at: Date.now(), list: r.editors, preferred: r.preferred || '' }; ctx.redraw(); }
}

// The chat's pull requests: the branch's own (with its checks), then the ones the chat linked to or opened (their
// GitHub addresses in its messages and tool results), newest first.
async function loadPrs(ctx, ws, data) {
  const [own, linked] = [ctx.api(`/api/git/prs/branch?workspace=${enc(ws)}`).catch(() => null), ctx.prLinks(`${data.github.owner}/${data.github.repo}`)];
  const branchPr = (await own)?.pr || null;
  const nums = linked.filter((n) => n !== branchPr?.number).slice(0, 10);
  const more = nums.length ? ((await ctx.api(`/api/git/prs/brief?workspace=${enc(ws)}&numbers=${nums.join(',')}`).catch(() => null))?.prs || []) : [];
  const byNum = new Map(more.map((p) => [p.number, p]));
  return [...(branchPr ? [branchPr] : []), ...nums.map((n) => byNum.get(n)).filter(Boolean)];
}

// ---------------------------------------------------------------- drawing
const row = (id, inner, { cls = '', tip = '', attrs = '' } = {}, esc) => `<button type="button" class="pp-row${cls ? ` ${cls}` : ''}"${id ? ` id="${id}"` : ''}${tip ? ` title="${esc(tip)}"` : ''}${attrs}>${inner}</button>`;
const split = (id, primary, { tip = '', moreTip = '', disabled = false, cls = '' } = {}, ctx) => `<div class="pp-split${cls ? ` ${cls}` : ''}" id="${id}-g">
    <button type="button" class="pp-row pp-primary${disabled ? ' pp-off' : ''}" id="${id}" data-pop${tip ? ` title="${ctx.esc(tip)}"` : ''}>${primary}</button><span class="pp-sep" aria-hidden="true"></span>
    <button type="button" class="pp-row pp-secondary" id="${id}-more" title="${ctx.esc(moreTip)}" aria-label="${ctx.esc(moreTip)}" aria-haspopup="menu" data-pop>${ctx.ic('chev')}</button></div>`;
const label = (text, nt = false, esc) => `<span class="pp-label${nt ? ' notranslate' : ''}">${esc(text)}</span>`;

function hiddenSet(ctx) { return new Set(ctx.settings().projectPanelHidden || []); }

function draw(ctx, data, prs) {
  const box = document.getElementById('proj-panel');
  if (!box || box.dataset.chat !== String(ctx.s?.id || '')) return;
  const { s, esc, T, ic } = ctx;
  const ws = wsOf(s);
  const hide = hiddenSet(ctx);
  const local = !!data.folder && !remoteWs(ws);
  const b1 = []; const b2 = [];
  // Where the chat runs: the environment's name, the remote host, or this PC.
  if (!hide.has('environment')) {
    const mode = s.checkoutMode || 'local';
    const name = s.environmentName || (remoteWs(ws) ? remoteHost(ws) : '') || data.host || '';
    const wsIcon = !ws ? 'folder-off' : mode === 'worktree' ? 'folder-git' : 'folder';
    const wsTip = !ws ? T('No Project Folder') : mode === 'worktree' ? T('Git Worktree: {0}', ws) : ws;
    b1.push(row('pp-env', `${ic('server')}${label(name || T('This PC'), !!name, esc)}<span class="pp-trail" title="${esc(wsTip)}" data-keep="title">${ic(wsIcon)}</span>`, { tip: T('Where This Chat Runs'), attrs: ' aria-haspopup="menu" data-pop' }, esc));
  }
  // The tools the model has in this chat.
  if (!hide.has('tools') && ctx.openTools) {
    const n = ctx.toolCount(() => ctx.redraw());
    b1.push(row('pp-tools', `${ic('hammer')}${label(T('Tools'), false, esc)}${n ? `<span class="pp-n notranslate">${esc(ctx.num(n))}</span>` : ''}`, { tip: T('What the AI can use in this chat'), attrs: ' aria-haspopup="dialog"' }, esc));
  }
  // Open in <editor>.
  const eds = editors?.list || [];
  if (!hide.has('openIn') && local && eds.length) {
    const ed = pickEditor(ctx);
    b1.push(split('pp-open', `${ic(ed.id === 'explorer' ? 'folder' : 'code')}${label(T('Open in {0}', edName(ed, T)), false, esc)}`, { tip: data.folder, moreTip: T('Choose an Editor') }, ctx));
  }
  // Project scripts.
  if (!hide.has('scripts') && local) {
    const scripts = data.scripts || [];
    const imports = importable(data);
    if (scripts.length) {
      const sc = primaryScript(data);
      b1.push(split('pp-script', `${ic(SCRIPT_ICON[sc.icon] || 'play')}${label(sc.name, true, esc)}`, { tip: T('Run {0}', sc.name), moreTip: T('Script Actions') }, ctx));
    } else if (imports.length) {
      b1.push(split('pp-script', `${ic('wrench')}${label(T('Actions'), false, esc)}`, { tip: T('Project Actions'), moreTip: T('Choose Project Action') }, ctx));
    } else b1.push(row('pp-script-add', `${ic('plus')}${label(T('Add Project Script'), false, esc)}`, {}, esc));
  }
  if (data.isRepo && local) {
    if (!hide.has('branch')) b2.push(row('pp-branch', `${ic('git-branch')}${label(data.branch || T('No Branch'), !!data.branch, esc)}<span class="pp-chev">${ic('chev')}</span>`, { cls: 'pp-select', tip: T('Switch Branch'), attrs: ' aria-haspopup="dialog"' }, esc));
    if (!hide.has('pullRequests') && prs.length) b2.push(prRows(ctx, prs));
    if (!hide.has('gitActions')) {
      const q = quickAction(data, prs, T);
      b2.push(split('pp-git', `${ic(q.icon)}${label(q.label, false, esc)}`, { tip: q.disabled ? q.hint : q.label, moreTip: T('Git Actions'), disabled: q.disabled }, ctx));
    }
    if (!hide.has('changes') && data.changes) {
      const ch = data.changes;
      const tip = ch.files?.length ? ch.files.map((f) => `${f.path}  +${f.add} -${f.del}`).join('\n') + (ch.count > ch.files.length ? `\n${T('…and {0} more', ch.count - ch.files.length)}` : '') : T('No Changes');
      b2.push(row('pp-changes', `${ic('file-diff')}<span class="pp-ch"><span class="pp-ch-name">${esc(T('Changes'))}</span><span class="pp-ch-base notranslate">${esc(ch.base ? T('vs {0}', ch.base) : T('Uncommitted'))}</span><span class="pp-ch-n notranslate"><span class="${ch.add ? 'pp-add' : ''}">+${fmtCount(ch.add)}</span><span class="${ch.del ? 'pp-del' : ''}">-${fmtCount(ch.del)}</span></span></span>`, { tip, attrs: ' data-keep="title"' }, esc));
    }
  }
  let html = [b1, b2].filter((b) => b.length).map((b) => `<div class="pp-block">${b.join('')}</div>`).join('');
  if (!html) html = `<div class="pp-block">${row('pp-choose', `${ic('sliders')}${label(T('Choose What to Show'), false, esc)}`, { attrs: ' data-pop' }, esc)}</div>`;
  if (box.dataset.html === html) return; // nothing new: the open menu and the hover stay
  box.dataset.html = html;
  box.innerHTML = html;
  wire(box, ctx, data, prs);
}

const fmtCount = (n) => (n >= 10000 ? `${Math.round(n / 1000)}k` : String(n || 0));
const remoteHost = (ws) => String(ws).replace(/^(ssh|wsl|docker|devcontainer):\/*/i, '').replace(/^[^@/]*@/, '').split(/[/:\\]/)[0] || ws;
const edName = (ed, T) => (FILE_MANAGERS.has(ed.name) ? T(ed.name) : ed.name);
function pickEditor(ctx) {
  const list = editors?.list || [];
  const want = ctx.settings().openInEditor || editors?.preferred || '';
  return list.find((e) => e.id === want) || list.find((e) => e.id !== 'explorer') || list[0];
}
function importable(data) {
  const have = data.scripts || [];
  return (data.fileScripts || []).filter((f) => !have.some((x) => x.command === f.command || x.name.toLowerCase() === f.name.toLowerCase()));
}
function primaryScript(data) {
  const list = data.scripts || [];
  let last = ''; try { last = localStorage.getItem(lastScriptKey(data.root)) || ''; } catch { /* none */ }
  return list.find((x) => x.id === last) || list[0];
}

// A pull request's state as one small icon: merged (accent), checks passing / failing / running, closed, draft.
function prTone(pr) {
  if (pr.state === 'merged') return ['accent', 'git-merge'];
  if (pr.state === 'closed') return ['muted', 'x'];
  const FAIL = new Set(['failure', 'error', 'cancelled', 'timed_out', 'action_required', 'startup_failure', 'stale']);
  const PASS = new Set(['success', 'completed', 'neutral', 'skipped']);
  let failed = 0; let pending = 0; let passed = 0;
  for (const c of pr.checks || []) { const v = String(c.state || c.conclusion || c.status || '').toLowerCase(); if (FAIL.has(v)) failed++; else if (PASS.has(v)) passed++; else pending++; }
  if (failed) return ['bad', 'x'];
  if (pending) return ['wait', 'clock'];
  if (passed) return ['ok', 'circle-check'];
  return pr.draft ? ['muted', 'circle-dot'] : ['muted', 'circle'];
}
function prStatusText(pr, T) {
  if (pr.state === 'merged') return T('Merged');
  if (pr.state === 'closed') return T('Closed');
  const [tone] = prTone(pr);
  return tone === 'bad' ? T('Checks Failing') : tone === 'wait' ? T('Checks Running') : tone === 'ok' ? T('Checks Passing') : pr.draft ? T('Draft') : T('No Checks');
}
function prRows(ctx, prs) {
  const { s, esc, T, ic } = ctx;
  const open = expanded.get(s.id) === true;
  const shown = open ? prs : prs.slice(0, 1);
  const rows = shown.map((p) => {
    const [tone, icon] = prTone(p);
    return row('', `${ic('git-pr')}<span class="pp-pr-text notranslate">${esc(p.title || '')}</span><span class="pp-pr-meta"><span class="pp-pr-num notranslate">#${esc(p.number)}</span><span class="pp-tone pp-tone-${tone}">${ic(icon)}</span></span>`, { cls: 'pp-multi pp-pr', tip: `${T('Pull Request #{0}', p.number)} · ${prStatusText(p, T)}`, attrs: ` data-pr="${Number(p.number)}" data-keep="title"` }, esc);
  }).join('');
  const rest = prs.length - 1;
  const more = rest > 0 ? row('pp-pr-more', `${ic('chev', open ? 'pp-up' : '')}${label(open ? T('Show Less') : T('Show {0} More', rest), false, esc)}`, { cls: 'pp-more', attrs: ` aria-expanded="${open}"` }, esc) : '';
  return rows + more;
}

// The Commit & push button's action now, after T3 Code's quick action: commit (and push, and open a pull request)
// when there are changes; else push, pull or create a pull request; else what is in the way, as its tooltip.
export function quickAction(d, prs = [], T = (x) => x) {
  const hasPr = prs.some((p) => p.state === 'open' && p.head === d.branch);
  const isDefault = !!d.branch && d.branch === d.defaultBranch;
  const canPr = !!d.github;
  const off = (label, hint, icon = 'git-commit') => ({ label: T(label), hint: T(hint), disabled: true, kind: 'hint', icon });
  if (!d.branch || d.branch === 'HEAD') return off('Commit', 'Check out a branch before you commit or push.');
  if (d.dirty > 0) {
    if (d.behind > 0 || !d.hasOrigin) return { label: T('Commit'), kind: 'commit', icon: 'git-commit' };
    if (hasPr || isDefault || !canPr) return { label: T('Commit & Push'), kind: 'commit_push', icon: 'cloud-up' };
    return { label: T('Commit, Push & PR'), kind: 'commit_push_pr', icon: 'git-pr' };
  }
  if (!d.upstream) {
    if (!d.hasOrigin) return off('Commit', 'Add an “origin” remote before you push.');
    if (!(d.aheadOfDefault > 0) && !isDefault) return hasPr ? off('Commit', 'The branch is up to date. Nothing to do.') : off('Push', 'No commits to push yet', 'cloud-up');
    if (hasPr || isDefault || !canPr) return { label: T('Push'), kind: 'push', icon: 'cloud-up' };
    return { label: T('Push & Create PR'), kind: 'create_pr', icon: 'git-pr' };
  }
  if (d.ahead > 0 && d.behind > 0) return off('Sync Branch', 'The branch and its remote have both changed. Pull (merge or rebase) first.', 'refresh');
  if (d.behind > 0) return { label: T('Pull'), kind: 'pull', icon: 'download' };
  if (d.ahead > 0) {
    if (hasPr || isDefault || !canPr) return { label: T('Push'), kind: 'push', icon: 'cloud-up' };
    return { label: T('Push & Create PR'), kind: 'create_pr', icon: 'git-pr' };
  }
  if (!hasPr && canPr && !isDefault && d.aheadOfDefault > 0) return { label: T('Create PR'), kind: 'create_pr', icon: 'git-pr' };
  return off('Commit', 'The branch is up to date. Nothing to do.');
}
// The Git actions menu: Commit, Push, Create PR, each with why it can't run now.
function gitMenu(d, prs, T, ic) {
  const hasPr = prs.some((p) => p.state === 'open' && p.head === d.branch);
  const branch = !!d.branch && d.branch !== 'HEAD';
  const commitWhy = !branch ? 'Check out a branch before you commit or push.' : !(d.dirty > 0) ? 'Nothing to commit: no files changed.' : '';
  const pushWhy = !branch ? 'Check out a branch before you commit or push.' : d.behind > 0 ? 'The branch is behind its remote. Pull first.' : !d.upstream && !d.hasOrigin ? 'Add an “origin” remote before you push.' : !(d.ahead > 0) && d.upstream ? 'No commits to push yet' : !d.upstream && !(d.aheadOfDefault > 0) ? 'No commits to push yet' : '';
  const prWhy = !d.github ? 'This project has no GitHub origin remote.' : hasPr ? 'This branch has an open pull request already.' : !branch ? 'Check out a branch before you commit or push.' : d.branch === d.defaultBranch ? 'You are on the default branch: make a branch for the pull request first.' : !(d.aheadOfDefault > 0) ? 'No commits to put in a pull request yet' : '';
  return [
    { key: 'commit', icon: ic('git-commit'), label: T('Commit'), disabled: !!commitWhy, desc: commitWhy ? T(commitWhy) : '' },
    { key: 'push', icon: ic('cloud-up'), label: T('Push'), disabled: !!pushWhy, desc: pushWhy ? T(pushWhy) : '' },
    ...(d.github ? [{ key: 'create_pr', icon: ic('git-pr'), label: T('Create PR'), disabled: !!prWhy, desc: prWhy ? T(prWhy) : '' }] : []),
    ...(d.upstream ? [{ sep: true }, { key: 'pull', icon: ic('download'), label: T('Pull'), disabled: !(d.behind > 0), desc: d.behind > 0 ? '' : T('Up to date with its remote.') }] : []),
  ];
}

// ---------------------------------------------------------------- events
function wire(box, ctx, data, prs) {
  const { s, T, ic, toast } = ctx;
  const ws = wsOf(s);
  const $ = (sel) => box.querySelector(sel);
  const redrawSoon = () => { forgetProjectPanel(ws); ctx.redraw(true); };
  $('#pp-env') && ($('#pp-env').onclick = (e) => envMenu(e.currentTarget, ctx, data));
  $('#pp-env') && ($('#pp-env').oncontextmenu = (e) => {
    if (!ws) return;
    e.preventDefault(); e.stopPropagation();
    popAtPoint(ctx, e.clientX, e.clientY, [{ key: 'copy', icon: ic('copy'), label: T('Copy Full Path') }], async () => { try { await navigator.clipboard.writeText(ws); toast(T('Copied path')); } catch { toast(T('Couldn’t copy'), true); } });
  });
  if ($('#pp-tools')) $('#pp-tools').onclick = () => ctx.openTools();
  // Open in
  if ($('#pp-open')) {
    $('#pp-open').onclick = () => openIn(ctx, data, pickEditor(ctx));
    $('#pp-open-more').onclick = (e) => {
      const cur = pickEditor(ctx);
      ctx.popMenu(e.currentTarget, (editors?.list || []).map((ed) => ({ key: ed.id, ed, icon: ic(ed.id === 'explorer' ? 'folder' : 'code'), label: edName(ed, T), nt: !FILE_MANAGERS.has(ed.name), sel: ed.id === cur?.id })), (it) => {
        if (editors) editors.preferred = it.ed.id;
        Promise.resolve(ctx.putSettings({ openInEditor: it.ed.id })).catch((err) => toast(err.message, true));
        openIn(ctx, data, it.ed);
        ctx.redraw();
      }, { cls: 'pp-pop' });
    };
  }
  // Project scripts
  if ($('#pp-script-add')) $('#pp-script-add').onclick = () => scriptDialog(ctx, data, null);
  if ($('#pp-script')) {
    const scripts = data.scripts || [];
    $('#pp-script').onclick = (e) => (scripts.length ? runScript(ctx, data, primaryScript(data)) : $('#pp-script-more').click(e));
    $('#pp-script-more').onclick = (e) => {
      const items = [
        ...scripts.map((sc) => ({ key: 'run', sc, icon: ic(SCRIPT_ICON[sc.icon] || 'play'), label: sc.name, desc: sc.command.split('\n')[0], nt: true, side: { icon: ic('gear'), title: T('Edit {0}', sc.name) } })),
        ...(importable(data).length ? [...(scripts.length ? [{ sep: true }] : []), { head: T('From {0}', 'package.json') }, ...importable(data).map((f) => ({ key: 'import', f, icon: ic(SCRIPT_ICON[f.icon] || 'play'), label: f.name, desc: f.command, nt: true, side: { icon: ic('download'), title: T('Import') } }))] : []),
        { sep: true },
        { key: 'add', icon: ic('plus'), label: T('Add Project Script') },
      ];
      ctx.popMenu(e.currentTarget, items, (it, part) => {
        if (it.key === 'add') scriptDialog(ctx, data, null);
        else if (it.key === 'run' && part === 'side') scriptDialog(ctx, data, it.sc);
        else if (it.key === 'run') runScript(ctx, data, it.sc);
        else if (it.key === 'import') saveScripts(ctx, data, [...scripts, { name: it.f.name, command: it.f.command, icon: it.f.icon }], T('Added {0}', it.f.name));
      }, { cls: 'pp-pop' });
    };
  }
  // Branch and pull requests
  if ($('#pp-branch')) $('#pp-branch').onclick = () => ctx.openBranches({ branch: data.branch, files: new Array(data.dirty || 0).fill({}) });
  box.querySelectorAll('[data-pr]').forEach((b) => { b.onclick = () => ctx.openPr(Number(b.dataset.pr)); });
  if ($('#pp-pr-more')) $('#pp-pr-more').onclick = () => { expanded.set(s.id, !(expanded.get(s.id) === true)); draw(ctx, data, prs); };
  // Commit & push
  if ($('#pp-git')) {
    $('#pp-git').onclick = () => {
      const q = quickAction(data, prs, T);
      if (q.disabled) { toast(q.hint); return; }
      runGit(ctx, data, prs, q.kind, redrawSoon);
    };
    $('#pp-git-more').onclick = (e) => ctx.popMenu(e.currentTarget, gitMenu(data, prs, T, ic), (it) => runGit(ctx, data, prs, it.key, redrawSoon), { cls: 'pp-pop' });
  }
  if ($('#pp-changes')) $('#pp-changes').onclick = () => changesModal(ctx, data);
  if ($('#pp-choose')) $('#pp-choose').onclick = (e) => chooseMenu(ctx, { anchor: e.currentTarget });
  // Choose what to show: a right-click anywhere on the panel (the environment row has its own menu).
  box.oncontextmenu = (e) => {
    if (e.target.closest('input, textarea, a[href]') || String(getSelection() || '')) return;
    e.preventDefault(); e.stopPropagation();
    chooseMenu(ctx, { x: e.clientX, y: e.clientY });
  };
}

function chooseMenu(ctx, at) {
  const { T, ic } = ctx;
  const hide = hiddenSet(ctx);
  void ic;
  const items = [{ head: T('Choose What to Show') }, ...PANEL_ITEMS.map(([id, name]) => ({ key: id, label: T(name), sel: !hide.has(id) }))];
  const pick = (it) => {
    if (hide.has(it.key)) hide.delete(it.key); else hide.add(it.key);
    Promise.resolve(ctx.putSettings({ projectPanelHidden: [...hide] })).then(() => ctx.redraw()).catch((err) => ctx.toast(err.message, true));
  };
  if (at.anchor) ctx.popMenu(at.anchor, items, pick, { cls: 'pp-pop' }); else popAtPoint(ctx, at.x, at.y, items, pick);
}
// A menu at the mouse (a right-click): the same menu as the buttons', from a 1-pixel spot where the click was.
function popAtPoint(ctx, x, y, items, pick) {
  let spot = document.getElementById('pp-ctx-spot');
  if (!spot) { spot = document.createElement('span'); spot.id = 'pp-ctx-spot'; spot.style.cssText = 'position:fixed;width:1px;height:1px;pointer-events:none'; document.body.append(spot); }
  spot.style.left = `${x}px`; spot.style.top = `${y - 6}px`;
  ctx.popMenu(spot, items, pick, { cls: 'pp-pop' });
}

function envMenu(anchor, ctx, data) {
  const { s, T, ic } = ctx;
  const ws = wsOf(s);
  const mode = s.checkoutMode || 'local';
  const envs = (data.environments || []).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  const items = [
    { head: T('Run On') },
    { key: 'here', icon: ic('laptop'), label: data.host || T('This PC'), desc: T('This PC'), nt: !!data.host, sel: !s.environmentId && !remoteWs(ws) },
    ...envs.map((e) => ({ key: 'env', env: e, icon: ic(e.type === 'ssh' || e.type === 'wsl' ? 'server' : e.type === 'worktree' ? 'folder-git' : 'folder'), label: e.name, desc: e.workspace || '', nt: true, sel: s.environmentId === e.id })),
    { key: 'envs', icon: ic('sliders'), label: T('Environments…') },
    ...(ws && data.isRepo && !remoteWs(ws) ? [{ sep: true }, { head: T('Workspace') },
      { key: 'local', icon: ic('folder'), label: T('Local Checkout'), desc: data.folder || ws, sel: mode === 'local' },
      { key: 'worktree', icon: ic('folder-git'), label: T('Git Worktree (isolated)'), desc: T('A separate copy of the project on a new branch'), sel: mode === 'worktree' },
      { key: 'branch', icon: ic('git-branch'), label: T('New Git Branch'), desc: T('A new branch in this folder'), sel: mode === 'branch' }] : []),
  ];
  ctx.popMenu(anchor, items, async (it) => {
    try {
      if (it.key === 'envs') ctx.openEnvironments();
      else if (it.key === 'env') await ctx.applyEnvironment(it.env);
      else if (it.key === 'here') await ctx.useThisPc();
      else await ctx.checkout(it.key);
      forgetProjectPanel(); ctx.redraw(true);
    } catch (e) { ctx.toast(e.message, true); }
  }, { cls: 'pp-pop' });
}

async function openIn(ctx, data, ed) {
  if (!ed) return;
  const r = await ctx.api('/api/open-ide', { method: 'POST', body: JSON.stringify({ folder: data.folder, editor: ed.id }) }).catch((e) => ({ error: e.message }));
  if (r.error) ctx.toast(r.error, true); else ctx.toast(ctx.T('Opened in {0}', edName(ed, ctx.T)));
}

// ---------------------------------------------------------------- project scripts
async function saveScripts(ctx, data, list, done = '') {
  const r = await ctx.api('/api/project/scripts', { method: 'POST', body: JSON.stringify({ workspace: data.folder, scripts: list }) }).catch((e) => ({ error: e.message }));
  if (r.error) { ctx.toast(r.error, true); return null; }
  data.scripts = r.scripts;
  forgetProjectPanel(wsOf(ctx.s));
  if (done) ctx.toast(done);
  ctx.redraw(true);
  return r.scripts;
}
function runScript(ctx, data, sc) {
  if (!sc) return;
  try { localStorage.setItem(lastScriptKey(data.root), sc.id); } catch { /* not kept */ }
  ctx.runInTerminal({ cwd: data.folder, command: sc.command, title: sc.name });
}
// Add or edit a script: its name, the command, an icon, and whether it runs in every new worktree.
function scriptDialog(ctx, data, sc) {
  const { esc, T, ic } = ctx;
  const editing = !!sc;
  let icon = sc?.icon || 'play';
  const icons = Object.keys(SCRIPT_ICON).map((k) => `<button type="button" class="pp-icon-pick${k === icon ? ' on' : ''}" data-icon="${k}" title="${esc(T(SCRIPT_ICON_NAMES[k]))}" aria-label="${esc(T(SCRIPT_ICON_NAMES[k]))}">${ic(SCRIPT_ICON[k])}</button>`).join('');
  ctx.openModal(`<h2>${esc(editing ? T('Edit Project Script') : T('Add Project Script'))}</h2>
    <p class="sub">${esc(T('A command you run often in this project, one click away. It runs in a terminal in the Terms tab.'))}</p>
    <div class="field" style="margin-top:12px"><label for="ps-name">${esc(T('Name'))}</label><input type="text" id="ps-name" class="notranslate" spellcheck="false" placeholder="dev" value="${esc(sc?.name || '')}"></div>
    <div class="field" style="margin-top:12px"><label for="ps-cmd">${esc(T('Command'))}</label><textarea id="ps-cmd" class="mono notranslate" rows="3" spellcheck="false" placeholder="npm run dev">${esc(sc?.command || '')}</textarea></div>
    <div class="field" style="margin-top:12px"><label>${esc(T('Icon'))}</label><div class="pp-icons" role="radiogroup">${icons}</div></div>
    <label class="check" style="margin-top:12px"><input type="checkbox" id="ps-wt" ${sc?.onWorktree ? 'checked' : ''}> <span>${esc(T('Run it in every new worktree (to set it up)'))}</span></label>
    <div class="modal-actions">${editing ? `<button class="btn danger" data-x="del">${esc(T('Delete'))}</button><span style="flex:1"></span>` : ''}<button class="btn" data-x="no">${esc(T('Cancel'))}</button><button class="btn primary" data-x="yes">${esc(editing ? T('Save') : T('Add'))}</button></div>`, (el) => {
    const q = (x) => el.querySelector(x);
    cursorLater(() => q('#ps-name')?.focus(), 40);
    el.querySelectorAll('[data-icon]').forEach((b) => { b.onclick = () => { icon = b.dataset.icon; el.querySelectorAll('[data-icon]').forEach((x) => x.classList.toggle('on', x === b)); }; });
    q('[data-x=no]').onclick = () => ctx.closeModal();
    if (q('[data-x=del]')) q('[data-x=del]').onclick = async () => {
      if (!(await ctx.confirmDialog(T('Delete {0}?', sc.name), T('The script is removed from this project. Nothing else changes.'), T('Delete')))) return;
      await saveScripts(ctx, data, (data.scripts || []).filter((x) => x.id !== sc.id), T('Deleted {0}', sc.name));
    };
    q('[data-x=yes]').onclick = async () => {
      const name = q('#ps-name').value.trim(); const command = q('#ps-cmd').value.trim();
      if (!name) { q('#ps-name').focus(); ctx.toast(T('Fill in “{0}” first.', T('Name'))); return; }
      if (!command) { q('#ps-cmd').focus(); ctx.toast(T('Fill in “{0}” first.', T('Command'))); return; }
      const next = { ...(sc || {}), name, command, icon, onWorktree: q('#ps-wt').checked };
      const list = editing ? (data.scripts || []).map((x) => (x.id === sc.id ? next : x)) : [...(data.scripts || []), next];
      ctx.closeModal();
      const saved = await saveScripts(ctx, data, list, editing ? T('Saved {0}', name) : T('Added {0}', name));
      if (saved && !editing) { const added = saved[saved.length - 1]; try { localStorage.setItem(lastScriptKey(data.root), added.id); } catch { /* not kept */ } }
    };
    q('#ps-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') q('[data-x=yes]').click(); });
  });
}
// The scripts marked "Run it in every new worktree", for app.js after a worktree is made.
export async function worktreeScripts(api, ws) {
  const d = await api(`/api/project/panel?workspace=${enc(ws)}`).catch(() => null);
  return (d?.scripts || []).filter((x) => x.onWorktree);
}

// ---------------------------------------------------------------- git actions
async function runGit(ctx, data, prs, kind, done) {
  const { T, toast } = ctx;
  const post = (op, body = {}) => ctx.api(`/api/git/${op}`, { method: 'POST', body: JSON.stringify({ workspace: data.folder, ...body }) }).catch((e) => ({ error: e.message }));
  const isDefault = !!data.branch && data.branch === data.defaultBranch;
  const okToPush = async () => !isDefault || ctx.confirmDialog(T('Push to {0}?', data.branch), T('You are on the default branch: the commits go straight to {0} on the remote.', data.branch), T('Push'));
  const push = async () => {
    if (!(await okToPush())) return false;
    toast(T('Pushing…'));
    const r = await post('push');
    if (r.error) { toast(r.error, true); return false; }
    toast(T('Pushed {0}', data.branch)); return true;
  };
  if (kind === 'commit' || kind === 'commit_push' || kind === 'commit_push_pr') { commitDialog(ctx, data, kind, { post, push, done }); return; }
  if (kind === 'push') { await push(); done(); return; }
  if (kind === 'pull') { toast(T('Pulling…')); const r = await post('pull'); if (r.error) toast(r.error, true); else toast(T('Pulled the latest changes')); done(); return; }
  if (kind === 'create_pr') { ctx.openNewPr(); done(); }
}
// Commit: the changed files (all ticked), the message (or Write with AI), then push and the pull request when the
// action says so.
async function commitDialog(ctx, data, kind, { post, push, done }) {
  const still = windowTurn();
  const { esc, T } = ctx;
  const st = await ctx.api(`/api/git/status?workspace=${enc(data.folder)}`).catch(() => ({ files: [] }));
  const files = (st.files || []).map((f) => ({ path: f.path, code: f.untracked ? '?' : `${f.x}${f.y}`.trim() || 'M' }));
  if (!files.length) { ctx.toast(T('Nothing to commit: no files changed.')); return; }
  const title = { commit: T('Commit'), commit_push: T('Commit & Push'), commit_push_pr: T('Commit, Push & PR') }[kind];
  if (!still()) return;
  ctx.openModal(`<h2>${esc(title)}</h2>
    <p class="sub">${esc(T('On the branch {0}', data.branch))}${data.branch === data.defaultBranch ? ` ${esc(T('It is the default branch.'))}` : ''}</p>
    <div class="pp-files-head"><label class="check"><input type="checkbox" id="pc-all" checked> <span>${esc(many(files.length, '1 file', '{0} files'))}</span></label></div>
    <div class="pp-files">${files.map((f, i) => `<label class="check pp-file"><input type="checkbox" data-f="${i}" checked> <span class="mono notranslate pp-file-path">${esc(f.path)}</span><span class="cust-badge notranslate">${esc(f.code)}</span></label>`).join('')}</div>
    <div class="field" style="margin-top:12px"><textarea id="pc-msg" rows="4" class="notranslate" placeholder="${esc(T('Commit Message'))}"></textarea></div>
    <div class="modal-actions"><button class="btn" data-x="ai">${esc(T('Write with AI'))}</button><span style="flex:1"></span><button class="btn" data-x="no">${esc(T('Cancel'))}</button><button class="btn primary" data-x="yes">${esc(title)}</button></div>`, (el) => {
    const q = (x) => el.querySelector(x);
    const chosen = () => [...el.querySelectorAll('[data-f]')].filter((x) => x.checked).map((x) => files[+x.dataset.f].path);
    q('#pc-all').onchange = () => el.querySelectorAll('[data-f]').forEach((x) => { x.checked = q('#pc-all').checked; });
    el.querySelectorAll('[data-f]').forEach((x) => { x.onchange = () => { const n = chosen().length; q('#pc-all').checked = n === files.length; q('#pc-all').indeterminate = n > 0 && n < files.length; }; });
    cursorLater(() => q('#pc-msg')?.focus(), 40);
    q('[data-x=no]').onclick = () => ctx.closeModal();
    q('[data-x=ai]').onclick = async () => {
      const list = chosen();
      if (!list.length) { ctx.toast(T('Pick at least one file to commit.')); return; }
      const b = q('[data-x=ai]'); b.disabled = true; ctx.toast(T('Writing a commit message…'));
      const r = await post('message', { files: list });
      b.disabled = false;
      if (r.error) { ctx.toast(r.error, true); return; }
      if (q('#pc-msg')) q('#pc-msg').value = r.message;
    };
    q('[data-x=yes]').onclick = async () => {
      const list = chosen(); const message = q('#pc-msg').value.trim();
      if (!list.length) { ctx.toast(T('Pick at least one file to commit.')); return; }
      if (!message) { q('#pc-msg').focus(); ctx.toast(T('Write a commit message first (or press Write with AI).')); return; }
      ctx.closeModal();
      const r = await post('commit-files', { files: list, message });
      if (r.error) { ctx.toast(r.error, true); done(); return; }
      ctx.toast(T('Committed'));
      if (kind !== 'commit' && await push() && kind === 'commit_push_pr') ctx.openNewPr();
      done();
    };
  });
}

// ---------------------------------------------------------------- Changes vs the default branch
async function changesModal(ctx, data) {
  const still = windowTurn();
  const { esc, T, ic } = ctx;
  const r = await ctx.api(`/api/project/changes?workspace=${enc(data.folder)}`).catch((e) => ({ error: e.message, files: [] }));
  const files = r.files || [];
  const open = new Map(); // path -> hunks html
  let sbs = false;
  const head = `${esc(T('Changes'))} <span class="muted notranslate" style="font-weight:500">${esc(r.base ? T('vs {0}', r.base) : T('Uncommitted'))}</span>`;
  const fileRow = (f, i) => `<div class="g-file pp-cfile" data-i="${i}"><div class="g-file-row"><button class="g-open" data-open="${i}" title="${esc(T('Show the Changes'))}">${open.has(f.path) ? '▾' : '▸'}</button><span class="mono g-path notranslate">${esc(f.path)}</span>${f.status === 'new' ? `<span class="cust-badge">${esc(Tl('new'))}</span>` : ''}<span class="pp-ch-n notranslate"><span class="${f.add ? 'pp-add' : ''}">+${f.add}</span><span class="${f.del ? 'pp-del' : ''}">-${f.del}</span></span></div>${open.has(f.path) ? open.get(f.path) : ''}</div>`;
  if (!still()) return;
  ctx.openModal(`<h2>${head}</h2>
    <p class="sub">${esc(many(files.length, '1 file', '{0} files'))} · <span class="pp-add">+${r.add || 0}</span> <span class="pp-del">-${r.del || 0}</span></p>
    ${r.error ? `<div class="err">${esc(r.error)}</div>` : ''}
    <label class="check" style="font-size:12px;margin:4px 0"><input type="checkbox" id="pp-sbs"> <span>${esc(T('Side by Side'))}</span></label>
    <div class="pp-cfiles">${files.map(fileRow).join('') || `<div class="muted">${esc(T('No Changes'))}</div>`}</div>
    <div class="modal-actions"><button class="btn" data-x="files">${ic('file')} ${esc(T('Files Tab'))}</button><span style="flex:1"></span><button class="btn" data-x="close">${esc(T('Close'))}</button></div>`, (el) => {
    el.classList.add('wide');
    const list = el.querySelector('.pp-cfiles');
    const redraw = () => { list.innerHTML = files.map(fileRow).join(''); };
    el.querySelector('[data-x=close]').onclick = () => ctx.closeModal();
    el.querySelector('[data-x=files]').onclick = () => { ctx.closeModal(); ctx.openFilesTab(); };
    let seq = 0;
    el.querySelector('#pp-sbs').onchange = async (e) => {
      const mine = ++seq;
      sbs = e.target.checked;
      for (const p of [...open.keys()]) {
        const f = files.find((x) => x.path === p);
        if (!f) continue;
        const html = await diffHtml(ctx, data, f, sbs);
        if (!el.isConnected || mine !== seq) return;
        if (open.has(p)) open.set(p, html);
      }
      if (el.isConnected && mine === seq) redraw();
    };
    list.onclick = async (e) => {
      const b = e.target.closest('[data-open]'); if (!b) return;
      const f = files[+b.dataset.open]; if (!f) return;
      if (open.has(f.path)) { open.delete(f.path); redraw(); return; }
      const mine = seq;
      const html = await diffHtml(ctx, data, f, sbs);
      if (!el.isConnected || mine !== seq) return;
      open.set(f.path, html);
      redraw();
    };
  });
}
async function diffHtml(ctx, data, f, sbs) {
  const { esc, T } = ctx;
  const d = await ctx.api(`/api/project/changes/diff?workspace=${enc(data.folder)}&file=${enc(f.path)}${f.status === 'new' ? '&untracked=1' : ''}`).catch((e) => ({ error: e.message }));
  if (d.error) return `<div class="err">${esc(d.error)}</div>`;
  if (d.binary || f.binary) return `<div class="muted" style="font-size:12px">${esc(T('A binary file: no line changes to show.'))}</div>`;
  return (d.hunks || []).map((h) => `<div class="g-hunk"><div class="g-hunk-head"><span class="mono">${esc(h.head.replace(/^(@@[^@]*@@).*/, '$1'))}</span></div>${sbs ? `<div class="gs">${ctx.sideBySideHtml(h, esc)}</div>` : `<div class="gd">${ctx.unifiedHtml(h, esc)}</div>`}</div>`).join('') || `<div class="muted" style="font-size:12px">${esc(T('No Changes'))}</div>`;
}
