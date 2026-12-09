// One engine session's thread (lib/runtime/engine.js): runs cli.js with the session's arguments (process.argv, set by
// the engine) and its own copy of every module, so sessions in one process never share a chat, a tool list or settings.
import { workerData, parentPort } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';

process.env.COMEDY_ENGINE_SESSION = '1';
if (workerData?.cwd) process.env.COMEDY_ENGINE_CWD = workerData.cwd; // (a thread cannot chdir: the folder goes as -C)
await import(pathToFileURL(workerData.cliPath).href);
parentPort?.postMessage('loaded'); // (the engine treats a failure before this as "could not start": lib/runtime/engine.js)
