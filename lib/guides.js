// On-demand guides (find_guide, listGuides, rankGuides, matchGuides), moved out of server.js.
import fs from 'node:fs';
import path from 'node:path';
import { reaStatus } from './rea.js';
import { expandSkillShell } from './skills.js';

// ---------------------------------------------------------------- guides found on demand
// Instead of putting every playbook into every prompt, the AI looks one up when its task needs it (find_guide), the
// way DeepSeek Harness keeps only a catalog of skill summaries in context and OpenCode keeps a partial tool catalog
// with a search function (both studied with Reverse Engineer Anything).
export const GUIDE_SYNONYMS = {
  ui: ['interface', 'design', 'layout', 'css', 'screen', 'page'], design: ['ui', 'layout'], css: ['ui', 'style'],
  test: ['testing', 'tests', 'verify'], tests: ['testing', 'test'], testing: ['test', 'tests'],
  installer: ['setup', 'package', 'ship', 'update'], setup: ['installer'], package: ['installer', 'ship'], ship: ['installer', 'package'], exe: ['installer'],
  edit: ['surgical', 'change', 'patch'], patch: ['edit', 'surgical'], refactor: ['edit', 'surgical', 'big'],
  git: ['github', 'commit', 'branch'], github: ['git'], commit: ['git'], pr: ['github', 'git'],
  big: ['large', 'projects', 'monorepo'], large: ['big', 'projects'], project: ['projects'], monorepo: ['big', 'projects'],
  web: ['browser', 'page'], browser: ['web', 'interactive'], website: ['web', 'browser', 'ui'],
  server: ['run', 'verify'], run: ['verify'], verify: ['run', 'check'], check: ['verify'],
  note: ['obsidian', 'notes'], notes: ['obsidian'], vault: ['obsidian'],
  schedule: ['automation', 'recurring'], cron: ['schedule', 'automation'], diagram: ['visual', 'artifacts', 'mermaid'], chart: ['visual', 'artifacts'],
  reverse: ['engineer', 'rea'], decompile: ['reverse', 'rea'], binary: ['reverse', 'rea'],
  optimize: ['optimise', 'speed', 'performance', 'fast'], optimise: ['optimize'], performance: ['optimize', 'speed'], speed: ['optimize', 'performance'], slow: ['optimize', 'performance'],
  lag: ['optimize', 'performance'], laggy: ['optimize'], fps: ['optimize', 'performance'], stutter: ['optimize'], faster: ['optimize', 'speed'],
  sound: ['media', 'audio'], audio: ['media', 'sound'], music: ['media', 'sound'], song: ['media', 'music'], sfx: ['media', 'sound'], wav: ['media', 'sound'],
  image: ['media', 'picture'], picture: ['media', 'image'], icon: ['media', 'image'], logo: ['media', 'image'], ico: ['media', 'icon'],
  video: ['media', 'animation'], animation: ['media', 'video'], gif: ['media', 'video'], mp4: ['media', 'video'],
  screenshot: ['computer', 'screen'], screen: ['computer'], click: ['computer'], mouse: ['computer'], desktop: ['computer'], pc: ['computer'], captcha: ['computer'],
};
export const GUIDE_STOP = new Set(['the', 'and', 'for', 'how', 'to', 'a', 'an', 'of', 'in', 'on', 'with', 'my', 'me', 'i', 'it', 'is', 'do', 'make', 'use', 'guide', 'skill', 'help', 'about', 'what', 'this', 'that']);
export const guideWords = (t) => String(t || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !GUIDE_STOP.has(w));
// Which guides a message is about: the best few by name and description, and whether the user named one ("grill
// me", "good-ui", "REA"). A named one is loaded for the AI before it starts (the app's autoGuides, and the CLI).
export const REA_SAID = /\b(rea|reverse[- ]?engineer\w*)\b/i;

export function createGuides({ dataDir, getSettings, discoverCustomizations, trustStore, toolLimits, serverApproval, runCommand }) {
  function listGuides(ws) {
    const cust = discoverCustomizations(ws);
    return [
      ...cust.skills.filter((k) => k.enabled).map((k) => ({ ...k, description: k.description || '', kind: 'guide' })),
      ...[...cust.promptSkills, ...(cust.pluginCommands || [])].map((k) => ({ name: `/${k.name}`, description: k.description || '', content: k.prompt || '', kind: 'prompt' })),
    ];
  }
  function rankGuides(query, ws) {
    const words = guideWords(query);
    const all = new Set(words);
    for (const w of words) for (const s of GUIDE_SYNONYMS[w] || []) all.add(s);
    return listGuides(ws).map((g) => {
      const name = guideWords(g.name); const desc = String(g.description).toLowerCase(); const body = String(g.content).toLowerCase().slice(0, 20000);
      let score = 0;
      for (const w of all) {
        const direct = words.includes(w) ? 1 : 0.5;
        if (name.some((n) => n === w || (w.length > 3 && (n.startsWith(w) || w.startsWith(n))))) score += 5 * direct;
        if (desc.includes(w)) score += 2 * direct;
        if (body.includes(w)) score += 0.5 * direct;
      }
      return { ...g, score };
    }).filter((g) => g.score > 0).sort((a, b) => b.score - a.score);
  }
  function matchGuides(text, ws) {
    const t = String(text || '').toLowerCase();
    const named = (g) => {
      const n = g.name.replace(/^\//, '').toLowerCase();
      return t.includes(n) || t.includes(n.replace(/-/g, ' ')) || (n === 'reverse-engineer-anything' && REA_SAID.test(t));
    };
    const matches = rankGuides(text, ws).filter((g) => g.kind === 'guide').slice(0, 3).map((g) => ({ name: g.name, score: Math.round(g.score * 10) / 10, explicit: named(g) }));
    for (const g of listGuides(ws)) if (g.kind === 'guide' && named(g) && !matches.some((x) => x.name === g.name)) matches.unshift({ name: g.name, score: 99, explicit: true });
    return matches;
  }
  // The REA guide ends with what is true on this PC right now: REA's version and tool count, REA's own instructions
  // for agents (from the running server), and where its full skill and references are.
  function reaGuideExtra() {
    const st = reaStatus(getSettings());
    if (!st.found) return '\n\n## On this computer\nREA is not installed, so the rea_* tools are not available. It can be installed with `npm install -g rea-agents` (run it; Comedy Harness asks the user before anything downloads).';
    let cached = null;
    try { cached = JSON.parse(fs.readFileSync(path.join(dataDir, 'rea-catalog.json'), 'utf8')); } catch { /* not listed yet */ }
    return `\n\n## On this computer\nREA ${st.version} is installed (${st.dir}), with ${cached?.tools?.length || 'its'} tools as rea_*.${cached?.instructions ? `\n\nREA's own instructions for agents:\n${cached.instructions}` : ''}\n\nREA's full skill, for details beyond this guide: ${path.join(st.dir, 'skills', 'reverse-engineer-anything', 'SKILL.md')} (and its references folder). Read the part you need with read_file, or ask REA itself with rea_search_guidance.`;
  }
  // A loaded guide comes with what the app does with it (meta.skill): run it in a helper (fork), let tools run without
  // asking (your own guides only) or take some away, and, when you named it, its model and thinking level.
  async function findGuide(query, ws, ctx) {
    const found = findGuideText(query, ws);
    const g = found.guide;
    if (!g) return found.text;
    let text = found.text;
    if (g.shell) {
      const trustSt = ws ? trustStore.getState(ws, getSettings(), { includeItems: false }) : { trusted: true, restricted: false };
      const allowShell = !trustSt.restricted && (g.source !== 'workspace' || trustSt.trusted);
      const run = async (command) => {
        if (!allowShell) throw new Error(trustSt.restricted ? 'this folder is in Restricted mode' : 'this project folder is not trusted yet');
        const lim = toolLimits('run_command', { command }, ws, { preset: ctx?.preset });
        if (lim?.refuse || lim?.ask) throw new Error(lim.refuse || 'it needs your OK');
        if (serverApproval('run_command', { command }, ws, { preset: ctx?.preset || 'reads', mode: 'agent' }) !== 'run') throw new Error('commands ask first in this chat');
        const r = await runCommand({ command }, ws, ctx);
        return typeof r === 'string' ? r : r?.text ?? '';
      };
      text = await expandSkillShell(text, run);
    }
    return { text, meta: { skill: { name: g.name, source: g.source, fork: !!g.fork, agent: g.agent || '', allowedTools: g.source === 'workspace' ? [] : g.allowedTools || [], disallowedTools: g.disallowedTools || [], model: g.model || '', effort: g.effort || '' } } };
  }
  function findGuideText(query, ws) {
    const r = findGuideOf(query, ws);
    return typeof r === 'string' ? { text: r } : r;
  }
  function findGuideOf(query, ws) {
    const q = String(query || '').trim();
    const guides = listGuides(ws);
    if (!q) return `Guides you can load with find_guide (exact name, or words for what you need):\n${guides.map((g) => `- ${g.name}: ${g.description}`).join('\n')}`;
    const low = q.replace(/^\//, '').toLowerCase();
    const exact = guides.find((g) => g.name.replace(/^\//, '').toLowerCase() === low);
    const show = (g) => (g.kind === 'prompt' ? `# Saved prompt: ${g.name}\n${g.description ? `${g.description}\n\n` : ''}${g.content}` : `# Guide: ${g.name}\nSource: ${g.path}\n\n${g.content}${g.name === 'reverse-engineer-anything' ? reaGuideExtra() : ''}`);
    if (exact) return exact.kind === 'guide' ? { text: show(exact), guide: exact } : show(exact);
    const ranked = rankGuides(q, ws);
    if (!ranked.length) return `No guide matches "${q}". Guides: ${guides.map((g) => g.name).join(', ')}. Carry on without one, or call find_guide with one of those names.`;
    const [top, ...rest] = ranked;
    const others = rest.slice(0, 4).map((g) => `${g.name} (${g.description.slice(0, 90)})`).join('; ');
    if (top.score >= 4 && (!rest.length || top.score >= rest[0].score * 1.25)) { const text = `${show(top)}${others ? `\n\n(Other guides that may fit: ${others}.)` : ''}`; return top.kind === 'guide' ? { text, guide: top } : text; }
    return `Guides that may fit "${q}":\n${ranked.slice(0, 5).map((g) => `- ${g.name}: ${g.description}`).join('\n')}\nCall find_guide with the exact name to load one.`;
  }
  return { listGuides, rankGuides, matchGuides, reaGuideExtra, findGuide, findGuideText, findGuideOf };
}
