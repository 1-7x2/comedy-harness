// Is there an internet connection? (2026-12-05, for the offline notice and the update check.)
// No network adapter with an address means no Wi-Fi and no cable: offline at once. Otherwise a tiny request to two
// well-known connectivity-check addresses (the ones Windows and Android use themselves) settles it: any answer is
// online. Nothing about the user is sent.
// One try that fails proves nothing: the app may be busy starting (its own 4 seconds run out before the answer is read),
// or Wi-Fi may be coming back after sleep. So it only says offline after three tries, each with more time.
import os from 'node:os';

export const PROBES = ['http://www.msftconnecttest.com/connecttest.txt', 'https://www.gstatic.com/generate_204'];

export function hasNetworkAdapter(ifaces = os.networkInterfaces()) {
  return Object.values(ifaces || {}).some((list) => (list || []).some((a) => a && !a.internal
    && !/^169\.254\./.test(a.address) && !/^fe80:/i.test(a.address)));
}

async function probe({ timeout, fetchImpl, probes }) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeout);
  try {
    await Promise.any(probes.map(async (u) => {
      const r = await fetchImpl(u, { method: 'HEAD', signal: ac.signal, redirect: 'manual', cache: 'no-store' });
      if (!r) throw new Error('no answer');
      return true;
    }));
    return true;
  } catch { return false; } finally {
    clearTimeout(timer);
    ac.abort();
  }
}
export async function checkInternet({ timeout = 4000, fetchImpl = globalThis.fetch, probes = PROBES, ifaces, tries = 3, gap = 1000 } = {}) {
  for (let n = 1; ; n++) {
    const adapter = hasNetworkAdapter(ifaces);
    if (adapter && await probe({ timeout: timeout * n, fetchImpl, probes })) return { online: true };
    if (n >= tries) return { online: false, reason: adapter ? 'no-internet' : 'no-network' };
    await new Promise((r) => setTimeout(r, gap));
  }
}

// One check at a time, remembered for a short while ("offline" only for a moment, so the notice goes soon after the
// internet is back). Already offline: one try is enough to see whether it still is.
export function createNetWatch({ ttl = 20000, offlineTtl = 3000, check = checkInternet } = {}) {
  let last = null; let inflight = null;
  return {
    get last() { return last; },
    async get(force = false) {
      if (!force && last && Date.now() - last.at < (last.online ? ttl : offlineTtl)) return last;
      if (!inflight) {
        inflight = check(last?.online === false ? { tries: 1 } : {}).then((r) => { last = { ...r, at: Date.now() }; return last; }).finally(() => { inflight = null; });
      }
      return inflight;
    },
  };
}
