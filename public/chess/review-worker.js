// Runs the game review (review.js) off the page, so the board and the replay stay smooth while every move is searched.
// In: { id, fen0, sans, book (how many first moves are book moves), from (the first move not reviewed yet), plies (the
// reviews of the moves before that one) }.
// Out: { id, i, ply } for each move as it is done, then { id, done: true, e0 } (the start position's evaluation).
import { gamePositions, reviewStep, startEval } from './review.js';

let current = 0;
self.onmessage = async (ev) => {
  const { id, fen0, sans, book = 0, from = 0, plies = [] } = ev.data || {};
  current = id;
  const { steps } = gamePositions(fen0, sans || []);
  const e0 = startEval(fen0);
  for (let i = from; i < steps.length; i++) {
    if (current !== id) return; // a newer review asked for: this one stops
    const ply = plies[i] = reviewStep(steps, i, plies, { book });
    self.postMessage({ id, i, ply });
    await new Promise((r) => setTimeout(r, 0)); // (lets a newer request in)
  }
  if (current === id) self.postMessage({ id, done: true, e0 });
};
