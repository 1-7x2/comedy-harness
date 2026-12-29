// ask_secret: the AI needs a password or a key. The user types it into a card with a hidden field (the app) or a hidden
// line (the terminal); it goes straight to where it is needed (lib/chatsecrets.js), and the AI only hears that it is there.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { chatOf, putInEnvFile, secretName, setSecret } from '../chatsecrets.js';
import { decodeText, encodeLike } from '../textfile.js';

const one = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const realOf = (p) => {
  let cur = path.resolve(p);
  const tail = [];
  while (!fs.existsSync(cur)) {
    const up = path.dirname(cur);
    if (up === cur) return path.resolve(p);
    tail.push(path.basename(cur));
    cur = up;
  }
  return path.join(fs.realpathSync.native(cur), ...tail.reverse());
};
const insideReal = (root, file) => {
  const rel = path.relative(realOf(root), realOf(file));
  return !rel || (!rel.startsWith('..') && !path.isAbsolute(rel));
};
// ask(card) -> { action: 'accept' | 'decline' | 'cancel', content }
export function createAskSecret({ ask, resolveIn, isLocal, inside, container = () => false, beforeChange, afterChange, ignored }) {
  return async function ask_secret(args = {}, ws, ctx = {}) {
    const name = secretName(args.name); const why = one(args.why ?? args.reason, 300); if (!why) throw new Error('why is required: one sentence for the user, what the key is for.');
    const url = /^https:\/\/[^\s"'<>]+$/i.test(String(args.url || '')) ? String(args.url) : '';
    let file = ''; const saveTo = one(args.save_to, 300);
    if (saveTo) {
      if (!ws || !isLocal(ws)) throw new Error('save_to works in a folder on this computer only. Leave it out: commands in this chat get the key as an environment variable.');
      file = resolveIn(ws, saveTo); if (!/^\.env(\..+)?$|\.env$/i.test(path.basename(file))) throw new Error('save_to has to be a .env file, like ".env" or "server/.env.local".');
      if (!inside(ws, file) || !insideReal(resolveIn(ws, '.'), file)) throw new Error('save_to has to be inside the working folder.');
    }
    const r = await ask({ kind: 'secret', name, why, url, file: file ? path.relative(resolveIn(ws, '.'), file).split(path.sep).join('/') : '', shared: file ? !(await ignored(file).catch(() => true)) : false, chat: chatOf(ctx), signal: ctx.signal });
    const value = typeof r?.content?.value === 'string' ? r.content.value.trim() : '';
    if (r?.action !== 'accept' || !value) return `The user did not give ${name}${r?.action === 'decline' ? ' (they said no)' : ''}. Go on without it, or ask them in the chat what they would like instead. Do not ask them to paste a key into the chat.`;
    setSecret(chatOf(ctx), name, value);
    if (file) {
      if (!insideReal(resolveIn(ws, '.'), file)) throw new Error('save_to has to be inside the working folder.');
      await beforeChange(ctx, file); let old = null; try { old = decodeText(await fsp.readFile(file)); } catch { /* a new file */ }
      await fsp.mkdir(path.dirname(file), { recursive: true }); await fsp.writeFile(file, encodeLike(putInEnvFile(old?.text || '', name, value), old || { enc: 'utf8' }), { mode: 0o600 }); await afterChange(ctx, file);
    }
    return `The user gave ${name}. You can't see it, and you don't need to. Use it like this: ${ws && container(ws) ? 'keys never go into a container, so commands there do not have it;' : `commands in this chat have it as the environment variable ${name};`} in http_request and manage_mcp write {{${name}}} where it belongs.${file ? ` It is also saved in ${saveTo}.` : ''} It is kept until Comedy Harness is closed. Never print it, and never ask for it in the chat.`;
  };
}
