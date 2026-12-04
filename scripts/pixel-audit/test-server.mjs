// Runs Comedy Harness's server on a throwaway data folder (system temp) and port 7790, so UI checks never touch the user's chats.
// Run make-testdata.cjs first. Start it from a .claude/launch.json entry (runtimeArgs: ["scripts/pixel-audit/test-server.mjs"]).
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
process.env.COMEDY_DATA = path.join(os.tmpdir(), 'comedy-pixel-audit', 'testdata');
process.env.COMEDY_PORT = '7790';
await import(pathToFileURL(path.join(here, '..', '..', 'server.js')).href);
