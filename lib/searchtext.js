// What a search result's HTML says as plain text, for every web search source.
const NAMED = { hellip: '…', mdash: '\u2014', ndash: '–', middot: '·', bull: '•', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', raquo: '»', laquo: '«', times: '×', deg: '°', euro: '€', copy: '©', reg: '®', trade: '™', eacute: 'é', egrave: 'è', agrave: 'à', uuml: 'ü', ouml: 'ö', auml: 'ä', szlig: 'ß', ccedil: 'ç', ntilde: 'ñ' };
const letter = (n) => { try { return String.fromCodePoint(n); } catch { return ''; } }; // (a number that is no letter)
export const decodeEnt = (s) => String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/&([a-z]{3,6});/g, (all, name) => NAMED[name] || all).replace(/&#(\d+);/g, (_, d) => letter(+d)).replace(/&#x([0-9a-f]+);/gi, (_, h) => letter(parseInt(h, 16))).replace(/&amp;/g, '&');
export const cleanHtml = (s) => decodeEnt(String(s || '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
