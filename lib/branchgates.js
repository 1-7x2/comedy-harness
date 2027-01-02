// The branch and test gates of the tools, moved out of server.js: a new branch before the first change on the default one,
// a proper name before a push, and the test suite before a commit or a pull request.
import path from 'node:path';
import { onlyReads } from '../public/filetools.js';
import { canonicalPath } from './filelock.js';
import { ciAfterCommand, noteFor } from './ciwait.js';
import {
  repoRootOf, branchInfo, gitCommandActs, ensureWorkBranch, noteAiBranch, pushedSync, renameBranch,
} from './gitflow.js';
import { suiteDirOf, isFullSuite, suiteOf, recordRun, gateProblem } from './testgate.js';
import * as gitx from './git.js';

export function createBranchGates({ forge, insideDir, localWs, PATCH_FILES, resolveIn, tools, live }) {
  // The user's rules, enforced in code for every model (the page's tool route and the CLI's srv.tools share these
  // wrappers): work in a repo on its default branch goes on a new branch named from the user's words; a branch the
  // harness made must be renamed before a push or a PR; the full test suite runs before a commit or a PR. The user's
  // own actions (the Git pane's routes, the !command shell escape with ctx.structured) are never gated.
  const aiBranchesOn = () => live.settings.aiBranches !== false;
  // A finished command that was the project's full suite, for the test gate. Files the AI changed while it ran (a long
  // suite in the background) make it a test of neither version.
  const aiWrites = []; // { file, at }: the AI's newest file changes
  // The line under a command that pushed, opened or merged a pull request, or ran CI again: how to wait for its result
  // (lib/ciwait.js). '' for every other command, and in a project without CI.
  const ciLineAfter = (command, output, code, cwd) => (/\b(?:push|pr|mr|rerun)\b/.test(command) ? ciAfterCommand({ command, output, ok: code === 0, cwd, gitx, detect: (dir) => forge.detect(dir) }).then(noteFor).catch(() => '') : Promise.resolve(''));
  async function noteSuiteRun(command, cwd, code, startedAt, via) {
    if (!cwd || !localWs(cwd)) return;
    const root = await repoRootOf(cwd) || cwd;
    const dir = await suiteDirOf(cwd, root);
    if (!dir || !isFullSuite(command, await suiteOf(dir))) return;
    await recordRun({ root: dir, treeRoot: root, command, code, via, changed: aiWrites.some((w) => w.at > startedAt && insideDir(canonicalPath(root), canonicalPath(w.file))) });
  }
  const BRANCH_NOTE = (b) => `[Comedy Harness: this repo was on ${b.from}, so the work goes on the new branch ${b.name}. Rename it with rename_branch before a pull request.]`;
  const renameFirstMsg = (info) => `This branch (${info.branch}) was made by Comedy Harness and has no proper name yet. Call rename_branch first${info.style?.count ? `. This repo's other branches look like: ${info.style.examples.join(', ')}` : ''}.${info.suggestion ? ` Suggested name: ${info.suggestion}.` : ''} Then push and open the pull request.`;
  const defaultPrMsg = (info) => `Opening a pull request from the default branch (${info.branch}) is not allowed: the work goes on a branch of its own. Make a branch for the changes. (Only when the user wants the work on ${info.branch} itself: they say so, like "work on ${info.branch} directly", and then no pull request is needed: commit and push there.)`;
  const defaultPushMsg = (info) => `Pushing the default branch (${info.branch}) directly is not allowed unless the user asked for it (their own words, like "commit it to ${info.branch}" for this once, or "work on ${info.branch} directly" for the whole chat). Work on a branch of its own, or ask the user with ask_user: their answer counts.`;
  async function prGateFor(ws, turn) {
    if (!ws || !localWs(ws)) return '';
    const root = await repoRootOf(resolveIn(ws, '.'));
    if (!root) return '';
    const info = await branchInfo(root);
    if (info.auto && !info.named) return renameFirstMsg(info);
    if (info.onDefault && !turn?.allowMain) return defaultPrMsg(info);
    return gateProblem({ root, cwd: resolveIn(ws, '.'), turn });
  }
  // "git switch main && git merge … && git push": the line itself goes to that branch first.
  const goesTo = (command, branch) => new RegExp(`\\bgit\\s+(?:switch|checkout)\\s+${String(branch).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s|;|&|$)`).test(String(command || ''));
  // The git acts in a run_command / manage_task start line: make the branch before a commit, and hold commits, pushes
  // and PR creations to the gates. Returns { note, branch } for a branch made here (note '' when none was).
  async function commandBranchGates(command, cwd, turn, chat) {
    const acts = gitCommandActs(command);
    if (!acts.length) return { note: '', branch: null };
    let made = null;
    for (const a of acts) {
      const dir = a.dir ? path.resolve(cwd, a.dir) : cwd;
      const root = await repoRootOf(dir);
      if (!root) continue;
      if (a.kind === 'commit' && !a.dry) {
        const why = await gateProblem({ root, cwd: dir, turn });
        if (why) throw new Error(why);
        if (aiBranchesOn()) {
          const b = await ensureWorkBranch({ cwd: dir, chat, asked: turn?.asked || '', turn }).catch(() => null);
          if (b) made = b;
        }
      }
      if (a.kind === 'push' || a.kind === 'pr' || a.kind === 'mr') {
        const info = await branchInfo(root);
        // The user said to put it on main: a push that goes there (by its name, or after switching to it in the same line)
        // needs no name for the work branch.
        const toMain = !!turn?.allowMain && a.kind === 'push' && (a.refs?.includes(info.base) || goesTo(command, info.base));
        if (info.auto && !info.named && !toMain) throw new Error(renameFirstMsg(info));
        if (info.onDefault && !turn?.allowMain) throw new Error(a.kind === 'push' ? defaultPushMsg(info) : defaultPrMsg(info));
        if (a.refs?.includes(info.base) && !turn?.allowMain) throw new Error(defaultPushMsg({ ...info, branch: info.base })); // git push origin HEAD:main
        if (a.kind !== 'push') { const why = await gateProblem({ root, cwd: dir, turn }); if (why) throw new Error(why); }
      }
    }
    return made ? { note: BRANCH_NOTE(made), branch: { name: made.name, from: made.from, created: true } } : { note: '', branch: null };
  }
  // Before the first real write into a repo (the file's own repo, not only the chat's folder, which can be a parent
  // of several): a new branch when the default one is checked out. A failure here never breaks the write.
  const BRANCH_TARGET = {
    write_file: (a) => a.path || '.',
    edit_file: (a) => a.path || '.',
    multi_edit: (a) => a.path || '.',
    notebook_edit: (a) => a.path || '.',
    apply_patch: (a) => [...String(a.patch || '').matchAll(PATCH_FILES)].map((x) => x[1].trim()).filter((r) => r && r !== '/dev/null')[0] || '.',
    package_app: (a) => a.folder || '.',
    create_skill: (a) => (a.scope === 'user' ? '' : path.join('.agents', 'skills')),
    // (Pictures, sounds and videos only when a path in the project was given. An artifact is the chat's, not the project's.)
    create_image: (a) => a.path || '', make_qr: (a) => a.path || '',
    create_sound: (a) => a.path || '',
    create_video: (a) => a.path || '',
    create_3d: (a) => a.path || '',
    move_file: (a) => a.path || '.', copy_file: (a) => a.to || '.', delete_file: (a) => a.path || '.', rename_symbol: (a) => a.path || '.',
    edit_document: (a) => (onlyReads('edit_document', a) ? '' : a.path || '.'), create_pdf: (a) => a.path || '', edit_image: (a) => a.path || '', edit_media: (a) => a.path || '',
  };
  for (const [name, targetOf] of Object.entries(BRANCH_TARGET)) {
    if (!tools[name]) continue;
    const run = tools[name];
    tools[name] = async (args = {}, ws, ctx) => {
      let made = null;
      if (ws && localWs(ws) && aiBranchesOn() && !ctx?.structured) {
        try {
          const rel = targetOf(args || {});
          if (rel) made = await ensureWorkBranch({ file: resolveIn(ws, rel), chat: ctx?.turn?.chat || ctx?.sessionId || '', asked: ctx?.turn?.asked || '', turn: ctx?.turn });
        } catch { made = null; } // the branch is a help, never a blocker
      }
      const out = await run.call(tools, args, ws, ctx);
      for (const f of (out && typeof out === 'object' ? out.meta?.fileChanges : null) || []) aiWrites.push({ file: path.resolve(String(f.path)), at: Date.now() });
      if (aiWrites.length > 400) aiWrites.splice(0, aiWrites.length - 400);
      if (!made) return out;
      const meta = { ...(out && typeof out === 'object' ? out.meta || {} : {}), branch: { name: made.name, from: made.from, created: true } };
      if (out && typeof out === 'object') return { ...out, text: `${out.text ?? ''}\n${BRANCH_NOTE(made)}`, meta };
      return `${out ?? ''}\n${BRANCH_NOTE(made)}`;
    };
  }
  {
    const run = tools.run_command;
    tools.run_command = async (args = {}, ws, ctx) => {
      if (!ws || !localWs(ws) || ctx?.structured) return run.call(tools, args, ws, ctx);
      const command = String(args?.command || '');
      const cwd = ctx?.runIn || resolveIn(ws, args?.cwd ? String(args.cwd) : '.');
      const { note: branchNote, branch } = await commandBranchGates(command, cwd, ctx?.turn, ctx?.turn?.chat || ctx?.sessionId || '');
      const startedAt = Date.now();
      const out = await run.call(tools, args, ws, ctx);
      for (const a of gitCommandActs(command)) if (a.kind === 'branch' && aiBranchesOn()) await noteAiBranch(a.dir ? path.resolve(cwd, a.dir) : cwd, a.name, ctx?.turn?.chat || '').catch(() => {});
      // A full suite that finished here counts for the test gate (a run moved to the background is recorded at its
      // close, adoptTask above: suites can be longer than the 600 s limit).
      const text = out && typeof out === 'object' ? String(out.text ?? '') : String(out ?? '');
      const m = [...text.matchAll(/^\[exit code (\d+)\]/gm)].at(-1); // (the last one: a test's own output may print such a line)
      if (m && !(out && typeof out === 'object' && out.meta?.task)) await noteSuiteRun(command, cwd, Number(m[1]), startedAt, 'command').catch(() => {}); // the gate's memory never breaks a command
      const note = [branchNote, m && !(out && typeof out === 'object' && out.meta?.task) ? await ciLineAfter(command, text, Number(m[1]), cwd) : ''].filter(Boolean).join('\n');
      if (!note) return out;
      if (out && typeof out === 'object') return { ...out, text: `${out.text ?? ''}\n${note}`, meta: { ...(out.meta || {}), ...(branchNote ? { branch } : {}) } };
      return `${out ?? ''}\n${note}`;
    };
  }
  {
    const run = tools.manage_task;
    tools.manage_task = async (args = {}, ws, ctx) => {
      if (args?.action !== 'start' || !args.command || !ws || !localWs(ws) || ctx?.structured) return run.call(tools, args, ws, ctx);
      const cwd = resolveIn(ws, args.cwd || '.');
      const { note, branch } = await commandBranchGates(String(args.command), cwd, ctx?.turn, ctx?.turn?.chat || ctx?.sessionId || '');
      const out = await run.call(tools, args, ws, ctx);
      if (!note) return out;
      if (out && typeof out === 'object') return { ...out, text: `${out.text ?? ''}\n${note}`, meta: { ...(out.meta || {}), branch } };
      return `${out ?? ''}\n${note}`;
    };
  }
  // rename_branch: the model names the branch the harness made (or any local branch). Without name it shows the
  // current branch, the repo's style with examples and a suggestion. A pushed branch needs the user's OK first
  // (public/approval.js ctx.renamePushed asks; this is the backstop for calls that skipped the ask, e.g. run_code).
  tools.rename_branch = async ({ name, branch } = {}, ws, ctx) => {
    const info = await branchInfo(resolveIn(ws, '.'));
    if (!info.isRepo) throw new Error('This folder is not a Git repository.');
    const from = String(branch || info.branch || '').trim();
    if (!name) {
      const s = info.style;
      const styleText = s.count >= 3 && (s.words || s.prefix !== null)
        ? `This repo's branches use ${[s.words && `${s.words} names`, s.prefix === true && `prefixes like ${s.prefixes[0]}/`, s.prefix === false && 'no prefix'].filter(Boolean).join(' with ')}${s.examples.length ? ` (examples: ${s.examples.join(', ')})` : ''}.`
        : 'This repo has no clear branch naming style yet: name it whatever fits the change.';
      return `Current branch: ${info.branch || '(detached HEAD)'}${info.onDefault ? ' (the default branch)' : ''}${info.auto && !info.named ? ', made by Comedy Harness and not named yet: rename it before a push or pull request' : ''}.\n${styleText}\nSuggested name: ${info.suggestion || '(none)'}.\nCall rename_branch with name to rename${info.pushed ? ' (this branch was pushed: the call asks the user first)' : ''}.`;
    }
    if (!from || from === 'HEAD') throw new Error('No branch to rename (detached HEAD?).');
    const isPushed = from === info.branch ? info.pushed : pushedSync(info.root, from);
    if (isPushed && !ctx?.approved) throw new Error(`The branch "${from}" was pushed to the remote, so renaming it needs the user's OK: call rename_branch directly (not inside run_code) so the user is asked. The old name stays on the remote, and an open pull request for it closes on GitHub.`);
    const r = await renameBranch(info.root, { from, to: String(name).trim(), force: false });
    return { text: `Renamed ${r.from} to ${r.branch}.${r.note ? `\n${r.note}` : ''}`, meta: { branch: { name: r.branch, from: r.from, renamed: true } } };
  };

  return { ciLineAfter, noteSuiteRun, prGateFor };
}
