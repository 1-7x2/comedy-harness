// Turns build/icon-source.png (the jester hat) into build/icon.png, public/icon.png, a multi-size build/icon.ico and
// build/icon.icns (the Mac app's).
// Run with: npm run icon
import { app, nativeImage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeIcns } from './installer/icns.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'build');

app.whenReady().then(() => {
  const src = nativeImage.createFromPath(path.join(outDir, 'icon-source.png'));
  if (src.isEmpty()) { console.error('build/icon-source.png is missing or unreadable'); app.exit(1); return; }
  const at = (s) => src.resize({ width: s, height: s, quality: 'best' });

  fs.writeFileSync(path.join(outDir, 'icon.png'), at(256).toPNG());
  fs.writeFileSync(path.join(root, 'public', 'icon.png'), at(128).toPNG());

  // ICO with embedded PNGs (supported since Windows Vista).
  const sizes = [256, 128, 64, 48, 32, 24, 16];
  const pngs = sizes.map((s) => at(s).toPNG());
  const header = Buffer.alloc(6 + 16 * sizes.length);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  sizes.forEach((s, i) => {
    const e = 6 + 16 * i;
    header.writeUInt8(s >= 256 ? 0 : s, e); header.writeUInt8(s >= 256 ? 0 : s, e + 1);
    header.writeUInt8(0, e + 2); header.writeUInt8(0, e + 3);
    header.writeUInt16LE(1, e + 4); header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(pngs[i].length, e + 8); header.writeUInt32LE(offset, e + 12);
    offset += pngs[i].length;
  });
  fs.writeFileSync(path.join(outDir, 'icon.ico'), Buffer.concat([header, ...pngs]));
  // The Mac app's icon (scripts/installer/icns.mjs), 16 to 1024 px.
  fs.writeFileSync(path.join(outDir, 'icon.icns'), makeIcns((s) => (s === 1024 ? src.resize({ width: 1024, height: 1024, quality: 'best' }) : at(s)).toPNG()));
  console.log(`Wrote build/icon.png, public/icon.png, build/icon.ico (${sizes.join(', ')} px) and build/icon.icns`);
  app.quit();
});
