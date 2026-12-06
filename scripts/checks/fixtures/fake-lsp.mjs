// A stand-in language server for the tests (scripts/checks/codeintel.test.mjs): every opened or changed file gets an
// error at each place it says BROKEN, and a warning at each TODO. Speaks just enough of the protocol over stdio.
let buf = Buffer.alloc(0);
const send = (obj) => { const b = Buffer.from(JSON.stringify(obj), 'utf8'); process.stdout.write(`Content-Length: ${b.length}\r\n\r\n`); process.stdout.write(b); };
const diagnose = (uri, text) => {
  const diagnostics = [];
  text.split(/\r?\n/).forEach((line, i) => {
    for (const [word, severity, message] of [['BROKEN', 1, 'Cannot find name \'BROKEN\'.'], ['TODO', 2, 'Unfinished work.']]) {
      let at = line.indexOf(word);
      while (at >= 0) { diagnostics.push({ range: { start: { line: i, character: at }, end: { line: i, character: at + word.length } }, severity, message, code: severity === 1 ? 2304 : 'todo' }); at = line.indexOf(word, at + 1); }
    }
  });
  send({ jsonrpc: '2.0', method: 'textDocument/publishDiagnostics', params: { uri, diagnostics } });
};
const docs = new Map();
process.stdin.on('data', (d) => {
  buf = Buffer.concat([buf, d]);
  for (;;) {
    const sep = buf.indexOf('\r\n\r\n');
    if (sep < 0) return;
    const len = Number(/content-length:\s*(\d+)/i.exec(buf.subarray(0, sep).toString('ascii'))?.[1] || 0);
    if (buf.length < sep + 4 + len) return;
    const msg = JSON.parse(buf.subarray(sep + 4, sep + 4 + len).toString('utf8'));
    buf = buf.subarray(sep + 4 + len);
    if (msg.method === 'initialize') send({ jsonrpc: '2.0', id: msg.id, result: { capabilities: { textDocumentSync: 1, documentSymbolProvider: true } } });
    else if (msg.method === 'textDocument/didOpen') { docs.set(msg.params.textDocument.uri, msg.params.textDocument.text); diagnose(msg.params.textDocument.uri, msg.params.textDocument.text); }
    else if (msg.method === 'textDocument/didChange') { const t = msg.params.contentChanges.at(-1).text; docs.set(msg.params.textDocument.uri, t); diagnose(msg.params.textDocument.uri, t); }
    else if (msg.method === 'textDocument/documentSymbol') {
      const text = docs.get(msg.params.textDocument.uri) || '';
      const out = [];
      text.split(/\r?\n/).forEach((line, i) => { const m = /^\s*function\s+(\w+)/.exec(line); if (m) out.push({ name: m[1], kind: 12, range: { start: { line: i, character: 0 }, end: { line: i, character: line.length } }, selectionRange: { start: { line: i, character: 0 }, end: { line: i, character: line.length } } }); });
      send({ jsonrpc: '2.0', id: msg.id, result: out });
    } else if (msg.method === 'shutdown') send({ jsonrpc: '2.0', id: msg.id, result: null });
    else if (msg.method === 'exit') process.exit(0);
    else if (msg.id !== undefined) send({ jsonrpc: '2.0', id: msg.id, result: null });
  }
});
