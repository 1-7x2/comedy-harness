// Updates of the app itself: git, a release’s files, and the question before a download, moved out of server.js.
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { UPDATE_COMMAND, blockerText, checkReleaseUpdate, checkSourceRelease, compareVersions, detectReleaseApplyTarget, dirtyConflicts, downloadAndVerifyRelease, fetchReleaseTags, launchReleaseApplyHelper, localVersion, startUpdate, swapReleaseAsset, updateBlocker } from './selfupdate.js';
import { checkPhoneUpdate, dropPhoneUpdates, getPhoneUpdate, phoneUpdateReady } from './phoneupdate.js';
import { withDownload } from './downloads.js';
import { openUpdateWindow } from './updatewindow.js';

export function createSelfUpdates({
  APP_VERSION, DATA, ROOT, github, netWatch, serverT, live,
}) {
  const selfUpdate = { last: null, inflight: null, here: false }; // here: asked since this start
  const SELF_UPDATE_FILE = path.join(DATA, 'self-update.json');
  const PHONE_DIR = path.join(os.tmpdir(), 'share', 'update'); // (one of the two folders Files.java hands out of)
  // How long an answer counts. "Nothing new" from before a restart hid a release that had just come out for half an hour, even
  // from who closed the app and opened it again to see it. A phone asks a plain page (lib/phoneupdate.js), so it may ask again
  // after a minute; a PC asks GitHub's API, which answers an address 60 times an hour.
  const updateTtl = ({ state, mode }) => (state === 'available' ? 30 : mode === 'phone' ? 1 : state === 'current' && selfUpdate.here ? 30 : 5) * 60e3;
  function selfUpdateCached() {
    if (!selfUpdate.last) { try { selfUpdate.last = JSON.parse(fs.readFileSync(SELF_UPDATE_FILE, 'utf8')); } catch { /* none yet */ } }
    return selfUpdate.last;
  }
  // quick: answer from the last check when it is about this same commit (the CLI's banner can't wait for GitHub).
  async function selfUpdateState({ force = false, quick = false } = {}) {
    if (live.settings.updateCheck === false) return { state: 'off', command: UPDATE_COMMAND };
    if (process.env.COMEDY_PHONE === '1') { // Comedy Chat: a file to install, no folder and no Git. ready: it is downloaded already
      const say = (r) => { if (r.state === 'current') dropPhoneUpdates(PHONE_DIR); return r.state === 'available' ? { ...r, ready: phoneUpdateReady(PHONE_DIR, r.remote.version) } : r; };
      const last = selfUpdateCached(); if (last?.mode === 'phone' && last.current === APP_VERSION && !force && (quick || Date.now() - (last.checkedAt || 0) < updateTtl(last))) return say(last); if (quick) return { state: 'unknown', mode: 'phone', reason: 'not-checked' };
      selfUpdate.inflight ||= checkPhoneUpdate({ currentVersion: APP_VERSION, ...(process.env.COMEDY_RELEASES ? { releases: process.env.COMEDY_RELEASES } : {}) }).then((r) => { selfUpdate.last = { ...r, current: APP_VERSION }; selfUpdate.here = true; try { fs.writeFileSync(SELF_UPDATE_FILE, JSON.stringify(selfUpdate.last)); } catch { /* asked again next time */ } return selfUpdate.last; }).finally(() => { selfUpdate.inflight = null; });
      return say(await selfUpdate.inflight);
    }
    const local = await localVersion({ root: ROOT, packaged: ROOT.includes('app.asar') });
    const last = selfUpdateCached();
    // (follows: an answer saved before 2026-12-11 was about the main branch, so it is asked again)
    const same = last?.follows === 'releases' && last?.local?.commit && last.local.commit === local?.commit && (last.local.sourceCommit || '') === (local?.sourceCommit || '');
    // A cached answer is about the same commits, but the folder's uncommitted changes can differ since: judge those now.
    const fresh = (r) => {
      if (r.mode === 'release' && r.state === 'available' && r.plan) return r;
      const blocker = updateBlocker(local, r.incoming);
      return { ...r, local: local || r.local, blocker, blockerText: blockerText(blocker, local, r.incoming), blockerFiles: blocker === 'dirty' ? dirtyConflicts(local, r.incoming) : [] };
    };
    if (same && (quick || (!force && Date.now() - (last.checkedAt || 0) < updateTtl(last)))) return fresh(last);
    if (quick) return { state: 'unknown', reason: 'not-checked', command: UPDATE_COMMAND, local };
    if (!selfUpdate.inflight) {
      selfUpdate.inflight = (async () => {
        const net = await netWatch.get();
        const useRelease = !local?.source;
        const r = net.online
          ? (useRelease
            ? await checkReleaseUpdate({ local, request: (p) => github.api(p, { timeout: 15000 }), currentVersion: APP_VERSION })
            : await checkSourceRelease({ local, request: (p) => github.api(p, { timeout: 15000 }) }))
          : { state: 'unknown', mode: useRelease ? 'release' : 'source', reason: 'offline', local, checkedAt: Date.now() };
        const blocker = r.mode === 'release' && r.state === 'available' && r.plan ? '' : updateBlocker(local, r.incoming);
        Object.assign(r, { follows: 'releases', command: UPDATE_COMMAND, blocker, blockerText: blockerText(blocker, local, r.incoming), blockerFiles: blocker === 'dirty' ? dirtyConflicts(local, r.incoming) : [], ...(r.mode === 'release' && r.plan ? { canReleaseUpdate: true } : {}) });
        selfUpdate.last = r; selfUpdate.here = true;
        // It has the newest release but goes by an older number: its folder was pulled without the release's tag. The next
        // start and the next build say the right one.
        if (r.mode === 'source' && r.state === 'current' && compareVersions(r.remote?.version, APP_VERSION) > 0) fetchReleaseTags(local.source).catch(() => {});
        try { fs.writeFileSync(SELF_UPDATE_FILE, JSON.stringify(r)); } catch { /* the data folder is read-only */ }
        return r;
      })().finally(() => { selfUpdate.inflight = null; });
    }
    return selfUpdate.inflight;
  }

  // Checks once more (a newer release may be out), then starts update.bat (Windows) or the macOS/Linux rebuild helper.
  async function runSelfUpdate({ relaunch = !!process.versions.electron } = {}) {
    const st = await selfUpdateState({ force: true });
    if (st.state !== 'available') throw new Error(st.state === 'current' ? 'This is already the newest version.' : 'No update is ready: a newer release on GitHub needs every check green first.');
    if (st.mode === 'release' && st.plan) return { requiresConfirm: true, mode: 'release', plan: st.plan, state: st };
    if (st.blocker) throw new Error(st.blockerText);
    const isElectron = !!process.versions.electron;
    const appPath = isElectron && !process.defaultApp ? (process.env.APPIMAGE || process.execPath) : ''; // (from source: node_modules' own Electron, not the app)
    const startCmd = isElectron && process.defaultApp ? process.execPath : '';
    const startArgs = isElectron && process.defaultApp ? [path.resolve(process.argv[1] || '.')] : [];
    // update.bat / the macOS/Linux helper closes this app when relaunch is on: the download log keeps a line that the update was handed to it.
    const shown = isElectron && relaunch ? updateWindow(st.remote?.version) : null;
    const started = await withDownload(
      { name: `Comedy Harness ${st.remote?.version || ''}`.trim(), kind: 'update', from: 'git fetch', step: 'update' },
      async () => startUpdate(st.local.source, {
        ...(shown || {}),
        relaunch,
        tag: st.remote?.tag,
        commit: st.remote?.commit,
        dataDir: DATA,
        pid: isElectron && relaunch ? process.pid : 0,
        appPath,
        startCmd,
        startArgs,
      }),
    );
    if (isElectron && relaunch && typeof global.electronQuit === 'function') {
      global.electronQuit({ delayMs: 250 });
    }
    return { ...started, closing: Boolean(isElectron && relaunch), state: st };
  }

  // The window that shows the update from the moment the app closes until it is open again (lib/updatewindow.js), or null.
  function updateWindow(version = '') {
    try { return openUpdateWindow({ dataDir: DATA, version, t: serverT, iconDir: path.join(ROOT, 'build'), app: { exe: process.env.APPIMAGE || process.execPath, args: process.defaultApp ? [path.resolve(process.argv[1] || '.')] : [] } }); } catch (e) { console.error(`  No update window: ${e.message}`); return null; }
  }
  // Explicit confirmation step for GitHub Releases updates (Step 39): never downloads without confirm === true,
  // always verifies SHA-256 against SHA256SUMS before staging/swapping, and rejects on any mismatch.
  // One at a time: pressed again while it downloads, Update Now started the same 160 MB a second time, and the first one was
  // cut off when the app closed. The second press now waits for the first; once the app is closing, nothing starts any more.
  let releaseUpdate = null; // { key, going }
  function confirmReleaseUpdate(opts = {}) {
    const key = JSON.stringify([opts.tag || '', opts.installDir || '', opts.apply !== false]);
    if (opts.confirm === true && releaseUpdate?.key === key) return releaseUpdate.going;
    const going = getReleaseUpdate(opts);
    if (opts.confirm === true) {
      const mine = { key, going };
      releaseUpdate = mine;
      const over = () => { if (releaseUpdate === mine) releaseUpdate = null; };
      going.then((r) => { if (!r.closing) over(); }, over);
    }
    return going;
  }
  async function getReleaseUpdate({
    confirm = false,
    tag = '',
    installDir = '',
    fetchImpl = fetch,
    apply = true,
    relaunch = !!process.versions.electron,
    platform = process.platform,
    arch = process.arch,
    execPath = process.execPath,
    isElectron = !!process.versions.electron,
    isPackaged = Boolean(process.versions.electron && !process.defaultApp),
    appImage = process.env.APPIMAGE || '',
    pid = process.pid,
    startCmd = '',
    startArgs = [],
    pauseOnFail = true,
    spawnImpl,
  } = {}) {
    if (confirm !== true) throw new Error('Explicit confirmation (confirm: true) is required before downloading a release update.');
    const st = await selfUpdateState({ force: false });
    if (st.state === 'available' && st.mode === 'phone') return getPhoneUpdate({ state: st, dir: PHONE_DIR, fetchImpl });
    if (st.state !== 'available' || !st.plan) throw new Error('There is no update to install right now.');
    if (tag && st.plan.tag && tag !== st.plan.tag) throw new Error(`Release plan changed: the newest release is ${st.plan.tag} now, not ${tag}. Press Update again.`);
    const safeTag = String(st.plan.tag || 'latest').replace(/[^A-Za-z0-9._-]/g, '_');
    const destDir = path.join(DATA, 'updates', safeTag);
    const verified = await downloadAndVerifyRelease({ plan: st.plan, destDir, fetchImpl });
    if (installDir) {
      const swapped = await swapReleaseAsset({ verifiedFile: verified.file, installDir });
      return { ok: true, mode: 'release', ...verified, ...swapped, plan: st.plan };
    }
    const target = detectReleaseApplyTarget({
      platform,
      arch,
      isElectron,
      isPackaged,
      execPath,
      sourceDir: st.local?.source || '',
      appImage,
      assetName: verified.assetName || verified.file,
      dataDir: DATA,
    });
    if (!apply || !target.canApply) {
      return {
        ok: true,
        mode: 'release',
        staged: true,
        applied: false,
        canApply: false,
        applyReason: !apply ? 'apply-disabled' : target.reason,
        applyNote: !apply ? 'Automatic install was disabled; install the downloaded file manually.' : target.note,
        relaunch: false,
        restart: !isElectron,
        ...verified,
        plan: st.plan,
      };
    }
    const shown = isElectron && relaunch && !spawnImpl ? updateWindow(st.plan.version) : null;
    const helper = launchReleaseApplyHelper({
      ...(shown || {}),
      platform,
      dataDir: DATA,
      tag: safeTag,
      verifiedFile: verified.file,
      installDir: target.installDir,
      launchPath: target.launchPath,
      pid: relaunch ? pid : 0,
      assetKind: target.assetKind,
      startCmd,
      startArgs,
      pauseOnFail,
      ...(spawnImpl ? { spawnImpl } : {}),
    });
    if (isElectron && relaunch && typeof global.electronQuit === 'function') {
      global.electronQuit({ delayMs: 250 });
    }
    return {
      ok: true,
      mode: 'release',
      staged: true,
      applied: true,
      canApply: true,
      relaunch: !!relaunch,
      closing: Boolean(isElectron && relaunch),
      restart: !isElectron,
      installDir: target.installDir,
      launchPath: target.launchPath,
      assetKind: target.assetKind,
      ...helper,
      ...verified,
      plan: st.plan,
    };
  }

  return { selfUpdateCached, selfUpdateState, runSelfUpdate, confirmReleaseUpdate };
}
