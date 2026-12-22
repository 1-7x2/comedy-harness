// A stand-in language server that can rename (scripts/checks/file-tools.test.mjs): every place where the open files write
// the name as a word, but not inside quotes or after //, as a real one would tell a name from a text.
import { fileURLToPath } from 'node:url';

let buf = Buffer.alloc(0); const docs = new Map();
const send = (obj) => { const b = Buffer.from(JSON.stringify({ jsonrpc: '2.0', ...obj }), 'utf8'); process.stdout.write(`Content-Length: ${b.length}\r\n\r\n`); process.stdout.write(b); };
const word = (line, at) => { let a = at; let b = at; while (a > 0 && /\w/.test(line[a - 1])) a--; while (b < line.length && /\w/.test(line[b])) b++; return line.slice(a, b); };
function rename({ textDocument, position, newName }) {
  const name = word(docs.get(textDocument.uri).split(/\r?\n/)[position.line], position.character); const changes = {};
  for (const [uri, text] of docs) {
    text.split(/\r?\n/).forEach((line, i) => {
      const code = line.replace(/'[^']*'|"[^"]*"|\/\/.*$/g, (m) => ' '.repeat(m.length));
      for (const m of code.matchAll(new RegExp(`\\b${name}\\b`, 'g'))) (changes[uri] ||= []).push({ range: { start: { line: i, character: m.index }, end: { line: i, character: m.index + name.length } }, newText: newName });
    });
  }
  return { changes };
}
process.stdin.on('data', (d) => {
  buf = Buffer.concat([buf, d]);
  for (;;) {
    const sep = buf.indexOf('\r\n\r\n'); if (sep < 0) return;
    const len = Number(/content-length:\s*(\d+)/i.exec(buf.subarray(0, sep).toString('ascii'))?.[1] || 0); if (buf.length < sep + 4 + len) return;
    const msg = JSON.parse(buf.subarray(sep + 4, sep + 4 + len).toString('utf8')); buf = buf.subarray(sep + 4 + len); const p = msg.params;
    if (msg.method === 'initialize') send({ id: msg.id, result: { capabilities: { textDocumentSync: 1, renameProvider: true } } });
    else if (msg.method === 'textDocument/didOpen') docs.set(p.textDocument.uri, p.textDocument.text);
    else if (msg.method === 'textDocument/didChange') docs.set(p.textDocument.uri, p.contentChanges.at(-1).text);
    else if (msg.method === 'textDocument/didClose') docs.delete(p.textDocument.uri);
    else if (msg.method === 'textDocument/rename') { try { fileURLToPath(p.textDocument.uri); send({ id: msg.id, result: rename(p) }); } catch (e) { send({ id: msg.id, error: { code: -1, message: e.message } }); } }
    else if (msg.method === 'exit') process.exit(0);
    else if (msg.id !== undefined) send({ id: msg.id, result: null });
  }
});
