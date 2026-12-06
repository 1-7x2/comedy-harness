// macOS stub backend adapter for the `computer` tool (Step 41.1).
// Implements the backend contract so a future CoreGraphics / Accessibility adapter can plug in directly.
import { BACKEND_CONTRACT_VERSION, createUnsupportedOsError } from '../contract.js';

export const darwinBackend = Object.freeze({
  id: 'darwin-stub',
  platform: 'darwin',
  name: 'macOS (CoreGraphics / Accessibility)',
  contractVersion: BACKEND_CONTRACT_VERSION,
  plannedApis: Object.freeze(['CoreGraphics', 'CGEvent', 'AXUIElement', 'Vision OCR']),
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
      reason: 'Computer use on macOS (darwin) is not supported on this OS yet.',
    };
  },
  async start() {
    throw createUnsupportedOsError(
      'darwin',
      'macOS',
      'CoreGraphics / Accessibility adapter is not implemented yet.',
    );
  },
});

export default darwinBackend;
