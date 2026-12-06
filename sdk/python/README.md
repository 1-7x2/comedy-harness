# Comedy Harness Python SDK

Zero-dependency Python 3.9+ client (standard library only) for the local Comedy Harness HTTP + SSE API.

## Quick Start

```python
from comedy_client import ComedyClient

client = ComedyClient(base_url="http://127.0.0.1:7777")
session = client.create_session(
    title="Python automation",
    workspace=".",
    model="ollama:gemma4:e4b",
    permission="reads",
)

for ev in client.prompt(session["id"], "Inspect README.md and summarize it."):
    if ev.get("type") == "permission_request":
        client.approve(session["id"], ev["id"], allow=True)
    elif ev.get("type") == "assistant":
        print(ev.get("text", ""))
    elif ev.get("type") == "result":
        print("Finished:", ev.get("result", ""))
```

## Authentication

Reads the per-instance bearer token from:
1. `token="..."` argument
2. `token_file="..."` argument
3. `<data_dir>/sdk-token`
4. `COMEDY_SDK_TOKEN` environment variable
5. `<COMEDY_DATA>/sdk-token` or the platform default Comedy Harness data directory

## Methods

Both `snake_case` and `camelCase` method names are provided:
- `create_session` / `createSession`
- `list_sessions` / `listSessions`
- `get_session` / `getSession`
- `delete_session` / `deleteSession`
- `prompt` (yields SSE events as dicts) and `prompt_sync` / `promptSync`
- `steer`
- `cancel`
- `stream_events` / `streamEvents`
- `approve`
- `list_checkpoints` / `listCheckpoints`
- `rewind`
- `export_session` / `exportSession`
