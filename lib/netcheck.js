// Is there an internet connection? (2026-12-05, for the offline notice and the update check.)
// No network adapter with an address means no Wi-Fi and no cable: offline at once. Otherwise a tiny request to two
// well-known connectivity-check addresses (the ones Windows and Android use themselves) settles it: any answer is
// online. Nothing about the user is sent.
import os from 'node:os';

export const PROBES = ['http://www.msftconnecttest.com/connecttest.txt', 'https://www.gstatic.com/generate_204'];

export function hasNetworkAdapter(ifaces = os.networkInterfaces()) {
  return Object.values(ifaces || {}).some((list) => (list || []).some((a) => a && !a.internal
    && !/^169\.254\./.test(a.address) && !/^fe80:/i.test(a.address)));
}

export async function checkInternet({ timeout = 4000, fetchImpl = globalThis.fetch, probes = PROBES, ifaces } = {}) {
  if (!hasNetworkAdapter(ifaces)) return { online: false, reason: 'no-network' };
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeout);
  try {
    await Promise.any(probes.map(async (u) => {
      const r = await fetchImpl(u, { method: 'HEAD', signal: ac.signal, redirect: 'manual', cache: 'no-store' });
      if (!r) throw new Error('no answer');
      return true;
    }));
    return { online: true };
  } catch {
    return { online: false, reason: 'no-internet' };
  } finally {
    clearTimeout(timer);
    ac.abort();
  }
}

// One check at a time, remembered for a short while.
export function createNetWatch({ ttl = 20000, check = checkInternet } = {}) {
  let last = null; let inflight = null;
  return {
    get last() { return last; },
    async get(force = false) {
      if (!force && last && Date.now() - last.at < ttl) return last;
      if (!inflight) {
        inflight = check().then((r) => { last = { ...r, at: Date.now() }; return last; }).finally(() => { inflight = null; });
      }
      return inflight;
    },
  };
}
