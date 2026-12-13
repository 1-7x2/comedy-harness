# Fix launch.cmd first-try app window launch, EADDRINUSE reuse, and fallback port

## Summary

Fixes `launch.cmd` (and macOS/Linux launchers) failing to open the ComedyAgent Model Switcher window on the first try:

1. **Removed `windowsHide: true` when spawning GUI browsers ([app.mjs](scripts/comedy-agent/app.mjs)):**
   - Passing `windowsHide: true` caused Windows `CreateProcess` to send `SW_HIDE` to cold-starting `msedge.exe` / `chrome.exe`, hiding the first app window until a second launch forwarded to the already-running browser process.
   - Added `--new-window`, Chrome fallback paths on Windows, `child.on('error', () => {})`, and a loopback HTTP readiness check (`waitForLoopbackReady`) before opening the window.
2. **Graceful `EADDRINUSE` handling (`startApp`):**
   - If ComedyAgent is already running on the configured port (`17420`), `startApp` detects it via `GET /api/state`, opens a window to the existing instance, and exits cleanly instead of crashing.
   - If a different process occupies the default port, automatically binds the next available port (`+1..+10` or ephemeral) and cleans up `SIGINT`/`SIGTERM` listeners on server close.
3. **Keep error messages visible on double-click ([launch.cmd](scripts/comedy-agent/launch.cmd)):**
   - Pauses before closing if `node app.mjs` exits non-zero when double-clicked without arguments.

## Verification
- `node --test scripts/checks/comedy-agent.test.mjs` → **12/12 pass** (including new tests for `EADDRINUSE` instance reuse and busy-port fallback).
