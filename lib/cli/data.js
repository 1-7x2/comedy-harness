// Everything on this PC from the terminal, as the buttons in the app's bar and its Storage window do it: comedy export-all,
// comedy import-all, comedy storage, comedy crash-log. The work is the app's own (lib/everything.js, lib/retention.js).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PRIVATE_DIR, findVaults, vaultInfo } from '../obsidian.js';
import { theme as C } from '../cli-ui.js';

const expand = (p) => path.resolve(String(p || '').replace(/^~(?=$|[\\/])/, os.homedir()));

const PARTS = ['settings', 'memory', 'chats', 'files']; const NAMES = { settings: 'Settings', memory: 'Memory', chats: 'Chats', files: 'Files', vault: 'Obsidian notes' };
const size = (n) => (n >= 1e9 ? `${(n / 1073741824).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(n ? 1 : 0, Math.round(n / 1024))} KB`);
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
// (vault: the notes of an Obsidian vault, a part of its own)
const partsOf = (only) => { if (!only) return PARTS; const want = String(only).toLowerCase().split(/[\s,]+/).filter(Boolean); const all = [...PARTS, 'vault']; const odd = want.find((p) => !all.includes(p)); if (odd) throw new Error(`“${odd}” isn’t a part. There are: ${all.join(', ')}.`); return all.filter((p) => want.includes(p)); };
// The vault that is meant: by its name or folder, else the connected one.
async function vaultOf(srv, said) {
  if (typeof said !== 'string') { const mine = srv.settings.obsidianVault; if (!mine || !vaultInfo(mine)?.ok) throw new Error('No Obsidian vault is connected. Say which one: --vault="<name or folder>"'); return mine; }
  const list = await findVaults().catch(() => []); const hit = list.find((v) => v.name.toLowerCase() === said.toLowerCase())?.path || path.resolve(said);
  if (!vaultInfo(hit)?.ok) throw new Error(`There is no Obsidian vault “${said}”.${list.length ? ` On this PC: ${list.map((v) => v.name).join(', ')}.` : ''}`); return hit;
}
// Shows how far a job is, on one line, until it is over.
async function follow(e, id, word) {
  for (;;) {
    const j = e.status(id); if (!j) throw new Error('The job is gone.');
    if (process.stdout.isTTY && j.total) process.stdout.write(`\r${C.dim}${word}… ${Math.min(100, Math.round((j.done / j.total) * 100))}%${C.reset}\x1b[K`);
    if (j.state !== 'running' && j.state !== 'waiting') { if (process.stdout.isTTY) process.stdout.write('\r\x1b[K'); if (['failed', 'stopped'].includes(j.state)) throw new Error(j.error || 'It didn’t finish.'); return j; }
    await wait(150);
  }
}

// comedy export-all [file or folder] [--only settings,chats] [--keys] [--vault[=<name or folder>]]
export async function exportAll(srv, [to = '.'], { only = '', keys = false, vault: said = false, askSecret = null } = {}) {
  const e = await srv.everythingUse(); let password = '';
  if (keys) { password = process.env.COMEDY_EXPORT_PASSWORD || await askSecret?.('A password for the keys (at least 8 characters, it isn’t shown): ') || ''; if (password.length < 8) throw new Error('The password needs at least 8 characters, so nothing was exported.'); }
  const parts = partsOf(only).filter((p) => p !== 'vault'); const notes = said || partsOf(only).includes('vault') ? await vaultOf(srv, said) : '';
  // Everything in it, as it is ticked in the app at first: not Obsidian's own settings, not the folders no AI may read.
  const r = await e.prepare({ parts, keys, password, vault: notes ? { path: notes, picks: await e.vaultStart(notes, (n) => PRIVATE_DIR.test(n)) } : null });
  let file = expand(to); try { if (fs.statSync(file).isDirectory()) file = path.join(file, r.name); } catch { if (!/\.zip$/i.test(file)) { await e.drop(r.job); throw new Error(`${file} isn’t a folder, and a file to save to ends with .zip.`); } }
  if (fs.existsSync(file)) { const { dir, name, ext } = path.parse(file); let n = 2; while (fs.existsSync(path.join(dir, `${name} (${n})${ext}`))) n++; file = path.join(dir, `${name} (${n})${ext}`); }
  const out = fs.createWriteStream(file, { flags: 'wx', mode: 0o600 }); out.writeHead = () => out; // (the app sends it to the window the same way)
  const failed = new Promise((_, no) => { out.once('error', no); });
  failed.catch(() => {});
  try {
    const done = await Promise.race([e.send(r.url.split('/').pop(), out), failed]); if (!done) throw new Error('The export didn’t finish.');
    await Promise.race([new Promise((ok) => { if (out.closed) ok(); else out.once('close', ok); }), failed]);
    const j = e.status(r.job); if (j && ['failed', 'stopped'].includes(j.state)) throw new Error(j.error || 'The export didn’t finish.');
  } catch (err) {
    out.destroy();
    fs.rmSync(file, { force: true });
    await e.drop(r.job).catch(() => {});
    throw err;
  }
  console.log(`${C.ok}Saved${C.reset} ${file} (${size(fs.statSync(file).size)}): ${[...parts.map((p) => NAMES[p]), ...(notes ? [`the notes of ${path.basename(notes)} (without folders that say no AI may read them)`] : [])].join(', ')}${keys ? ', and the keys, locked with your password' : ''}`);
}

// comedy import-all <file> [--only …] [--keys] [--vault-to <folder>] [-y]
export async function importAll(srv, [from], { only = '', keys = false, yes = false, vaultTo = '', ask = null, askSecret = null } = {}) {
  if (!from) throw new Error('Which file? comedy import-all <file.zip> (made with Export All)');
  const file = expand(from); let st; try { st = fs.statSync(file); } catch { throw new Error(`There is no file ${file}.`); }
  if (!st.isFile()) throw new Error(`${file} isn’t a file.`);
  const bytes = st.size;
  const e = await srv.everythingUse(); const { id } = await e.receive({ size: bytes });
  try {
    await e.piece(id, 0, fs.createReadStream(file)); const about = await e.inspect(id); const want = [...partsOf(only), ...(only ? [] : ['vault'])].filter((p) => about.parts[p]);
    // Its notes go into the vault of that name here, or into a new folder.
    const same = want.includes('vault') && !vaultTo ? (await findVaults().catch(() => [])).find((v) => v.name.toLowerCase() === about.vault.toLowerCase())?.path : ''; const notesTo = want.includes('vault') ? vaultTo || same || e.newVaultFolder(about.vault) : '';
    console.log(`${C.bold}${path.basename(file)}${C.reset}${about.at ? ` · ${new Date(about.at).toLocaleString()}` : ''}${about.app ? ` · ${about.app}` : ''}`);
    for (const p of want) console.log(`  ${NAMES[p].padEnd(16)}${about.parts[p].count} · ${size(about.parts[p].bytes)}${p === 'vault' ? ` · into ${notesTo}` : ''}`);
    const runs = Object.entries({ 'MCP servers': about.runs.mcp, automations: about.runs.automations, hooks: about.runs.hooks, plugins: about.runs.plugins }).filter(([, n]) => n);
    if (runs.length && want.includes('settings')) console.log(`  ${C.warn}It brings things that run programs on this PC: ${runs.map(([k, n]) => `${n} ${k}`).join(', ')}${C.reset}`);
    if (!want.length) throw new Error('There is nothing in it to import.');
    if (!yes && !(await ask?.('Import it? What is here stays; the settings take its values, and a copy of yours is kept. (y/N): '))) { console.log('Nothing was imported'); return; }
    let password = ''; if (keys && about.keys) password = process.env.COMEDY_EXPORT_PASSWORD || await askSecret?.('The password of its keys (it isn’t shown): ') || '';
    const { job } = await e.start({ id, parts: want, keys: keys && !!about.keys, password, vaultTo: notesTo }); const j = await follow(e, job, 'Importing');
    const problems = j.result?.problems || []; console.log(`${C.ok}Imported${C.reset}: ${want.map((p) => NAMES[p]).join(', ')}${problems.length ? `\n${C.warn}${problems.length} couldn’t be taken over:${C.reset}\n  ${problems.slice(0, 10).map((p) => (typeof p === 'string' ? p : p.error || p.name || JSON.stringify(p))).join('\n  ')}` : ''}`);
  } finally { await e.drop(id).catch(() => {}); }
}

const KINDS = { sessions: 'Chats', outputs: 'Long outputs of commands', checkpoints: 'Copies for Undo', snapshots: 'Folder copies for Undo', screenshots: 'Browser pictures', savedScreenshots: 'Saved screenshots', tasks: 'What the AI ran', telemetry: 'Traces' };
// comedy storage [clean]: how much room everything takes; clean tidies up what is older than the days in the settings.
export async function storage(srv, [sub = ''], { yes = false, ask = null } = {}) {
  const u = await srv.retention.usage();
  if (sub && sub !== 'clean') throw new Error('Usage: comedy storage [clean]');
  if (!sub) {
    for (const [k, c] of Object.entries(u.categories)) if (c.files) console.log(`  ${(KINDS[k] || k).padEnd(28)}${size(c.bytes).padStart(9)}  ${C.dim}${c.files} file${c.files === 1 ? '' : 's'}${c.expiredBytes ? ` · ${size(c.expiredBytes)} older than ${u.retentionDays} days` : ''}${C.reset}`);
    console.log(`  ${C.bold}${'Together'.padEnd(28)}${size(u.totalBytes).padStart(9)}${C.reset}${u.reclaimableBytes ? `\n${size(u.reclaimableBytes)} can go: comedy storage clean` : ''}`); return;
  }
  if (!u.reclaimableFiles) { console.log(`Nothing is older than ${u.retentionDays} days`); return; }
  if (!yes && !(await ask?.(`Delete ${u.reclaimableFiles} file${u.reclaimableFiles === 1 ? '' : 's'} older than ${u.retentionDays} days (${size(u.reclaimableBytes)})? Chats stay. (y/N): `))) { console.log('Nothing was deleted'); return; }
  const r = await srv.retention.clean({}); const after = await srv.retention.usage(); console.log(`${C.ok}Freed ${size(Math.max(0, u.totalBytes - after.totalBytes))}${C.reset}${r?.errors?.length ? ` · ${r.errors.length} in use, left for next time` : ''}`);
}

// comedy crash-log: the newest entries of the log, and where it is.
export function crashLog(srv) {
  const file = path.join(srv.DATA, 'logs', 'crash.log'); let text = ''; try { text = fs.readFileSync(file, 'utf8'); } catch { /* none yet */ }
  if (!text.trim()) { console.log('Comedy Harness hasn’t crashed so far, so there is no crash log yet.'); return; }
  console.log(`${text.trimEnd().split('\n').slice(-60).join('\n')}\n\n${C.dim}${file}${C.reset}`);
}
