// The fixed part of Claude Code Review (.github/workflows/claude-code-review.yml). Claude reads and judges; this
// script decides what has to be read, checks that every step really happened, and writes on the pull request. Before
// (2026-12-11), one Claude run was asked to start four reviewers and a second check, and it skipped most of them on
// five of six pull requests: a prompt can ask for a step, only code can insist on it.
//
//   prepare      what to review: one patch file per changed file, without generated files and translations, and on a
//                later push only the files that changed since the last review
//   reviewer     one reviewer's answer: did it read every file, and what did it find
//   candidates   everything the reviewers found, numbered, without doubles
//   verdicts     the second check's answer: is there a verdict for every number
//   post         notes on the changed lines, and one summary comment that is updated on every push
// Node built-ins only. The GitHub API goes through `gh api` with the job's own token.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const MARK = '<!-- comedy-claude-review';
const BOT = 'github-actions[bot]';

// Files nobody should review by eye: built from others, bundled libraries, and translations (the checks in
// scripts/checks compare those with the English).
const GENERATED = [
  /^public\/i18n\/.*\.json$/, /^public\/vendor\//, /^package-lock\.json$/,
  /^README\.[A-Za-z-]+\.md$/, /^docs\/(?!en\/)[^/]+\//, /^scripts\/i18n\/(?!en\.txt$)[^/]+\.txt$/,
  /\.(png|ico|icns|jpe?g|gif|webp|woff2?|ttf|exe|wasm|zip)$/i,
];
export const isGenerated = (file) => GENERATED.some((re) => re.test(file));
// Of those, the ones no check compares either (dependency locks, bundled libraries, programs, archives): the summary
// names them, for the maintainer to look at.
const UNCHECKED = [/^public\/vendor\//, /(^|\/)package-lock\.json$/, /\.(exe|wasm|zip)$/i];
export const uncheckedFiles = (paths) => paths.filter((p) => UNCHECKED.some((re) => re.test(p)));

// "diff --git" blocks of a unified diff -> [{ path, patch, added, removed }], and oldPath for a renamed (or copied) file
export function splitDiff(text) {
  const out = [];
  for (const block of String(text || '').split(/^(?=diff --git )/m)) {
    if (!block.startsWith('diff --git ')) continue;
    const to = /^\+\+\+ "?b\/(.+?)"?\t?$/m.exec(block)?.[1];
    const from = /^--- "?a\/(.+?)"?\t?$/m.exec(block)?.[1];
    const head = /^diff --git "?a\/(.+?)"? "?b\/(.+?)"?$/m.exec(block);
    const file = to || from || head?.[2];
    if (!file) continue;
    const old = /^(?:rename|copy) from "?(.+?)"?$/m.exec(block)?.[1] || from;
    const body = block.slice(block.indexOf('\n@@') + 1 || block.length).split('\n');
    out.push({ path: file, ...(old && old !== file ? { oldPath: old } : {}), patch: block, added: body.filter((l) => l.startsWith('+')).length, removed: body.filter((l) => l.startsWith('-')).length });
  }
  return out;
}

// The part of a patch that says what changed. Line numbers and blob ids move when main is merged in; the change doesn't.
const essence = (patch) => patch.split('\n').filter((l) => !/^(index |similarity index )/.test(l)).map((l) => l.replace(/^@@ [^@]*@@.*/, '@@')).join('\n');

// What to review now: every file, or only those whose own change is different from the last reviewed commit's.
export function filesToReview(now, before = null) {
  const files = now.filter((f) => !isGenerated(f.path));
  if (!before) return files;
  const old = new Map(before.map((f) => [f.path, essence(f.patch)]));
  return files.filter((f) => old.get(f.path) !== essence(f.patch));
}

// The lines of the new file a note can be put on: GitHub only takes lines that are part of the diff.
export function noteLines(patch) {
  const lines = new Set(); let n = 0; let inHunk = false;
  for (const l of patch.split('\n')) {
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(l);
    if (h) { n = Number(h[1]); inHunk = true; continue; }
    if (!inHunk || l.startsWith('\\')) continue;
    if (l.startsWith('+') || l.startsWith(' ')) { lines.add(n); n++; }
  }
  return lines;
}
// The finding's line when a note fits there, else the nearest one within a few lines, else 0 (it goes in the summary).
export function noteLine(patch, line) {
  const lines = noteLines(patch || ''); const want = Number(line) || 0;
  if (want <= 0) return 0;
  if (lines.has(want)) return want;
  const near = [...lines].filter((n) => Math.abs(n - want) <= 5).sort((a, b) => Math.abs(a - want) - Math.abs(b - want));
  return near[0] || 0;
}

const str = (v, max = 4000) => String(v ?? '').trim().slice(0, max);

// One reviewer's answer(s): Claude's structured output, parsed. A second pass adds to the first. A file may be named by
// its patch (patches/0001.diff, as files.txt lists it next to the path): patches maps those names to the files.
export function readReviewer(outputs, expected, patches = {}) {
  const read = new Set(); const findings = []; let answers = 0;
  // A path as a reviewer wrote it: without "./" or "/" in front, and without a diff's "b/" unless that is a folder of the
  // pull request's own (b/x.js).
  const known = new Set(expected);
  const cleanPath = (p) => { const s = str(p, 500).replace(/^\.?\//, ''); return known.has(s) ? s : s.replace(/^b\//, ''); };
  const fileOf = (p) => { const m = /(?:^|\/)(patches\/\d+\.diff)$/.exec(p); return (m && Object.hasOwn(patches, m[1]) && patches[m[1]]) || p; };
  for (const raw of outputs) {
    let j = null;
    try { j = JSON.parse(raw); } catch { continue; }
    if (!j || !Array.isArray(j.files_read) || !Array.isArray(j.findings)) continue;
    answers++;
    for (const f of j.files_read) read.add(fileOf(cleanPath(f)));
    for (const f of j.findings) {
      if (!str(f?.title) || !str(f?.why)) continue;
      findings.push({ path: cleanPath(f.path), line: Number(f.line) || 0, title: str(f.title, 200), why: str(f.why), severity: ['high', 'medium', 'low'].includes(f.severity) ? f.severity : 'medium' });
    }
  }
  return { answered: answers > 0, missing: expected.filter((p) => !read.has(p)), findings };
}

// Everything found, numbered. Two reviewers on the same line (or the same title in one file) are one finding. A finding
// without a line (0) is near no line: only its title can make it a twin.
export function mergeFindings(reviews) {
  const out = [];
  for (const { reviewer, findings } of reviews) {
    for (const f of findings) {
      const twin = out.find((o) => o.path === f.path && ((f.line && o.line && Math.abs(o.line - f.line) <= 2) || o.title.toLowerCase() === f.title.toLowerCase()));
      if (twin) { if (!twin.by.includes(reviewer)) twin.by.push(reviewer); twin.why = twin.why === f.why ? twin.why : `${twin.why}\n\nAlso: ${f.title}. ${f.why}`; continue; }
      out.push({ ...f, by: [reviewer] });
    }
  }
  return out.map((f, i) => ({ id: i + 1, ...f }));
}

export function readVerdicts(outputs, candidates) {
  const byId = new Map();
  for (const raw of outputs) {
    let j = null;
    try { j = JSON.parse(raw); } catch { continue; }
    for (const v of Array.isArray(j?.verdicts) ? j.verdicts : []) {
      if (!['confirmed', 'wrong', 'minor', 'already-reported'].includes(v?.verdict) || !str(v.reason)) continue;
      byId.set(Number(v.id), { verdict: v.verdict, reason: str(v.reason, 1500) });
    }
  }
  const judged = candidates.map((c) => ({ ...c, ...(byId.get(c.id) || { verdict: '', reason: '' }) }));
  return {
    missing: judged.filter((c) => !c.verdict).map((c) => c.id),
    confirmed: judged.filter((c) => c.verdict === 'confirmed'),
    leftOut: judged.filter((c) => c.verdict && c.verdict !== 'confirmed'),
  };
}

// Claude's words on GitHub: no pings (an "@name" would notify a stranger), no hidden markers of our own.
export const quiet = (s) => str(s, 6000).replace(/@(?=[A-Za-z0-9])/g, '@\u200b').replace(/<!--/g, '&lt;!--');

export function renderNote(f) {
  return `**${quiet(f.title)}**\n\n${quiet(f.why)}\n\n<sub>Found by the ${f.by.join(' and ')} reviewer, confirmed by a second check.</sub>\n${MARK} finding -->`;
}

const WHY_LEFT = { wrong: 'not a problem', minor: 'too small to fix', 'already-reported': 'already noted on this pull request' };
export function renderSummary({ sha, files = [], reviewers = [], confirmed = [], leftOut = [], problems = [], since = '', skipped = '', unchecked = [] }) {
  const n = (c, one, many) => `${c} ${c === 1 ? one : many}`;
  const lines = [`${MARK} sha=${sha} -->`, '### Claude Code Review', ''];
  if (skipped) lines.push(skipped);
  else {
    lines.push(`${n(reviewers.length, 'reviewer', 'reviewers')} read ${n(files.length, 'changed file', 'changed files')}${since ? ` (what changed since ${since.slice(0, 7)})` : ''}. ${confirmed.length + leftOut.length
      ? `${n(confirmed.length + leftOut.length, 'possible problem', 'possible problems')} got a second check: **${confirmed.length} confirmed**, ${leftOut.length} left out.`
      : 'Nothing to report.'}`);
  }
  if (problems.length) lines.push('', '**This review is not complete:**', ...problems.map((p) => `- ${quiet(p)}`));
  if (unchecked.length) lines.push('', `**Not read by the reviewers, and no check compares them** (dependencies and bundled files; look at these yourself): ${unchecked.map((p) => `\`${quiet(p)}\``).join(', ')}`);
  if (confirmed.length) {
    lines.push('', '| Problem | Where | How bad |', '| --- | --- | --- |');
    for (const f of confirmed) lines.push(`| ${quiet(f.title).replace(/\|/g, '\\|').replace(/\s+/g, ' ')} | \`${f.path}${f.line ? `:${f.line}` : ''}\` | ${f.severity} |`);
    for (const f of confirmed.filter((x) => x.noNote)) lines.push('', `**${quiet(f.title)}** (\`${f.path}${f.line ? `:${f.line}` : ''}\`)`, '', quiet(f.why));
  }
  if (leftOut.length) {
    lines.push('', `<details><summary>Left out (${leftOut.length})</summary>`, '');
    for (const f of leftOut) lines.push(`- **${quiet(f.title)}** (\`${f.path}${f.line ? `:${f.line}` : ''}\`): ${WHY_LEFT[f.verdict]}. ${quiet(f.reason).replace(/\s+/g, ' ')}`);
    lines.push('', '</details>');
  }
  lines.push('', `<sub>Commit ${sha.slice(0, 7)}. Each push reviews only what changed since the last review.</sub>`);
  return lines.join('\n');
}
// The commit our last complete review was about, from the summary comment ('' when there is none).
// The inline notes this workflow posted before: only the bot's own, ending in its marker, one short line each. Anybody can
// comment on a public pull request, and a note on this list keeps the reviewers from raising the same problem again.
export const earlierNotes = (comments) => comments
  .filter((c) => c.user?.login === BOT && String(c.body || '').trimEnd().endsWith(`${MARK} finding -->`))
  .map((c) => `${c.path}:${c.line || c.original_line || '?'}  ${String(c.body).split('\n')[0].slice(0, 300)}`);

export const lastReviewed = (comments) => comments.filter((c) => c.user?.login === BOT && String(c.body || '').startsWith(MARK) && !/This review is not complete/.test(c.body))
  .map((c) => /sha=([0-9a-f]{40})/.exec(c.body)?.[1] || '').filter(Boolean).at(-1) || '';

// ------------------------------------------------------------------------------------------------ in the workflow
const env = process.env;
const out = (k, v) => { if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, `${k}=${String(v).replace(/[\r\n]+/g, ' ')}\n`); };
const summary = (t) => { console.log(t); if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `${t}\n`); };
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
// REVIEW_GH: a stand-in for gh (a script node runs), for the checks in scripts/checks.
const gh = (args, input) => execFileSync(env.REVIEW_GH ? process.execPath : 'gh', [...(env.REVIEW_GH ? [env.REVIEW_GH] : []), 'api', ...args, ...(input ? ['--input', '-'] : [])], { encoding: 'utf8', input: input ? JSON.stringify(input) : undefined, maxBuffer: 256 * 1024 * 1024 });
const ghList = (url) => gh([url, '--paginate', '--jq', '.[]']).split('\n').filter(Boolean).map((l) => JSON.parse(l));
const readJson = (f, or) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return or; } };
const prDiff = (sha, main) => splitDiff(git('-c', 'core.quotePath=false', 'diff', '--no-color', '--find-renames', `${git('merge-base', main, sha).trim()}`, sha));

// Each changed file as it was at commit `from`, in before/ under its path now. A renamed file is looked up by its old path.
export function writeBefore(dir, from, files, cwd = process.cwd()) {
  for (const f of files) {
    const to = path.resolve(dir, 'before', f.path);
    if (!to.startsWith(path.resolve(dir, 'before') + path.sep)) continue;
    let text = null; try { text = execFileSync('git', ['show', `${from}:${f.oldPath || f.path}`], { cwd, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { /* new in this pull request */ }
    if (text !== null) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, text); }
  }
}

function prepare(dir) {
  const { REPO, PR, SHA, MAIN } = env;
  // What the pull request is compared with: its own base (a stacked pull request's is another branch). The rules
  // (CLAUDE.md, REVIEW.md) always come from main.
  const base = `origin/${env.BASE || MAIN}`;
  const comments = ghList(`repos/${REPO}/issues/${PR}/comments?per_page=100`);
  let since = lastReviewed(comments); let before = null;
  // A rerun on the commit that was reviewed last is a review of it again, in full: compared with itself nothing would be
  // left to read, and its summary would be replaced by "nothing new".
  if (since === SHA) since = '';
  if (since) {
    // A force push can leave the last reviewed commit outside the branch; GitHub still has it for a while.
    try { git('cat-file', '-e', `${since}^{commit}`); } catch { try { git('fetch', '-q', 'origin', since); } catch { since = ''; } }
    if (since) { try { before = prDiff(since, base); } catch { since = ''; } }
  }
  const all = prDiff(SHA, base);
  const files = filesToReview(all, before);
  fs.mkdirSync(path.join(dir, 'patches'), { recursive: true });
  const index = files.map((f, i) => { const name = `patches/${String(i + 1).padStart(4, '0')}.diff`; fs.writeFileSync(path.join(dir, name), f.patch); return { file: f.path, patch: name, added: f.added, removed: f.removed }; });
  fs.writeFileSync(path.join(dir, 'files.json'), JSON.stringify(index, null, 1));
  fs.writeFileSync(path.join(dir, 'files.txt'), index.map((f) => `${f.patch}\t+${f.added}\t-${f.removed}\t${f.file}`).join('\n') + '\n');
  fs.writeFileSync(path.join(dir, 'all-files.txt'), all.map((f) => `+${f.added}\t-${f.removed}\t${f.path}`).join('\n') + '\n');
  // What the reviewers would otherwise ask git for (they get no shell): each changed file as it was, and the commits.
  const from = git('merge-base', base, SHA).trim();
  writeBefore(dir, from, files);
  fs.writeFileSync(path.join(dir, 'commits.txt'), git('log', '--no-color', '--format=%h %an: %s', `${from}..${SHA}`));
  const notes = earlierNotes(ghList(`repos/${REPO}/pulls/${PR}/comments?per_page=100`));
  fs.writeFileSync(path.join(dir, 'earlier-notes.txt'), notes.join('\n') + '\n');
  const pr = JSON.parse(gh([`repos/${REPO}/pulls/${PR}`]));
  fs.writeFileSync(path.join(dir, 'about.md'), `# ${pr.title}\n\n${pr.body || ''}\n`);
  for (const f of ['REVIEW.md', 'CLAUDE.md']) { try { fs.writeFileSync(path.join(dir, f), git('show', `origin/${MAIN}:${f}`)); } catch { /* main has none */ } }
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ sha: SHA, since }));
  out('count', files.length); out('since', since);
  summary(files.length ? `${files.length} files to review${since ? `, changed since ${since.slice(0, 7)}` : ''} (${all.length} in the pull request; generated files and translations are left to the checks).`
    : `Nothing new to review${since ? ` since ${since.slice(0, 7)}` : ''}.`);
}

// argv: the folder with the pull request, where to write the result. FIRST and SECOND hold the two passes' answers.
function reviewer(dir, file) {
  const files = readJson(path.join(dir, 'files.json'), []);
  const expected = files.map((f) => f.file);
  const r = readReviewer([env.FIRST, env.SECOND].filter(Boolean), expected, Object.fromEntries(files.map((f) => [f.patch, f.file])));
  fs.writeFileSync(file, JSON.stringify({ reviewer: env.REVIEWER, ...r }, null, 1));
  out('missing', r.missing.length); out('answered', r.answered);
  if (r.missing.length) fs.writeFileSync(path.join(dir, 'missed.txt'), r.missing.map((m) => `${readJson(path.join(dir, 'files.json'), []).find((f) => f.file === m).patch}\t${m}`).join('\n') + '\n');
  summary(`${env.REVIEWER}: read ${expected.length - r.missing.length} of ${expected.length} files, ${r.findings.length} possible problems.`);
  if (env.LAST === 'true' && (!r.answered || r.missing.length)) {
    console.log(`::error::The ${env.REVIEWER} reviewer ${r.answered ? `didn't read ${r.missing.slice(0, 10).join(', ')}${r.missing.length > 10 ? ' and more' : ''}` : 'gave no answer'}.`);
    process.exit(1);
  }
}

function candidates(dir, file) {
  const reviews = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => readJson(path.join(dir, f), null)).filter(Boolean) : [];
  const list = mergeFindings(reviews);
  fs.writeFileSync(file, JSON.stringify(list, null, 1));
  out('count', list.length);
  summary(`${list.length} possible problems to check a second time.`);
}

function verdicts(candidateFile, file) {
  const list = readJson(candidateFile, []);
  const r = readVerdicts([env.FIRST, env.SECOND].filter(Boolean), list);
  fs.writeFileSync(file, JSON.stringify(r, null, 1));
  out('missing', r.missing.join(', '));
  summary(`${r.confirmed.length} confirmed, ${r.leftOut.length} left out, ${r.missing.length} without a verdict.`);
  if (env.LAST === 'true' && r.missing.length) { console.log(`::error::The second check gave no verdict for ${r.missing.join(', ')}.`); process.exit(1); }
}

function post(dir) {
  const { REPO, PR, SHA } = env;
  const now = JSON.parse(gh([`repos/${REPO}/pulls/${PR}`]));
  if (now.state !== 'open' || now.head.sha !== SHA) { summary('The pull request has a newer commit or is closed, so this review is not posted.'); out('findings', 0); return; }
  const meta = readJson(path.join(dir, 'input', 'meta.json'), { since: '' });
  const files = readJson(path.join(dir, 'input', 'files.json'), []);
  const need = (env.REVIEWERS || '').split(' ').filter(Boolean);
  const reviews = need.map((id) => ({ id, r: readJson(path.join(dir, 'reviewers', `${id}.json`), null) }));
  const judged = readJson(path.join(dir, 'result', 'verdicts.json'), null);
  const problems = files.length ? [
    ...reviews.filter(({ r }) => !r?.answered).map(({ id }) => `The ${id} reviewer gave no answer.`),
    ...reviews.filter(({ r }) => r?.answered && r.missing.length).map(({ id, r }) => `The ${id} reviewer didn't read ${r.missing.slice(0, 5).join(', ')}${r.missing.length > 5 ? ` and ${r.missing.length - 5} more` : ''}.`),
    ...(judged ? [] : ['The second check didn\'t run.']),
    ...(judged?.missing.length ? [`The second check gave no verdict for ${judged.missing.length} possible problems.`] : []),
  ] : [];
  const confirmed = (judged?.confirmed || []).map((f) => {
    const p = files.find((x) => x.file === f.path);
    const line = p ? noteLine(fs.readFileSync(path.join(dir, 'input', p.patch), 'utf8'), f.line) : 0;
    return { ...f, noteAt: line, noNote: !line };
  });
  const notes = confirmed.filter((f) => f.noteAt);
  if (notes.length) {
    try {
      gh([`repos/${REPO}/pulls/${PR}/reviews`, '--method', 'POST'], { commit_id: SHA, event: 'COMMENT', comments: notes.map((f) => ({ path: f.path, line: f.noteAt, side: 'RIGHT', body: renderNote(f) })) });
    } catch (e) {
      console.log(`::warning::GitHub refused the notes on the lines, so they are in the summary: ${String(e.stderr || e.message).slice(0, 500).replace(/\r?\n/g, ' ')}`);
      for (const f of notes) f.noNote = true;
    }
  }
  let changed = []; try { changed = fs.readFileSync(path.join(dir, 'input', 'all-files.txt'), 'utf8').split('\n').map((l) => l.split('\t')[2]).filter(Boolean); } catch { /* none */ }
  const body = renderSummary({ sha: SHA, files, reviewers: reviews.filter(({ r }) => r?.answered), confirmed, leftOut: judged?.leftOut || [], problems, since: meta.since, unchecked: uncheckedFiles(changed),
    skipped: files.length ? '' : `Nothing new to review${meta.since ? ` since ${meta.since.slice(0, 7)}: the pull request's own changes are the same` : ': only generated files and translations changed'}.` });
  const mine = ghList(`repos/${REPO}/issues/${PR}/comments?per_page=100`).filter((c) => c.user?.login === BOT && String(c.body || '').startsWith(MARK)).at(-1);
  if (mine) gh([`repos/${REPO}/issues/comments/${mine.id}`, '--method', 'PATCH'], { body });
  else gh([`repos/${REPO}/issues/${PR}/comments`, '--method', 'POST'], { body });
  summary(body.replace(/^<!--.*-->\n/, ''));
  // For auto-fix: what it should fix, in the form its job reads.
  fs.writeFileSync(path.join(dir, 'findings.jsonl'), confirmed.map((f) => JSON.stringify({ path: f.path, line: f.line, title: f.title, body: f.why, severity: f.severity })).join('\n') + (confirmed.length ? '\n' : ''));
  out('findings', confirmed.length);
  for (const p of problems) console.log(`::error::${p}`);
  if (problems.length) process.exit(1);
}

const COMMANDS = { prepare, reviewer, candidates, verdicts, post };
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, ...args] = process.argv.slice(2);
  if (!COMMANDS[cmd]) { console.error(`Usage: review.mjs <${Object.keys(COMMANDS).join('|')}> ...`); process.exit(1); }
  try { COMMANDS[cmd](...args); } catch (e) { console.error(`::error::${String(e.stderr || e.message || e).slice(0, 1000).replace(/\r?\n/g, ' ')}`); process.exit(1); }
}
