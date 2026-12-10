// Checks for web_search in the built-in browser (lib/browsersearch.js) and the browser actions added with it
// (lib/browserops.js zoom, drag and page-size presets), with a stand-in for the browser engine.
import test from 'node:test';
import assert from 'node:assert/strict';
import { browserSearch, resultsJs, imagesJs, formatWebResults, formatImageResults, SEARCH_ENGINES, IMAGE_ENGINES } from '../../lib/browsersearch.js';
import { zoom, drag, resizeArgs, VIEWPORT_PRESETS } from '../../lib/browserops.js';

// A stand-in engine: each search page answers with what `pages` says for that engine's host.
function fakeOp(pages, log = []) {
  let at = '';
  return async (name, args = {}) => {
    log.push([name, args.url || args.selector || args.ms || '']);
    if (name === 'navigate') { at = new URL(args.url).hostname; return { ok: true, tab: 't1' }; }
    if (name === 'evaluate') { const p = Object.entries(pages).find(([h]) => at.endsWith(h)); if (p?.[1] instanceof Error) throw p[1]; return { ok: true, value: p ? p[1] : { results: [] } }; }
    if (name === 'screenshot') return { ok: true, screenshot: 'data:image/jpeg;base64,AAAA' };
    return { ok: true };
  };
}

test('the page scripts are valid JavaScript for every engine', () => {
  for (const e of SEARCH_ENGINES) assert.doesNotThrow(() => new Function(`return ${resultsJs(e, 5)}`), e.name);
  for (const e of IMAGE_ENGINES) assert.doesNotThrow(() => new Function(`return ${imagesJs(e, 5)}`), e.name);
});

test('web results: a robot check is skipped, made-up results are dropped, the next engine answers', async () => {
  const log = [];
  const op = fakeOp({
    'bing.com': { results: [{ title: 'Use Snipping Tool', url: 'https://support.microsoft.com/x', snippet: 'screenshots' }] },
    'duckduckgo.com': { blocked: true },
    'brave.com': { results: [{ title: 'Eiffel Tower height', url: 'https://en.wikipedia.org/wiki/Eiffel_Tower', snippet: 'The tower is 330 m tall' }] },
  }, log);
  const keep = (list) => list.filter((r) => /eiffel/i.test(`${r.title} ${r.snippet}`));
  const r = await browserSearch(op, 'eiffel tower height', { keep });
  assert.equal(r.engine, 'Brave Search');
  assert.equal(r.results.length, 1);
  assert.deepEqual(r.tried.map((t) => [t.name, t.why]), [['Bing', 'results not about the search'], ['DuckDuckGo', 'a robot check']]);
  assert.ok(!log.some(([n]) => n === 'screenshot'), 'web results take no picture');
  const text = formatWebResults('eiffel tower height', r);
  assert.match(text, /\[1\] Eiffel Tower height\nhttps:\/\/en\.wikipedia\.org/);
  assert.match(text, /with Brave Search in the built-in browser/);
});

test('web results: every engine failing is reported, an engine error does not stop the others', async () => {
  const op = fakeOp({ 'bing.com': new Error('net::ERR_NAME_NOT_RESOLVED'), 'duckduckgo.com': { blocked: true }, 'brave.com': { results: [] } });
  const r = await browserSearch(op, 'anything');
  assert.equal(r.engine, '');
  assert.equal(r.results.length, 0);
  assert.deepEqual(r.tried.map((t) => t.why), ['net::ERR_NAME_NOT_RESOLVED', 'a robot check', 'no results']);
});

test('pictures: the results page is photographed for a model that can see', async () => {
  const op = fakeOp({ 'bing.com': { images: [{ title: 'Dark settings page', image: 'https://cdn.example/a.png', page: 'https://dribbble.com/x', size: '1600×1200' }] } });
  const r = await browserSearch(op, 'dark settings page', { images: true, settleMs: 0 });
  assert.equal(r.engine, 'Bing Images');
  assert.equal(r.screenshot, 'data:image/jpeg;base64,AAAA');
  const text = formatImageResults('dark settings page', r);
  assert.match(text, /\[1\] Dark settings page · 1600×1200\nimage: https:\/\/cdn\.example\/a\.png\npage: https:\/\/dribbble\.com\/x/);
  assert.match(text, /a picture of the results comes with this result/);
  await assert.rejects(browserSearch(op, '  '), /query is required/);
});

// A stand-in for CDP: records the calls; the page is 1280×800, scrolled 500 down.
function fakeCdp(calls = []) {
  return {
    async send(method, params) {
      calls.push([method, params]);
      if (method === 'Page.getLayoutMetrics') return { cssVisualViewport: { clientWidth: 1280, clientHeight: 800, pageX: 0, pageY: 500 }, cssContentSize: { width: 1280, height: 4000 } };
      if (method === 'Page.captureScreenshot') return { data: 'QUJD' };
      if (method === 'DOM.getContentQuads') return { quads: [[100, 100, 140, 100, 140, 120, 100, 120]] };
      return {};
    },
    on: () => () => {},
  };
}

test('zoom: the region is clipped to the page, moved by the scroll, and photographed larger', async () => {
  const calls = [];
  const z = await zoom(fakeCdp(calls), { region: [1200, 50, 1400, 150] });
  const clip = calls.find(([m]) => m === 'Page.captureScreenshot')[1].clip;
  assert.deepEqual([clip.x, clip.y, clip.width, clip.height], [1200, 550, 80, 100]);
  assert.equal(clip.scale, 4); // a small region: up to 4x, at most 1600 pixels wide
  assert.deepEqual(z.region, [1200, 50, 1280, 150]);
  assert.match(z.shot, /^data:image\/jpeg;base64,/);
  assert.equal((await zoom(fakeCdp(), { region: '0, 0, 1280, 400' })).scale, 1.25);
  await assert.rejects(zoom(fakeCdp(), { region: [1, 2, 3] }), /zoom needs region/);
  await assert.rejects(zoom(fakeCdp(), { region: [2000, 2000, 2100, 2100] }), /outside the page or too small/);
});

test('drag: press, move in steps, release; from a ref or x/y to to_ref or to_x/to_y', async () => {
  const calls = [];
  const d = await drag(fakeCdp(calls), { x: 10, y: 20, to_x: 210, to_y: 20 }, new Map());
  const mouse = calls.filter(([m]) => m === 'Input.dispatchMouseEvent').map(([, p]) => p.type);
  assert.equal(mouse[1], 'mousePressed');
  assert.equal(mouse.at(-1), 'mouseReleased');
  assert.ok(mouse.filter((t) => t === 'mouseMoved').length >= 5);
  assert.deepEqual(d, { from: { x: 10, y: 20 }, to: { x: 210, y: 20 } });
  const viaRef = await drag(fakeCdp(), { ref: 'e1', to_x: 300, to_y: 300 }, new Map([['e1', 7]]));
  assert.deepEqual(viaRef.from, { x: 120, y: 110 });
  await assert.rejects(drag(fakeCdp(), { x: 1, y: 1 }, new Map()), /where to end/);
  await assert.rejects(drag(fakeCdp(), { to_x: 1, to_y: 1 }, new Map()), /where to start/);
});

test('resize presets: mobile, tablet and desktop', () => {
  assert.deepEqual(resizeArgs({ preset: 'mobile' }), { preset: 'mobile', ...VIEWPORT_PRESETS.mobile });
  assert.equal(resizeArgs({ preset: 'Tablet' }).width, 768);
  assert.equal(resizeArgs({ preset: 'desktop' }).reset, true);
  assert.deepEqual(resizeArgs({ width: 500, height: 600 }), { width: 500, height: 600 });
});
