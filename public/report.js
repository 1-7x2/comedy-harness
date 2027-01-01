// Every AI in Comedy Harness finishes a job with a report (what it changed, added, fixed along the way and checked),
// and fixes the bugs it comes across, even outside its task. Shared by the app (app.js, helpers included) and the
// terminal CLI. No browser or Node APIs here.
//
// The rules ask the model for the report. Small models often skip it or leave things out, so the harness also builds
// one from the turn's tool log (reportFacts): it is added under a reply that has no report, and a reply whose report
// misses a file it changed gets that file named. Both come from what the tools really did, never from the model.
import { exitCodeOf, failed } from './steer.js';
import { testCounts, checksLine } from './checks.js';
import { changedByCall, onlyReads } from './filetools.js';

export const REPORT_RULE = `Your report: when you finish a job in which you changed files or ran commands, end your reply with a short report (a question you answered, also one you looked up, needs none). Use only the headings that have something under them, never "None":
**Changed**: the files you edited, and what changed in each.
**Added**: new files, features or tests.
**Fixed along the way**: bugs you found and fixed that were not part of the task.
**Verified**: what you ran or checked (commands, tests, pages) and what it showed.
**Not done or not verified**: what is left, what failed, what you could not check, and bugs you saw but left alone.
List only what your tool results show. Never claim a check you did not run.`;
export const REPORT_RULE_LEAN = '- After a job that changed files or ran commands, finish with a short report: Changed, Added, Fixed along the way, Verified (what you ran and what it showed), Not done or not verified. Only what your tool results show, and only the headings that have something under them. A question gets its answer, without a report.';

export const BUGFIX_RULE = 'Bugs you come across: if you notice a real bug while you work, even outside your task (in a file you read, in output you see, in code the user shows you), fix it when the fix is small and clearly right (a crash, a typo in code, wrong logic, a broken import or path), check the fix, and list it under "Fixed along the way". If the fix would be big or risky, or would change behavior the user may rely on, leave it: describe it under "Not done or not verified" so the user can decide. Never weaken, skip or delete a test to get rid of a failure.';
export const BUGFIX_RULE_LEAN = '- Bugs you notice, even outside your task: fix small, clearly right ones (a crash, a typo, wrong logic, a broken import) and check the fix; describe big or unclear ones in your report instead of changing them. Never weaken a test.';
// Making what it builds fast and light, as much a part of the job as checking that it works. The harness backs this
// up with a speed check of the changed files (lib/perflint.js) and one nudge when it finds slow spots.
export const OPTIMIZE_RULE = 'Make it fast and light: this matters as much as checking that it works. Web pages, games and apps: do work once instead of on every frame, keystroke or loop pass (look up elements, load images and sounds, create objects and add listeners once, outside loops); animate with requestAnimationFrame and move things by the time since the last frame; animate transform and opacity, not top/left/width/height; no synchronous requests or busy-wait loops; images sized and compressed for where they show; a game loop has a frame cap. Code in general: pick an approach that fits the size of the data (no needless nested loops over big lists, no reading the same file again and again), and keep the main thread free. Before you finish, check speed the way you check that it works (it loads quickly, it runs smoothly, a big input does not hang), and say under Verified what you checked. When Comedy Harness points out slow spots, fix them.';
export const OPTIMIZE_RULE_LEAN = '- Make it fast and light, as important as making it work: do things once instead of every frame or keystroke, requestAnimationFrame for animation, no busy loops or blocking calls, small images, a frame cap in game loops. Fix the slow spots Comedy Harness points out.';
export const BUGFIX_RULE_PLAN = 'Bugs you notice while you look around, even outside the task: give each small, clear one its own step in the plan, and list big or unclear ones for the user to decide.';
export const BUGFIX_RULE_CHAT = 'Bugs you notice: if code the user shows you has a bug they did not ask about, point it out briefly after your answer, with the fix.';

// Does a reply already carry a report? Two of its headings (in English, Indonesian and a few other languages), or a
// "Report"/"Summary" heading. Kept loose: a model that wrote one in its own words should not get a second one.
const HEADS = [
  ['changed', /chang(?:ed|es)|edited|modified|updated|diubah|diperbarui|diedit|ge(?:ä|ae)ndert|modifi(?:é|e)|cambiad|modificad|alterad/],
  ['added', /added|new files?|created|ditambah(?:kan)?|dibuat|baru|hinzugef(?:ü|ue)gt|ajout(?:é|e)|añadid|agregad|criad|adicionad/],
  ['fixed', /fixed|fixes|bugs?\b|diperbaiki|perbaikan|behoben|corrig(?:é|e)|arreglad|corregid|corrigid/],
  ['verified', /verified|verification|tested|tests?\b|checked|checks?\b|ran\b|diverifikasi|dicek|diuji|dites|gepr(?:ü|ue)ft|v(?:é|e)rifi(?:é|e)|verificad|comprobad|probad/],
  ['todo', /not done|not verified|left to do|remaining|open|next steps?|belum|sisa|offen|restant|pendiente/],
  ['report', /report|summary|what i did|ringkasan|laporan|zusammenfassung|r(?:é|e)sum(?:é|e)|resumen|resumo/],
];
const HEAD_LINE = /^[ \t]*(?:[-*+][ \t]+)?(?:#{1,4}[ \t]*)?(?:\*\*|__)?[ \t]*([^\n:*_]{2,40}?)[ \t]*(?:\*\*|__)?[ \t]*(?::|$)/gm;
// facts: what the tools did. When nothing was changed, "Verified: …" alone says all there is ("Ran: …" stood below it once more: gemma4:e4b, 2027-01-02).
export function hasReport(text, facts = null) {
  const found = new Set();
  for (const m of String(text || '').matchAll(HEAD_LINE)) {
    const head = m[1].toLowerCase().trim();
    if (head.split(/\s+/).length > 5) continue;
    for (const [key, re] of HEADS) if (re.test(head)) found.add(key);
  }
  return found.size >= 2 || (found.has('verified') && !!facts && !facts.changed.size && !facts.added.size && !facts.removed.size) || (found.has('report') && /\n[ \t]*(?:[-*+]|\d+\.)\s/.test(String(text || '')));
}

const base = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').split('/').pop();
const norm = (p) => String(p || '').replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
const diffStat = (d) => {
  if (!d) return null;
  let add = 0; let del = 0;
  for (const l of String(d).split('\n')) { if (/^\+(?!\+\+)/.test(l)) add++; else if (/^-(?!--)/.test(l)) del++; }
  return add || del ? { add, del } : null;
};
// What this turn's tool calls really did. calls: [{ name, args, content, ok, diff? }] in order.
// Copies of old files a tool kept (lib/oldcopies.js): its result says "A copy of the old file is at <path> in case you
// want anything back." (the same words as COPY_NOTE there).
const COPY_LINE = /A copy of the old file is at (.+?) in case you want anything back\./g;
// The same sentence in an answer although no tool said it: a small model wrote it from the rule below, with a folder it knew (gemma4:e4b, 2027-01-02).
// calls: this turn's, [{ output | content }]; asked: the user's words (about a copy from before, it may be right).
const COPY_SAID = /(?:^|\n)[ \t]*(?:[*_>-]+[ \t]*)?A copy of the old files? (?:is|are|was) (?:kept |saved )?(?:at|in) [^\n]+/gi;
// "A copy of this answer is saved to your notes if needed!" (qwen3.5:4b, 2027-01-02), and no tool had run at all.
const ANSWER_SAID = /(?:^|\n)[ \t]*(?:[*_>-]+[ \t]*)?(?:A copy of (?:this|my) (?:answer|reply|response|conversation|chat) (?:is|was|has been|will be) (?:also |now |automatically )?(?:saved|stored|kept|added|written)|I(?:['’]ve| have)? (?:also |now )?(?:saved|kept|stored) a copy of (?:this|the|my|your) (?:answer|reply|response|conversation|chat))\b[^\n]*/gi;
export function dropFalseCopies(text, calls, asked = '') {
  let t = String(text || ''); if (!(calls || []).length && !/\b(?:save|store|keep|note|copy|simpan|salin)/i.test(asked)) { const s = t.replace(ANSWER_SAID, ''); if (s !== t) t = s.trim(); }
  if (!/A copy of the old file/i.test(t) || /\b(?:cop(?:y|ies)|backups?|old (?:file|version)s?|restore|salinan|cadangan|kopien?|sicherung|copias?|c[oó]pias?|copies|sauvegarde|копи\p{L}*)\b|コピー|バックアップ|사본|백업|副本|备份/iu.test(asked)) return t;
  const real = (calls || []).some((c) => /A copy of the old file is at /.test(String(c.output ?? c.content ?? ''))); return real ? t : t.replace(COPY_SAID, '').replace(/\n{3,}/g, '\n\n').trim();
}
export const copySentence = (p) => `A copy of the old file is at ${p} in case you want anything back.`;
// For the models (English, like every prompt line).
export const COPY_RULE = 'Copies of old files: before a tool changes or deletes a file with the user\'s own information (notes, documents, data, settings) or a file outside Git, Comedy Harness keeps the old version and the tool result says "A copy of the old file is at <path> in case you want anything back." Put that sentence, with its full path, word for word in your reply to the user.';
export const COPY_RULE_LEAN = '- When a tool result says "A copy of the old file is at <path> in case you want anything back.", put that sentence in your reply.';
export function reportFacts(calls) {
  const changed = new Map(); // path -> { add, del } | null
  const copies = [];
  const added = new Map();
  const removed = new Set();
  const ran = [];
  const checked = [];
  const bump = (map, p, st) => {
    const k = String(p || '').trim(); if (!k) return;
    const old = map.get(k);
    map.set(k, st ? { add: (old?.add || 0) + st.add, del: (old?.del || 0) + st.del } : old || null);
  };
  for (const c of calls || []) {
    const a = c.args || {};
    const ok = !failed(c.content, c.ok);
    for (const m of String(c.content || '').matchAll(COPY_LINE)) if (!copies.includes(m[1].trim())) copies.push(m[1].trim());
    if (c.name === 'write_file' && ok) {
      if (/^Created /.test(String(c.content || '')) || !changed.has(a.path)) bump(/^Created /.test(String(c.content || '')) ? added : changed, a.path, null);
    } else if (['edit_file', 'multi_edit'].includes(c.name) && ok) {
      if (added.has(a.path)) continue; // made this turn: it is new, not changed
      bump(changed, a.path, diffStat(c.diff));
    } else if (c.name === 'apply_patch' && ok) {
      for (const m of String(a.patch || '').matchAll(/^\*\*\* (Add|Update|Delete) File: *(.+)$/gm)) {
        const p = m[2].trim();
        if (m[1] === 'Add') bump(added, p, null);
        else if (m[1] === 'Delete') { removed.add(p); added.delete(p); changed.delete(p); }
        else if (!added.has(p)) bump(changed, p, null);
      }
    } else if (ok && !onlyReads(c.name, a) && changedByCall(c.name, a).length) {
      for (const { path: p, how } of changedByCall(c.name, a)) { if (how === 'deleted') { removed.add(p); added.delete(p); changed.delete(p); } else if (how === 'added') bump(added, p, null); else if (!added.has(p)) bump(changed, p, null); }
    } else if (c.name === 'package_app' && ok) {
      bump(added, `${a.folder && a.folder !== '.' ? `${String(a.folder).replace(/[\\/]+$/, '')}/` : ''}update.bat`, null);
    } else if (c.name === 'helper_write' && ok) {
      bump(changed, a.path, null);
    } else if (c.name === 'run_command' && a.command) {
      const code = exitCodeOf(c.content);
      const denied = /\bthe user (denied|declined)\b|^Denied by user|^Not run, and not needed:/i.test(String(c.content || '')); // (a web server only to look at a page is answered with the preview address, not run: public/preview.js)
      if (!denied) ran.push({ command: String(a.command).replace(/\s+/g, ' ').trim().slice(0, 90), ok, code, bg: /\bbackground\b/i.test(String(c.content || '').slice(0, 400)) && code === null, checks: testCounts(c.content) });
    } else if (['web_fetch', 'web_interact'].includes(c.name) && ok && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])[:/]/i.test(String(a.url || ''))) {
      if (!checked.includes(a.url)) checked.push(a.url);
    }
  }
  for (const p of added.keys()) changed.delete(p);
  return { changed, added, removed, ran, checked, copies };
}
// The copy sentences a reply leaves out (by the copy's path), to add under it: the user must be able to find them.
export const missingCopies = (reply, f) => (f?.copies || []).filter((p) => !String(reply || '').replace(/\\\\/g, '\\').includes(p)).map(copySentence);
export const hasFacts = (f) => !!f && (f.changed.size || f.added.size || f.removed.size || f.ran.length || f.checked.length) > 0;

const list = (items, n = 8) => (items.length > n ? `${items.slice(0, n).join(', ')} and ${items.length - n} more` : items.join(', '));
const fileItem = ([p, st]) => `\`${p}\`${st ? ` (+${st.add} −${st.del})` : ''}`;
// The report the harness writes when the model wrote none (Markdown; the app shows it, the CLI prints it).
export function reportText(f) {
  if (!hasFacts(f)) return '';
  const lines = [];
  if (f.changed.size) lines.push(`- Changed: ${list([...f.changed].map(fileItem))}`);
  if (f.added.size) lines.push(`- Added: ${list([...f.added].map(fileItem))}`);
  if (f.removed.size) lines.push(`- Removed: ${list([...f.removed].map((p) => `\`${p}\``))}`);
  if (f.ran.length) {
    const runs = f.ran.slice(-6).map((r) => `\`${r.command}\` ${r.bg ? '(left running in the background)' : r.checks ? `(${checksLine(r.checks)})` : r.ok ? `(worked${r.code !== null ? `, exit ${r.code}` : ''})` : `(failed${r.code !== null && r.code !== '0' ? `, exit ${r.code}` : ''})`}`);
    lines.push(`- Ran: ${runs.join('; ')}${f.ran.length > 6 ? ` (and ${f.ran.length - 6} earlier)` : ''}`);
  } else if ((f.changed.size || f.added.size) && !f.checked.length) lines.push('- Verified: nothing was run after these changes'); // (a page opened at its preview address is a check: "Opened to check" below)
  if (f.checked.length) lines.push(`- Opened to check: ${list(f.checked.map((u) => `<${u}>`), 4)}`);
  return `**Report** (from the tool log)\n${lines.join('\n')}`;
}
// Files the turn changed or added that a model-written report never names (by file name).
export function missingFromReport(reply, f) {
  if (!hasFacts(f)) return [];
  const text = String(reply || '').toLowerCase().replace(/\\/g, '/');
  return [...f.changed.keys(), ...f.added.keys()].filter((p) => !text.includes(base(p).toLowerCase()) && !text.includes(norm(p)));
}
