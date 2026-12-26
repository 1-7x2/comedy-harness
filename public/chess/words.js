// When a message is about chess, and what a model is told then where it has no board of its own to open. A file of its own,
// so the terminal can ask without reading the rules and the openings (public/chess/game.js).
export const CHESS_WORDS = /\b(chess|chessboard|checkmate|stalemate|en passant|castling|gambit|sicilian|ruy lopez|caro[- ]kann|french defen[cs]e|king'?s indian|queen'?s gambit|grandmaster|magnus carlsen|hikaru|stockfish|lichess|chess\.com|catur|skakmat|ajedrez|xadrez|échecs|echecs|schach|scacchi)\b|шахмат|チェス|체스|国际象棋|國際象棋|象棋/i;
export const CHESS_TEXT_RULE = 'Never play chess in plain text (no game of moves or boards written out). If the user wants to play, tell them to type /chess for a real board, where you play them and the rules are kept.';
