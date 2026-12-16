// Chess moves everyone can read: a small piece in place of the English letter (Nf3 → ♞f3, e8=Q → e8=♛). Only on screen: a
// copied or saved game (PGN) keeps the letters, because other chess programs need them, and so does what the model reads.
const PIECE = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞' };
// A pawn has no letter, so its move gets its piece in front: e4 → ♟e4, bxa6 → ♟bxa6. (\uFE0E: drawn as text, not as an emoji.)
export const withPawn = (move) => String(move ?? '').replace(/^(?=[a-h][1-8x])/, '♟\uFE0E');
export const figures = (san) => String(san ?? '').replace(/^[KQRBN](?=[a-h1-8x])/, (c) => PIECE[c]).replace(/=([QRBN])/, (_, c) => `=${PIECE[c]}`);
