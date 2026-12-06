# Comedy Harness JavaScript / TypeScript SDK

Zero-dependency ESM client for driving a local Comedy Harness server programmatically over HTTP + SSE.

## Authentication

When `server.js` starts, it writes a per-instance bearer token file to `<DATA>/sdk-token` (`0600` permissions).
Browser requests keep their existing `x-comedy: 1` CSRF defense — bearer tokens are rejected whenever an `Origin` header is present, and are limited to the documented SDK route subset.

`ComedyClient` resolves the token automatically from:
1. `token` constructor option
2. `tokenFile` constructor option
3. `<dataDir>/sdk-token`
4. `COMEDY_SDK_TOKEN` environment variable
5. `<COMEDY_DATA>/sdk-token` or the default platform Comedy Harness data directory

## Quick Start

```js
import { ComedyClient } from './sdk/js/index.mjs';

const client = new ComedyClient({
  baseUrl: 'http://127.0.0.1:7777',
  // dataDir: process.env.COMEDY_DATA,
});

const session = await client.createSession({
  title: 'Automated check',
  workspace: process.cwd(),
  model: 'ollama:gemma4:e4b',
  permission: 'reads',
});

for await (const ev of client.prompt(session.id, 'Summarize README.md and run the unit tests.')) {
  if (ev.type === 'permission_request') {
    console.log('Approving tool:', ev.tool_name, ev.input);
    await client.approve(session.id, ev.id, { allow: true });
  } else if (ev.type === 'assistant') {
    console.log(ev.text);
  } else if (ev.type === 'result') {
    console.log('Done:', ev.result);
  }
}
```

## API

- `client.info()` — server version, allowed SDK routes, active session count
- `client.createSession({ title, workspace, model, mode, effort, permission })` — create a session
- `client.listSessions()` — list sessions with active/running status
- `client.getSession(id)` — read a session and any pending approvals
- `client.deleteSession(id)` — stop runner and delete session
- `client.prompt(id, text, opts)` — async iterator of SSE events (`stream_event`, `assistant`, `tool_use`, `tool_result`, `permission_request`, `result`)
- `client.promptSync(id, text, opts)` — wait for the full turn and return `{ result, events, usage }`
- `client.steer(id, message, { mode: 'steer' | 'queue' | 'interrupt' })` — inject guidance mid-turn or queue a follow-up
- `client.streamEvents(id, { since, signal })` — subscribe to the session's live SSE event stream
- `client.approve(id, requestId, { allow, always })` — approve or deny a `permission_request`
- `client.cancel(id)` — interrupt the active turn
- `client.listCheckpoints(id)` — list file checkpoints for a session
- `client.rewind(id, { turn, file, dryRun, force })` — restore file checkpoints
- `client.exportSession(id, { format: 'json' | 'md', sanitize })` — export conversation JSON or Markdown
