// Verify the grid rule with candidate metrics: line-height normal, box height parity = capital-row parity.
module.exports = async ({ load, exec, sleep, capture, analyze }) => {
  await load('http://127.0.0.1:7790/');
  const cap = { 9.5: 9, 10: 9, 10.5: 9, 11: 10, 11.5: 10, 12: 11, 12.5: 11, 13: 11, 13.5: 12, 14: 13, 14.5: 13, 15: 13, 16: 14, 17: 15 };
  const capBold = { ...cap, 10: 10, 10.5: 10 };
  await exec(`(() => {
    const st = document.createElement('style');
    st.textContent = '@font-face{font-family:"T UI";src:local("Segoe UI");font-weight:1 450;ascent-override:106.15%;descent-override:35.55%;line-gap-override:0%}'
      + '@font-face{font-family:"T UI";src:local("Segoe UI Semibold");font-weight:451 620;ascent-override:106.15%;descent-override:35.55%;line-gap-override:0%}'
      + '@font-face{font-family:"T UI";src:local("Segoe UI Bold");font-weight:621 1000;ascent-override:105.8%;descent-override:33.95%;line-gap-override:0%}';
    document.head.append(st);
    document.body.innerHTML = ''; document.body.style.cssText = 'margin:0;background:#1f1f1f;overflow:hidden';
    window.__mk = (t) => { document.body.innerHTML = ''; const d = document.createElement('div');
      d.style.cssText = 'position:absolute;left:20px;top:' + (40 + t.off * 0.8) + 'px;width:80px;height:' + (t.hd * 0.8) + 'px;display:flex;align-items:center;justify-content:center;background:rgb(0,90,140);color:#fff;font:' + t.w + ' ' + t.s + 'px/normal \"T UI\"';
      d.textContent = 'HHH'; document.body.append(d); return true; };
  })()`);
  await sleep(300);
  let bad = 0, total = 0;
  for (const s of Object.keys(cap).map(Number)) for (const w of [400, 600, 700]) {
    const c = (w >= 621 ? capBold : cap)[s];
    const line = [];
    for (const base of [30, 31]) {
      const hd = base % 2 === c % 2 ? base : base + 1; // parity = capital rows
      for (const off of [0, 0.3, 0.55, 0.8]) {
        await exec(`__mk(${JSON.stringify({ s, w, hd, off })})`); await sleep(110);
        const a = analyze(await capture({ x: 17, y: 36, width: 86, height: Math.ceil(hd * 0.8) + 10 }));
        total++; if (!a || a.t !== a.b) bad++;
        line.push(`${hd}@${off}:${a ? a.t + '/' + a.b : '?'}`);
      }
    }
    console.log(`${s}px w${w} cap${c}  ${line.join(' ')}`);
  }
  console.log(`unequal: ${bad} of ${total}`);
};
