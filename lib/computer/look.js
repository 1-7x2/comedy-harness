// screen_capture (lib/tools/running.js): one picture of the screen, whenever the model wants one, in every mode and wherever
// Comedy Harness runs. The user is asked before every capture (public/approval.js; the terminal's y/N; an IDE's
// permission request). Where it is taken:
//   Windows                    the computer-use helper (index.js screenshotOnly): Comedy Harness's own windows on that
//                              screen step aside first and come back when the turn ends; the desktop app's own
//                              capture when the helper can't start.
//   the desktop app elsewhere  Electron (electron/desktop.js), which hides the app's windows for the moment.
//   macOS and Linux without the desktop app (the browser version, the terminal, IDE sessions over ACP): this file,
//                              with only what one picture needs, not computer use's whole helper:
//                              macOS   the system's own screencapture; only Screen Recording has to be allowed
//                              Linux   X11's GetImage, or Wayland's Screenshot portal (the desktop may ask the first
//                                      time; Wayland gives the whole desktop as one picture)
// Anywhere else (no display, another OS) it says why it can't.
import { linuxSession } from './backends/linux.js';

// How a picture would be taken here: { how: 'helper' | 'electron' | 'mac' | 'x11' | 'wayland' | 'stub' | '', why }.
// COMEDY_SCREEN_CAPTURE=stub: a made-up picture, never the real screen (the checks run the whole path with it).
export function screenCaptureWhere({ platform = process.platform, env = process.env, electron = typeof global.electronScreenCapture === 'function' } = {}) {
  if (env.COMEDY_SCREEN_CAPTURE === 'stub') return { how: 'stub', why: '' };
  if (platform === 'win32') return { how: 'helper', why: '' };
  if (electron) return { how: 'electron', why: '' };
  if (platform === 'darwin') return { how: 'mac', why: '' };
  if (platform === 'linux') {
    const s = linuxSession(env);
    return s ? { how: s, why: '' } : { how: '', why: 'screen_capture needs a desktop: this Linux has no display (neither DISPLAY nor WAYLAND_DISPLAY is set), so there is no screen to see.' };
  }
  return { how: '', why: `screen_capture works on Windows, macOS and Linux with a desktop; not on ${platform}.` };
}

// The native part for one picture (lib/computer/backends: screens, grab, cursor, close).
async function startNative(how, { env = process.env } = {}) {
  if (how === 'mac') return (await import('./backends/darwin.js')).startMacLook();
  if (how === 'x11' || how === 'wayland') return (await import('./backends/linux.js')).startLinuxLook({ env });
  throw new Error(`No way to see the screen here (${how || 'none'}).`);
}

// One screen, at most 1280×800 like computer use's screenshot, with the pointer drawn in. display: which screen (out of
// range: the nearest one). start: how the native part starts (the tests pass a pretend one).
export async function lookAtScreen({ display = 0, how = '', env = process.env, start = startNative } = {}) {
  const [{ unitScale }, { createGenericHandle }] = await Promise.all([import('./index.js'), import('./backends/generic.js')]);
  const native = await start(how, { env });
  try {
    const screens = await native.screens();
    if (!screens?.length) throw new Error('No display found.');
    const sc = screens[Math.max(0, Math.min(screens.length - 1, Number(display) || 0))];
    const u = unitScale(sc.width, sc.height);
    const h = createGenericHandle(native, { os: how === 'mac' ? 'macOS' : 'Linux' });
    const r = await h.call('capture', { x: sc.x, y: sc.y, width: sc.width, height: sc.height, maxWidth: u.W, maxHeight: u.H, format: 'png', cursor: true }, 5 * 60e3);
    return { image: `data:image/png;base64,${r.data}`, width: r.width, height: r.height, displays: screens.length, ...(how === 'wayland' ? { whole: true } : {}) };
  } finally {
    try { await native.close?.(); } catch { /* gone */ }
  }
}

// The made-up picture for COMEDY_SCREEN_CAPTURE=stub: a small blue rectangle.
async function stubShot() {
  const { encodePng, blank } = await import('./imaging.js');
  return { image: `data:image/png;base64,${encodePng(blank(64, 40, [40, 90, 170])).toString('base64')}`, width: 64, height: 40, displays: 1 };
}

// The picture for screen_capture, and how it was taken (how). helper(): the computer-use controller (Windows);
// electron: the desktop app's capture (global.electronScreenCapture); look: lookAtScreen. The tests pass pretend ones.
export async function takeScreenCapture({ display = 0, chatId = '', platform = process.platform, env = process.env, electron = global.electronScreenCapture, helper = null, look = lookAtScreen } = {}) {
  const hasElectron = typeof electron === 'function';
  const where = screenCaptureWhere({ platform, env, electron: hasElectron });
  if (where.how === 'stub') return { ...(await stubShot()), how: 'stub' };
  if (where.how === 'helper') {
    try {
      if (typeof helper !== 'function') throw new Error('Computer helper is not available.');
      return { ...(await (await helper()).screenshotOnly({ display, chatId })), how: 'helper' };
    } catch (e) { if (!hasElectron) throw e; }
    return { ...(await electron({ display, hideApp: true })), how: 'electron' };
  }
  if (where.how === 'electron') return { ...(await electron({ display, hideApp: true })), how: 'electron' };
  if (!where.how) throw new Error(where.why);
  return { ...(await look({ display, how: where.how, env })), how: where.how };
}
