// The review of a chess game for the terminal, beside it (lib/cli/chess.js): the same steps as public/chess/review-worker.js.
import fs from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';
import { gamePositions, reviewStep, startEval } from '../../public/chess/review.js';
import { loadFast } from '../../public/chess/fast.js';

const { fen0, sans, book } = workerData;
try { await loadFast(fs.readFileSync(new URL('../../public/fast.wasm', import.meta.url))); } catch { /* the search in JavaScript: the same, slower */ }
const { steps } = gamePositions(fen0, sans); const e0 = startEval(fen0); const plies = [];
for (let i = 0; i < steps.length; i++) { const ply = plies[i] = reviewStep(steps, i, plies, { book }); parentPort.postMessage({ i, ply }); }
parentPort.postMessage({ done: true, e0 });
