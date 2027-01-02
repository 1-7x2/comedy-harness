// "Is there an MCP server for Notion?" (roadmap item T92). The official list of MCP servers answers without a key:
// registry.modelcontextprotocol.io. Anybody can put a server there, but a name like com.notion/mcp is only given to whoever owns notion.com
// (the list checks that), so the answer says who runs each one. Looking adds nothing: manage_mcp add does, and it asks the user.
export const REGISTRY = 'https://registry.modelcontextprotocol.io';
const words = (s) => String(s || '').toLowerCase().replace(/\b(?:mcp|servers?|official|the|an?|for|connect|integration|please|find|there|is)\b/g, ' ').match(/[\p{L}\p{N}]+/gu) || [];
// (words that say what kind of thing it is: payments.ai is not "the service itself" for "stripe payments")
const KIND = /^(?:payments?|databases?|sql|emails?|mail|calendars?|search|files?|browsers?|maps?|weather|code|chat|docs?|documents?|notes?|tasks?|crm|apis?|data|cloud|web|ai|workspace|my|news|music|video|images?|photos?|finance|shop|store)$/;
const one = (s, n) => { const t = String(s || '').replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).replace(/\s+\S*$/, '')}…` : t; };

// Who a server is from: "com.notion/mcp" -> notion.com, "io.github.ada/x" -> ada on GitHub
export function ownerOf(name) {
  const space = String(name || '').split('/')[0].toLowerCase(); const gh = /^(?:io|com)\.github\.(.+)$/.exec(space); if (gh) return { who: `${gh[1]} on GitHub`, site: '', label: gh[1], sure: gh[1] === 'github' }; const site = space.split('.').reverse().join('.'); return { who: site, site, label: site.split('.').slice(-2)[0] || '', sure: true };
}
// How it is started: { url, headers } or { command, env }, as manage_mcp takes it; null: in a way that can't be started here
export function startOf(s) {
  const r = (s.remotes || []).find((x) => /^(?:streamable-http|sse|http)$/.test(x.type) && /^https:\/\//.test(x.url || '') && !/[{}]/.test(x.url)); if (r) return { url: r.url, needs: (r.headers || []).filter((h) => h.isRequired || h.isSecret).map((h) => ({ name: h.name, why: one(h.description, 90), secret: !!h.isSecret, header: true })) };
  for (const p of s.packages || []) {
    const id = String(p.identifier || ''); if (!/^[@\w][\w@./:-]*$/.test(id) || (p.transport?.type && p.transport.type !== 'stdio')) continue; const v = /^[\w.-]+$/.test(p.version || '') && p.version !== 'latest' ? p.version : ''; const args = (p.packageArguments || []).filter((a) => a.isRequired).map((a) => (a.value && !/[{}]/.test(a.value) ? [a.name, a.value] : [a.name, `<${a.valueHint || a.name || 'value'}>`])).flat().filter(Boolean).join(' ');
    const line = { npm: `npx -y ${id}${v ? `@${v}` : ''}`, pypi: `uvx ${id}${v ? `==${v}` : ''}`, oci: `docker run -i --rm ${(p.environmentVariables || []).map((e) => `-e ${e.name} `).join('')}${id.includes(':') || !v ? id : `${id}:${v}`}`, nuget: `dnx ${id}${v ? `@${v}` : ''} --yes` }[p.registryType]; if (!line) continue;
    return { command: `${line}${args ? ` ${args}` : ''}`, needs: (p.environmentVariables || []).filter((e) => e.isRequired || e.isSecret).map((e) => ({ name: e.name, why: one(e.description, 90), secret: !!e.isSecret, header: false })) };
  }
  return null;
}
// answer: what the list said for the search. query: what was looked for. Best first, one of each.
export function rankServers(answer, query, max = 6) {
  const want = words(query); const seen = new Set(); const out = [];
  for (const x of Array.isArray(answer?.servers) ? answer.servers : []) {
    const s = x?.server; const about = x?._meta?.['io.modelcontextprotocol.registry/official'] || {}; if (!s?.name || (about.status && about.status !== 'active') || about.isLatest === false) continue; const start = startOf(s); if (!start) continue; const { who, site, label, sure } = ownerOf(s.name); const theirs = label === want.join('') || label === want.join('-') || want.some((w) => label === w && !KIND.test(w)); const text = `${s.title || ''} ${s.name.split('/')[1] || ''}`.toLowerCase();
    let score = theirs ? (sure ? 8 : 4) : 0; for (const w of want) { if (words(text).includes(w)) score += 2; else if (text.includes(w)) score += 1; if (String(s.description || '').toLowerCase().includes(w)) score += 1; } if (site) score += 1; if (!start.needs.length) score += 0.5;
    out.push({ name: s.name, title: one(s.title || s.name.split('/')[1], 60), about: one(s.description, 200), who, own: theirs && sure, label, score, start, page: /^https:\/\//.test(s.websiteUrl || '') ? s.websiteUrl : /^https:\/\//.test(s.repository?.url || '') ? s.repository.url : '' });
  }
  return out.sort((a, b) => b.score - a.score).filter((x) => { const k = x.start.url || x.start.command.replace(/@[\d.]+\b/, ''); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, max);
}
const shortName = (x) => (x.own ? x.label : x.title || x.name).toLowerCase().replace(/\b(?:mcp|server)\b/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'server';
// fetch(url, { headers, timeout }) -> { status, text }. -> the text for the AI
export async function findMcpServers(query, { fetch, max = 6 } = {}) {
  const q = words(query); if (!q.length) throw new Error('query is required for action find: what the server is for, like "notion" or "postgres".'); let all = [];
  const ask = async (search, limit = 60) => {
    let r; try { r = await fetch(`${REGISTRY}/v0/servers?search=${encodeURIComponent(search)}&version=latest&limit=${limit}`, { headers: { accept: 'application/json' }, timeout: 12_000 }); } catch (e) { throw new Error(`The official list of MCP servers didn't answer (${e?.cause?.code || e.message}).`); } if (r.status !== 200) throw new Error(`The official list of MCP servers didn't answer (HTTP ${r.status}).`);
    try { return JSON.parse(r.text).servers || []; } catch { throw new Error('The official list of MCP servers sent something that can\'t be read.'); }
  };
  const long = [...q].sort((a, b) => b.length - a.length); const name = /^[a-z0-9-]+$/.test(q.join('')) ? q.join('') : ''; const theirs = name ? Promise.all([`com.${name}/`, `io.github.${name}/`].map((s) => ask(s, 10).catch(() => []))) : Promise.resolve([]); // (the service's own one: with sixty others named after it, it would be far down the list)
  for (const search of [...new Set([q.join(' '), ...(q.length > 1 ? long : [])])].slice(0, 3)) { all = rankServers({ servers: [...(await theirs).flat(), ...await ask(search)] }, query, max); if (all.length) break; }
  if (!all.length) return `No MCP server for "${q.join(' ')}" on the official list. The service may have one all the same: look on its own website, or make a bridge with make_tool.`;
  const line = (x, i) => { const add = { action: 'add', name: shortName(x), ...(x.start.url ? { url: x.start.url } : { command: x.start.command }) }; const needs = x.start.needs; if (needs.length) add[needs[0].header ? 'headers' : 'env'] = needs.map((n) => `${n.name}${n.header ? ': ' : '='}${n.secret ? `{{${n.name.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}}}` : '…'}`).join('; '); return `${i + 1}. ${x.title} (${x.name}), from ${x.who}${x.own ? ', the service itself' : ''}: ${x.about}${needs.length ? `\n   Needs: ${needs.map((n) => `${n.name}${n.why ? ` (${n.why})` : ''}`).join('; ')}${needs.some((n) => n.secret) ? '. Get a key with ask_secret, never in the chat' : ''}` : ''}\n   Add it: manage_mcp ${JSON.stringify(add)}${x.page ? `\n   ${x.page}` : ''}`; };
  return `MCP servers for "${q.join(' ')}" on the official list:\n${all.map(line).join('\n')}\n\n(Anybody can put a server on this list, and a server can do whatever its program can. Say who each one is from, and let the user choose. Adding one asks them.)`;
}
