<p align="center">
  <a href="../zh-CN/permissions.md">中文（简体）</a> |
  <a href="../en/permissions.md">English</a> |
  <a href="../fr/permissions.md">Français</a> |
  <a href="../de/permissions.md">Deutsch</a> |
  <a href="../id/permissions.md">Bahasa Indonesia</a> |
  <a href="../ja/permissions.md">日本語</a> |
  <a href="../ko/permissions.md">한국어</a> |
  <a href="../pt/permissions.md">Português</a> |
  <a href="../ru/permissions.md">Русский</a> |
  <a href="../es/permissions.md">Español</a>
</p>

[← Comedy Harness](../../README.md) · [All pages](README.md)

# Permissions and safety

What the AI may do without asking, the server's hard limits, the Sandbox, your own rules, trusting a project folder, and the desktop app's own safety.

**Contents:** [Permissions: hard limits, the Sandbox and your own rules](#permissions-hard-limits-the-sandbox-and-your-own-rules) · [Trusting a project folder](#trusting-a-project-folder) · [Approve from your phone](#approve-from-your-phone) · [Desktop app safety](#desktop-app)

<a id="permissions-hard-limits-the-sandbox-and-your-own-rules"></a>

## Permissions: hard limits, the Sandbox and your own rules

The approval cards ask before a tool runs; these limits hold whatever was asked or approved, on the server, for the app, helpers, automations, the Terms tab and the CLI alike (`lib/accessrules.js` `toolLimits`, `public/permrules.js`):

- **What stays inside Comedy Harness asks nobody**, because it changes nothing on your PC: its Browser tab, its memory, its automations (only deleting one asks), helpers, code in the closed box, and a new picture, sound or document in its own folder. **Ask Every Time** still asks. What always asks, whatever you picked: a tool that an AI made, buying, sending or deleting on a website, changing a setting, deleting a chat, and downloads. Permissions, the sandbox, keys and server addresses are never changed by the AI, not even with your OK.
- **Permission Rules** (Permissions pill → Allowlists & Denylists, for everything or per project), one per line: `deny read_file(**/.env)`, `deny edit_file(src/legacy/**)`, `ask run_command(git push*)` (asks even in Turbo), `allow run_command(npm test)` (runs without asking), `deny web_fetch(domain:example.com)`, `ask mcp_github_*`. The pattern is checked against the command, the file path (relative to the project, or full), the address or the search, depending on the tool. Deny wins over ask, ask over allow; downloads still ask, and an allow never lifts the Sandbox or the denylist.
- **The command denylist always blocks**, approved or not, and matches whole phrases: `format` stops `format D:` but not `git log --format` or `Format-Table`.
- **Sandbox is real now** (it used to behave exactly like Workspace). Files outside the working folder are neither read nor written (folders you added to the chat can still be read); commands may not name paths outside it (Windows and installed programs are fine), climb out with `..`, reach the home folder, run as administrator, or change the registry, services, scheduled tasks, the firewall or Windows Defender; and they run without the API keys, tokens and passwords in Comedy Harness's environment. Files that look like secrets (`.env`, `*.pem`, `*.key`, `id_rsa`, `credentials.json`…; `.env.example` and public keys are fine) are neither read nor written by the AI in this preset. The Download Guard still asks.
- **The operating system's own sandbox, on top** (Settings → Permissions → Operating System Sandbox; `lib/sandbox.js`). On Windows, Sandbox-preset commands run as a separate local user, `ComedySandbox`, with few rights: it reaches only the project folders it was given and is denied the project's secret files, and cannot read your own files. Creating it needs administrator rights once (**Set Up (administrator)**: you answer Windows' UAC prompt; its random password is sealed with DPAPI), which also switches the OS sandbox on (Remove switches it off); a notice under the setting says what changes when it is on, and **Test** checks that a command in it cannot read your home folder. In PowerShell the project shows as the drive `ComedyWork:\` (PowerShell, as that user, may not look at the folders above the project, which are yours). It does not block the network on Windows. On Linux it is bubblewrap (the system read-only, the home folder hidden except toolchains like nvm or cargo, only the project writable, secret files hidden, no network when Internet is Off); on macOS sandbox-exec with the same profile. `comedy sandbox install|uninstall|test` does the same in the terminal.
- **Secrets in Commands** outside the Sandbox preset (Settings → Permissions): passed on (the default), masked (the variable is there, its value is a placeholder) or removed. A proxy that swaps masked values back in for chosen sites is left out on purpose: for HTTPS it would need a root certificate trusted by every program (a system change), and it would let Comedy Harness read all of their traffic.
- **Internet Off really is off** for the AI's web tools (the server refuses them too), and **Some Sites** asks for any other site.
- **The AI's web tools never open Comedy Harness itself** (its API runs commands and holds your chats), nor link-local or cloud-metadata addresses, also through redirects. Local servers the AI started (`localhost:3000`) still open. Every API call needs the app's own header, reads included, so a page or program that only knows the address can't read chats.
- **More downloads are caught**: `irm`/`Invoke-RestMethod`, `WebClient.DownloadFile`, `certutil -urlcache`, anything piped into a shell (`curl … | sh`, `irm … | iex`), `uvx`/`pipx`/`Install-Module`, and a `.js`/`.py`/`.sh` script that installs packages or saves something it fetched.

<a id="trusting-a-project-folder"></a>

## Trusting a project folder

A folder's own setup (`.mcp.json` servers, `.comedy/hooks.json`, project extensions, a skill's `!command` lines, `.comedy/launch.json`, project rules) can run commands on your PC, so it doesn't load until you trust the folder (`lib/trust.js`). A folder in your Projects list, or one whose items you already approved, counts as trusted.

- **Four states:** trusted (kept in `trust.json` in the data folder), session (until restart), restricted (read-only: no project setup, no file writes or commands in that folder) and untrusted (not decided yet).
- **Terminal CLI:** the first time you open an unknown folder it lists what the folder contains and asks `[y]es permanently / [s]ession only / [r]estricted read-only`. `--trust` says yes up front. `comedy trust [path]` trusts a folder, and `comedy trust list`, `status`, `session`, `restrict` and `revoke` (each with an optional path) manage the list.
- **Server:** `GET /api/trust?workspace=<folder>` says whether the folder `needsPrompt`, and `POST /api/trust` (`workspace`, `state` or `action: "revoke"`) sets it.
- **App:** the first message in such a folder asks: **Trust Permanently**, **Trust Until the App Closes** or **Restricted (read-only)**. Settings → Permissions → **Trusted Folders…** lists them with **Revoke Trust**.
- **Saved keys.** `GET /api/keyring/status` says whether keys can be sealed on this system; if not, it has a `warning` (for example with `COMEDY_PLAIN_KEYS=1` keys stay in plain text in `settings.json`), which Settings → Models & Keys shows.

<a id="approve-from-your-phone"></a>

## Approve from your phone

Off by default (Settings → Permissions → **Approve from Your Phone**); turning it on opens a port on your home network (`lib/phone.js`, `lib/phonealerts.js`). No account, and nothing goes through the internet.

- **Pair once:** scan the QR code, or open the address on the phone and type the 6-digit code. The page shows the AI’s requests with **Allow** and **Deny** while it is open, and the chat they come from. Questions the AI asks you stay in the app. Pairing the same phone again keeps its one entry, you can rename it in Settings, and **Forget This Pairing** on the phone takes it off your PC’s list too.
- **Notifications (Android):** a browser can’t show notifications from a home network, so the free, open-source [ntfy](https://ntfy.sh) app does it, without an account. The phone’s page has the two steps: install it, then press **Connect ntfy**. From then on each request is a notification with **Allow** and **Deny** on it, sent straight from your PC to the phone, and it goes away once it is answered anywhere.
- **If none comes:** Settings shows for each phone whether notifications are on, and the phone’s page can send a test. Let ntfy run in the background (some phones put apps to sleep), and press **Connect ntfy** again when your PC got a new address.
- **On iPhone and iPad** ntfy can’t get notifications straight from a PC, so requests show only while the page is open.
- **Same Wi-Fi only**, unless you use a private network app such as Tailscale. The connection is plain HTTP: use it at home, not on public Wi-Fi.
- **Comedy Chat on Your Phone** is a switch of its own, with codes of its own: it lets the [Android app](install.md#comedy-chat-the-android-app) use the models on your PC, and nothing else. A phone paired for one of the two can’t do the other.

<a id="desktop-app"></a>

## Desktop app safety

- The page talks to the window through a small preload bridge (`electron/preload.cjs`: window buttons, the folder picker), checked to come from the app's own page; before, it sent console messages any frame on the page could also write.
- A Content-Security-Policy: scripts only from Comedy Harness itself, nothing fetched from or sent to other sites, no plugins. HTML artifacts and MCP Apps open from the app's own `comedy-art://` scheme in the desktop app (the preview address in a browser), another origin with its own strict policy.
- The hidden window that opens pages for the AI has its own in-memory session (none of the app's storage, cookies gone on close), may not open Comedy Harness's address, and is granted no camera, microphone or location.
- **Windows' own folder picker** in the desktop app.
- **Notifications**: when a reply finishes or needs your OK while the window is in the background (Settings → General turns it off).
- Background tasks the AI started (dev servers, watchers) are stopped when Comedy Harness closes; they used to keep running and hold their ports.

---

← [Environments, Git and GitHub](git.md) · [All pages](README.md) · [Terminal CLI and commands](cli.md) →
