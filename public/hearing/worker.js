// The page's hearing worker (public/plugins/hearing.js): measures a decoded sound and draws its picture off the main
// thread. A message: { id, jobs: [{ channels, sampleRate, start, end, lo, hi, picture: { width, height } | null,
// title }], names (to stack several pictures, for a comparison) }. The answer: { id, results: [{ h }], picture:
// { width, height, data } | null } or { id, error }.
import { measurePart } from './measure.js';
import { drawSoundPicture, stackPictures, freqRange } from './picture.js';

self.onmessage = (e) => {
  const { id, jobs = [], names = [] } = e.data || {};
  try {
    const results = []; const pics = [];
    for (const j of jobs) {
      const { part, m } = measurePart({ channels: j.channels, sampleRate: j.sampleRate }, j);
      if (j.decoded) m.h.decoded = true;
      results.push({ h: m.h });
      if (j.picture) {
        const band = j.lo || j.hi ? freqRange(j.sampleRate, [j.lo ? j.lo / 1.5 : 0, j.hi ? j.hi * 1.5 : 0]) : null;
        pics.push(drawSoundPicture(part, m, { ...j.picture, offset: m.h.offset || 0, band, title: j.title }));
      }
    }
    const picture = pics.length > 1 ? stackPictures(pics, names) : pics[0] || null;
    self.postMessage({ id, results, picture }, picture ? [picture.data.buffer] : []);
  } catch (err) {
    self.postMessage({ id, error: String(err?.message || err) });
  }
};
