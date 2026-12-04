// Checks for the speed check (lib/perflint.js): the slow spots it reports in what an AI wrote, and the fine code it
// leaves alone (a wrong "fix" costs more than a slow spot). Run: node --test scripts/checks. Not packaged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { slowSpots } from '../../lib/perflint.js';

const SLOW = `const canvas = document.getElementById('c');
function update() {
  const ctx = canvas.getContext('2d');
  const score = document.getElementById('score');
  window.addEventListener('keydown', onKey);
  const img = new Image(); img.src = 'p.png';
  localStorage.setItem('best', best);
}
setInterval(update, 16);
for (const item of items) { list.innerHTML += '<li>' + item + '</li>'; }
const r = new XMLHttpRequest(); r.open('GET', 'data.json', false);
const end = Date.now() + 500; while (Date.now() < end) {}`;
const FINE = `const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
const score = document.getElementById('score');
window.addEventListener('keydown', onKey);
let last = performance.now();
function loop(now) { const dt = (now - last) / 1000; last = now; x += speed * dt; score.textContent = points; requestAnimationFrame(loop); }
requestAnimationFrame(loop);
setInterval(saveProgress, 5000);
const timer = setInterval(() => { seconds--; label.textContent = seconds; }, 1000);
list.innerHTML = items.map((i) => '<li>' + i + '</li>').join('');`;

test('slow spots in a page or game are found, with their lines', () => {
  const hits = slowSpots([{ path: 'game.js', text: SLOW }], { max: 20 });
  const what = hits.map((h) => h.what).join(' | ');
  for (const w of ['setInterval(…, 16)', 'looks up page elements on every frame', 'adds an event listener on every frame', 'creates a new Image on every frame', 'calls getContext on every frame', 'localStorage on every frame', 'innerHTML += inside a loop', 'synchronous XMLHttpRequest', 'busy-wait'])
    assert.ok(what.includes(w), `missing: ${w}`);
  assert.equal(hits.find((h) => h.what.includes('setInterval')).line, 9);
});

test('fine code is left alone: a frame loop done right, a 1-second timer, one innerHTML set', () => {
  assert.deepEqual(slowSpots([{ path: 'game.js', text: FINE }], { max: 20 }), []);
});

test('only code that runs in a page counts for the page rules; CSS keyframes and pygame loops too', () => {
  assert.deepEqual(slowSpots([{ path: 'tool.js', text: 'for (const f of files) { out.innerHTML += f; }\nsetInterval(update, 16);' }]), []);
  assert.match(slowSpots([{ path: 'style.css', text: '@keyframes slide { from { left: 0; } to { left: 200px; } }' }])[0].what, /animates top\/left/);
  assert.deepEqual(slowSpots([{ path: 'style.css', text: '@keyframes fade { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; } }' }]), []);
  assert.match(slowSpots([{ path: 'main.py', text: 'import pygame\nwhile True:\n    pygame.display.flip()\n' }])[0].what, /no frame cap/);
  assert.deepEqual(slowSpots([{ path: 'main.py', text: 'import pygame\nclock = pygame.time.Clock()\nwhile running:\n    clock.tick(60)\n' }]), []);
});

test('at most a few at a time', () => {
  assert.ok(slowSpots([{ path: 'game.js', text: SLOW }]).length <= 4);
});
