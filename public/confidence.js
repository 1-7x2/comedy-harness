// How sure an answer was: the score and its badge, moved out of public/app.js.
import { t as T, tr } from '/i18n.js';

export function createConfidence({
  esc, state,
}) {
  // An estimate of how sure the model is, not a guarantee of correctness.
  const HEDGES = /\b(i think|i believe|probably|possibly|might|maybe|perhaps|not sure|unsure|i'm not certain|i am not certain|as far as i know|may be|could be|it seems|i guess|approximately|roughly)\b/gi;
  const NO_KNOWLEDGE = /\b(i don'?t know|i do not know|i don'?t have (?:any |access|information|real-?time)|i cannot (?:access|browse|verify)|i can'?t (?:access|browse|verify)|no information|unable to (?:find|verify|access)|knowledge cutoff|as of my last update)\b/i;
  const confLabel = (p) => (p >= 85 ? 'High' : p >= 65 ? 'Medium' : p >= 40 ? 'Low' : 'Very Low');
  function scoreAnswer(s, text, lps) {
    if (!Array.isArray(lps) || !lps.length) return null;
    text = String(text || '');
    const factors = [];
    const mean = lps.reduce((a, b) => a + b, 0) / lps.length;
    const geo = Math.exp(mean);
    const uncertain = lps.filter((v) => v < Math.log(0.5)).length / lps.length;
    let base = 100 * geo - 25 * uncertain;
    factors.push(T('Model token certainty {0}%', Math.round(geo * 100)));
    if (uncertain > 0.15) factors.push(T('{0}% of words were low-certainty', Math.round(uncertain * 100)));
    const hedges = (text.match(HEDGES) || []).length;
    if (hedges) { base -= Math.min(15, 4 * hedges); factors.push(T('Uses hedging language ({0}x)', hedges)); }
    if (NO_KNOWLEDGE.test(text)) { base -= 15; factors.push(T('The AI says it lacks information')); }
    // Grounding: do the named things in the answer appear in this turn's web search results?
    const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
    const searches = s.messages.slice(lastUser + 1).filter((m) => m.role === 'tool' && (m.toolName === 'web_search' || m.toolName === 'web_fetch'));
    const corpus = searches.filter((m) => m.ok !== false && !/^No results/.test(m.content || '')).map((m) => m.content).join(' ').toLowerCase();
    if (corpus) {
      const nouns = [...new Set((text.match(/\b[A-Z][a-zA-Z0-9]{3,}\b/g) || []).map((n) => n.toLowerCase()))];
      if (nouns.length) {
        const supported = nouns.filter((n) => corpus.includes(n)).length / nouns.length;
        if (supported >= 0.5) { base += 8; factors.push(T('{0}% of named things appear in web sources', Math.round(supported * 100))); }
        else if (supported < 0.2) { base -= 8; factors.push(T('Few claims match the web sources')); }
      } else { base += 3; factors.push(T('Web sources attached')); }
    } else if (searches.length) { base -= 12; factors.push(T('Web search was needed but returned nothing')); }
    else if ((text.match(/\b\d{2,}(?:[.,]\d+)?\b/g) || []).length >= 4) { base -= 6; factors.push(T('Specific numbers or dates without a source')); }
    const percent = Math.max(5, Math.min(97, Math.round(base)));
    return { percent, label: confLabel(percent), factors: factors.slice(0, 5) };
  }
  function confBadge(m) {
    const c = m.confidence;
    if (!c || state.settings.showConfidence === false) return '';
    const tone = c.percent >= 85 ? 'ok' : c.percent >= 65 ? 'mid' : 'low';
    // (tr: an answer from before keeps its reasons as they were written, in English or in the language of then)
    return `<span class="conf ${tone}" title="${esc(`${(c.factors || []).map((x) => tr(x)).join('\n')}\n\n${T('This estimates how sure the model is, not whether it is right. The AI may make mistakes.')}`)}">Confidence ${c.percent}% · ${confLabel(c.percent)}</span>`;
  }

  return { confBadge, scoreAnswer };
}
