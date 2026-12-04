// Custom helper agents: Markdown files that describe a helper the AI can hand work to with delegate_task (agent:
// "<name>"). One file per helper, in a project's .comedy/agents/, .agents/agents/ or .claude/agents/, or yours in
// ~/.comedy/agents/ or ~/.claude/agents/ (the project's win when two have the same name).
//
//   ---
//   name: test-writer
//   description: Writes focused tests for the code it is given
//   tools: read_file, search_files, write_file, edit_file, run_command   (leave out for every tool)
//   model: ollama:qwen2.5-coder:7b                                        (or "inherit", the default)
//   steps: 15                                                             (most model steps; default 20)
//   isolation: worktree                                                   (work in its own Git worktree)
//   disallowedTools: run_command, web_fetch                               (never these, even if tools allows them)
//   effort: low                                                           (thinking: off, on, low, medium, high)
//   permissionMode: dontask                                               (its own preset: ask, reads, workspace,
//                                                                          sandbox, auto, dontask; never more than the chat's)
//   mcpServers: github, pantry                                            (only these MCP servers' tools)
//   memory: project                                                       (the memories it sees: none (default), user, project)
//   background: true                                                      (the agent goes on while it works; its report
//                                                                          comes back when it is done)
//   ---
//   You write tests. Follow the project's existing test style, run them, and report what passed and failed.
//
// The body is the helper's own instructions. Tool names from other harnesses (Read, Grep, Bash, Edit…) are understood.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { frontMatter } from './rules.js';

const PROJECT_DIRS = [path.join('.comedy', 'agents'), path.join('.agents', 'agents'), path.join('.claude', 'agents')];
const USER_DIRS = [path.join('.comedy', 'agents'), path.join('.claude', 'agents')];

const toList = (v) => (Array.isArray(v) ? v : String(v || '').split(',')).map((x) => String(x).trim()).filter(Boolean);
export function parseAgent(text, file, scope, aliases = {}) {
  const { meta, body } = frontMatter(String(text || '').replace(/\r\n/g, '\n'));
  const name = String(meta.name || path.basename(file).replace(/\.md$/i, '')).trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
  if (!name) return null;
  const tools = toList(meta.tools || meta['allowed-tools']).map((t) => aliases[t.toLowerCase()] || t).filter((t, i, a) => a.indexOf(t) === i);
  const model = String(meta.model || '').trim();
  return {
    name,
    description: String(meta.description || body.split('\n').find((l) => l.trim() && !l.startsWith('#')) || '').trim().slice(0, 240),
    tools: tools.length ? tools : null,
    model: !model || /^inherit$/i.test(model) ? '' : model,
    steps: Math.max(1, Math.min(60, parseInt(meta.steps || meta.maxturns || meta['max-turns'], 10) || 20)),
    isolation: /^worktree$/i.test(String(meta.isolation || '').trim()) ? 'worktree' : '',
    disallowedTools: toList(meta.disallowedtools || meta['disallowed-tools'] || meta.disallowed_tools).map((t) => aliases[t.toLowerCase()] || t),
    effort: ['off', 'on', 'low', 'medium', 'high'].includes(String(meta.effort || '').toLowerCase()) ? String(meta.effort).toLowerCase() : '',
    permissionMode: ['ask', 'reads', 'workspace', 'sandbox', 'auto', 'dontask', 'all'].includes(String(meta.permissionmode || meta['permission-mode'] || '').toLowerCase().replace(/^dont-?ask$/, 'dontask').replace(/^acceptedits$/, 'workspace').replace(/^plan$/, 'reads').replace(/^default$/, ''))
      ? String(meta.permissionmode || meta['permission-mode']).toLowerCase().replace(/^dont-?ask$/, 'dontask').replace(/^acceptedits$/, 'workspace').replace(/^plan$/, 'reads') : '',
    mcpServers: toList(meta.mcpservers || meta['mcp-servers'] || meta.mcp_servers).map((x) => x.toLowerCase()),
    memory: ['user', 'project', 'none'].includes(String(meta.memory || '').toLowerCase()) ? String(meta.memory).toLowerCase() : 'none',
    background: /^(true|yes|1)$/i.test(String(meta.background || '').trim()),
    sparsePaths: toList(meta.sparsepaths || meta['sparse-paths']),
    symlinkDirectories: toList(meta.symlinkdirectories || meta['symlink-directories']),
    body: body.trim().slice(0, 12000),
    path: file,
    scope,
  };
}
// extraDirs: [{ dir, scope }] read first (an installed plugin's agents), so yours and the project's win.
export function discoverAgents(ws, { home = os.homedir(), aliases = {}, extraDirs = [] } = {}) {
  const out = new Map();
  const scan = (dir, scope) => {
    let names = [];
    try { names = fs.readdirSync(dir).filter((x) => /\.md$/i.test(x)).sort(); } catch { return; }
    for (const n of names) {
      try { const a = parseAgent(fs.readFileSync(path.join(dir, n), 'utf8'), path.join(dir, n), scope, aliases); if (a) out.set(a.name, a); } catch { /* unreadable */ }
    }
  };
  for (const x of extraDirs) if (x?.dir) scan(x.dir, x.scope || 'plugin');
  for (const d of USER_DIRS) scan(path.join(home, d), 'user');
  if (ws && fs.existsSync(ws)) for (const d of [...PROJECT_DIRS].reverse()) scan(path.join(path.resolve(ws), d), 'workspace'); // .comedy wins
  return [...out.values()];
}
