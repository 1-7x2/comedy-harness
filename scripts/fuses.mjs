// Electron fuses for the packaged app (run after electron-packager; npm run package does): switches in the exe
// that turn off what an installed app never needs, so nobody can use Comedy Harness's exe for something else.
//   RunAsNode off                        the exe cannot be started as a plain Node (ELECTRON_RUN_AS_NODE)
//   NODE_OPTIONS and --inspect off       no code injected through the environment or a debugger flag
//   OnlyLoadAppFromAsar on               only the app.asar that ships with it is loaded
//   cookie encryption on                 the pages' cookies are encrypted on disk
//   file:// extra privileges off         file:// pages get no more than web pages
// Usage: node scripts/fuses.mjs <the packaged exe / .app / binary> [--check]
import { flipFuses, getCurrentFuseWire, FuseVersion, FuseV1Options } from '@electron/fuses';
import fs from 'node:fs';

const target = process.argv[2];
if (!target || !fs.existsSync(target)) { console.error('Usage: node scripts/fuses.mjs <path to the packaged Comedy Harness exe, .app or binary> [--check]'); process.exit(1); }
const WANT = {
  [FuseV1Options.RunAsNode]: false,
  [FuseV1Options.EnableCookieEncryption]: true,
  [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
  [FuseV1Options.EnableNodeCliInspectArguments]: false,
  [FuseV1Options.OnlyLoadAppFromAsar]: true,
  [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
};
if (!process.argv.includes('--check')) {
  await flipFuses(target, { version: FuseVersion.V1, resetAdHocDarwinSignature: process.platform === 'darwin' || /\.app$/.test(target), ...WANT });
}
const wire = await getCurrentFuseWire(target);
const names = Object.fromEntries(Object.entries(FuseV1Options).filter(([, v]) => typeof v === 'number').map(([k, v]) => [v, k]));
let ok = true;
for (const [k, want] of Object.entries(WANT)) {
  const on = wire[k] === 49 || wire[k] === '1' || wire[k] === 1 || wire[k] === true; // '1' (49) is on
  const good = on === want;
  ok &&= good;
  console.log(`${good ? 'ok ' : 'BAD'} ${names[k] || k}: ${on ? 'on' : 'off'}`);
}
process.exit(ok ? 0 : 1);
