// Loading render-page modules (lib/media/page) outside the browser, for scripts and tests: '/page/x' is
// lib/media/page/x, '/lib/x' the page's libraries (as renderhost.js serves them).
//   import { installPageHooks } from './film-hooks.mjs'; installPageHooks();
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MEDIA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'media');
const LIBS = { 'gif.js': 'gif.js', 'mp4-muxer.mjs': 'vendor/mp4-muxer.mjs', 'webm-muxer.mjs': 'vendor/webm-muxer.mjs' };

export function resolve(specifier, context, next) {
  if (specifier.startsWith('/page/')) return { url: pathToFileURL(path.join(MEDIA, 'page', specifier.slice(6))).href, shortCircuit: true };
  if (specifier.startsWith('/lib/') && Object.hasOwn(LIBS, specifier.slice(5))) return { url: pathToFileURL(path.join(MEDIA, LIBS[specifier.slice(5)])).href, shortCircuit: true };
  return next(specifier, context);
}

let installed = false;
export function installPageHooks() { if (!installed) { registerHooks({ resolve }); installed = true; } }
