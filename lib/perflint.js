// Slow spots in code an AI just wrote: the patterns that make a web page, game or app slow and that can be told
// apart from fine code without running it. Only clear cases are reported (a wrong "fix" costs more than a slow
// spot), at most a few, each with its line and what to do instead. The harness turns them into one nudge before the
// job ends (app.js), the same way it asks for a check run. Plain functions on file text; no file access here.

const FRAME_FN = /^(?:update|draw|render|loop|gameloop|game_loop|mainloop|animate|tick|frame|step|onframe|redraw|paint)$/i;
// The body of each function whose name says it runs every frame: { name, start (line index), lines }.
function frameFunctions(lines) {
  const out = [];
  const head = /(?:\bfunction\s+([A-Za-z_$][\w$]*)\s*\(|\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\b[^(]*\([^)]*\)|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)|^\s*([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{)/;
  for (let i = 0; i < lines.length; i++) {
    const m = head.exec(lines[i]); const name = m && (m[1] || m[2] || m[3]);
    if (!name || !FRAME_FN.test(name) || /^\s*(if|for|while|switch|catch)\b/.test(lines[i])) continue;
    let depth = 0; let opened = false; const body = [];
    for (let j = i; j < lines.length && j < i + 400; j++) {
      const code = lines[j].replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""').replace(/\/\/.*$/, '');
      for (const ch of code) { if (ch === '{') { depth++; opened = true; } else if (ch === '}') depth--; }
      if (j > i) body.push({ at: j, text: lines[j] });
      if (opened && depth <= 0) break;
    }
    if (opened) out.push({ name, start: i, lines: body });
  }
  return out;
}

// files: [{ path, text }]. Returns [{ file, line, what, fix }], the clearest first, at most `max`.
export function slowSpots(files, { max = 4 } = {}) {
  const hits = [];
  const add = (file, line, what, fix) => { if (!hits.some((h) => h.file === file && h.what === what)) hits.push({ file, line, what, fix }); };
  for (const { path: file, text } of files) {
    const src = String(text || '');
    if (src.length > 400000) continue;
    const lines = src.split(/\r?\n/);
    const isJs = /\.(m?js|cjs|jsx|tsx?|html?|vue|svelte)$/i.test(file);
    const isPy = /\.pyw?$/i.test(file);
    const isCss = /\.(css|html?)$/i.test(file);
    const web = /\b(document|window|canvas|getContext|requestAnimationFrame)\b/.test(src);
    if (isJs && web) {
      // Animation on a timer: uneven, keeps running in a hidden tab, and fights the screen's refresh.
      lines.forEach((l, i) => {
        const m = l.match(/\bsetInterval\s*\(\s*([^,]+?)\s*,\s*(\d{1,2})\s*\)/);
        if (m && Number(m[2]) <= 34 && /draw|render|update|loop|animate|move|frame|tick|step|game/i.test(m[1] + (lines[i + 1] || ''))) add(file, i + 1, `animation runs on setInterval(…, ${m[2]})`, 'drive it with requestAnimationFrame and move things by the time since the last frame');
      });
      // Work done again every frame that only needs doing once.
      for (const fn of frameFunctions(lines)) {
        for (const { at, text: l } of fn.lines) {
          if (/\b(?:document\.(?:querySelector(?:All)?|getElementById|getElementsBy\w+))\s*\(/.test(l)) add(file, at + 1, `${fn.name}() looks up page elements on every frame`, 'look them up once, before the loop, and keep them in a variable');
          else if (/\baddEventListener\s*\(/.test(l)) add(file, at + 1, `${fn.name}() adds an event listener on every frame (they pile up)`, 'add listeners once, outside the loop');
          else if (/\bnew\s+(?:Image|Audio)\s*\(/.test(l)) add(file, at + 1, `${fn.name}() creates a new ${/Audio/.test(l) ? 'Audio' : 'Image'} on every frame`, 'load it once at the start and reuse it');
          else if (/\.getContext\s*\(/.test(l)) add(file, at + 1, `${fn.name}() calls getContext on every frame`, 'get the drawing context once and keep it');
          else if (/\blocalStorage\.(?:setItem|getItem)\s*\(/.test(l)) add(file, at + 1, `${fn.name}() reads or writes localStorage on every frame`, 'keep the value in a variable; save only when it changes (or on pause/exit)');
        }
      }
      // HTML built up piece by piece inside a loop: the page is re-parsed and laid out every time.
      lines.forEach((l, i) => {
        if (/\.innerHTML\s*\+=/.test(l) && lines.slice(Math.max(0, i - 4), i + 1).some((x) => /\b(for|while)\s*\(|\.forEach\s*\(|\.map\s*\(/.test(x))) add(file, i + 1, 'innerHTML += inside a loop rebuilds the page each time', 'build the HTML in a string (or a DocumentFragment) and set it once after the loop');
      });
      // A synchronous request freezes the page until the answer comes.
      lines.forEach((l, i) => { if (/\.open\s*\(\s*['"][A-Z]+['"]\s*,[^)]*,\s*false\s*\)/.test(l)) add(file, i + 1, 'a synchronous XMLHttpRequest freezes the page while it waits', 'use fetch() with await (or an async XMLHttpRequest)'); });
      // A busy wait burns a whole CPU core doing nothing.
      lines.forEach((l, i) => { if (/\bwhile\s*\(\s*(?:Date\.now\(\)|new Date\(\)\.getTime\(\)|performance\.now\(\))\s*[-<]/.test(l)) add(file, i + 1, 'a busy-wait loop keeps the CPU at 100% while waiting', 'wait with setTimeout / await a Promise instead'); });
    }
    if (isJs) {
      // Huge pictures inlined as text make the file slow to load and parse.
      lines.forEach((l, i) => { const m = l.match(/data:image\/[\w+]+;base64,([A-Za-z0-9+/=]{400000,})/); if (m) add(file, i + 1, `a ${Math.round(m[1].length * 0.75 / 1024)} KB picture is pasted into the code as text`, 'save it as an image file (compressed, sized for where it shows) and load it by name'); });
    }
    if (isCss) {
      // Animating layout properties makes the browser lay the page out again on every frame.
      const kf = src.matchAll(/@keyframes\s+([\w-]+)\s*\{([\s\S]*?\})\s*\}/g);
      for (const m of kf) {
        if (/(?:^|[;{\s])(?:top|left|right|bottom|width|height|margin(?:-\w+)?)\s*:/.test(m[2])) {
          const line = src.slice(0, m.index).split('\n').length;
          add(file, line, `@keyframes ${m[1]} animates top/left/width/height/margin`, 'animate transform (translate/scale) and opacity instead: they skip re-layout');
        }
      }
    }
    if (isPy) {
      // A pygame loop with no frame cap spins as fast as it can and keeps a CPU core busy.
      if (/\bimport\s+pygame\b/.test(src) && /\bwhile\s+(?:True|running|run|playing)\b/.test(src) && !/\.tick(?:_busy_loop)?\s*\(/.test(src)) {
        const i = lines.findIndex((l) => /\bwhile\s+(?:True|running|run|playing)\b/.test(l));
        add(file, i + 1, 'the pygame loop has no frame cap, so it uses a whole CPU core', 'create clock = pygame.time.Clock() once and call clock.tick(60) in the loop');
      }
      lines.forEach((l, i) => { if (/\.iterrows\s*\(\s*\)/.test(l)) add(file, i + 1, 'DataFrame.iterrows() goes row by row, slowly', 'work on whole columns at once (vectorised pandas or numpy)'); });
      lines.forEach((l, i) => { if (/\btime\.sleep\s*\(/.test(l) && frameFunctions([]).length === 0 && /\b(def\s+(?:on_|handle|callback)|@app\.route|async\s+def)\b/.test(lines.slice(Math.max(0, i - 8), i).join('\n'))) add(file, i + 1, 'time.sleep() inside a request or event handler blocks everything else meanwhile', 'use a timer, a background thread or asyncio.sleep in async code'); });
    }
  }
  return hits.slice(0, max);
}
