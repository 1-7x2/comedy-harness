// The camera rig (lib/media/page/film/rig.js): easing names and CSS cubic-beziers, smooth noise, the 2D view's
// keys, cover, shake, punch and follow, and the 3D camera's fov, orbit, zoom and restore. rig.js is a browser
// module, so its one browser import is swapped for an inline EASE stub before it is imported.
//   node --test scripts/checks/film-rig.test.mjs
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '../../lib/media/page/film/rig.js');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'film-rig-'));
after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

const IMPORT_LINE = "import { EASE } from '/page/encode.js';";
const STUB = 'const EASE = { in: (t) => t * t * t, out: (t) => 1 - Math.pow(1 - t, 3), inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2), outBack: (t) => t, outElastic: (t) => t, outBounce: (t) => t };';
const source = fs.readFileSync(SRC, 'utf8');
assert.ok(source.includes(IMPORT_LINE), 'rig.js still has its browser EASE import');
const tmp = path.join(tmpDir, 'rig.mjs');
fs.writeFileSync(tmp, source.replace(IMPORT_LINE, STUB));
const { easeFn, EASE_NAMES, noise1, makeRig2d, makeRig3d } = await import(pathToFileURL(tmp).href);

describe('easeFn', () => {
  test('a name, a CSS cubic-bezier or a function', () => {
    assert.equal(easeFn('linear')(0.3), 0.3);

    const f = (t) => t * t;
    assert.equal(easeFn(f), f);

    assert.equal(typeof easeFn('not-an-ease'), 'function');
    assert.doesNotThrow(() => easeFn('not-an-ease')(0.4));
    assert.equal(easeFn('not-an-ease')(0.5), 0.5); // the inOut fallback
  });

  test('every named ease starts at 0 and ends at 1', () => {
    assert.ok(EASE_NAMES.length > 20, `${EASE_NAMES.length} names`);
    for (const name of EASE_NAMES) {
      const f = easeFn(name);
      assert.ok(Math.abs(f(0)) < 1e-6, `${name}(0) = ${f(0)}`);
      assert.ok(Math.abs(f(1) - 1) < 1e-6, `${name}(1) = ${f(1)}`);
    }
    for (const name of ['hold', 'step']) {
      assert.equal(easeFn(name)(0.999), 0);
      assert.equal(easeFn(name)(1), 1);
    }
  });

  test('a CSS cubic-bezier is monotonic over 0..1', () => {
    const f = easeFn([0.25, 0.1, 0.25, 1]);
    assert.equal(f(0), 0);
    assert.equal(f(1), 1);
    let prev = -Infinity;
    for (let i = 0; i <= 1000; i++) {
      const y = f(i / 1000);
      assert.ok(y >= prev - 1e-9, `not monotonic at ${i / 1000}: ${y} < ${prev}`);
      prev = y;
    }
  });
});

describe('noise1', () => {
  test('deterministic and inside -1..1', () => {
    for (let seed = 1; seed <= 5; seed++) {
      for (let x = -20; x <= 20; x += 0.37) {
        const a = noise1(seed, x);
        assert.equal(a, noise1(seed, x), `noise1(${seed}, ${x}) is not deterministic`);
        assert.ok(a >= -1 && a <= 1, `noise1(${seed}, ${x}) = ${a}`);
      }
    }
  });

  test('continuous', () => {
    for (let x = -10; x <= 10; x += 0.1) {
      const d = Math.abs(noise1(3, x + 1e-4) - noise1(3, x));
      assert.ok(d < 1e-3, `noise1 jumps ${d} at ${x}`);
    }
  });
});

const W = 1280;
const H = 720;
const make2d = () => makeRig2d({ width: W, height: H });

describe('makeRig2d', () => {
  test('nothing set: identity view', () => {
    const rig = make2d();
    assert.equal(rig.kind, '2d');
    assert.equal(rig.identity(), true);
    assert.deepEqual(rig.state(1), [640, 360, 1, 0]);
  });

  test('move keys: between, exact at the key, holding the last', () => {
    const rig = make2d();
    rig.move([{ at: 0, x: 640, zoom: 1 }, { at: 2, x: 900, zoom: 2 }]);
    const mid = rig.state(1);
    assert.ok(mid[0] > 640 && mid[0] < 900, `x ${mid[0]} at 1 is not between`);
    assert.ok(mid[2] > 1 && mid[2] < 2, `zoom ${mid[2]} at 1 is not between`);
    const end = rig.state(2);
    assert.equal(end[0], 900);
    assert.equal(end[2], 2);
    assert.deepEqual(rig.state(5), end);
    assert.equal(rig.identity(), false);
  });

  test('the same move list again is added once', () => {
    const list = [{ at: 0, x: 640, zoom: 1 }, { at: 2, x: 900, zoom: 2 }];
    const rig = make2d().move(list);
    const once = rig.state(1);
    rig.move(list).move([...list]);
    assert.deepEqual(rig.state(1), once);
  });

  test('rotate is degrees; cover keeps the turned frame inside the canvas', () => {
    const rig = make2d();
    rig.cover = false;
    rig.move([{ at: 0, rotate: 90 }]);
    assert.ok(Math.abs(rig.state(0)[3] - Math.PI / 2) < 1e-12, `rotate ${rig.state(0)[3]}`);

    const covered = make2d();
    covered.move([{ at: 0, rotate: 10 }]);
    const zoom = covered.state(1)[2];
    const need = (640 * Math.cos((10 * Math.PI) / 180) + 360 * Math.sin((10 * Math.PI) / 180)) / 640;
    assert.ok(zoom >= need - 1e-9, `zoom ${zoom} < ${need}`);
  });

  test('shake jolts only during its window, and the same call is added once', () => {
    const rig = make2d();
    rig.shake({ at: 1, strength: 0.8, duration: 0.5 });
    assert.deepEqual(rig.state(0.9), [640, 360, 1, 0]);
    assert.deepEqual(rig.state(1.6), [640, 360, 1, 0]);
    const jolt = rig.state(1.2);
    assert.ok(jolt[0] !== 640 || jolt[1] !== 360, `no jolt at 1.2: ${jolt}`);

    const once = make2d().shake({ at: 1, strength: 0.8, duration: 0.5 }).state(1.2);
    const twice = make2d();
    const o = { at: 1, strength: 0.8, duration: 0.5 };
    twice.shake(o).shake(o);
    assert.deepEqual(twice.state(1.2), once);
  });

  test('punch zooms in just after the beat and springs back', () => {
    const rig = make2d().punch({ at: 1 });
    const zoom = rig.state(1.1)[2];
    assert.ok(zoom > 1, `zoom ${zoom} at 1.1 is not above 1`);
    assert.equal(rig.state(1.36)[2], 1);
    assert.deepEqual(rig.state(2), [640, 360, 1, 0]);
  });

  test('follow trails the target without overshooting', () => {
    const rig = make2d();
    rig.follow((t) => (t < 1 ? [100, 100] : [1100, 600]), { lag: 0.3 });
    const early = rig.state(1.01);
    assert.ok(Math.abs(early[0] - 100) < 1, `x ${early[0]} at 1.01 is not near 100`);
    const mid = rig.state(1.5);
    const late = rig.state(2);
    assert.ok(late[0] > mid[0], `${late[0]} at 2 is not past ${mid[0]} at 1.5`);
    assert.ok(late[0] > 1000, `x ${late[0]} at 2 has not moved toward 1100`);
    for (let t = 1; t <= 3; t += 0.02) {
      const s = rig.state(t);
      assert.ok(s[0] <= 1100 + 1e-6, `x ${s[0]} overshoots at ${t}`);
      assert.ok(s[1] <= 600 + 1e-6, `y ${s[1]} overshoots at ${t}`);
    }
    assert.equal(rig.identity(), false);
  });

  test('state() is pure: the same time gives the same view', () => {
    const rig = make2d();
    rig.move([{ at: 0, x: 640, zoom: 1 }, { at: 2, x: 900, zoom: 2 }]);
    rig.shake({ at: 1.2, strength: 0.5 });
    rig.punch({ at: 0.5 });
    rig.follow((t) => [400 + t * 10, 300 + t * 5], { lag: 0.3 });
    const a = rig.state(1.5);
    rig.state(0.2);
    rig.state(3.4);
    rig.state(1.5);
    assert.deepEqual(rig.state(1.5), a);
  });
});

describe('hits', () => {
  test('shakes and punches are listed with their kind', () => {
    const rig = make2d().shake({ at: 1 }).punch({ at: 2 });
    const hits = rig.hits();
    assert.equal(hits.length, 2);
    assert.deepEqual(hits[0], { at: 1, kind: 'shake' });
    assert.equal(hits[1].kind, 'punch');
    assert.ok(Math.abs(hits[1].at - (2 + 0.35 * 0.18)) < 1e-9, `punch hit at ${hits[1].at}`);
  });
});

// A tiny THREE: just what makeRig3d touches.
class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  clone() { return new Vector3(this.x, this.y, this.z); }
  sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
  distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
}
class Quaternion {
  constructor() { this.x = 0; this.y = 0; this.z = 0; this.w = 1; }
  copy(q) { this.x = q.x; this.y = q.y; this.z = q.z; this.w = q.w; return this; }
}
const THREE = { Vector3, Quaternion };
const make3d = () => makeRig3d({ THREE });

function fakeCamera() {
  const calls = [];
  return {
    position: new Vector3(1, 2, 3),
    quaternion: new Quaternion(),
    up: new Vector3(0, 1, 0),
    fov: 60,
    zoom: 1,
    isPerspectiveCamera: true,
    calls,
    lookAt(...args) { calls.push(['lookAt', ...args]); },
    rotateX(a) { calls.push(['rotateX', a]); },
    rotateY(a) { calls.push(['rotateY', a]); },
    rotateZ(a) { calls.push(['rotateZ', a]); },
    translateX(a) { calls.push(['translateX', a]); },
    translateY(a) { calls.push(['translateY', a]); },
    updateProjectionMatrix() { calls.push(['updateProjectionMatrix']); },
    updateMatrixWorld(force) { calls.push(['updateMatrixWorld', force]); },
  };
}

describe('makeRig3d', () => {
  test('nothing set is identity', () => {
    const rig = make3d();
    assert.equal(rig.kind, '3d');
    assert.equal(rig.identity(), true);
  });

  test('a fov key sets the fov; zoom and punch narrow it', () => {
    const fovRig = make3d().move([{ at: 0, fov: 50 }]);
    const cam = fakeCamera();
    fovRig.apply(cam, 1);
    assert.equal(cam.fov, 50);

    const zoomRig = make3d().move([{ at: 0, zoom: 2 }]);
    const zoomed = fakeCamera();
    zoomRig.apply(zoomed, 0);
    assert.ok(zoomed.fov < 60, `fov ${zoomed.fov} with zoom 2 is not narrower`);
    const expected = (2 * Math.atan(Math.tan((60 * Math.PI) / 360) / 2) * 180) / Math.PI;
    assert.ok(Math.abs(zoomed.fov - expected) < 1e-9, `fov ${zoomed.fov} != ${expected}`);

    const punchRig = make3d().punch({ at: 1 });
    const punched = fakeCamera();
    punchRig.apply(punched, 1.1);
    assert.ok(punched.fov < 60, `fov ${punched.fov} after a punch is not narrower`);
  });

  test('restore() puts the position and fov back', () => {
    const rig = make3d().move([{ at: 0, position: [10, 20, 30], fov: 30 }]);
    const cam = fakeCamera();
    rig.apply(cam, 0);
    assert.deepEqual([cam.position.x, cam.position.y, cam.position.z], [10, 20, 30]);
    assert.equal(cam.fov, 30);
    rig.restore();
    assert.deepEqual([cam.position.x, cam.position.y, cam.position.z], [1, 2, 3]);
    assert.equal(cam.fov, 60);
    assert.equal(cam.zoom, 1);
  });

  test('angle/distance/height place the camera around the target', () => {
    const rig = make3d().move([{ at: 0, target: [1, 2, 3], angle: 90, distance: 10, height: 5 }]);
    const cam = fakeCamera();
    rig.apply(cam, 0);
    assert.ok(Math.abs(cam.position.x - 11) < 1e-9, `x ${cam.position.x}`);
    assert.ok(Math.abs(cam.position.y - 7) < 1e-9, `y ${cam.position.y}`);
    assert.ok(Math.abs(cam.position.z - 3) < 1e-9, `z ${cam.position.z}`);
    assert.deepEqual(cam.calls.find((c) => c[0] === 'lookAt'), ['lookAt', 1, 2, 3]);
  });
});
