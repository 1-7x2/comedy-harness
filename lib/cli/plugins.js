// comedy plugin and comedy plugin eval, moved out of cli.js.
import readline from 'node:readline';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { rtkStatus } from '../rtk.js';
import { theme as C } from '../cli-ui.js';
import { fetchSource, readMarketplace, sourceKind } from '../plugins.js';
import { asText } from '../cmdoutput.js';

export function createCliPlugins({
  CLI_FILE, askOn, callCliModel, getAvailableCliModel, rtkOn, srv,
}) {
  // comedy plugin …: the same plugins as Customizations → Plugins (lib/plugins.js). Getting one from Git, GitHub, npm or
  // a link downloads it, so it asks first (--yes answers for you).
  async function cliPlugin(opts, workspace) {
    const [sub = 'list', ...rest] = opts.rest;
    const reg = srv.pluginReg;
    const ask = async (q) => { if (opts.yes) return true; if (!process.stdin.isTTY) return false; const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); const ok = await askOn(rl)(q); rl.close(); return ok; };
    if (sub === 'list' || sub === 'ls') {
      const list = reg.list();
      const rtk = rtkStatus(); // the built-in plugin, listed first like in the app
      if (rtk.found) console.log(`  ${rtkOn() ? C.ok + 'on ' : C.faint + 'off'}${C.reset} ${C.accentSoft}RTK${C.reset} ${String(rtk.version || '').replace(/^rtk\s*/i, '')} ${C.dim}built in, compresses command output${C.reset}`);
      if (!list.length) console.log(`${rtk.found ? C.dim : ''}No${rtk.found ? ' installed' : ''} plugins. Install one: comedy plugin install <folder | .zip | git URL | owner/repo | npm:package>${rtk.found ? C.reset : ''}`);
      for (const p of list) {
        const x = p.parts || {};
        console.log(`  ${p.enabled !== false ? C.ok + 'on ' : C.faint + 'off'}${C.reset} ${C.accentSoft}${p.name}${C.reset} ${p.version || ''} ${C.dim}${[x.commands?.length && `${x.commands.length} commands`, x.skills?.length && `${x.skills.length} skills`, x.agents?.length && `${x.agents.length} agents`, x.hooksFile && 'hooks', x.mcpServers?.length && `${x.mcpServers.length} MCP servers`, x.mods?.length && `${x.mods.length} mods`, p.kind === 'mcpb' && 'MCP Bundle'].filter(Boolean).join(', ')}${C.reset}`);
      }
      for (const mk of reg.marketplaces()) console.log(`  ${C.accent}marketplace${C.reset} ${mk.name} ${C.dim}${mk.source}${C.reset}`);
      return;
    }
    if (sub === 'install' || sub === 'update') {
      let src = rest.join(' ').trim();
      if (sub === 'update') src = reg.list().find((p) => p.name === src)?.source || '';
      if (!src) { console.error(`Usage: comedy plugin ${sub} <${sub === 'update' ? 'name' : 'source'}>`); process.exitCode = 1; return; }
      const k = sourceKind(src);
      if (k.download && !(await ask(`${C.warn}Getting ${src} downloads it (${k.kind}). Continue? (y/N): ${C.reset}`))) { console.log('Not installed'); return; }
      let wantSha = opts.sha256 || '';
      if (!wantSha) {
        for (const mk of reg.marketplaces()) {
          try {
            const hit = readMarketplace(mk.dir).plugins.find((x) => x.source === src);
            if (hit?.sha256) { wantSha = hit.sha256; break; }
          } catch { /* unreadable marketplace */ }
        }
      }
      const got = await fetchSource(src, { sha256: wantSha }).catch((e) => { console.error(e.message); return null; });
      if (!got) { process.exitCode = 1; return; }
      try {
        const pv = reg.preview(got.dir);
        console.log(`${C.bold}${pv.name}${C.reset} ${pv.version}${pv.description ? ` — ${pv.description}` : ''}`);
        if (got.sha256) console.log(`  SHA-256: ${got.sha256}${got.verified ? ` ${C.ok}(verified)${C.reset}` : ''}`);
        if (pv.parts) for (const [label, items] of [['commands', pv.parts.commands.map((c) => c.name)], ['skills', pv.parts.skills], ['helper agents', pv.parts.agents], ['MCP servers', pv.parts.mcpServers.map(([n, c]) => `${n} (${c.url || [c.command, ...(c.args || [])].join(' ')})`)], ['mods', pv.parts.mods.map((x) => x.name)]]) if (items.length) console.log(`  ${label}: ${items.join(', ')}`);
        if (pv.parts?.hooksFile) console.log(`  Hooks: ${pv.parts.hooksFile}`);
        if (pv.server) console.log(`  MCP Server: ${[pv.server.command, ...(pv.server.args || [])].join(' ')}`);
        if (Object.keys(pv.userConfig || {}).length) console.log(`${C.dim}  It asks for settings (${Object.keys(pv.userConfig).join(', ')}): set them in Customizations → Plugins after installing.${C.reset}`);
        if (!(await ask(`Install ${pv.name}? Its hooks and MCP servers run commands on this PC while it is on. (y/N): `))) { console.log('Not installed'); return; }
        const done = await reg.install(got.dir, { source: src, sha256: got.sha256 || '' });
        srv.pluginsChanged();
        console.log(`${C.ok}Installed ${done.name}${C.reset}`);
      } catch (e) { console.error(e.message); process.exitCode = 1; } finally { await got.cleanup(); }
      return;
    }
    if (sub === 'remove' || sub === 'uninstall') {
      const target = rest[0] || '';
      if (!target) { console.error(`Usage: comedy plugin ${sub} <name>`); process.exitCode = 1; return; }
      const ok = await reg.remove(target);
      if (ok) console.log(`Removed ${target}`);
      else { console.error(`No plugin called ${target}`); process.exitCode = 1; }
      return;
    }
    if (sub === 'enable' || sub === 'disable') {
      const target = rest[0] || '';
      if (!target) { console.error(`Usage: comedy plugin ${sub} <name>`); process.exitCode = 1; return; }
      const ok = reg.setEnabled(target, sub === 'enable');
      if (ok) console.log(`${target} is ${sub === 'enable' ? 'on' : 'off'}.`);
      else { console.error(`No plugin called ${target}`); process.exitCode = 1; }
      return;
    }
    if (sub === 'market' || sub === 'marketplace') {
      if (rest[0] === 'add') {
        const src = rest.slice(1).join(' ');
        const k = sourceKind(src);
        if (k.download && !(await ask(`${C.warn}Getting ${src} downloads its plugin list. Continue? (y/N): ${C.reset}`))) return;
        const got = await fetchSource(src).catch((e) => { console.error(e.message); return null; });
        if (!got) { process.exitCode = 1; return; }
        try {
          const mk = readMarketplace(got.dir);
          if (!/^[A-Za-z0-9][\w.-]{0,63}$/.test(mk.name)) throw new Error(`"${mk.name}" is not a usable marketplace name.`);
          const marketsRoot = path.resolve(srv.DATA, 'marketplaces');
          const keep = path.resolve(marketsRoot, mk.name);
          const rel = path.relative(marketsRoot, keep);
          if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`"${mk.name}" is not a usable marketplace name.`);
          fs.rmSync(keep, { recursive: true, force: true }); fs.mkdirSync(path.dirname(keep), { recursive: true }); fs.cpSync(got.dir, keep, { recursive: true });
          reg.addMarket({ name: mk.name, source: src, dir: keep, description: mk.description, addedAt: Date.now() });
          console.log(`Added ${mk.name}: ${mk.plugins.length} plugins. See them with: comedy plugin market ${mk.name}`);
        } catch (e) { console.error(e.message); process.exitCode = 1; } finally { await got.cleanup(); }
        return;
      }
      const mk = reg.marketplaces().find((x) => x.name === rest[0]);
      if (!mk) { for (const x of reg.marketplaces()) console.log(`  ${x.name}  ${C.dim}${x.source}${C.reset}`); if (!reg.marketplaces().length) console.log('No marketplaces. Add one: comedy plugin market add <source>'); return; }
      if (!mk.dir || !fs.existsSync(mk.dir)) { console.log(`The list of ${mk.name} isn’t on this PC yet (Import All brings only its address). Get it: comedy plugin market add ${mk.source}`); return; }
      for (const p of readMarketplace(mk.dir).plugins) console.log(`  ${C.accentSoft}${p.name}${C.reset} ${p.description}\n    ${C.dim}comedy plugin install ${p.source}${C.reset}`);
      return;
    }
    if (sub === 'eval') return cliPluginEval(rest[0] || '', opts, workspace);
    console.error(`Unknown: comedy plugin ${sub}`); process.exitCode = 1;
  }
  // comedy plugin eval <name> [--ablate]: the plugin's evals/*.json cases, each run as its own one-shot agent run in a
  // fresh folder with the plugin on (and, with --ablate, off), checked by what the answer contains, the tools it
  // used, and (judge) a model's yes or no. A case: { "name", "prompt", "files": { "a.js": "…" }, "expect": {
  // "contains": ["…"], "notContains": ["…"], "tools": ["read_file"], "judge": "what a good answer does" } }.
  async function cliPluginEval(name, opts, workspace) {
    const p = srv.pluginReg.list().find((x) => x.name === name);
    if (!p?.parts) { console.error(`No installed plugin called "${name}". Install it first (comedy plugin install <folder>).`); process.exitCode = 1; return; }
    const cases = p.parts.evals.flatMap((f) => { try { const j = JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); return Array.isArray(j) ? j : j.cases || []; } catch (e) { console.error(`${f}: ${e.message}`); return []; } }).filter((c) => c?.prompt);
    if (!cases.length) { console.error(`${name} has no eval cases (evals/*.json in its folder).`); process.exitCode = 1; return; }
    const self = CLI_FILE;
    const judgeModel = await getAvailableCliModel(opts.model).catch(() => null);
    const runCase = (c, off) => new Promise((resolve) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-eval-'));
      for (const [f, text] of Object.entries(c.files || {})) {
        const full = path.resolve(dir, f);
        const rel = path.relative(dir, full);
        if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) { fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, String(text)); }
      }
      const args = [self, 'run', '--output-format', 'stream-json', '--no-save', '--perm', opts.perm || 'workspace', '-C', dir, ...(opts.model ? ['--model', opts.model] : []), String(c.prompt)];
      const child = spawn(process.execPath, args, { env: { ...process.env, ...(off ? { COMEDY_PLUGINS_OFF: name } : {}) }, stdio: ['ignore', 'pipe', 'pipe'] });
      const tools = []; let answer = ''; let buf = ''; let done = false;
      const finish = () => { if (done) return; done = true; clearTimeout(timer); fs.rmSync(dir, { recursive: true, force: true }); resolve({ tools, answer }); };
      asText(child);
      child.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); try { const j = JSON.parse(line); if (j.type === 'tool_use') tools.push(j.name); if (j.type === 'result') answer = String(j.result || ''); } catch { /* not JSON */ } } });
      const timer = setTimeout(() => child.kill(), (Number(c.timeout) || 300) * 1000);
      child.on('error', finish);
      child.on('close', finish);
    });
    const check = async (c, r) => {
      const e = c.expect || {}; const why = [];
      for (const s of [].concat(e.contains || [])) if (!r.answer.toLowerCase().includes(String(s).toLowerCase())) why.push(`answer lacks "${s}"`);
      for (const s of [].concat(e.notContains || [])) if (r.answer.toLowerCase().includes(String(s).toLowerCase())) why.push(`answer has "${s}"`);
      for (const t of [].concat(e.tools || [])) if (!r.tools.includes(t)) why.push(`did not use ${t}`);
      if (e.judge && judgeModel) {
        const v = (await callCliModel(judgeModel, [{ role: 'system', content: 'You grade an AI agent\'s answer. Reply with YES or NO on the first line, then one short reason.' }, { role: 'user', content: `The task: ${c.prompt}\n\nWhat a good answer does: ${e.judge}\n\nThe answer:\n${r.answer.slice(0, 8000)}` }], []).catch(() => ({ content: 'NO (the grader failed)' }))).content || '';
        if (!/^\W*yes\b/i.test(v.trim())) why.push(`grader: ${v.trim().split('\n').slice(0, 2).join(' ').slice(0, 200)}`);
      }
      return why;
    };
    let withOk = 0; let withoutOk = 0;
    console.log(`${C.bold}Eval of ${name}${C.reset}: ${cases.length} cases${opts.ablate ? ', with and without the plugin' : ''}`);
    for (const c of cases) {
      const a = await check(c, await runCase(c, false));
      if (!a.length) withOk++;
      let line = `  ${a.length ? C.bad + 'FAIL' : C.ok + 'pass'}${C.reset} ${c.name || c.prompt.slice(0, 60)}${a.length ? ` ${C.dim}(${a.join('; ')})${C.reset}` : ''}`;
      if (opts.ablate) { const b = await check(c, await runCase(c, true)); if (!b.length) withoutOk++; line += ` ${C.dim}| without: ${b.length ? 'fail' : 'pass'}${C.reset}`; }
      console.log(line);
    }
    console.log(`With the plugin: ${withOk}/${cases.length}${opts.ablate ? ` · without: ${withoutOk}/${cases.length}` : ''}`);
    if (withOk < cases.length) process.exitCode = 1;
  }

  return { cliPlugin };
}
