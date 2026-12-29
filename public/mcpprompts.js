// MCP servers' prompts as "/" commands (/mcp__<server>__<prompt>), the same in the app's "/" menu and in the terminal:
// the command's name, and the arguments typed after it. lib/mcpservers.js lists the prompts (mcpPrompts) and fills
// one in (mcpGetPrompt).

// The command for one prompt of the list mcpPrompts gives: { slug, name }.
export const mcpPromptCmd = (p) => `/mcp__${p.slug}__${String(p.name).replace(/[^\w-]+/g, '_')}`;

// "/mcp__server__prompt rest…" → [command, rest], or null when the text isn't one.
export function mcpPromptLine(text) {
  const m = String(text).match(/^(\/mcp__[\w-]+?__\S+)(?:\s+([\s\S]*))?$/);
  return m ? [m[1], (m[2] || '').trim()] : null;
}

// The arguments typed after the command: key=value pairs (a value with spaces in "quotes"), or else the words in the
// order the prompt lists its arguments, the last one taking the rest. params: the prompt's arguments [{ name }].
export function mcpPromptArgs(rest, params = []) {
  const args = {};
  if (/(^|\s)[\w-]+=/.test(rest)) for (const [, k, v1, v2] of rest.matchAll(/([\w-]+)=(?:"([^"]*)"|(\S+))/g)) args[k] = v1 ?? v2;
  else if (rest) { const words = rest.split(/\s+/); params.forEach((a, i) => { if (i < words.length) args[a.name] = i === params.length - 1 ? words.slice(i).join(' ') : words[i]; }); }
  return args;
}

// The required arguments that are still missing.
export const mcpPromptMissing = (params = [], args = {}) => params.filter((a) => a.required && !(Object.hasOwn(args, a.name) && args[a.name]));
