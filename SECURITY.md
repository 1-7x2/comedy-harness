# Security policy

## Reporting a problem

Please don't report security problems in a public issue, pull request or discussion.

Report them privately instead: open the repository's **Security** tab and press **Report a vulnerability**, or go straight to [the private report form](https://github.com/1-7x2/comedy-harness/security/advisories/new). Only the maintainer sees the report.

Please include:

- what the problem is and what someone could do with it
- the steps to reproduce it (a small example project, a prompt, or a page that shows it)
- the version or commit you used, your OS, and whether it was the desktop app, the browser version or the terminal CLI

Comedy Harness is a one-person project, so replies are best effort. You'll get an answer once the report has been read. If it leads to a fix, you can be credited in the advisory.

## What counts

Comedy Harness runs AI agents on your own computer, so these matter most:

- an AI action that runs without the approval its permission preset asks for (commands, file writes outside the allowed folders, downloads, browser actions, computer use)
- a way around the server's hard limits, the Sandbox, the Download Guard or a project folder's trust check
- text from a web page, file, tool result or MCP server that makes the AI act on it as an instruction without asking you
- API keys, tokens or sign-ins leaving the PC they were saved on, ending up in an export, or readable by a page or another user
- the local server or the desktop app's bridge reachable by other sites, other machines on the network or other users on the PC
- a problem in the setups, the self-updater or `update.bat` that could install something that isn't Comedy Harness

Problems in a model's own answers (a model that is wrong or rude) and in other projects that Comedy Harness only talks to (Ollama, a provider's API, an MCP server you added) belong with those projects.

## Supported versions

Fixes go into `main` and the next release. Only the latest release is supported.
