// The tools in this folder, put together for server.js: it says how files are recorded, asked about and shown, and gets
// back the functions by their names. What a model reads about them is in public/filetools.js.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { createFileMoves } from './filemoves.js';
import { createRename } from './rename.js';
import { createEditDocument } from './editdocument.js';
import { createPdf } from './pdf.js';
import { createEditImage } from './editimage.js';
import { createEditMedia } from './editmedia.js';
import { createAskSecret } from './asksecret.js';
import { createDownload } from './download.js';
import { createZipFiles } from './zipfiles.js';
import { readDatabase } from './database.js';
import { httpRequest } from './httprequest.js';
import { createCheckPackages } from './packages.js';
import { chatOf, fillSecrets } from '../chatsecrets.js';

// Would Git keep the file to itself? (outside a repository there is nothing to give away)
const ignored = (file) => new Promise((resolve) => { execFile('git', ['check-ignore', '-q', '--', file], { cwd: fs.existsSync(path.dirname(file)) ? path.dirname(file) : undefined, windowsHide: true, timeout: 8000 }, (e) => resolve(!e || e.code !== 1)); });

export function fileAndDataTools(h) {
  const { resolveIn, beforeChange, afterChange, markCreated, register, changing } = h;
  const files = { resolveIn, beforeChange, afterChange, markCreated, register };
  return {
    ...createFileMoves({ ...files, ...h.record, withFileLocks: h.withFileLocks, keepDir: h.keepDir, dataDir: h.dataDir, allowed: h.allowed }),
    ...createRename({ ...files, ...h.record, withFileLocks: changing, dataDir: h.dataDir, lspSettings: h.lspSettings, rgPath: h.rgPath }),
    ...createEditDocument({ ...files, withFileLocks: changing }),
    ...createPdf({ ...files, appRoot: h.appRoot, blockedFor: h.blockedFor }),
    ...createEditImage(files),
    ...createEditMedia(files),
    ...createCheckPackages({ resolveIn, userAgent: h.userAgent }),
    ...createZipFiles({ ...files, createdFolder: h.record.createdFolder, withFileLocks: h.withFileLocks, allowed: h.allowed }),
    ...createDownload({ ...files, createdFolder: h.record.createdFolder, withFileLocks: h.withFileLocks, allowed: h.allowed, blockedFor: h.blockedFor, asksFirst: h.asksFirst, askCard: h.askCard, userAgent: h.userAgent }),
    ask_secret: createAskSecret({ ...files, ask: h.askCard, isLocal: h.isLocal, inside: h.inside, container: h.container, ignored }),
    async read_database(args = {}, ws, ctx) {
      const p = String(args.path || '').trim(); if (!p) throw new Error('path is required: the database file.');
      const file = resolveIn(ws, p); const st = await fsp.stat(file).catch(() => null);
      if (!st?.isFile()) throw new Error(st ? `${p} is a folder. Name the database file in it.` : `${p} is not there. find_files finds it by name (*.db, *.sqlite).`);
      return readDatabase(file, args, { shown: p, signal: ctx?.signal });
    },
    http_request: (args = {}, ws, ctx) => httpRequest(fillSecrets(chatOf(ctx), args), { blocked: h.blockedFor(ws, ctx), signal: ctx?.signal, userAgent: h.userAgent, keep: (got, r) => h.keepWebFile(got, r, ctx) }),
  };
}
