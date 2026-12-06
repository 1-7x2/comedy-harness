// Linux stub backend adapter for the `computer` tool (Step 41.1).
// Implements the backend contract so a future X11 / Wayland portal adapter can plug in directly.
import { BACKEND_CONTRACT_VERSION, createUnsupportedOsError } from '../contract.js';

export const linuxBackend = Object.freeze({
  id: 'linux-stub',
  platform: 'linux',
  name: 'Linux (X11 / Wayland Portal)',
  contractVersion: BACKEND_CONTRACT_VERSION,
  plannedApis: Object.freeze(['X11/XTest', 'xdg-desktop-portal', 'AT-SPI2']),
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
      reason: 'Computer use on Linux (linux) is not supported on this OS yet.',
    };
  },
  async start() {
    throw createUnsupportedOsError(
      'linux',
      'Linux',
      'X11 / Wayland portal adapter is not implemented yet.',
    );
  },
});

export default linuxBackend;
