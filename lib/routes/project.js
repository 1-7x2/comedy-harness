// The project panel, editors and worktrees, moved out of server.js (lib/routes/):
//   /api/project/*, /api/git/host, /api/git-status   what the panel above the Tasks tab shows (lib/projectpanel.js)
//   /api/open-ide, /api/project/editors              opening the folder in an editor (lib/openide.js)
//   /api/workspace/checkout, /api/worktrees*         a chat's branch or worktree, and those of helpers (lib/worktrees.js);
//                                                    those that make or remove one run hooks, so they are in server.js
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { publish as publishEvent } from '../runtime/event-bus.js';
import * as gitx from '../git.js';
import { hostLabel, projectRoot, projectKey, normalizeScripts, fileScripts, branchChanges, branchFileDiff, aheadOf } from '../projectpanel.js';
import { listWorktrees, dirtyFiles, repoRoot, copyWorktreeIncludes, worktreeDiff, mergeWorktreeBranch } from '../worktrees.js';

export function createProjectRoutes({ codeHost, editorTargets, getSettings, openIde, readBody, resolveIn, saveSettings, send }) {
  return async function handleProjectRoutes(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    const settings = getSettings();

    // ---- Open IDE / Explorer & Workspace Checkout Mode
    if (p === '/api/open-ide' && m === 'POST') {
      const result = await openIde(await readBody(req));
      return send(res, 200, result);
    }

    // ---- The project panel at the top of the Tasks tab (lib/projectpanel.js, public/projectpanel.js)
    // Where the project's repository is hosted, for the Git tools a chat is given (public/toolchoice.js).
    if (p === '/api/git/host' && m === 'GET') return send(res, 200, { host: await codeHost(url.searchParams.get('workspace') || '') });
    if (p === '/api/project/panel' && m === 'GET') {
      const ws = url.searchParams.get('workspace') || '';
      const out = { host: hostLabel(), platform: process.platform, environments: (settings.environments || []).map((e) => ({ id: e.id, name: e.name, type: e.type, workspace: e.workspace, pinned: !!e.pinned })) };
      if (!ws || /^(ssh|wsl):/i.test(ws)) return send(res, 200, { ...out, remote: !!ws });
      try {
        const cwd = resolveIn(ws, '.');
        if (!fs.existsSync(cwd)) return send(res, 200, { ...out, missing: true });
        const root = await projectRoot(cwd);
        const st = await gitx.status(cwd);
        const base = { ...out, folder: cwd, root, scripts: (settings.projectScripts || {})[projectKey(root)] || [], fileScripts: fileScripts(cwd), isRepo: !!st.isRepo };
        if (!st.isRepo) return send(res, 200, base);
        const [ch, gh, origin] = await Promise.all([branchChanges(cwd), gitx.githubRepo(cwd), gitx.remoteUrl(cwd)]);
        return send(res, 200, {
          ...base, branch: st.branch || '', upstream: st.upstream || '', ahead: st.ahead || 0, behind: st.behind || 0, dirty: st.files.length,
          defaultBranch: ch.def || '', aheadOfDefault: ch.base ? await aheadOf(cwd, ch.base) : 0, hasOrigin: !!origin, github: gh,
          changes: { base: ch.base, add: ch.add, del: ch.del, count: ch.files.length, files: ch.files.slice(0, 14) },
        });
      } catch (e) { return send(res, 200, { ...out, error: e.message }); }
    }
    if (p === '/api/project/changes' && m === 'GET') {
      try { return send(res, 200, await branchChanges(resolveIn(url.searchParams.get('workspace') || '', '.'))); }
      catch (e) { return send(res, 200, { error: e.message, files: [] }); }
    }
    if (p === '/api/project/changes/diff' && m === 'GET') {
      try { return send(res, 200, await branchFileDiff(resolveIn(url.searchParams.get('workspace') || '', '.'), url.searchParams.get('file') || '', { untracked: url.searchParams.get('untracked') === '1' })); }
      catch (e) { return send(res, 200, { error: e.message, hunks: [] }); }
    }
    if (p === '/api/project/scripts' && m === 'POST') {
      const b = await readBody(req);
      try {
        const root = await projectRoot(resolveIn(b.workspace || '', '.'));
        const list = normalizeScripts(b.scripts);
        const all = { ...(settings.projectScripts || {}) };
        if (list.length) all[projectKey(root)] = list; else delete all[projectKey(root)];
        settings.projectScripts = all;
        await saveSettings();
        return send(res, 200, { ok: true, scripts: list });
      } catch (e) { return send(res, 200, { error: e.message }); }
    }
    if (p === '/api/project/editors' && m === 'GET') {
      const list = await editorTargets(url.searchParams.get('force') === '1');
      return send(res, 200, { editors: list.map(({ id, name }) => ({ id, name })), preferred: settings.openInEditor || '' });
    }

    if (p === '/api/workspace/checkout' && m === 'POST') {
      const { workspace, mode = 'local', branchName } = await readBody(req);
      const ws = resolveIn(workspace, '.');
      if (mode === 'local') return send(res, 200, { ok: true, mode: 'local', workspace: ws });
      const runGit = (args, cwd) => new Promise((resolve) => {
        const ch = spawn('git', args, { cwd, windowsHide: true });
        let out = '';
        ch.stdout.on('data', (d) => { out += d; });
        ch.stderr.on('data', (d) => { out += d; });
        ch.on('error', (e) => resolve({ code: 1, out: e.message }));
        ch.on('close', (code) => resolve({ code, out: out.trim() }));
      });
      const check = await runGit(['rev-parse', '--is-inside-work-tree'], ws);
      if (check.code !== 0) {
        return send(res, 400, { error: 'Not a git repository. Worktree/Branch checkout modes require a Git repo.' });
      }
      const safeBranch = (branchName || `comedy-${Date.now().toString(36)}`).replace(/[^A-Za-z0-9/_-]/g, '-');
      const dirty = (await dirtyFiles(ws)).length;
      if (mode === 'worktree') {
        const wtDir = path.join(os.tmpdir(), 'comedy-worktrees', `${path.basename(ws)}-${safeBranch.replace(/\//g, '-')}`);
        await fsp.mkdir(path.dirname(wtDir), { recursive: true });
        const r = await runGit(['worktree', 'add', '-b', safeBranch, wtDir], ws);
        if (r.code !== 0) return send(res, 400, { error: r.out || 'git worktree add failed' });
        const included = await copyWorktreeIncludes(await repoRoot(ws), wtDir).catch(() => []); // .worktreeinclude (lib/worktrees.js)
        return send(res, 200, { ok: true, mode: 'worktree', branch: safeBranch, workspace: wtDir, dirty, included });
      }
      if (mode === 'branch') {
        const r = await runGit(['checkout', '-b', safeBranch], ws);
        if (r.code !== 0) return send(res, 400, { error: r.out || 'git checkout -b failed' });
        return send(res, 200, { ok: true, mode: 'branch', branch: safeBranch, workspace: ws });
      }
      return send(res, 400, { error: `Unknown checkout mode: ${mode}` });
    }

    if (p === '/api/git-status' && m === 'GET') {
      const ws = resolveIn(url.searchParams.get('workspace') || settings.defaultWorkspace, '.');
      const out = await new Promise((resolve) => {
        const ch = spawn('git', ['status', '--porcelain'], { cwd: ws, windowsHide: true });
        let s = '';
        ch.stdout.on('data', (d) => { s += d; });
        ch.stderr.on('data', (d) => { s += d; });
        ch.on('error', () => resolve(null));
        ch.on('close', (code) => resolve({ code, s }));
      });
      if (!out || out.code !== 0) return send(res, 200, { isRepo: false, files: [] });
      const files = out.s.split(/\r?\n/).filter(Boolean).map((line) => ({
        code: line.slice(0, 2).trim() || 'M',
        path: line.slice(3).trim(),
      }));
      return send(res, 200, { isRepo: true, workspace: ws, files });
    }

    if (p === '/api/worktrees' && m === 'GET') {
      try { return send(res, 200, await listWorktrees(url.searchParams.get('workspace') || '')); } catch (e) { return send(res, 200, { repo: '', worktrees: [], branches: [], error: e.message }); }
    }
    // A branch's changes since it left the current one (View Diff), and merging it in (Merge into Current Branch):
    // uncommitted changes stop the merge; a conflict aborts it unless keepConflicts (then it stays open, listed).
    if (p === '/api/worktrees/diff' && m === 'GET') {
      try { return send(res, 200, await worktreeDiff(url.searchParams.get('workspace') || '', url.searchParams.get('branch') || '')); } catch (e) { return send(res, 400, { error: e.message }); }
    }
    if (p === '/api/worktrees/merge' && m === 'POST') {
      const { workspace, branch, keepConflicts } = await readBody(req);
      try { const r = await mergeWorktreeBranch(workspace, branch, { keepConflicts: !!keepConflicts }); if (r.merged) publishEvent('workspace.merged', { workspace, branch }); return send(res, 200, r); } catch (e) { return send(res, 400, { error: e.message }); }
    }
    return false;
  };
}
