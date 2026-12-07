// Pluggable OS backend registry for the `computer` tool (Step 41.1).
import {
  BACKEND_CONTRACT_VERSION,
  assertBackendAdapter,
  createUnsupportedOsError,
} from '../contract.js';
import { win32Backend } from './win32.js';
import { darwinBackend } from './darwin.js';
import { linuxBackend } from './linux.js';

const registry = new Map([
  ['win32', win32Backend],
  ['darwin', darwinBackend],
  ['linux', linuxBackend],
]);

function fallbackAdapterFor(platform) {
  const plat = String(platform || 'unknown');
  return Object.freeze({
    id: `${plat}-unsupported`,
    platform: plat,
    name: `${plat} (unsupported)`,
    contractVersion: BACKEND_CONTRACT_VERSION,
    capabilities: Object.freeze({
      capture: false,
      input: false,
      windows: false,
      accessibility: false,
      ocr: false,
      overlay: false,
      inputWatch: false,
    }),
    isSupported() {
      return {
        supported: false,
        reason: `Computer use on ${plat} is not supported on this OS yet.`,
      };
    },
    async start() {
      throw createUnsupportedOsError(plat, plat);
    },
  });
}

export function getBackend(platform = process.platform) {
  const key = String(platform || process.platform);
  return registry.get(key) || fallbackAdapterFor(key);
}

// Registers (or replaces) a platform backend adapter after verifying it satisfies the contract.
// Returns a restore function that puts back the previous adapter (handy for tests and extensions).
export function registerBackend(adapter) {
  assertBackendAdapter(adapter);
  const key = adapter.platform;
  const prev = registry.get(key);
  registry.set(key, adapter);
  return () => {
    if (prev) registry.set(key, prev);
    else registry.delete(key);
  };
}

export function backendStatus(platform = process.platform) {
  const adapter = getBackend(platform);
  const sup = adapter.isSupported({ platform });
  return {
    platform: String(platform || process.platform),
    id: adapter.id,
    name: adapter.name,
    contractVersion: adapter.contractVersion,
    supported: Boolean(sup?.supported),
    reason: sup?.reason || '',
    capabilities: { ...adapter.capabilities },
  };
}

export function listBackends() {
  return [...registry.keys()].map((plat) => backendStatus(plat));
}
