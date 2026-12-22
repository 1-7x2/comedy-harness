// A quick look inside a program or a file, for reverse engineering, moved out of server.js.
import path from 'node:path';
import fsp from 'node:fs/promises';
import crypto from 'node:crypto';
import fs from 'node:fs';

export async function inspectArtifactQuick(targetPath) {
  if (!targetPath) throw new Error('File path is required');
  const full = path.resolve(String(targetPath).trim());
  const st = await fsp.stat(full);
  if (!st.isFile()) throw new Error('Target path is not a file');

  const fd = await fsp.open(full, 'r');
  let head = Buffer.alloc(Math.min(4096, st.size));
  await fd.read(head, 0, head.length, 0);

  let format = 'unknown';
  let details = {};
  if (head.slice(0, 2).toString('ascii') === 'MZ') format = 'PE executable (Windows)';
  else if (head.slice(0, 4).toString('hex') === '7f454c46') format = 'ELF binary (Linux)';
  else if (['cffaedfe', 'cefaedfe', 'cafebabe'].includes(head.slice(0, 4).toString('hex'))) format = 'Mach-O / Universal binary (macOS)';
  else if (head.slice(0, 4).toString('hex') === '504b0304') format = 'ZIP / APK / Archive';
  else if (full.toLowerCase().endsWith('.asar') && head.length >= 16) {
    try {
      const jsonLen = head.readUInt32LE(12);
      if (jsonLen > 2 && jsonLen < 20_000_000) {
        const hdrBuf = Buffer.alloc(Math.min(jsonLen, st.size - 16));
        await fd.read(hdrBuf, 0, hdrBuf.length, 16);
        const tree = JSON.parse(hdrBuf.toString('utf8').replace(/\0+$/, ''));
        const files = [];
        const walkTree = (node, prefix = '') => {
          if (files.length >= 200 || !node?.files) return;
          for (const [k, v] of Object.entries(node.files)) {
            const p = prefix ? `${prefix}/${k}` : k;
            if (v.files) walkTree(v, p);
            else files.push(p);
          }
        };
        walkTree(tree);
        format = 'Electron ASAR archive';
        details.topEntries = files.slice(0, 60);
      }
    } catch { /* not standard asar header */ }
  }

  // Scan bounded tail/slices for Bun standalone marker or URL strings cleanly without loading huge files blindly
  let isBun = false;
  const bunModules = [];
  const urls = [];
  const urlSeen = new Set();
  const maxScan = Math.min(st.size, 32 * 1024 * 1024);
  const scanOffset = Math.max(0, st.size - maxScan);
  if (st.size <= 300 * 1024 * 1024) {
    const chunk = Buffer.alloc(Math.min(st.size, 8 * 1024 * 1024));
    // Check tail first for Bun marker
    const tailSize = Math.min(st.size, 65536);
    const tail = Buffer.alloc(tailSize);
    await fd.read(tail, 0, tailSize, st.size - tailSize);
    if (tail.includes(Buffer.from('---- Bun! ----'))) isBun = true;

    const readSize = Math.min(maxScan, 16 * 1024 * 1024);
    const buf = Buffer.alloc(readSize);
    await fd.read(buf, 0, readSize, scanOffset);
    const str = buf.toString('latin1');
    if (str.includes('---- Bun! ----')) isBun = true;
    for (const m of str.matchAll(/B:\/~BUN\/root\/[A-Za-z0-9_.\-/]{1,80}/g)) {
      if (bunModules.length < 40 && !bunModules.includes(m[0])) bunModules.push(m[0]);
    }
    for (const m of str.matchAll(/https?:\/\/[A-Za-z0-9._\-:/?=&%]{4,100}/g)) {
      if (urls.length < 25 && !urlSeen.has(m[0])) { urlSeen.add(m[0]); urls.push(m[0]); }
    }
    void chunk;
  }
  await fd.close();
  if (isBun) format = `${format} + Bun Standalone (~BUN)`;

  // Hash up to 160MB files quickly
  let sha256 = '';
  if (st.size <= 160 * 1024 * 1024) {
    const hash = crypto.createHash('sha256');
    await new Promise((resolve, reject) => {
      const rs = fs.createReadStream(full);
      rs.on('data', (d) => hash.update(d));
      rs.on('end', () => { sha256 = hash.digest('hex'); resolve(); });
      rs.on('error', reject);
    });
  }

  return {
    path: full,
    size: st.size,
    sha256: sha256 || '(skipped >160MB)',
    format,
    isBun,
    bunModules,
    urls,
    ...details,
  };
}
