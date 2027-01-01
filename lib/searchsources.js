// The search engines the web search on this PC asks (lib/localsearch.js), without a key: for each one, the address of a
// page of results and how to read it. All of them are asked the way a browser without scripts asks. One that wants a robot
// check, or refuses, is left alone for a while: such a check is never worked around.
//
//   id, name   its name for people (the answer says who found something)
//   weight     how much its order counts (1: a big index with good order; less: a small one, or one that guesses)
//   pages      how many pages of results may be asked for
//   ask(q, page, { lang, before }) -> { url, method, headers, body } or null (no such page). before: the page before it
//   read(text) -> [{ title, url, snippet }], best first
//   robot      what its robot check looks like
//   when(q, lang) -> false: not for this question
//   easy       it wants a robot check, or sends lists about something else, when it is asked often: how long (ms) it is left in peace
//              after a search. Several searches of one answer share the engines that way (the others are asked every time).
import { cleanHtml, decodeEnt } from './searchtext.js';

const enc = encodeURIComponent;
const REGION = { en: ['en', 'US'], es: ['es', 'ES'], pt: ['pt', 'BR'], fr: ['fr', 'FR'], de: ['de', 'DE'], ru: ['ru', 'RU'], ja: ['ja', 'JP'], ko: ['ko', 'KR'], id: ['id', 'ID'], zh: ['zh-hans', 'CN'] };
const regionOf = (lang) => REGION[String(lang || 'en').slice(0, 2)] || REGION.en;
export const wikiLang = (lang) => (REGION[String(lang || 'en').slice(0, 2)] ? String(lang).slice(0, 2) : 'en');
const parts = (text, mark) => text.split(mark).slice(1);
const first = (text, re) => re.exec(text)?.[1] || '';
const xml = (s) => cleanHtml(decodeEnt(String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'))); // (its text is HTML inside XML: twice packed)
const rss = (text) => parts(text, /<item\b[^>]*>/i).map((x) => ({ title: xml(first(x, /<title>([\s\S]*?)<\/title>/i)), url: xml(first(x, /<link>([\s\S]*?)<\/link>/i)), snippet: xml(first(x, /<description>([\s\S]*?)<\/description>/i)) }));
// Questions about what is new, in the app's ten languages.
const NEWS = /\b(news|latest|breaking|headlines?|today|berita|terbaru|hari ini|noticias?|[úu]ltimas|hoy|not[íi]cias?|hoje|actualit[ée]s?|aujourd.?hui|nachrichten|neueste|heute)\b|новост|сегодня|последн|ニュース|最新|今日|뉴스|최신|오늘|新闻|今天/i;

export const SOURCES = [
  {
    id: 'duckduckgo', name: 'DuckDuckGo', weight: 1, pages: 4, easy: 40_000, robot: /anomaly-modal|challenge-form/i,
    ask(q, page, { before = '' } = {}) {
      if (!page) return { url: `https://html.duckduckgo.com/html/?q=${enc(q)}` };
      // Its Next button: a form with what it needs to go on.
      const form = parts(before, 'class="nav-link"').at(-1) || ''; if (!/value="Next"/.test(form)) return null;
      const fields = new URLSearchParams([...form.slice(form.indexOf('value="Next"')).split('</form>')[0].matchAll(/<input\b[^>]*>/g)].map((m) => [decodeEnt(first(m[0], /name="([^"]*)"/)), decodeEnt(first(m[0], /value="([^"]*)"/))]).filter(([k]) => k));
      return { url: 'https://html.duckduckgo.com/html/', method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: String(fields) };
    },
    read(text) {
      // A title link followed by its snippet: paired by position, so the markup around them doesn't matter.
      const titles = [...text.matchAll(/<a\b[^>]*class="[^"]*\bresult__a\b[^"]*"[^>]*>([\s\S]*?)<\/a>/g)];
      return titles.map((h, i) => {
        let url = decodeEnt(first(h[0], /href="([^"]+)"/)); const real = first(url, /[?&]uddg=([^&]+)/); if (real) { try { url = decodeURIComponent(real); } catch { url = ''; } }
        if (url.startsWith('//')) url = `https:${url}`;
        const after = text.slice(h.index + h[0].length, titles[i + 1]?.index ?? text.length);
        return { title: cleanHtml(h[1]), url: /duckduckgo\.com\/y\.js|[?&]ad_domain=/.test(url) ? '' : url, snippet: cleanHtml(first(after, /class="[^"]*\bresult__snippet\b[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|td)>/)) };
      });
    },
  },
  {
    // Its feed: 5 KB instead of 115, and the same results. It hands programs lists about something else entirely now and
    // then, so its lists have to pass the check in lib/localsearch.js like everybody's.
    id: 'bing', name: 'Bing', weight: 1, pages: 5, easy: 8_000,
    ask(q, page, { lang } = {}) { const [l, c] = regionOf(lang); return { url: `https://www.bing.com/search?q=${enc(q)}&format=rss&setlang=${l}&cc=${c}&adlt=strict${page ? `&first=${page * 10 + 1}` : ''}` }; },
    read: rss,
  },
  {
    id: 'yahoo-japan', name: 'Yahoo Japan', weight: 1, pages: 4, robot: /アクセスが集中|不正なアクセス/,
    ask: (q, page) => ({ url: `https://search.yahoo.co.jp/search?p=${enc(q)}&ei=UTF-8${page ? `&b=${page * 10 + 1}` : ''}` }),
    read(text) {
      let d; try { d = JSON.parse(first(text, /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)); } catch { return []; }
      const list = d?.props?.pageProps?.initialProps?.pageData?.algos;
      return (Array.isArray(list) ? list : []).map((x) => ({ title: cleanHtml(x?.title), url: String(x?.url || ''), snippet: cleanHtml(x?.description) }));
    },
  },
  {
    id: 'seznam', name: 'Seznam', weight: 0.9, pages: 4,
    ask: (q, page) => ({ url: `https://search.seznam.cz/?q=${enc(q)}&count=10${page ? `&from=${page * 10}` : ''}` }),
    read(text) {
      return parts(text, /<h3\b[^>]*>(?=<a\b[^>]*data-e-a="heading")/).map((x) => {
        const [head, ...rest] = x.split('</h3>'); const after = rest.join('</h3>').split('<h3')[0];
        // The description is the first text after the line with the address.
        const said = [...after.matchAll(/<span\b[^>]*>((?:[^<]|<\/?b\b[^>]*>)+)<\/span>/g)].map((m) => cleanHtml(m[1])).find((s) => s.length > 40 && /\s/.test(s) && !/^\S+\.\w+\//.test(s)) || '';
        return { title: cleanHtml(head), url: decodeEnt(first(head, /href="([^"]+)"/)).replace(/#utm_[^\s]*$/, ''), snippet: said };
      });
    },
  },
  {
    // An index made by volunteers, with an open door for programs. It guesses a lot, so only what fits counts.
    id: 'mwmbl', name: 'Mwmbl', weight: 0.4, pages: 1, loose: true,
    ask: (q, page) => (page ? null : { url: `https://api.mwmbl.org/api/v1/search/?s=${enc(q)}` }),
    read(text) {
      let d; try { d = JSON.parse(text); } catch { return []; }
      const say = (x) => (Array.isArray(x) ? x.map((y) => y?.value || '').join('') : String(x || ''));
      return (Array.isArray(d) ? d : []).slice(0, 60).map((x) => ({ title: cleanHtml(say(x.title)), url: String(x.url || ''), snippet: cleanHtml(say(x.extract)) }));
    },
  },
  {
    id: 'right-dao', name: 'Right Dao', weight: 0.5, pages: 1, loose: true,
    ask: (q, page) => (page ? null : { url: `https://rightdao.com/search?q=${enc(q)}` }),
    read: (text) => parts(text, /<div class="item"\s*>/).map((x) => ({ title: cleanHtml(first(x, /<div class="title">([\s\S]*?)<\/a>/)), url: decodeEnt(first(x, /<div class="title"><a href="([^"]+)"/)), snippet: cleanHtml(first(x, /<div class="description">([\s\S]*?)<\/div>/)).replace(/​/g, '') })),
    when: (q, lang) => lang === 'en',
  },
  {
    id: 'naver', name: 'Naver', weight: 0.8, pages: 1,
    ask: (q, page) => (page ? null : { url: `https://search.naver.com/search.naver?where=web&query=${enc(q)}` }),
    read(text) {
      const out = []; const seen = new Set();
      for (const m of text.matchAll(/<a\b[^>]*href="(https?:\/\/[^"]+)"[^>]*>((?:(?!<\/a>)[\s\S]){0,600}?)<\/a>/g)) {
        const url = decodeEnt(m[1]); const said = cleanHtml(m[2]); if (said.length < 8 || /(^|\.)naver\.com$/.test(hostOf(url)) && !/\b(blog|post|kin|terms|news)\./.test(hostOf(url))) continue;
        const had = seen.has(url) && out.find((x) => x.url === url); if (had) { if (!had.snippet && said !== had.title) had.snippet = said; continue; }
        seen.add(url); out.push({ title: said.slice(0, 160), url, snippet: '' });
      }
      return out.slice(0, 20);
    },
    when: (q, lang) => lang === 'ko',
  },
  {
    id: 'bing-news', name: 'Bing News', weight: 0.8, pages: 1,
    ask(q, page, { lang } = {}) { const [l, c] = regionOf(lang); return page ? null : { url: `https://www.bing.com/news/search?q=${enc(q)}&format=rss&setlang=${l}&cc=${c}` }; },
    read: (text) => rss(text).map((x) => { const real = first(x.url, /[?&]url=([^&]+)/); if (!real) return x; try { return { ...x, url: decodeURIComponent(real) }; } catch { return { ...x, url: '' }; } }),
    when: (q) => NEWS.test(q),
  },
];
export const hostOf = (url) => { try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
