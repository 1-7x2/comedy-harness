// The Git part of the Files pane (lib/git.js on the server): the working tree in two lists (staged, changes), each
// file's diff in parts you stage, unstage or throw away one at a time (unified or side by side), the commit box
// (with a message the AI can write), pull and push, the recent commits, and GitHub pull requests (lib/github.js).
// ctx: { ws, api, esc, T, toast, confirmDialog, formDialog, openModal, closeModal, rerender, attachText, setInput,
//        putSettings, md }

const ui = new Map(); // folder -> { open: Set, sbs, msg, logOpen }
const uiOf = (ws) => { const k = String(ws || '').toLowerCase(); if (!ui.has(k)) ui.set(k, { open: new Set(), sbs: false, msg: '', diffs: new Map() }); return ui.get(k); };

// "@@ -a,b +c,d @@" -> [a, c]
const starts = (head) => { const m = /@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(head); return m ? [Number(m[1]), Number(m[2])] : [1, 1]; };
export function unifiedHtml(hunk, esc) {
  let [o, n] = starts(hunk.head);
  return hunk.lines.map((l) => {
    const t = l[0]; const text = esc(l.slice(1));
    if (t === '\\') return `<div class="gd-row gd-meta"><span></span><span></span><span>${esc(l)}</span></div>`;
    const row = `<div class="gd-row ${t === '+' ? 'gd-add' : t === '-' ? 'gd-del' : ''}"><span>${t === '+' ? '' : o}</span><span>${t === '-' ? '' : n}</span><span>${t === ' ' ? ' ' : t}${text}</span></div>`;
    if (t !== '+') o++; if (t !== '-') n++;
    return row;
  }).join('');
}
// Side by side: what was on the left, what is now on the right; removed and added lines paired up.
export function sideBySideHtml(hunk, esc) {
  let [o, n] = starts(hunk.head);
  const rows = []; let dels = []; let adds = [];
  const flush = () => { for (let i = 0; i < Math.max(dels.length, adds.length); i++) rows.push([dels[i] || null, adds[i] || null]); dels = []; adds = []; };
  for (const l of hunk.lines) {
    const t = l[0]; const text = l.slice(1);
    if (t === '-') dels.push({ n: o++, text, k: 'del' });
    else if (t === '+') adds.push({ n: n++, text, k: 'add' });
    else if (t === ' ') { flush(); rows.push([{ n: o++, text, k: '' }, { n: n++, text, k: '' }]); }
  }
  flush();
  const cell = (c) => (c ? `<span class="gs-n">${c.n}</span><span class="gs-t ${c.k ? `gd-${c.k}` : ''}">${esc(c.text) || ' '}</span>` : '<span class="gs-n"></span><span class="gs-t gs-empty"></span>');
  return rows.map(([a, b]) => `<div class="gs-row">${cell(a)}${cell(b)}</div>`).join('');
}
const hunkHtml = (h, sbs, esc) => (sbs ? `<div class="gs">${sideBySideHtml(h, esc)}</div>` : `<div class="gd">${unifiedHtml(h, esc)}</div>`);

export async function renderGit(box, ctx) {
  const { ws, api, esc, T } = ctx;
  const u = uiOf(ws);
  const q = (o) => `workspace=${encodeURIComponent(ws)}${Object.entries(o || {}).map(([k, v]) => `&${k}=${encodeURIComponent(v)}`).join('')}`;
  const post = (op, body) => api(`/api/git/${op}`, { method: 'POST', body: JSON.stringify({ workspace: ws, ...body }) });
  const st = await api(`/api/git/status?${q()}`).catch(() => ({ isRepo: false }));
  if (!st.isRepo) { box.innerHTML = ''; return st; }
  const staged = st.files.filter((f) => f.staged);
  const changes = st.files.filter((f) => f.unstaged || f.untracked);
  const keyOf = (f, isStaged) => `${isStaged ? 's' : 'w'}:${f.path}`;
  // The diffs of the files that are open.
  await Promise.all([...staged.map((f) => [f, true]), ...changes.map((f) => [f, false])].filter(([f, s]) => u.open.has(keyOf(f, s))).map(async ([f, s]) => {
    u.diffs.set(keyOf(f, s), await api(`/api/git/diff?${q({ file: f.path, staged: s, untracked: !s && f.untracked })}`).catch((e) => ({ error: e.message })));
  }));
  const fileRow = (f, isStaged) => {
    const k = keyOf(f, isStaged); const open = u.open.has(k); const d = u.diffs.get(k);
    const btns = isStaged
      ? `<button class="aux-mini" data-g="unstage">${esc(T('Unstage'))}</button>`
      : `<button class="aux-mini" data-g="stage">${esc(T('Stage'))}</button><button class="aux-mini danger" data-g="discard">${esc(T('Discard'))}</button>`;
    const parts = open && d && !d.error ? (d.binary ? `<div class="muted" style="font-size:12px">${esc(T('A binary file: no line changes to show.'))}</div>` : d.hunks.map((h, i) => `<div class="g-hunk" data-i="${i}"><div class="g-hunk-head"><span class="mono">${esc(h.head.replace(/^(@@[^@]*@@).*/, '$1'))}</span>${f.untracked ? '' : isStaged ? `<button class="aux-mini" data-h="unstage">${esc(T('Unstage part'))}</button>` : `<button class="aux-mini" data-h="stage">${esc(T('Stage part'))}</button><button class="aux-mini danger" data-h="discard">${esc(T('Discard part'))}</button>`}</div>${hunkHtml(h, u.sbs, esc)}</div>`).join('')) : open && d?.error ? `<div class="err">${esc(d.error)}</div>` : '';
    return `<div class="g-file" data-file="${esc(f.path)}" data-staged="${isStaged ? 1 : ''}" data-untracked="${f.untracked ? 1 : ''}">
      <div class="g-file-row"><button class="g-open" data-g="open" title="${esc(T('Show the changes'))}">${open ? '▾' : '▸'}</button><span class="mono g-path">${esc(f.path)}${f.from ? ` <span class="muted">← ${esc(f.from)}</span>` : ''}</span><span class="cust-badge">${esc(isStaged ? f.x : f.untracked ? '?' : f.y)}</span>${btns}</div>${parts}</div>`;
  };
  box.innerHTML = `<div class="g-head"><span class="mono">${esc(st.branch || '?')}</span>${st.upstream ? `<span class="muted" title="${esc(st.upstream)}">↑${st.ahead} ↓${st.behind}</span>` : ''}
      <span style="flex:1"></span><button class="aux-mini" id="g-pull">${esc(T('Pull'))}</button><button class="aux-mini" id="g-push">${esc(T('Push'))}</button>${st.github ? `<button class="aux-mini" id="g-prs">${esc(T('Pull requests'))}</button>` : ''}</div>
    <label class="check" style="font-size:12px;margin:4px 0"><input type="checkbox" id="g-sbs" ${u.sbs ? 'checked' : ''}> <span>${esc(T('Side by side'))}</span></label>
    <div class="group-label">${esc(T('Staged ({0})', staged.length))}</div>${staged.map((f) => fileRow(f, true)).join('') || `<div class="muted" style="font-size:12px">${esc(T('Nothing staged.'))}</div>`}
    <div class="group-label">${esc(T('Changes ({0})', changes.length))}</div>${changes.map((f) => fileRow(f, false)).join('') || `<div class="muted" style="font-size:12px">${esc(T('Clean working tree.'))}</div>`}
    <div class="g-commit"><textarea id="g-msg" rows="3" class="notranslate" placeholder="${esc(T('Commit message'))}">${esc(u.msg)}</textarea>
      <div class="aux-actions"><button class="aux-mini" id="g-ai" ${staged.length ? '' : 'disabled'}>${esc(T('Write with AI'))}</button><button class="aux-mini primary" id="g-commit" ${staged.length ? '' : 'disabled'}>${esc(T('Commit ({0})', staged.length))}</button></div></div>
    <details class="g-log"><summary class="group-label" style="cursor:pointer">${esc(T('Recent commits'))}</summary><div id="g-log-list" class="muted" style="font-size:12px">…</div></details>`;
  const refresh = () => ctx.rerender();
  const act = async (fn, ok) => { try { const r = await fn(); if (r?.error) throw new Error(r.error); if (ok) ctx.toast(ok); } catch (e) { ctx.toast(e.message, true); } refresh(); };
  box.querySelector('#g-sbs').onchange = (e) => { u.sbs = e.target.checked; refresh(); };
  box.querySelector('#g-msg').oninput = (e) => { u.msg = e.target.value; };
  box.querySelectorAll('.g-file').forEach((row) => {
    const file = row.dataset.file; const isStaged = !!row.dataset.staged; const untracked = !!row.dataset.untracked;
    row.querySelectorAll('[data-g]').forEach((b) => b.onclick = async () => {
      const g = b.dataset.g;
      if (g === 'open') { const k = `${isStaged ? 's' : 'w'}:${file}`; if (u.open.has(k)) u.open.delete(k); else u.open.add(k); return refresh(); }
      if (g === 'stage') return act(() => post('stage', { file }));
      if (g === 'unstage') return act(() => post('unstage', { file }));
      if (g === 'discard') {
        if (!(await ctx.confirmDialog(T('Discard the changes to {0}?', file), untracked ? T('The new file is deleted. This cannot be undone.') : T('The file goes back to its last committed state. This cannot be undone.'), T('Discard')))) return;
        return act(() => post('discard', { file, untracked }));
      }
    });
    row.querySelectorAll('[data-h]').forEach((b) => b.onclick = async () => {
      const action = b.dataset.h; const index = Number(b.closest('.g-hunk').dataset.i);
      if (action === 'discard' && !(await ctx.confirmDialog(T('Discard this part?'), T('These lines go back to how they were committed. This cannot be undone.'), T('Discard')))) return;
      return act(() => post('hunk', { file, index, action }));
    });
  });
  box.querySelector('#g-ai').onclick = async () => {
    ctx.toast(T('Writing a commit message…'));
    const r = await post('message', {}).catch((e) => ({ error: e.message }));
    if (r.error) { ctx.toast(r.error, true); return; }
    u.msg = r.message; box.querySelector('#g-msg').value = r.message;
  };
  box.querySelector('#g-commit').onclick = () => act(async () => { const r = await post('commit', { message: box.querySelector('#g-msg').value }); if (!r.error) u.msg = ''; return r; }, T('Committed.'));
  box.querySelector('#g-pull').onclick = () => act(() => post('pull', {}), T('Pulled.'));
  box.querySelector('#g-push').onclick = async () => {
    if (!(await ctx.confirmDialog(T('Push {0}?', st.branch), T('Your commits on {0} go to the remote repository, where others can see them.', st.branch), T('Push')))) return;
    act(() => post('push', {}), T('Pushed.'));
  };
  const prBtn = box.querySelector('#g-prs');
  if (prBtn) prBtn.onclick = () => openPrs(ctx, st);
  box.querySelector('.g-log').ontoggle = async (e) => {
    if (!e.target.open) return;
    const r = await api(`/api/git/log?${q({ n: 15 })}`).catch(() => ({ commits: [] }));
    box.querySelector('#g-log-list').innerHTML = (r.commits || []).map((c) => `<div><span class="mono">${esc(c.hash)}</span> ${esc(c.subject)} <span class="muted">· ${esc(c.author)}, ${esc(c.when)}</span></div>`).join('') || esc(T('No commits yet.'));
  };
  return st;
}

// ---- pull requests
async function openPrs(ctx, st) {
  const { ws, api, esc, T } = ctx;
  const r = await api(`/api/git/prs?workspace=${encodeURIComponent(ws)}`).catch((e) => ({ error: e.message }));
  ctx.openModal(`<h2>${esc(T('Pull requests'))}${r.repo ? ` <span class="muted notranslate" style="font-size:13px">${esc(`${r.repo.owner}/${r.repo.repo}`)}</span>` : ''}</h2>
    ${r.error ? `<div class="err">${esc(r.error)}</div>` : ''}
    <div class="cust-grid">${(r.prs || []).map((p) => `<div class="cust-card" style="cursor:pointer" data-pr="${p.number}"><div class="cust-card-head"><span class="notranslate">#${p.number} ${esc(p.title)}</span>${p.draft ? `<span class="cust-badge">${esc(T('draft'))}</span>` : ''}</div><p class="mono notranslate">${esc(`${p.head} → ${p.base} · ${p.author}`)}</p></div>`).join('') || (!r.error ? `<div class="aux-empty">${esc(T('No open pull requests.'))}</div>` : '')}</div>
    ${!r.token ? `<div class="field" style="margin-top:12px"><label for="gh-token">${esc(T('GitHub token (for private repositories, comments and new pull requests; kept sealed on this PC)'))}</label><input type="password" id="gh-token" class="notranslate" placeholder="github_pat_…"></div>` : ''}
    <div class="modal-actions">${!r.token ? `<button class="btn" data-x="token">${esc(T('Save token'))}</button>` : ''}<button class="btn" data-x="new">${esc(T('New pull request…'))}</button><button class="btn" data-x="close">${esc(T('Close'))}</button></div>`, (el) => {
    document.querySelector('#modal')?.classList.add('wide');
    el.querySelector('[data-x=close]').onclick = ctx.closeModal;
    el.querySelectorAll('[data-pr]').forEach((c) => c.onclick = () => openPr(ctx, Number(c.dataset.pr)));
    const tb = el.querySelector('[data-x=token]');
    if (tb) tb.onclick = async () => { const v = el.querySelector('#gh-token').value.trim(); if (!v) return; await ctx.putSettings({ searchKeys: { github: v } }); ctx.toast(T('Saved')); openPrs(ctx, st); };
    el.querySelector('[data-x=new]').onclick = async () => {
      const v = await ctx.formDialog(T('New pull request'), [
        { key: 'title', label: 'Title', required: true },
        { key: 'body', label: 'Description', multiline: true },
        { key: 'base', label: 'Into which branch (empty: the default branch)', placeholder: 'main' },
      ], T('Next'));
      if (!v) { openPrs(ctx, st); return; }
      if (!(await ctx.confirmDialog(T('Open a pull request from {0}?', st.branch), T('It is created on GitHub, where others can see it. Push {0} first if it is not there yet.', st.branch), T('Open it')))) { openPrs(ctx, st); return; }
      const c = await api('/api/git/prs/create', { method: 'POST', body: JSON.stringify({ workspace: ws, title: v.title, body: v.body, base: v.base.trim() }) }).catch((e) => ({ error: e.message }));
      if (c.error) ctx.toast(c.error, true); else { ctx.toast(T('Opened pull request #{0}', c.number)); window.open(c.url, '_blank', 'noopener'); }
      openPrs(ctx, st);
    };
  });
}
async function openPr(ctx, number) {
  const { ws, api, esc, T } = ctx;
  const r = await api(`/api/git/prs/get?workspace=${encodeURIComponent(ws)}&number=${number}`).catch((e) => ({ error: e.message }));
  if (r.error) { ctx.toast(r.error, true); return; }
  const p = r.pr; const sbs = uiOf(ws).sbs;
  const STATE = { success: 'ok', completed: 'ok', failure: 'bad', error: 'bad', cancelled: 'bad', timed_out: 'bad', action_required: 'bad', pending: 'wait', queued: 'wait', in_progress: 'wait' };
  const fileHtml = (f) => {
    const d = { hunks: [] }; let cur = null;
    for (const l of String(f.patch || '').split('\n')) { if (l.startsWith('@@')) { cur = { head: l, lines: [] }; d.hunks.push(cur); } else if (cur && /^[ +\-\\]/.test(l)) cur.lines.push(l); }
    const notes = p.reviewComments.filter((c) => c.path === f.path);
    return `<details class="g-file"><summary class="g-file-row"><span class="mono g-path">${esc(f.path)}</span><span class="diff-badge"><span class="diff-add">+${f.additions}</span><span class="diff-del">-${f.deletions}</span></span></summary>
      ${d.hunks.map((h) => `<div class="g-hunk"><div class="g-hunk-head"><span class="mono">${esc(h.head.replace(/^(@@[^@]*@@).*/, '$1'))}</span></div>${hunkHtml(h, sbs, esc)}</div>`).join('') || `<div class="muted" style="font-size:12px">${esc(T('No line changes to show.'))}</div>`}
      ${notes.map((c) => `<div class="g-note notranslate"><b>${esc(c.author)}</b> ${esc(T('on line {0}', c.line ?? '?'))}: ${esc(c.body)}</div>`).join('')}</details>`;
  };
  ctx.openModal(`<h2 class="notranslate">#${p.number} ${esc(p.title)}</h2>
    <p class="sub notranslate">${esc(`${p.author} · ${p.head} → ${p.base} · ${p.state}${p.draft ? ' (draft)' : ''} · +${p.additions} −${p.deletions}`)}</p>
    ${p.checks.length ? `<div class="g-checks">${p.checks.map((c) => `<span class="t-status ${STATE[c.state] || 'wait'} notranslate" title="${esc(c.state)}">${esc(c.name)}</span>`).join(' ')}</div>` : ''}
    ${p.body ? `<div class="md g-body notranslate">${ctx.md(p.body)}</div>` : ''}
    <div class="group-label">${esc(T('Files ({0})', p.files.length))}</div>${p.files.map(fileHtml).join('')}
    ${p.comments.length ? `<div class="group-label">${esc(T('Comments ({0})', p.comments.length))}</div>${p.comments.map((c) => `<div class="g-note notranslate"><b>${esc(c.author)}</b>: ${esc(c.body)}</div>`).join('')}` : ''}
    <div class="modal-actions"><button class="btn" data-x="back">${esc(T('Back'))}</button><button class="btn" data-x="web">${esc(T('Open on GitHub'))}</button><button class="btn" data-x="comment">${esc(T('Comment…'))}</button><button class="btn" data-x="checkout">${esc(T('Check out'))}</button><button class="btn primary" data-x="review">${esc(T('Ask the AI to review'))}</button></div>`, (el) => {
    document.querySelector('#modal')?.classList.add('wide');
    el.querySelector('[data-x=back]').onclick = () => openPrs(ctx, {});
    el.querySelector('[data-x=web]').onclick = () => window.open(p.url, '_blank', 'noopener');
    el.querySelector('[data-x=checkout]').onclick = async () => {
      if (!(await ctx.confirmDialog(T('Check out #{0}?', p.number), T('Its branch is fetched and checked out here as pr-{0}. Commit or stash your own changes first.', p.number), T('Check out')))) return;
      const c = await api('/api/git/checkout-pr', { method: 'POST', body: JSON.stringify({ workspace: ws, number: p.number }) }).catch((e) => ({ error: e.message }));
      ctx.toast(c.error || T('Checked out {0}', c.branch), !!c.error); if (!c.error) { ctx.closeModal(); ctx.rerender(); }
    };
    el.querySelector('[data-x=comment]').onclick = async () => {
      const v = await ctx.formDialog(T('Comment on #{0}', p.number), [{ key: 'body', label: 'Your comment (Markdown)', multiline: true, required: true }], T('Next'));
      if (!v) { openPr(ctx, number); return; }
      if (!(await ctx.confirmDialog(T('Post this comment?'), T('It appears on GitHub under your account, where others can see it.'), T('Post')))) { openPr(ctx, number); return; }
      const c = await api('/api/git/prs/comment', { method: 'POST', body: JSON.stringify({ workspace: ws, number: p.number, body: v.body }) }).catch((e) => ({ error: e.message }));
      ctx.toast(c.error || T('Comment posted.'), !!c.error); openPr(ctx, number);
    };
    el.querySelector('[data-x=review]').onclick = () => {
      const text = [`Pull request #${p.number}: ${p.title}`, `${p.author}, ${p.head} → ${p.base}, ${p.url}`, '', p.body || '(no description)', '', ...p.files.map((f) => `--- ${f.path} (${f.status}, +${f.additions} -${f.deletions})\n${f.patch || '(no line changes shown)'}`)].join('\n').slice(0, 120000);
      ctx.attachText(`pull-request-${p.number}.txt`, text);
      ctx.setInput(T('Review this pull request: what it changes, whether it is right, and what should be fixed before it is merged.'));
      ctx.closeModal();
    };
  });
}
