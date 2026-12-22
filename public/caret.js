// Text you have selected in a reply, kept while that reply is still being written, moved out of public/app.js.

export function createCaret() {
  // A message is redrawn many times a second while it is being written, which would wipe out any text the user
  // has highlighted in it (the highlight flickers or vanishes). The selection is remembered as character
  // positions inside the message before the redraw and put back after it.
  function textOffset(root, node, offset) {
    const r = document.createRange();
    r.selectNodeContents(root);
    try { r.setEnd(node, offset); } catch { return null; }
    return r.toString().length;
  }
  function nodeAtOffset(root, chars) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let left = chars; let last = null;
    while (walker.nextNode()) {
      const n = walker.currentNode; last = n;
      if (left <= n.nodeValue.length) return [n, left];
      left -= n.nodeValue.length;
    }
    return last ? [last, last.nodeValue.length] : [root, 0];
  }
  function saveSelection(el) {
    const sel = document.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
    const inA = el.contains(sel.anchorNode); const inF = el.contains(sel.focusNode);
    if (!inA && !inF) return null;
    return {
      anchor: inA ? textOffset(el, sel.anchorNode, sel.anchorOffset) : null, anchorNode: sel.anchorNode, anchorOffset: sel.anchorOffset,
      focus: inF ? textOffset(el, sel.focusNode, sel.focusOffset) : null, focusNode: sel.focusNode, focusOffset: sel.focusOffset,
    };
  }
  function restoreSelection(el, p) {
    if (!p) return;
    try {
      const [an, ao] = p.anchor != null ? nodeAtOffset(el, p.anchor) : [p.anchorNode, p.anchorOffset];
      const [fn, fo] = p.focus != null ? nodeAtOffset(el, p.focus) : [p.focusNode, p.focusOffset];
      if (an?.isConnected && fn?.isConnected) document.getSelection().setBaseAndExtent(an, ao, fn, fo);
    } catch { /* the text changed too much to put the selection back */ }
  }

  return { restoreSelection, saveSelection };
}
