// Formal backend adapter contract for the `computer` tool (Step 41.1).
//
// Any OS backend (Windows csc.exe helper, or future macOS CoreGraphics/Accessibility and
// Linux X11/Wayland portal adapters) implements this adapter contract so `lib/computer/index.js`
// remains completely OS-agnostic.

export const BACKEND_CONTRACT_VERSION = 1;

// Commands required by lib/computer/index.js for core desktop observation & control.
export const CORE_COMMANDS = Object.freeze([
  'screens',
  'capture',
  'mouse',
  'type',
  'key',
  'cursor',
  'windows',
  'window',
  'foreground',
  'find',
  'element',
  'element_tree',
  'focused_element',
  'watch',
  'quit',
]);

// Optional visual-safety overlay commands (bar, border frame, click ripple, pause notice).
export const OVERLAY_COMMANDS = Object.freeze([
  'overlay_bar',
  'overlay_frame',
  'overlay_ripple',
  'overlay_notice',
  'overlay_avoid',
  'overlay_hide',
  'overlay_capture_guard',
]);

export const REQUIRED_COMMANDS = Object.freeze([...CORE_COMMANDS, ...OVERLAY_COMMANDS]);

// Events emitted by a live backend handle to `handle.on(event, fn)`.
export const BACKEND_EVENTS = Object.freeze([
  'bar',
  'bar_hover',
  'user_input',
  'user_escape',
]);

// Capability flags every backend adapter must declare as booleans.
export const CAPABILITY_KEYS = Object.freeze([
  'capture',
  'input',
  'windows',
  'accessibility',
  'ocr',
  'overlay',
  'inputWatch',
]);

export function createUnsupportedOsError(platform, osLabel = platform, detail = '') {
  const who = osLabel && osLabel !== platform ? `${osLabel} (${platform})` : String(platform || 'unknown');
  const suffix = detail ? ` ${detail}` : '';
  const err = new Error(`Computer use on ${who} is not supported on this OS yet.${suffix}`);
  err.code = 'COMPUTER_UNSUPPORTED_OS';
  err.platform = String(platform || 'unknown');
  return err;
}

export function validateBackendAdapter(adapter) {
  const errors = [];
  if (!adapter || typeof adapter !== 'object') {
    return { ok: false, errors: ['adapter must be an object'] };
  }
  if (typeof adapter.id !== 'string' || !adapter.id.trim()) errors.push('adapter.id must be a non-empty string');
  if (typeof adapter.platform !== 'string' || !adapter.platform.trim()) errors.push('adapter.platform must be a non-empty string');
  if (typeof adapter.name !== 'string' || !adapter.name.trim()) errors.push('adapter.name must be a non-empty string');
  if (adapter.contractVersion !== BACKEND_CONTRACT_VERSION) {
    errors.push(`adapter.contractVersion must equal ${BACKEND_CONTRACT_VERSION}`);
  }
  if (!adapter.capabilities || typeof adapter.capabilities !== 'object') {
    errors.push('adapter.capabilities must be an object');
  } else {
    for (const key of CAPABILITY_KEYS) {
      if (typeof adapter.capabilities[key] !== 'boolean') {
        errors.push(`adapter.capabilities.${key} must be a boolean`);
      }
    }
  }
  if (typeof adapter.isSupported !== 'function') errors.push('adapter.isSupported must be a function');
  if (typeof adapter.start !== 'function') errors.push('adapter.start must be a function');
  return { ok: errors.length === 0, errors };
}

export function assertBackendAdapter(adapter) {
  const v = validateBackendAdapter(adapter);
  if (!v.ok) {
    const err = new Error(`Invalid computer backend adapter: ${v.errors.join('; ')}`);
    err.code = 'COMPUTER_INVALID_BACKEND';
    throw err;
  }
  return adapter;
}

export function validateBackendHandle(handle) {
  const errors = [];
  if (!handle || typeof handle !== 'object') {
    return { ok: false, errors: ['backend handle must be an object'] };
  }
  if (typeof handle.call !== 'function') errors.push('handle.call(cmd, args, timeoutMs) must be a function');
  if (typeof handle.on !== 'function') errors.push('handle.on(event, fn) must be a function');
  if (typeof handle.close !== 'function') errors.push('handle.close() must be a function');
  if (typeof handle.alive !== 'boolean') errors.push('handle.alive must be a boolean');
  return { ok: errors.length === 0, errors };
}

export function assertBackendHandle(handle) {
  const v = validateBackendHandle(handle);
  if (!v.ok) {
    const err = new Error(`Invalid computer backend handle: ${v.errors.join('; ')}`);
    err.code = 'COMPUTER_INVALID_HANDLE';
    throw err;
  }
  return handle;
}
