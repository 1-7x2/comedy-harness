// The tools that make an artifact or a skill, open a skill and look after MCP servers. Moved out of server.js.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fillSecrets, chatOf } from '../chatsecrets.js';
import {
  mcpNameFromUrl, mcpNameFromCommand, mcpServers as listMcpServers, slugOf, mcpConnect, needsPerson, stopMcp,
} from '../mcpservers.js';
import { artifactSlug } from '../artifactkit.js';
import { findMcpServers } from '../mcpregistry.js';
import { searchFetch } from '../websearch.js';

export function createMakingTools({
  findGuide, mcpConfigFromArgs, mcpConnectedText, mcpListText, mcpOAuthConnect, newId, resolveIn, saveSettings, live,
}) {
  return {
    // Kinds: markdown, html, mermaid, chart (a Chart.js config), table (CSV or JSON rows), slides (Markdown, --- between
    // slides). The same title again is a new version: the earlier one is kept in .comedy/artifacts/.versions/<slug>/.
    async create_artifact({ title, type = 'markdown', content = '', summary = '', placement = 'pane' }, ws, ctx) {
      if (!title || !content) throw new Error('title and content are required');
      let kind = ['markdown', 'html', 'mermaid', 'chart', 'table', 'slides'].includes(type) ? type : 'markdown';
      const body = typeof content === 'string' ? content : JSON.stringify(content, null, 2);
      // A Chart.js config sent without type: "chart" (small models leave the type out) is still a chart.
      if (kind === 'markdown' && /^\s*\{/.test(body)) { try { const c = JSON.parse(body); if (typeof c?.type === 'string' && Array.isArray(c?.data?.datasets)) kind = 'chart'; } catch { /* Markdown that starts with { */ } }
      if (kind === 'chart') { try { const c = JSON.parse(body); if (!c?.type || !c?.data) throw new Error('it needs "type" and "data"'); } catch (e) { throw new Error(`A chart's content is a Chart.js config in JSON ({ "type": "bar", "data": { "labels": [...], "datasets": [{ "label": "...", "data": [...] }] } }): ${e.message}`); } }
      const slug = artifactSlug(title);
      const ext = { html: 'html', mermaid: 'mmd', chart: 'chart.json', table: /^\s*[[{]/.test(body) ? 'table.json' : 'csv', slides: 'slides.md' }[kind] || 'md';
      const artDir = path.join(resolveIn(ws, '.'), '.comedy', 'artifacts');
      await fsp.mkdir(artDir, { recursive: true });
      const file = path.join(artDir, `${slug}.${ext}`);
      let version = 1;
      if (fs.existsSync(file)) {
        const vdir = path.join(artDir, '.versions', slug);
        await fsp.mkdir(vdir, { recursive: true });
        version = (await fsp.readdir(vdir).catch(() => [])).filter((f) => f.endsWith(`.${ext}`)).length + 2; // (a page and a report of the same title each count their own)
        await fsp.copyFile(file, path.join(vdir, `${String(version - 1).padStart(3, '0')}.${ext}`));
      }
      await fsp.writeFile(file, body, 'utf8');
      // A small widget can show inside the chat instead (an HTML page, a chart, a table or a diagram, up to 200 KB).
      const inline = placement === 'inline' && ['html', 'chart', 'table', 'mermaid'].includes(kind) && body.length <= 200_000;
      const artifact = { id: newId(), title: String(title), type: kind, content: body, summary, path: file, slug, version, updatedAt: Date.now(), ...(inline ? { placement: 'inline' } : {}) };
      return {
        text: inline ? `Artifact “${title}” saved (${file}) and shown inline in the chat.` : `Artifact “${title}” saved (${file}) and opened in Artifacts pane.${placement === 'inline' ? ' (It could not be shown inline: only html, chart, table and mermaid up to 200 KB can.)' : ''}`,
        meta: { artifact },
      };
    },

    async use_skill({ name, query }, ws, ctx) {
      return findGuide(name ?? query ?? '', ws, ctx);
    },

    // A new guide goes in the project (.agents/skills) when there is one, otherwise in the user's own guides
    // (~/.agents/skills). Never into Comedy Harness's own folder: in the desktop app that is inside app.asar, which
    // cannot be written, and an update would replace it.
    async create_skill({ name, description = '', content = '', scope, replace = false }, ws) {
      const slug = String(name || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
      if (!slug) throw new Error('Valid skill name (letters, numbers, dashes) is required');
      if (!content) throw new Error('content is required');
      const inProject = scope !== 'user' && ws && fs.existsSync(ws);
      const base = inProject ? path.join(resolveIn(ws, '.'), '.agents', 'skills') : path.join(os.homedir(), '.agents', 'skills');
      const dir = path.join(base, slug);
      const file = path.join(dir, 'SKILL.md');
      const taken = fs.existsSync(file);
      if (taken && replace !== true) throw new Error(`A guide named “${slug}” is already there (${file}), and nothing was changed. Read it first: to add to it, change it with edit_file; for another guide, use another name; only when the user wants it replaced, call create_skill again with replace true.`);
      await fsp.mkdir(dir, { recursive: true });
      const full = `---\nname: ${slug}\ndescription: ${description || slug}\nautoinvoke: false\n---\n\n${content.trim()}\n`;
      await fsp.writeFile(file, full, 'utf8');
      return `${taken ? 'Replaced' : 'Created'} the guide “${slug}” at ${file}. It is now in Customizations, and find_guide finds it.`;
    },

    // MCP servers (lib/mcpservers.js): any AI can see them, add one, connect one or remove one it no longer needs.
    // Adding, connecting and removing ask the user first (the app and the CLI), like starting a program does, and a
    // command that would download something goes through the Download Guard.
    async manage_mcp(args = {}, ws, ctx) {
      const action = String(args.action || 'list').toLowerCase();
      if (action === 'list') return mcpListText(ws); if (['find', 'search'].includes(action)) return findMcpServers(args.query || args.q || args.name || args.search || '', { fetch: searchFetch });
      const key = (v) => (v ? fillSecrets(chatOf(ctx), v) : v); // {{NAME}}: what the user typed for ask_secret
      const cfg = mcpConfigFromArgs({ ...args, env: key(args.env), headers: key(args.headers) });
      // Small models call connect with just a url, or add without a name: derive one from the address or the package,
      // and add a server that is not there yet instead of saying "no such server".
      let name = String(args.name || args.server || '').trim();
      if (!name && (cfg.url || cfg.command)) name = cfg.url ? mcpNameFromUrl(cfg.url) : mcpNameFromCommand(cfg.command);
      if (!name) throw new Error(`manage_mcp ${action} needs the server's name, or its url or command to derive one from.`);
      const cust = live.settings.customizations;
      const known = listMcpServers(live.settings, ws).find((x) => x.name === name || x.slug === slugOf(name));
      const adding = action === 'add' || (['connect', 'reload', 'restart'].includes(action) && !known && !!cfg.url);
      if (adding) {
        if (!cfg.command && !cfg.url) throw new Error('manage_mcp add needs url (the server\'s address, like "https://mcp.context7.com/mcp") or command (the command line that starts the server, like "npx -y @modelcontextprotocol/server-memory" or "node C:\\\\path\\\\server.js").');
        if (/^rea$/i.test(name)) throw new Error('REA (Reverse Engineer Anything) is built in already: its tools are rea_*.');
        const mine = cust.mcpServers.find((x) => slugOf(x.name) === slugOf(name));
        if (mine && mine.addedBy !== 'ai') throw new Error(`The user already has an MCP server named "${mine.name}". Use action connect to start it, or pick another name.`);
        cust.mcpServers = [...cust.mcpServers.filter((x) => x !== mine), { name, ...cfg, addedBy: 'ai' }];
        await saveSettings();
        try { return mcpConnectedText(await mcpConnect(live.settings, ws, name), ws); }
        catch (e) {
          if (e.needsAuth) { const r = await mcpOAuthConnect(name, ws, ctx, e); if (r) return r; } // sign-in opens the user's browser
          const person = needsPerson(e.message);
          if (!person) { cust.mcpServers = cust.mcpServers.filter((x) => x.name !== name); await saveSettings(); } // a typo is not kept
          throw new Error(`"${name}" did not start: ${e.message}${person ? `\n${person} The server is saved in Customizations → MCP & Local Models; once that is done, run manage_mcp with action connect.` : '\nNothing was saved. Check the command (the server\'s own README says how to start it) and try again.'}`);
        }
      }
      if (action === 'connect' || action === 'reload' || action === 'restart') {
        const st = known;
        if (!st) throw new Error(`No MCP server named "${name}". ${mcpListText(ws)}`);
        if (!st.trusted) { cust.mcpTrusted = [...new Set([...(cust.mcpTrusted || []), st.key])]; await saveSettings(); } // the user's OK for this call allows it
        if (st.disabled) throw new Error(`"${st.name}" is turned off in Customizations → MCP & Local Models. Ask the user to turn it on.`);
        try { return mcpConnectedText(await mcpConnect(live.settings, ws, st.name), ws); }
        catch (e) {
          if (e.needsAuth) { const r = await mcpOAuthConnect(st.name, ws, ctx, e); if (r) return r; }
          const person = needsPerson(e.message);
          throw new Error(`"${st.name}" did not start: ${e.message}${person ? `\n${person}` : ''}`);
        }
      }
      if (action === 'remove') {
        const mine = cust.mcpServers.find((x) => x.name === name || slugOf(x.name) === slugOf(name));
        if (!mine) throw new Error(`"${name}" was not added in Comedy Harness (a project's .mcp.json server is removed by editing that file).`);
        stopMcp(mine.name);
        cust.mcpServers = cust.mcpServers.filter((x) => x !== mine);
        await saveSettings();
        return { text: `Removed the MCP server "${mine.name}".`, meta: { mcp: { changed: true } } };
      }
      throw new Error(`Unknown action "${action}". Use list, find, add, connect or remove.`);
    },
  };
}
