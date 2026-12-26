// The guide on the web: text in the exact middle of its box as in the app, a Mac's keys on a Mac, the language you picked for
// the next time (index.html at the top of the repository reads it), and the section you are in, in the list of contents.
import { screenPixels, centerInk } from '../../public/center.js';
import { MAC, keyCaps } from '../../public/keys.js';

screenPixels();
if (MAC) for (const k of document.querySelectorAll('[data-keys]')) k.innerHTML = keyCaps(k.dataset.keys, true).map((x) => `<kbd>${x}</kbd>`).join(' ');
centerInk('.btn, .langs summary, .brand-tag, kbd');

for (const a of document.querySelectorAll('.langs a')) a.addEventListener('click', () => { try { localStorage.setItem('guide-language', a.hreflang); } catch { /* no storage: the browser's language decides */ } a.href = a.href.split('#')[0] + location.hash; });
const langs = document.querySelector('.langs'); addEventListener('click', (e) => { if (!langs.contains(e.target)) langs.open = false; }); addEventListener('keydown', (e) => { if (e.key === 'Escape') langs.open = false; });

// A picture made smaller to fit ends between two screen pixels, and every box below it would start there too.
function wholePixels() { const d = devicePixelRatio || 1; for (const i of document.querySelectorAll('figure img')) { i.style.height = ''; i.style.height = `${Math.round(i.getBoundingClientRect().height * d) / d}px`; } }
wholePixels(); addEventListener('resize', wholePixels);

const links = new Map([...document.querySelectorAll('.toc a')].map((a) => [a.hash.slice(1), a])); const sections = [...document.querySelectorAll('main section[id]')].filter((s) => links.has(s.id));
let frame = 0;
function mark() { frame = 0; const now = sections.filter((s) => s.getBoundingClientRect().top < innerHeight * 0.35).at(-1) || sections[0]; for (const [id, a] of links) a.classList.toggle('on', id === now.id); }
addEventListener('scroll', () => { frame ||= requestAnimationFrame(mark); }, { passive: true }); mark();
