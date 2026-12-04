---
name: security-review
description: Security audit of the pending changes on the current branch or a GitHub pull request (injection, path traversal, SSRF, auth bypass, leaked secrets, unsafe deserialization, risky dependencies), reporting only exploitable findings with concrete remediations.
autoinvoke: true
---

# Security review

Find holes an attacker could really use in **this change**. Report them; do not edit files unless asked.
High signal beats long lists: one real injection is worth more than ten theoretical warnings.

## 1. Scope the change

- Local branch: `run_command` `git diff main...HEAD` and `git diff` for uncommitted work.
- Pull request: `github_prs` for the PR's diff and files (fallback: `gh pr diff 123`).
- List every place where **outside input enters**: HTTP params, bodies, headers, cookies, file uploads, CLI
  args, environment, files read from disk, messages from other processes, LLM output, webhook payloads.

## 2. Trace input to sinks

For each input, follow it with `search_files` and `read_file` until it reaches a dangerous sink:

| Risk | Sinks to look for | Safe pattern |
|---|---|---|
| Command injection | `exec`, `spawn` with `shell: true`, `os.system`, `subprocess(..., shell=True)`, backticks | argument arrays, no shell, allow-list values |
| SQL / NoSQL injection | string-built queries, `$where`, raw ORM calls | parameterized queries |
| XSS / HTML injection | `innerHTML`, `dangerouslySetInnerHTML`, `v-html`, unescaped templates, `href` with `javascript:` | `textContent`, escaping, URL scheme checks |
| Template injection | user text compiled as a template (`render_template_string`, `eval`, `new Function`) | fixed templates, data as variables |
| Path traversal | `path.join(base, userPath)`, archive extraction, `sendFile` | `resolve` then check it stays inside `base`; reject `..` and absolute paths |
| SSRF | `fetch`/`axios`/`requests` to a user-given URL | allow-list hosts; block `127.0.0.1`, `localhost`, `169.254.169.254`, private ranges, redirects to them |
| Unsafe deserialization | `pickle.loads`, `yaml.load` (unsafe), `unserialize`, `BinaryFormatter`, `eval(JSON)` | safe loaders, JSON only |
| Prototype pollution | deep merge of user objects, `obj[userKey] = …` | block `__proto__`, `constructor`, `prototype` |

## 3. Check access and secrets

- **Auth**: every new route or action checks who the caller is *and* whether they may touch *this* record
  (IDOR). Look for checks done only in the UI, or skipped on one code path.
- **Permissions**: a new flag, setting or tool that widens what runs without asking.
- **Secrets**: keys, tokens, passwords or private URLs in the diff, in logs, in error messages, in client
  bundles, or committed `.env` files. `search_files` for `api_key`, `secret`, `token`, `password`, `BEGIN PRIVATE KEY`.
- **Crypto**: `Math.random` for tokens, MD5/SHA1 for passwords, hard-coded IVs, comparing secrets with `==`
  instead of a constant-time compare, disabled TLS verification.
- **Web**: CORS `*` with credentials, missing CSRF protection on cookie-auth forms, open redirects.

## 4. Dependencies

For new or bumped packages in the diff: is the name spelled right (typosquatting)? Is it maintained? Does it add
install scripts? Run the ecosystem's audit when available (`npm audit --omit=dev`, `pip-audit`, `cargo audit`)
and report only advisories that reach code this project actually uses.

## 5. Report

Only findings with a concrete exploit path. Most severe first:

```
[critical] server/files.js:88 — path traversal in GET /download
Exploit: GET /download?name=../../.ssh/id_rsa returns any file the server can read.
Fix: const p = path.resolve(ROOT, name); if (!p.startsWith(ROOT + path.sep)) return 403;
```

Severity: **critical** (remote, no auth, data or code execution), **high**, **medium**, **low**. If a finding
depends on an assumption (for example "if this route is public"), state it. End with what you covered and what
you did not (for example "frontend bundle not reviewed"). If you find no real issue, say so plainly.

**Never** run an exploit against a live or third-party system, and never print a found secret in full: show the
first four characters and where it is, and tell the user to rotate it.
