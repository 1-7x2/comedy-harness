// Font grid experiment: for each UI font size and weight, render "HHH" in boxes of whole-screen-pixel height
// (both parities, several fractional positions) and count the pixel rows above/below the capitals.
module.exports = async ({ load, exec, sleep, capture, analyze }) => {
  await load('http://127.0.0.1:7790/');
  const sizes = [9.5, 10, 10.5, 11, 11.5, 12, 12.5, 13, 13.5, 14, 14.5, 15, 16, 17, 19];
  const weights = [400, 600, 700];
  const dp = 0.8;
  const tests = [];
  for (const s of sizes) for (const w of weights) for (const hd of [30, 31]) for (const off of [0, 0.3, 0.55]) tests.push({ s, w, hd, off });
  await exec(`(() => {
    document.body.innerHTML = '';
    document.body.style.cssText = 'margin:0;background:#1f1f1f;overflow:hidden';
    window.__mk = (t) => { document.body.innerHTML = ''; const d = document.createElement('div');
      d.style.cssText = 'position:absolute;left:20px;top:' + (40 + t.off * 0.8) + 'px;width:80px;height:' + (t.hd * 0.8) + 'px;display:flex;align-items:center;justify-content:center;background:rgb(0,90,140);color:#fff;font:' + t.w + ' ' + t.s + 'px/1 \"CH UI\"';
      d.textContent = 'HHH'; document.body.append(d);
      const r = document.createRange(); r.selectNodeContents(d.firstChild); const q = r.getClientRects()[0];
      return { top: d.getBoundingClientRect().top, textH: q.height }; };
  })()`);
  const rows = {};
  for (const t of tests) {
    const info = await exec(`__mk(${JSON.stringify(t)})`);
    await sleep(130);
    const a0 = analyze(await capture({ x: 17, y: 36, width: 86, height: Math.ceil(t.hd * 0.8) + 10 }));
    const a = a0 || { inkH: -1, t: "?", b: "?" }; const k = `${t.s}px w${t.w}`;
    rows[k] = rows[k] || { capRows: a.inkH, ad: +(info.textH * 1.25).toFixed(2), res: [] };
    rows[k].res.push(`${t.hd}${t.off ? '@' + t.off : ''}:${a.t}/${a.b}`);
  }
  for (const [k, v] of Object.entries(rows)) console.log(`${k.padEnd(12)} cap ${v.capRows}  A+D ${v.ad}  ${v.res.join('  ')}`);
};
