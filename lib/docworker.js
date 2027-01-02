// Reads documents beside the app, on a thread of its own, for lib/searchdocs.js: a PDF of 500 pages takes seconds, and the window would
// stand still for as long. One question at a time: { id, file, name } -> { id, unit, parts } or { id, error }.
import fsp from 'node:fs/promises';
import { parentPort } from 'node:worker_threads';
import { extractParts } from './extract.js';

parentPort.on('message', async ({ id, file, name }) => {
  try { const d = await extractParts(name, await fsp.readFile(file)); parentPort.postMessage({ id, unit: d.unit || '', parts: d.parts.map((p) => ({ name: p.name || '', text: p.text || '' })) }); } catch (e) { parentPort.postMessage({ id, error: String(e?.message || e).slice(0, 200) }); }
});
parentPort.postMessage('ready');
