// Chess in a chat: a board on request, by tool, by command or by a plain question. Moved out of public/app.js.
import { t as T } from '/i18n.js';
import { intentText } from '/plugins/intents.js';
import { chessRefresh } from '/chessview.js';
import * as CG from '/chess/game.js';

export function createChessChat({
  api, appendMessageEl, chessAsk, chessCtx, chessLive, chessOfferedLast, hasCap, lastUserMsg, OLLAMA_KEEP, ollamaLoaded,
  preloading, refreshOllamaLoaded, showChessBoard, state, toast, touch, uid, userWords, weakFor,
}) {
  // Puts a model of this PC in memory first when it isn't there yet (15 to 60 seconds for a big one).
  async function chessReady(model, messages, { signal } = {}) {
    if (model?.provider === 'ollama') {
      await preloading.get(model.name); await refreshOllamaLoaded();
      const num_ctx = chessCtx(model, messages); if ((ollamaLoaded.get(model.name) || 0) >= num_ctx) return;
      await api('/api/llm/ollama', { method: 'POST', body: JSON.stringify({ path: '/api/chat', method: 'POST', payload: { model: model.name, messages: [], keep_alive: OLLAMA_KEEP, options: { num_ctx } } }), signal });
      ollamaLoaded.set(model.name, num_ctx);
    } else if (model?.local && model.loaded === false) { await chessAsk(model, [{ role: 'user', content: 'Answer with: ok' }], { signal }); model.loaded = true; }
  }

  const { chessPick } = CG;
  // A new board at the end of the chat, waiting for the user's time and colour (and Play).
  function postChessBoard(s, pick = {}, mercy = false) {
    const g = CG.newGame(pick);
    if (mercy) g.mercy = true;
    const m = { id: uid(), role: 'event', kind: 'chess', content: 'Chess game', chess: g, ts: Date.now() };
    s.messages.push(m);
    s.chessOffered = true; // (a board is here: no offer needed any more)
    if (state.current?.id === s.id) appendMessageEl(s, m);
    touch(s, true);
    return m;
  }

  // start_chess: the model puts a board in the chat, and its turn ends there. The game is played on the board, where the
  // model is asked for each of its moves; nothing it writes in the chat moves a piece.
  function startChessTool(s, tc) {
    if (s.mode === 'plan' || s.subagent) return { ok: false, output: 'Error: start_chess is not available here.' };
    const live = chessLive(s);
    if (live?.chess.phase === 'play') return { ok: false, output: 'A chess game is already going on in this chat (the board above), so no new board was started. It goes on until it ends by the rules or the user presses End match. Tell the user that in one short line.' };
    if (live) { showChessBoard(live); return { ok: true, stop: true, output: 'A chess board is already waiting in the chat: the user picks the time and their colour on it and presses Play.' }; }
    const lu = lastUserMsg(s); const w = lu ? userWords(lu) : ''; const en = intentText(w);
    postChessBoard(s, chessPick(`${w} ${en}`, tc.args || {}), CG.mercyWords(w, en) === 'mercy');
    return { ok: true, stop: true, output: 'The chess board is in the chat now. The user picks the time and their colour on it and presses Play; then you are asked for each of your moves there. Never write moves in the chat.' };
  }
  // "/chess" (optional: colour, minutes, 3+2, no timer). One game at a time: a game going on is shown.
  function chessSlash(s, arg) {
    const live = chessLive(s);
    if (live?.chess.phase === 'play') { toast(T('A game is already going on in this chat. Finish it or press End Match first.')); showChessBoard(live); return; }
    if (live) { const p = chessPick(arg, {}, true); Object.assign(live.chess.pick, p); chessRefresh(live.id); touch(s); showChessBoard(live); return; }
    postChessBoard(s, chessPick(arg, {}, true));
  }
  // Chess words in the user's message, before the model (what the harness does itself):
  //  - during a game, "go easy on me" / "play for real now" sets how hard the model plays (and the board says so);
  //  - a clear ask to play (or "yes" to the offer) for a model that can't start a board itself: the board, no model;
  //  - the first time the chat talks about chess, the model offers a game once (CG.CHESS_OFFER_RULE, afterHarnessTurn).
  const CHESS_YES = /^\s*(yes|yeah|yep|yup|sure|ok(ay)?|alright|let'?s (go|do it|play)|go|do it|please|ya|iya|yuk|ayo|boleh|oke|gas|mau|sí|si|claro|vamos|sim|bora|oui|carrément|ja|klar|gerne|да|давай|はい|うん|いいよ|네|응|좋아|好的|好|可以|行)(?=$|[\s,.!?！。、~])/i;
  function autoChess(s, model, run, text, said) {
    const live = chessLive(s);
    if (live) {
      const w = CG.mercyWords(text, said);
      if (w && !!live.chess.mercy !== (w === 'mercy')) { live.chess.mercy = w === 'mercy'; chessRefresh(live.id); touch(s); }
      return false; // the model answers: its prompt says what is on the board (CG.chatNote)
    }
    const asks = CG.playAsk(text, said) || (chessOfferedLast(s) && text.length < 40 && CHESS_YES.test(text));
    if (asks && (!hasCap(model, 'tools') || weakFor(s, model))) { postChessBoard(s, chessPick(`${text} ${said}`), CG.mercyWords(text, said) === 'mercy'); run.final = true; return true; }
    if (!asks && CG.chessTalk(text, said) && !s.chessOffered && !s.messages.some((m) => m.kind === 'chess' || m.chessOffer)) { s.chessOffered = true; run.chessOffer = true; }
    return false;
  }

  return { autoChess, chessReady, chessSlash, postChessBoard, startChessTool };
}
