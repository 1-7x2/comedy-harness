// macOS app icons (.icns): the app bundle's icon (electron-packager takes build/icon.icns) and the disk image's volume
// icon. An .icns file is 'icns' and its length, then one entry per size, each its type, its length and a PNG.
// Without build/icon.icns the Mac app had Electron's own icon: electron-packager skips a .png there.

// The PNG sizes each entry holds (the @2x ones are the same picture as the next size up).
export const ICNS_TYPES = [
  ['icp4', 16], ['icp5', 32], ['icp6', 64], ['ic07', 128], ['ic08', 256], ['ic09', 512], ['ic10', 1024],
  ['ic11', 32], ['ic12', 64], ['ic13', 256], ['ic14', 512],
];

// pngFor(size) → PNG bytes of the icon at that many pixels.
export function makeIcns(pngFor) {
  const parts = ICNS_TYPES.map(([type, size]) => {
    const png = pngFor(size);
    const head = Buffer.alloc(8);
    head.write(type, 0, 'ascii');
    head.writeUInt32BE(png.length + 8, 4);
    return Buffer.concat([head, png]);
  });
  const head = Buffer.alloc(8);
  head.write('icns', 0, 'ascii');
  head.writeUInt32BE(8 + parts.reduce((n, p) => n + p.length, 0), 4);
  return Buffer.concat([head, ...parts]);
}

// The entries of an .icns file: [{ type, size (of the PNG, from its header) }], or null when it isn't one.
export function readIcns(raw) {
  if (!raw) return null;
  const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
  if (buf.length < 8 || buf.toString('ascii', 0, 4) !== 'icns' || buf.readUInt32BE(4) !== buf.length) return null;
  const out = [];
  let at = 8;
  for (; at + 8 <= buf.length;) {
    const len = buf.readUInt32BE(at + 4);
    if (len < 8 || at + len > buf.length) return null;
    const data = buf.subarray(at + 8, at + len);
    const png = data.length > 24 && data.readUInt32BE(0) === 0x89504e47;
    out.push({ type: buf.toString('ascii', at, at + 4), size: png ? data.readUInt32BE(16) : 0 });
    at += len;
  }
  return at === buf.length ? out : null;
}
