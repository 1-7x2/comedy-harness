// A Jupyter notebook as text: its cells with their numbers and what they printed. Moved out of server.js.

// A Jupyter notebook as numbered cells (code with its language, Markdown, the text of each output), so a model can
// read it and change one cell with notebook_edit instead of rewriting the JSON.
const cellSource = (c) => (Array.isArray(c?.source) ? c.source.join('') : String(c?.source ?? ''));
export function notebookText(raw) {
  let nb; try { nb = JSON.parse(raw); } catch { return ''; }
  if (!Array.isArray(nb?.cells)) return '';
  const langName = nb.metadata?.kernelspec?.language || nb.metadata?.language_info?.name || 'python';
  const outText = (o) => {
    if (o.output_type === 'stream') return Array.isArray(o.text) ? o.text.join('') : String(o.text || '');
    if (o.output_type === 'error') return `${o.ename}: ${o.evalue}`;
    const d = o.data || {};
    if (d['text/plain']) return Array.isArray(d['text/plain']) ? d['text/plain'].join('') : String(d['text/plain']);
    return Object.keys(d).length ? `[${Object.keys(d).join(', ')} output]` : '';
  };
  const parts = nb.cells.map((c, i) => {
    const outs = (c.outputs || []).map(outText).filter(Boolean).join('\n').slice(0, 2000);
    return `--- cell ${i + 1} (${c.cell_type}${c.cell_type === 'code' ? `, ${langName}` : ''}) ---\n${cellSource(c)}${outs ? `\n[output]\n${outs}` : ''}`;
  });
  return `(Jupyter notebook: ${nb.cells.length} cells. Change one with notebook_edit, by its cell number.)\n${parts.join('\n\n')}`;
}
