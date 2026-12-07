// Inline shell escape (!command): the composer's and the CLI REPL's shared helpers. Pure functions only — the
// command itself runs through the server's /api/shell-escape route (the same guards as run_command), never here.

// A line that starts with ! is a shell command, not a message for the model. "!" alone is not one.
export function parseShellEscape(line) {
  const m = /^\s*!\s*(\S[\s\S]*)$/.exec(String(line ?? ''));
  return m ? { command: m[1].trim() } : null;
}

// What the next model turn reads: a short user-role note with the command, its exit code and its output (capped,
// so a noisy command cannot fill the context window of a small local model).
export const SHELL_NOTE_CAP = 4000;
export function shellContextNote({ command, stdout = '', stderr = '', code = null, timedOut = false }, cap = SHELL_NOTE_CAP) {
  const out = [stdout, stderr].map((s) => String(s ?? '').trim()).filter(Boolean).join('\n');
  const body = out.length > cap ? `${out.slice(0, cap)}\n…[truncated ${out.length - cap} characters]` : out;
  const exit = timedOut ? 'timeout' : code === null || code === undefined ? 'error' : String(code);
  return `[Shell] $ ${command}\nexit ${exit}${body ? `\n${body}` : ''}`;
}
