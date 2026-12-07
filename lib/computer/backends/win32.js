// Windows backend adapter for the `computer` tool (wraps existing csc.exe helper + client).
import { buildHelper, findCsc } from '../build.js';
import { startHelper } from '../client.js';
import { BACKEND_CONTRACT_VERSION, createUnsupportedOsError } from '../contract.js';

export const win32Backend = Object.freeze({
  id: 'win32-csc',
  platform: 'win32',
  name: 'Windows (Win32 / UI Automation)',
  contractVersion: BACKEND_CONTRACT_VERSION,
  capabilities: Object.freeze({
    capture: true,
    input: true,
    windows: true,
    accessibility: true,
    ocr: true,
    overlay: true,
    inputWatch: true,
  }),
  isSupported({ platform = process.platform } = {}) {
    if (platform !== 'win32') {
      return { supported: false, reason: 'The Win32 backend only runs on Windows.' };
    }
    const csc = findCsc();
    if (!csc) {
      return { supported: false, reason: 'Could not find .NET Framework 4 csc.exe on this Windows machine.' };
    }
    return { supported: true };
  },
  async start({ exe, force = false, outDir, platform = process.platform } = {}) {
    if (platform !== 'win32') {
      throw createUnsupportedOsError(platform, platform, 'Win32 backend requires Windows.');
    }
    const helperExe = exe || await buildHelper({ force, outDir });
    return startHelper({ exe: helperExe });
  },
});

export default win32Backend;
