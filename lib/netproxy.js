// Loopback HTTP / HTTPS CONNECT proxy enforcing Comedy Harness's Internet policy (Off / Allowlist / On)
// for sandboxed commands (Step 37).
//
// Honest limitation: this proxy is enforced via HTTP_PROXY / HTTPS_PROXY / ALL_PROXY / NO_PROXY environment
// variables. Proxy-aware tools (curl, git, npm, pip, node fetch with proxy, PowerShell Invoke-WebRequest, etc.)
// route through it and are blocked according to the policy, whereas programs that open raw TCP/UDP sockets
// ignoring proxy environment variables are NOT blocked at the Windows OS network layer without an AppContainer
// / Windows Filtering Platform (WFP) helper.
import http from 'node:http';
import net from 'node:net';

export const NETPROXY_LIMITATION_NOTE = 'Enforces Internet policy (Off/Allowlist/On) for proxy-aware programs via HTTP_PROXY/HTTPS_PROXY/ALL_PROXY. Programs that ignore proxy environment variables and open direct sockets are not blocked at the Windows OS level without an AppContainer/WFP helper.';

const CLOUD_METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.goog',
  '100.100.100.200',
  'fd00:ec2::254',
]);

function ipv4FromMapped(h) {
  const mDotted = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i.exec(h);
  if (mDotted) return mDotted[1];
  const mHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(h);
  if (mHex) {
    const hi = parseInt(mHex[1], 16);
    const lo = parseInt(mHex[2], 16);
    return `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
  }
  return '';
}

export function normalizeHost(raw) {
  let h = String(raw || '').trim().toLowerCase();
  if (!h) return '';
  if (h.startsWith('[')) {
    const end = h.indexOf(']');
    if (end > 0) h = h.slice(1, end);
  } else if (h.includes(':') && h.indexOf(':') === h.lastIndexOf(':')) {
    h = h.slice(0, h.indexOf(':'));
  }
  h = h.replace(/\.+$/, '');
  // Canonicalize decimal/octal/hex IPv4 and expanded/mapped IPv6 forms via WHATWG URL parsing.
  try {
    const canon = new URL(`http://${h.includes(':') ? `[${h}]` : h}`).hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
    if (canon) h = canon;
  } catch { /* keep cleaned host */ }
  return ipv4FromMapped(h) || h;
}

export function isLoopbackHost(host) {
  const h = normalizeHost(host);
  return h === 'localhost' || h.endsWith('.localhost') || h === '::1' || h === '::' || h === '0.0.0.0' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h);
}

export function hostMatchesAllowlist(host, allowlist = []) {
  const h = normalizeHost(host);
  if (!h) return false;
  for (const raw of Array.isArray(allowlist) ? allowlist : []) {
    const d = normalizeHost(String(raw || '').replace(/^\*\./, '').replace(/^https?:\/\//i, '').split('/')[0]);
    if (!d) continue;
    if (h === d || h.endsWith(`.${d}`)) return true;
  }
  return false;
}

// Decide whether a target host:port is permitted under { mode: 'off'|'allowlist'|'on', allowlist, blockedPorts }.
export function isHostAllowed(rawHost, { mode = 'off', allowlist = [], port = 0, selfPort = 0 } = {}) {
  const host = normalizeHost(rawHost);
  if (!host) return { allowed: false, reason: 'missing host' };
  if (CLOUD_METADATA_HOSTS.has(host)) return { allowed: false, reason: `cloud metadata host ${host} is always blocked` };
  if (selfPort && Number(port) === Number(selfPort) && isLoopbackHost(host)) {
    return { allowed: false, reason: 'Comedy Harness local server is blocked from sandboxed commands' };
  }
  const m = mode === 'on' || mode === 'allowlist' ? mode : 'off';
  if (m === 'off') return { allowed: false, reason: `Internet policy is Off (${host} blocked)` };
  if (m === 'allowlist') {
    if (hostMatchesAllowlist(host, allowlist)) return { allowed: true, reason: '' };
    return { allowed: false, reason: `${host} is not on the allowlisted domains` };
  }
  return { allowed: true, reason: '' };
}

// Environment variables to inject into sandboxed child processes.
export function proxyEnv(proxyUrl, { mode = 'off', allowlist = [] } = {}) {
  if (!proxyUrl) return {};
  const m = mode === 'on' || mode === 'allowlist' ? mode : 'off';
  // In Off mode, leave NO_PROXY empty so proxy-aware clients don't bypass the proxy.
  // In Allowlist mode, only bypass loopback if explicitly allowlisted.
  let noProxy = '';
  if (m === 'on') {
    noProxy = 'localhost,127.0.0.1,::1';
  } else if (m === 'allowlist') {
    const loop = ['localhost', '127.0.0.1', '::1'].filter((h) => hostMatchesAllowlist(h, allowlist));
    noProxy = loop.join(',');
  }
  return {
    HTTP_PROXY: proxyUrl,
    HTTPS_PROXY: proxyUrl,
    ALL_PROXY: proxyUrl,
    http_proxy: proxyUrl,
    https_proxy: proxyUrl,
    all_proxy: proxyUrl,
    NO_PROXY: noProxy,
    no_proxy: noProxy,
  };
}

function parseAuthority(authority, defaultPort = 443) {
  const s = String(authority || '').trim();
  if (!s) return { host: '', port: defaultPort };
  if (s.startsWith('[')) {
    const end = s.indexOf(']');
    if (end > 0) {
      const host = s.slice(1, end);
      const rest = s.slice(end + 1);
      const port = rest.startsWith(':') ? Number(rest.slice(1)) || defaultPort : defaultPort;
      return { host, port };
    }
  }
  const idx = s.lastIndexOf(':');
  if (idx > 0 && /^\d+$/.test(s.slice(idx + 1))) {
    return { host: s.slice(0, idx), port: Number(s.slice(idx + 1)) || defaultPort };
  }
  return { host: s, port: defaultPort };
}

// Create and start a loopback HTTP / HTTPS CONNECT proxy bound strictly to 127.0.0.1:0.
export function createNetProxy({
  mode = 'off',
  allowlist = [],
  selfPort = 0,
  getPolicy = null,
  onDecision = null,
  timeoutMs = 30000,
} = {}) {
  let currentMode = mode;
  let currentAllowlist = Array.isArray(allowlist) ? [...allowlist] : [];
  let port = 0;
  let closed = false;
  const sockets = new Set();

  const resolvePolicy = () => {
    if (typeof getPolicy === 'function') {
      const p = getPolicy() || {};
      return {
        mode: p.mode || currentMode,
        allowlist: Array.isArray(p.allowlist) ? p.allowlist : currentAllowlist,
        selfPort: p.selfPort ?? selfPort,
      };
    }
    return { mode: currentMode, allowlist: currentAllowlist, selfPort };
  };

  const server = http.createServer((req, res) => {
    let targetUrl;
    try {
      targetUrl = /^[a-z][a-z0-9+.-]*:\/\//i.test(req.url || '')
        ? new URL(req.url)
        : new URL(req.url || '/', `http://${req.headers.host || 'invalid.invalid'}`);
    } catch {
      res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8', 'x-comedy-proxy': 'bad-request' });
      res.end('Bad proxy request URL.\n');
      return;
    }

    if (targetUrl.protocol !== 'http:') {
      res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8', 'x-comedy-proxy': 'unsupported-scheme' });
      res.end('Only http:// forward requests or CONNECT tunnels are supported.\n');
      return;
    }

    const targetPort = Number(targetUrl.port) || 80;
    const pol = resolvePolicy();
    const verdict = isHostAllowed(targetUrl.hostname, { ...pol, port: targetPort });
    onDecision?.({ method: req.method, host: targetUrl.hostname, port: targetPort, url: targetUrl.href, ...verdict });

    if (!verdict.allowed) {
      res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8', 'x-comedy-proxy': 'blocked' });
      res.end(`Blocked by Comedy Harness sandbox proxy: ${verdict.reason}\n`);
      return;
    }

    const fwdHeaders = { ...req.headers };
    delete fwdHeaders['proxy-connection'];
    delete fwdHeaders['proxy-authorization'];
    fwdHeaders.host = targetUrl.host;

    const up = http.request({
      hostname: targetUrl.hostname,
      port: targetPort,
      method: req.method,
      path: `${targetUrl.pathname}${targetUrl.search}`,
      headers: fwdHeaders,
      timeout: timeoutMs,
    }, (upRes) => {
      res.writeHead(upRes.statusCode || 502, upRes.headers);
      upRes.pipe(res);
    });
    up.on('timeout', () => up.destroy(new Error('Upstream timed out')));
    up.on('error', (err) => {
      if (!res.headersSent) {
        res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8', 'x-comedy-proxy': 'upstream-error' });
        res.end(`Proxy upstream error: ${err.message}\n`);
      } else {
        try { res.end(); } catch { /* gone */ }
      }
    });
    req.pipe(up);
  });

  server.on('connection', (sock) => {
    sockets.add(sock);
    sock.on('close', () => sockets.delete(sock));
  });

  server.on('connect', (req, clientSock, head) => {
    sockets.add(clientSock);
    clientSock.on('close', () => sockets.delete(clientSock));

    const { host, port: targetPort } = parseAuthority(req.url, 443);
    if (!Number.isInteger(targetPort) || targetPort < 1 || targetPort > 65535) {
      try {
        clientSock.end('HTTP/1.1 400 Bad Request\r\nContent-Type: text/plain; charset=utf-8\r\nX-Comedy-Proxy: bad-port\r\nConnection: close\r\n\r\nInvalid CONNECT port.\r\n');
      } catch { /* gone */ }
      return;
    }
    const pol = resolvePolicy();
    const verdict = isHostAllowed(host, { ...pol, port: targetPort });
    onDecision?.({ method: 'CONNECT', host, port: targetPort, ...verdict });

    if (!verdict.allowed) {
      try {
        clientSock.end(
          `HTTP/1.1 403 Forbidden\r\nContent-Type: text/plain; charset=utf-8\r\nX-Comedy-Proxy: blocked\r\nConnection: close\r\n\r\nBlocked by Comedy Harness sandbox proxy: ${verdict.reason}\r\n`,
        );
      } catch { /* gone */ }
      return;
    }

    let upstream;
    try {
      upstream = net.connect(targetPort, host);
    } catch (err) {
      try { clientSock.end(`HTTP/1.1 400 Bad Request\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\nProxy connect error: ${err.message}\r\n`); } catch { /* gone */ }
      return;
    }
    sockets.add(upstream);
    upstream.on('close', () => sockets.delete(upstream));
    upstream.setTimeout(timeoutMs);

    const teardown = () => {
      try { clientSock.destroy(); } catch { /* gone */ }
      try { upstream.destroy(); } catch { /* gone */ }
    };

    upstream.once('connect', () => {
      try {
        clientSock.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        if (head && head.length) upstream.write(head);
        upstream.pipe(clientSock);
        clientSock.pipe(upstream);
      } catch {
        teardown();
      }
    });
    upstream.once('timeout', teardown);
    upstream.once('error', (err) => {
      try {
        if (clientSock.writable) {
          clientSock.end(`HTTP/1.1 502 Bad Gateway\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\nProxy connect error: ${err.message}\r\n`);
        }
      } catch { /* gone */ }
      teardown();
    });
    clientSock.once('error', teardown);
  });

  const start = () => new Promise((resolve, reject) => {
    if (closed) return reject(new Error('Proxy is already closed.'));
    if (port) return resolve({ port, url: `http://127.0.0.1:${port}` });
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      port = server.address().port;
      server.unref?.();
      resolve({ port, url: `http://127.0.0.1:${port}` });
    });
  });

  const close = () => new Promise((resolve) => {
    closed = true;
    for (const s of sockets) { try { s.destroy(); } catch { /* gone */ } }
    sockets.clear();
    if (!port) return resolve();
    port = 0;
    server.close(() => resolve());
  });

  const closeSync = () => {
    closed = true;
    for (const s of sockets) { try { s.destroy(); } catch { /* gone */ } }
    sockets.clear();
    try { server.close(); } catch { /* gone */ }
    port = 0;
  };

  return {
    start,
    close,
    closeSync,
    get port() { return port; },
    get url() { return port ? `http://127.0.0.1:${port}` : ''; },
    setPolicy({ mode: m, allowlist: al } = {}) {
      if (m) currentMode = m;
      if (Array.isArray(al)) currentAllowlist = [...al];
    },
    env() {
      const pol = resolvePolicy();
      return proxyEnv(port ? `http://127.0.0.1:${port}` : '', pol);
    },
  };
}

// Pool of loopback proxies keyed by policy signature so sandboxed commands with different Internet policies
// reuse at most one proxy per active policy and clean up cleanly on process exit.
export function createNetProxyPool({ selfPort = 0 } = {}) {
  const pool = new Map(); // sig -> Promise<proxy>
  const live = new Set();

  const keyFor = (mode, allowlist = []) => {
    const m = mode === 'on' || mode === 'allowlist' ? mode : 'off';
    const al = m === 'allowlist' ? [...new Set((allowlist || []).map((d) => normalizeHost(d)).filter(Boolean))].sort().join(',') : '';
    return `${m}|${al}`;
  };

  return {
    async envFor({ mode = 'off', allowlist = [], currentSelfPort = selfPort } = {}) {
      const m = mode === 'on' || mode === 'allowlist' ? mode : 'off';
      if (m === 'on') return {};
      const key = keyFor(m, allowlist);
      let p = pool.get(key);
      if (!p) {
        const proxy = createNetProxy({ mode: m, allowlist, selfPort: currentSelfPort });
        p = proxy.start().then(() => { live.add(proxy); return proxy; }).catch((err) => { pool.delete(key); throw err; });
        pool.set(key, p);
      }
      const proxy = await p;
      return proxy.env();
    },
    async stopAll() {
      const all = [...live];
      live.clear();
      pool.clear();
      await Promise.all(all.map((x) => x.close().catch(() => {})));
    },
    stopAllSync() {
      for (const x of live) x.closeSync();
      live.clear();
      pool.clear();
    },
  };
}
