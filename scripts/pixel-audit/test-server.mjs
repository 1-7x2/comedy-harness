// Runs Comedy Harness's server on a throwaway data folder (system temp) and port 7790, so UI checks never touch the user's chats.
// Run make-testdata.cjs first. Start it from a .claude/launch.json entry (runtimeArgs: ["scripts/pixel-audit/test-server.mjs"]).
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
process.env.COMEDY_DATA = path.join(os.tmpdir(), 'comedy-pixel-audit', 'testdata');
process.env.COMEDY_PORT = '7790';
// The page asks for the missing code-intelligence programs a few seconds after it opens (codeToolsAuto): about
// 1.5 GB of Go, .NET, clangd and the rest. A UI check must never download them.
process.env.COMEDY_CODETOOLS_AUTO = '0';
process.env.COMEDY_LSP_AUTO = '0';
// And never the user's own Obsidian (its vault list lives in their AppData).
process.env.COMEDY_OBSIDIAN_DATA_BASE = path.join(os.tmpdir(), 'comedy-pixel-audit', 'appdata');
// And never start model servers saved in copied settings (lib/serverstart.js): a Strata model fills the GPU.
process.env.COMEDY_ENGINE_AUTO = '0';
// And never become the host of the user's own browser extension: with copied settings (userBrowser) it wrote itself into
// Chrome's and Edge's registry, and their Your Browser was connected to this folder until the real app started again.
process.env.COMEDY_BRIDGE_AUTO = '0';
await import(pathToFileURL(path.join(here, '..', '..', 'server.js')).href);
