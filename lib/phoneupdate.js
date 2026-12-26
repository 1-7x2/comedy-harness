// Is there a newer Comedy Chat? For the Android app (android/README.md): no store tells it, so it looks at GitHub itself, and
// the Update button shows when the newest release has a higher number and the app's file in it. The button opens the download
// in the browser, and Android installs it over the old version. (A PC's updates: lib/selfupdate.js.)
//
// It asks GitHub's own page of the newest release, which leads to ".../releases/tag/v1.2.3", and not the API: that one answers an
// address 60 times an hour, and a phone on mobile data shares its address with many others. A release only comes out when
// every test passed (build.yml), so its checks aren't asked about again.
import { UPDATE_REPO, compareVersions } from './selfupdate.js';

// The app's file in a release (android/build.mjs, scripts/release/files.mjs). Not "comedy-harness-…": a computer looks for its
// own update by that name.
export const apkFilename = (version) => `comedy-chat-${String(version).trim().replace(/^v/i, '')}-android.apk`;

// -> { state: 'available', mode: 'phone', remote: { version, tag }, url } | { state: 'current' | 'unknown', mode: 'phone', … }
export async function checkPhoneUpdate({ currentVersion, fetchImpl = (...a) => fetch(...a), releases = `https://github.com/${UPDATE_REPO}/releases` }) {
  const say = (state, more = {}) => ({ state, mode: 'phone', checkedAt: Date.now(), ...more });
  const look = async (url, method) => { const r = await fetchImpl(url, { method, redirect: 'manual', signal: AbortSignal.timeout(15000) }); r.body?.cancel().catch(() => {}); return r; };
  try {
    const tag = /\/releases\/tag\/(v\d+\.\d+\.\d+)$/.exec((await look(`${releases}/latest`, 'GET')).headers.get('location') || '')?.[1]; if (!tag) return say('unknown', { reason: 'no-releases' });
    const remote = { tag, version: tag.slice(1) }; if (compareVersions(tag, currentVersion) <= 0) return say('current', { remote });
    const url = `${releases}/download/${tag}/${apkFilename(tag)}`; const there = (await look(url, 'HEAD')).status;
    return there === 302 || there === 200 ? say('available', { remote, url }) : say(there === 404 ? 'current' : 'unknown', { remote, reason: 'no-app-in-it' });
  } catch (e) { return say('unknown', { reason: 'offline-or-no-access', error: String(e?.message || e) }); }
}
