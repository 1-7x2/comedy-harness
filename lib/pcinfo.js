// system_info: what this PC is (roadmap item T102): the system, the processor, how much memory, which graphics card, how full the disks
// are, and what uses the most memory. Before, the AI wrote a command for each of them, another one on every system. Names of the user and of the
// PC, serial numbers and the network stay out of it: nobody needs them to say whether a model fits, and a provider would read them.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import { answered, ask, askAll } from './ask.js';

const GB = 1024 ** 3; const gb = (n) => (n >= 10 * GB ? `${Math.round(n / GB)} GB` : n >= GB ? `${(n / GB).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1048576))} MB`); const disk = (n) => (n >= 1e12 ? `${(n / 1e12).toFixed(1)} TB` : n >= 1e9 ? `${Math.round(n / 1e9)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`);
export const PARTS = ['system', 'processor', 'memory', 'graphics', 'disks', 'battery', 'programs'];
const PS = (script) => ({ file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `$ErrorActionPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.Encoding]::UTF8;${script}`], timeout: 15_000 });
const json = (s) => { try { const v = JSON.parse(s); return Array.isArray(v) ? v : v ? [v] : []; } catch { return []; } }; const lines = (s) => String(s || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

// ---- graphics cards: [{ name, memory (bytes, or 0) }]. nvidia-smi knows its own best; Windows keeps the real size in the registry
// (Win32_VideoController stops at 4 GB); a Mac's own chip shares the memory of the PC.
function graphics(platform = process.platform) {
  const WIN = PS("Get-ChildItem 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}' | ForEach-Object { $p = Get-ItemProperty $_.PSPath; if ($p.DriverDesc -and $p.MatchingDeviceId -notmatch 'root\\\\') { [pscustomobject]@{ name = $p.DriverDesc; memory = [int64]($p.'HardwareInformation.qwMemorySize') } } } | Select-Object -Unique name, memory | ConvertTo-Json -Compress");
  const [smi, own] = askAll([{ file: 'nvidia-smi', args: ['--query-gpu=name,memory.total,memory.free', '--format=csv,noheader,nounits'], timeout: 5000 }, platform === 'win32' ? WIN : platform === 'darwin' ? { file: '/usr/sbin/system_profiler', args: ['SPDisplaysDataType', '-json'], timeout: 12_000 } : { file: 'lspci', args: ['-mm'], timeout: 5000 }]);
  const out = lines(smi.status === 0 ? smi.stdout : '').map((l) => l.split(',').map((x) => x.trim())).filter((x) => x[0]).map(([name, total, free]) => ({ name, memory: Number(total) * 1048576 || 0, free: Number(free) * 1048576 || 0 }));
  const add = (name, memory = 0, more = {}) => { const n = String(name || '').replace(/\s+/g, ' ').trim(); if (n && !/^(?:microsoft (?:basic|remote)|parsec|virtual|meta virtual|iddcx|usb mobile)/i.test(n) && !out.some((g) => g.name.toLowerCase().includes(n.toLowerCase()) || n.toLowerCase().includes(g.name.toLowerCase()))) out.push({ name: n, memory, ...more }); };
  if (platform === 'win32') for (const g of json(own.stdout)) add(g.name, Number(g.memory) || 0); else if (platform === 'darwin') for (const g of json(own.stdout)[0]?.SPDisplaysDataType || []) add(g.sppci_model || g._name, /(\d+)\s*GB/i.test(g.spdisplays_vram || g.spdisplays_vram_shared || '') ? Number(RegExp.$1) * GB : 0, /Apple/.test(g.sppci_model || '') ? { shared: true, cores: Number(g.sppci_cores) || 0 } : {}); else for (const l of lines(own.stdout)) { const c = [...l.matchAll(/"([^"]*)"/g)].map((m) => m[1]); if (/VGA|3D|Display/i.test(c[0] || '')) add(`${c[1]} ${/\[([^\]]+)\]/.exec(c[2] || '')?.[1] || c[2] || ''}`.replace(/Corporation|Advanced Micro Devices, Inc\. \[AMD\/ATI\]/g, (x) => (/Advanced/.test(x) ? 'AMD' : ''))); }
  return out;
}
// ---- disks: [{ name, free, size }]
async function disks(platform = process.platform) {
  const look = async (name, at) => { try { const s = await fsp.statfs(at); return s.blocks ? { name, free: s.bavail * s.bsize, size: s.blocks * s.bsize } : null; } catch { return null; } };
  if (platform === 'win32') return (await Promise.all([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].filter((c) => c > 'B').map((c) => Promise.race([look(`${c}:`, `${c}:\\`), new Promise((r) => { setTimeout(r, 3000, null).unref?.(); })])))).filter(Boolean); // (a network drive that is gone answers late)
  const df = await answered(() => ask({ file: 'df', args: ['-kP'], timeout: 6000, env: { ...process.env, LC_ALL: 'C' } })); const seen = new Set(); const out = [];
  for (const l of lines(df.stdout).slice(1)) { const m = /^(\S+)\s+(\d+)\s+\d+\s+(\d+)\s+\d+%\s+(.+)$/.exec(l); if (!m || !m[1].startsWith('/dev/') || /^\/(?:boot|snap|System\/Volumes\/(?!Data)|private\/var\/vm)/.test(m[4]) || seen.has(m[1].replace(/s\d+$/, ''))) continue; seen.add(platform === 'darwin' ? m[1].replace(/s\d+$/, '') : m[1]); out.push({ name: m[4] === '/System/Volumes/Data' ? '/' : m[4], free: Number(m[3]) * 1024, size: Number(m[2]) * 1024 }); }
  return out.length ? out : [await look('/', '/')].filter(Boolean);
}
// ---- what uses the most memory: [{ name, count, memory, cpu }], programs with several processes put together
function programs(platform = process.platform) {
  const r = ask(platform === 'win32' ? PS("Get-Process | Group-Object ProcessName | ForEach-Object { [pscustomobject]@{ name = $_.Name; count = $_.Count; memory = ($_.Group | Measure-Object WorkingSet64 -Sum).Sum } } | Sort-Object memory -Descending | Select-Object -First 12 | ConvertTo-Json -Compress") : { file: 'ps', args: ['-axo', 'rss=,comm='], timeout: 6000 });
  if (platform === 'win32') return json(r.stdout).map((p) => ({ name: p.name, count: p.count, memory: Number(p.memory) || 0 })).filter((p) => p.name); const sum = new Map();
  for (const l of lines(r.stdout)) { const m = /^(\d+)\s+(.+)$/.exec(l); if (!m) continue; const name = (/\/([^/]+)\.app\//.exec(m[2])?.[1] || m[2].split('/').pop()).trim(); const e = sum.get(name) || { name, count: 0, memory: 0 }; e.count++; e.memory += Number(m[1]) * 1024; sum.set(name, e); } return [...sum.values()].sort((a, b) => b.memory - a.memory).slice(0, 12);
}
function battery(platform = process.platform) {
  if (platform === 'linux') { try { const d = fs.readdirSync('/sys/class/power_supply').find((x) => /^BAT/.test(x)); if (!d) return null; const r = (f) => fs.readFileSync(`/sys/class/power_supply/${d}/${f}`, 'utf8').trim(); return { percent: Number(r('capacity')), charging: /^(?:charging|full)$/i.test(r('status')) }; } catch { return null; } }
  const r = ask(platform === 'win32' ? PS('Get-CimInstance Win32_Battery | Select-Object -First 1 EstimatedChargeRemaining, BatteryStatus | ConvertTo-Json -Compress') : { file: 'pmset', args: ['-g', 'batt'], timeout: 5000 });
  if (platform === 'win32') { const b = json(r.stdout)[0]; return b ? { percent: Number(b.EstimatedChargeRemaining), charging: [2, 6, 7, 8, 9].includes(Number(b.BatteryStatus)) } : null; } const m = /(\d+)%;\s*([\w ]+)/.exec(r.stdout); return m ? { percent: Number(m[1]), charging: !/discharging/i.test(m[2]) } : null;
}
function systemName(platform = process.platform) {
  if (platform === 'win32') return `${os.version() || 'Windows'} (build ${os.release().split('.').pop()})`; if (platform === 'darwin') { const v = ask({ file: '/usr/bin/sw_vers', args: ['-productVersion'] }).stdout.trim(); return `macOS ${v || os.release()}`; }
  try { const t = fs.readFileSync('/etc/os-release', 'utf8'); return `${/^PRETTY_NAME="?([^"\n]+)/m.exec(t)?.[1] || 'Linux'} (kernel ${os.release()})`; } catch { return `Linux ${os.release()}`; }
}
// "ram", "gpu", ["disks"], "everything" -> the parts that are asked for. Without one: all but the programs (that list is the user's business)
export function partsAsked(about) {
  const t = [about].flat(3).map((x) => String(x ?? '').toLowerCase()).join(' '); if (/\b(?:all|everything|full)\b/.test(t)) return PARTS; const got = [['system', /\b(?:system|os|windows|macos|linux|version|uptime)\b/], ['processor', /\b(?:processors?|cpus?|cores?|chip)\b/], ['memory', /\b(?:memory|ram)\b/], ['graphics', /\b(?:graphics?|gpus?|vram|video|cards?|displays?)\b/], ['disks', /\b(?:disks?|drives?|storage|space|ssd|hdd)\b/], ['battery', /\b(?:battery|power|charge)\b/], ['programs', /\b(?:programs?|process(?:es)?|apps?|running|tasks?)\b/]].filter(([, re]) => re.test(t)).map(([p]) => p); return got.length ? got : PARTS.filter((p) => p !== 'programs');
}
export async function systemInfo({ about } = {}) {
  const want = new Set(partsAsked(about)); const has = (p, run, none) => (want.has(p) ? run() : Promise.resolve(none)); const cpus = os.cpus();
  const [name, cards, drives, charge, busy] = await Promise.all([has('system', () => answered(() => systemName()), ''), has('graphics', () => answered(() => graphics()), []), has('disks', () => disks(), []), has('battery', () => answered(() => battery()), null), has('programs', () => answered(() => programs()), [])]); const out = []; const up = os.uptime();
  if (want.has('system')) out.push(`System: ${name}, ${process.arch}, on for ${up > 172800 ? `${Math.floor(up / 86400)} days` : up > 7200 ? `${Math.floor(up / 3600)} hours` : `${Math.max(1, Math.floor(up / 60))} minutes`}`); if (want.has('processor')) out.push(`Processor: ${String(cpus[0]?.model || 'unknown').replace(/\s+/g, ' ').trim()}, ${cpus.length} threads`);
  if (want.has('memory')) out.push(`Memory: ${gb(os.totalmem())}, ${gb(os.freemem())} of it free`); if (want.has('graphics')) out.push(cards.length ? `Graphics: ${cards.map((g) => `${g.name}${g.shared ? ` (uses the PC's memory${g.cores ? `, ${g.cores} cores` : ''})` : g.memory ? ` with ${gb(g.memory)}${g.free ? `, ${gb(g.free)} free` : ''}` : ''}`).join('; ')}` : 'Graphics: could not be found out');
  if (want.has('disks')) out.push(...drives.map((d) => `Disk ${d.name} ${disk(d.free)} free of ${disk(d.size)}${d.free < d.size * 0.05 || d.free < 5e9 ? ' (nearly full)' : ''}`)); if (want.has('battery')) out.push(charge?.percent >= 0 ? `Battery: ${charge.percent}%, ${charge.charging ? 'plugged in' : 'not plugged in'}` : 'Battery: none'); if (busy.length) out.push(`Programs that use the most memory:\n${busy.map((p) => `- ${p.name}${p.count > 1 ? ` (${p.count} processes)` : ''}: ${gb(p.memory)}`).join('\n')}`);
  if (!want.has('programs')) out.push('(about: "programs" says what runs and uses the most memory.)'); return out.join('\n');
}
