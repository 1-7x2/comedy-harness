// The half of the project's Markdown files (lib/projectdocs.js) that the page and the terminal share: how much of them a
// model gets, and which messages are only talk. Pure: no browser or Node APIs.
import { smallTalk } from './datenote.js';

// Characters to spend on them for a model with this many tokens of context: a small part of it, never the whole window.
export const docsBudget = (ctx, { helper = false } = {}) => Math.round(Math.min(24000, Math.max(2400, (Number(ctx) || 32000) * 0.3)) * (helper ? 0.5 : 1));

// A greeting or a thank-you: nothing about the project, so nothing is read for it. "Continue" is work: the hand-off says
// with what.
const CARRY_ON = /continu|lanjut|go (?:on|ahead)|\bsigue\b|продолж|\bweiter\b|[继繼][续續]|続け|계속/iu;
export const isTalk = (text) => smallTalk(text) && !CARRY_ON.test(String(text || ''));
