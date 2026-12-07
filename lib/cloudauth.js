// Cloud provider authentication & transports (zero npm dependencies; pure node:crypto):
//   1. AWS Bedrock: SigV4 request signing, credentials from settings / env vars / ~/.aws/credentials profile /
//      AWS_BEARER_TOKEN_BEDROCK, Converse & ConverseStream (AWS EventStream binary framing) -> OpenAI SSE/JSON.
//   2. Google Vertex AI: Application Default Credentials (service-account JSON -> RS256 JWT -> OAuth2 token via
//      node:crypto, authorized_user ADC refresh, or `gcloud auth print-access-token` if gcloud is on PATH),
//      Anthropic-on-Vertex (rawPredict/streamRawPredict) & Gemini-on-Vertex (generateContent/streamGenerateContent).
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { toAnthropic, parseArgs, EFFORT_BUDGET, EFFORT_LEVELS } from '../public/wire.js';

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sha256Hex = (data) => crypto.createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();
const hmacHex = (key, data) => crypto.createHmac('sha256', key).update(data).digest('hex');

// -------------------------------------------------------------------- AWS SigV4 (pure node:crypto)

export function encodeRfc3986(str) {
  return encodeURIComponent(String(str)).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

// Normalize a URL pathname per RFC 3986 / AWS SigV4 (resolving "." and ".." segments) and URI-encode segments.
// Non-S3 services (including Bedrock & IAM) double-encode already percent-encoded path segments.
export function canonicalizeAwsPath(rawPathname, { doubleEncode = true } = {}) {
  const raw = String(rawPathname || '/');
  if (!raw || raw === '/') return '/';
  const trailingSlash = raw.length > 1 && raw.endsWith('/');
  const segments = raw.split('/');
  const resolved = [];
  for (const seg of segments) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') { resolved.pop(); continue; }
    resolved.push(seg);
  }
  const encoded = resolved.map((seg) => {
    if (doubleEncode) {
      // Decode any existing valid %XX sequences once, encode once to canonical wire form, then encode again for SigV4.
      let decoded = seg;
      try { decoded = decodeURIComponent(seg); } catch { /* keep raw if malformed */ }
      return encodeRfc3986(encodeRfc3986(decoded));
    }
    let decoded = seg;
    try { decoded = decodeURIComponent(seg); } catch { /* keep raw */ }
    return encodeRfc3986(decoded);
  });
  let out = `/${encoded.join('/')}`;
  if (trailingSlash && !out.endsWith('/')) out += '/';
  return out;
}

export function canonicalizeAwsQuery(rawSearch) {
  const s = String(rawSearch || '').replace(/^\?/, '');
  if (!s) return '';
  const pairs = [];
  for (const part of s.split('&')) {
    if (part === '') continue;
    const eq = part.indexOf('=');
    const rk = eq >= 0 ? part.slice(0, eq) : part;
    const rv = eq >= 0 ? part.slice(eq + 1) : '';
    let dk = rk; let dv = rv;
    try { dk = decodeURIComponent(rk.replace(/\+/g, ' ')); } catch { /* keep raw */ }
    try { dv = decodeURIComponent(rv.replace(/\+/g, ' ')); } catch { /* keep raw */ }
    pairs.push([encodeRfc3986(dk), encodeRfc3986(dv)]);
  }
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  return pairs.map(([k, v]) => `${k}=${v}`).join('&');
}

export function formatAmzDate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return d.toISOString().replace(/[:-]|\.\d{3}/g, '');
}

function normalizeHeaderValue(val) {
  return String(val ?? '').trim().replace(/[ \t]+/g, ' ');
}

export function deriveAwsSigningKey(secretAccessKey, dateStamp, region, service) {
  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  return hmac(kService, 'aws4_request');
}

// Sign an HTTP request using AWS Signature Version 4.
// Returns { headers, authorization, amzDate, credentialScope, canonicalRequest, canonicalRequestHash, stringToSign, signature, signedHeaders }.
export function signAwsV4({
  method = 'GET',
  url,
  headers = {},
  body = '',
  accessKeyId,
  secretAccessKey,
  sessionToken = '',
  region = 'us-east-1',
  service = 'bedrock',
  amzDate,
  date,
  doubleEncodePath,
  includePayloadHashHeader = false,
} = {}) {
  if (!accessKeyId || !secretAccessKey) throw new Error('AWS accessKeyId and secretAccessKey are required for SigV4 signing.');
  const u = new URL(url);
  const ts = amzDate || formatAmzDate(date || new Date());
  const dateStamp = ts.slice(0, 8);
  const bodyBuf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body ?? ''), 'utf8');
  const payloadHash = sha256Hex(bodyBuf);

  // Collect and normalize headers (merge duplicates by comma in insertion order).
  const lowerMap = new Map();
  const addHdr = (k, v) => {
    const lk = String(k).toLowerCase();
    if (lk === 'authorization') return;
    const vals = Array.isArray(v) ? v : [v];
    const clean = vals.map(normalizeHeaderValue);
    if (lowerMap.has(lk)) lowerMap.get(lk).push(...clean);
    else lowerMap.set(lk, clean);
  };
  for (const [k, v] of Object.entries(headers || {})) {
    if (v !== undefined && v !== null) addHdr(k, v);
  }
  if (!lowerMap.has('host')) addHdr('host', u.host);
  if (!lowerMap.has('x-amz-date')) addHdr('x-amz-date', ts);
  if (sessionToken && !lowerMap.has('x-amz-security-token')) addHdr('x-amz-security-token', sessionToken);
  if (includePayloadHashHeader && !lowerMap.has('x-amz-content-sha256')) addHdr('x-amz-content-sha256', payloadHash);

  const sortedKeys = [...lowerMap.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${lowerMap.get(k).join(',')}\n`).join('');
  const signedHeaders = sortedKeys.join(';');

  const dbl = doubleEncodePath !== undefined ? doubleEncodePath : service !== 's3';
  const canonicalUri = canonicalizeAwsPath(u.pathname, { doubleEncode: dbl });
  const canonicalQuery = canonicalizeAwsQuery(u.search);
  const canonicalRequest = [
    String(method).toUpperCase(),
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const canonicalRequestHash = sha256Hex(canonicalRequest);
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', ts, credentialScope, canonicalRequestHash].join('\n');
  const signingKey = deriveAwsSigningKey(secretAccessKey, dateStamp, region, service);
  const signature = hmacHex(signingKey, stringToSign);
  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const outHeaders = {};
  for (const [k, vals] of lowerMap.entries()) outHeaders[k] = vals.join(',');
  outHeaders.authorization = authorization;

  return {
    headers: outHeaders,
    authorization,
    amzDate: ts,
    credentialScope,
    canonicalRequest,
    canonicalRequestHash,
    stringToSign,
    signature,
    signedHeaders,
    payloadHash,
  };
}

// -------------------------------------------------------------------- AWS Credentials & INI Parser

export function parseAwsIni(text) {
  const sections = {};
  let current = '';
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;
    const sec = /^\[([^\]]+)\]$/.exec(line);
    if (sec) {
      current = sec[1].trim();
      sections[current] ||= {};
      continue;
    }
    const eq = line.indexOf('=');
    if (eq > 0 && current) {
      const k = line.slice(0, eq).trim().toLowerCase();
      const v = line.slice(eq + 1).trim();
      sections[current][k] = v;
    }
  }
  return sections;
}

function readIniProfile(filePath, profileName, isConfigFile = false) {
  if (!filePath) return null;
  try {
    const text = fs.readFileSync(filePath, 'utf8');
    const sections = parseAwsIni(text);
    if (isConfigFile && profileName !== 'default') {
      return sections[`profile ${profileName}`] || sections[profileName] || null;
    }
    return sections[profileName] || null;
  } catch {
    return null;
  }
}

export function resolveAwsCredentials(config = {}, { env = process.env, homeDir = os.homedir() } = {}) {
  const cfg = config && typeof config === 'object' ? config : {};
  const profile = String(cfg.profile || env.AWS_PROFILE || env.AWS_DEFAULT_PROFILE || 'default').trim();
  const credsFile = cfg.credentialsFile || env.AWS_SHARED_CREDENTIALS_FILE || path.join(homeDir, '.aws', 'credentials');
  const configFile = cfg.configFile || env.AWS_CONFIG_FILE || path.join(homeDir, '.aws', 'config');
  const cfgSection = readIniProfile(configFile, profile, true) || {};
  const credSection = readIniProfile(credsFile, profile, false) || {};
  const region = String(cfg.region || env.AWS_REGION || env.AWS_DEFAULT_REGION || cfgSection.region || credSection.region || 'us-east-1').trim();

  // 1. Bedrock bearer token (settings or AWS_BEARER_TOKEN_BEDROCK)
  const bearer = String(cfg.bearerToken || env.AWS_BEARER_TOKEN_BEDROCK || '').trim();
  if (bearer) {
    return { mode: 'bearer', bearerToken: bearer, region, source: cfg.bearerToken ? 'settings' : 'env:AWS_BEARER_TOKEN_BEDROCK' };
  }

  // 2. Explicit static keys in settings
  if (cfg.accessKeyId && cfg.secretAccessKey) {
    return {
      mode: 'sigv4',
      accessKeyId: String(cfg.accessKeyId).trim(),
      secretAccessKey: String(cfg.secretAccessKey).trim(),
      sessionToken: String(cfg.sessionToken || '').trim(),
      region,
      source: 'settings',
    };
  }

  // 3. Environment variables
  if (env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY) {
    return {
      mode: 'sigv4',
      accessKeyId: String(env.AWS_ACCESS_KEY_ID).trim(),
      secretAccessKey: String(env.AWS_SECRET_ACCESS_KEY).trim(),
      sessionToken: String(env.AWS_SESSION_TOKEN || '').trim(),
      region,
      source: 'env',
    };
  }

  // 4. Shared ~/.aws/credentials profile
  if (credSection.aws_access_key_id && credSection.aws_secret_access_key) {
    return {
      mode: 'sigv4',
      accessKeyId: credSection.aws_access_key_id,
      secretAccessKey: credSection.aws_secret_access_key,
      sessionToken: credSection.aws_session_token || '',
      region,
      profile,
      source: `profile:${profile}`,
    };
  }

  return null;
}

// -------------------------------------------------------------------- AWS EventStream (ConverseStream binary protocol)

const CRC32_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

export function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Encode a single AWS EventStream binary frame (string headers + Buffer/string/JSON payload).
export function encodeEventStreamFrame(headers = {}, payload = '') {
  const hdrChunks = [];
  for (const [name, val] of Object.entries(headers)) {
    const nb = Buffer.from(name, 'utf8');
    const vb = Buffer.from(String(val), 'utf8');
    const b = Buffer.allocUnsafe(1 + nb.length + 1 + 2 + vb.length);
    let o = 0;
    b.writeUInt8(nb.length, o); o += 1;
    nb.copy(b, o); o += nb.length;
    b.writeUInt8(7, o); o += 1; // type 7 = UTF-8 string
    b.writeUInt16BE(vb.length, o); o += 2;
    vb.copy(b, o);
    hdrChunks.push(b);
  }
  const hdrBuf = Buffer.concat(hdrChunks);
  const payBuf = Buffer.isBuffer(payload) ? payload : Buffer.from(typeof payload === 'string' ? payload : JSON.stringify(payload), 'utf8');
  const totalLen = 12 + hdrBuf.length + payBuf.length + 4;
  const frame = Buffer.allocUnsafe(totalLen);
  frame.writeUInt32BE(totalLen, 0);
  frame.writeUInt32BE(hdrBuf.length, 4);
  frame.writeUInt32BE(crc32(frame.subarray(0, 8)), 8);
  hdrBuf.copy(frame, 12);
  payBuf.copy(frame, 12 + hdrBuf.length);
  frame.writeUInt32BE(crc32(frame.subarray(0, totalLen - 4)), totalLen - 4);
  return frame;
}

function parseEventStreamHeaders(buf) {
  const out = {};
  let o = 0;
  while (o < buf.length) {
    const nameLen = buf.readUInt8(o); o += 1;
    const name = buf.subarray(o, o + nameLen).toString('utf8'); o += nameLen;
    const type = buf.readUInt8(o); o += 1;
    switch (type) {
      case 0: out[name] = true; break;
      case 1: out[name] = false; break;
      case 2: out[name] = buf.readInt8(o); o += 1; break;
      case 3: out[name] = buf.readInt16BE(o); o += 2; break;
      case 4: out[name] = buf.readInt32BE(o); o += 4; break;
      case 5: out[name] = Number(buf.readBigInt64BE(o)); o += 8; break;
      case 6: { const len = buf.readUInt16BE(o); o += 2; out[name] = Buffer.from(buf.subarray(o, o + len)); o += len; break; }
      case 7: { const len = buf.readUInt16BE(o); o += 2; out[name] = buf.subarray(o, o + len).toString('utf8'); o += len; break; }
      case 8: out[name] = new Date(Number(buf.readBigInt64BE(o))); o += 8; break;
      case 9: out[name] = buf.subarray(o, o + 16).toString('hex'); o += 16; break;
      default: throw new Error(`Unsupported AWS EventStream header type ${type}`);
    }
  }
  return out;
}

// Async generator decoding AWS EventStream binary frames from a ReadableStream / async iterable of Uint8Array/Buffer.
export async function* decodeEventStream(body) {
  let buf = Buffer.alloc(0);
  const iter = body && typeof body.getReader === 'function'
    ? (async function* () {
        const reader = body.getReader();
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) yield Buffer.from(value);
        }
      })()
    : body;

  for await (const chunk of iter) {
    buf = buf.length ? Buffer.concat([buf, Buffer.from(chunk)]) : Buffer.from(chunk);
    while (buf.length >= 16) {
      const totalLen = buf.readUInt32BE(0);
      const headersLen = buf.readUInt32BE(4);
      if (totalLen < 16 || totalLen > 32 * 1024 * 1024) throw new Error(`Invalid AWS EventStream frame length: ${totalLen}`);
      if (buf.length < totalLen) break;
      const frame = buf.subarray(0, totalLen);
      buf = buf.subarray(totalLen);

      const expectedPreludeCrc = frame.readUInt32BE(8);
      if (crc32(frame.subarray(0, 8)) !== expectedPreludeCrc) throw new Error('AWS EventStream prelude CRC mismatch');
      const expectedMsgCrc = frame.readUInt32BE(totalLen - 4);
      if (crc32(frame.subarray(0, totalLen - 4)) !== expectedMsgCrc) throw new Error('AWS EventStream message CRC mismatch');

      const headers = parseEventStreamHeaders(frame.subarray(12, 12 + headersLen));
      const payloadBuf = frame.subarray(12 + headersLen, totalLen - 4);
      let payload = null;
      if (payloadBuf.length) {
        const txt = payloadBuf.toString('utf8');
        try { payload = JSON.parse(txt); } catch { payload = txt; }
      }
      yield { headers, payload };
    }
  }
}

// -------------------------------------------------------------------- Bedrock Converse Translation & Transport

function bedrockImageBlock(url) {
  const m = /^data:image\/(png|jpeg|jpg|gif|webp);base64,(.*)$/i.exec(String(url || ''));
  if (!m) return { text: '[image]' };
  const fmt = m[1].toLowerCase() === 'jpg' ? 'jpeg' : m[1].toLowerCase();
  return { image: { format: fmt, source: { bytes: m[2] } } };
}

export function toBedrockConverse(payload = {}) {
  const system = [];
  const messages = [];
  const push = (role, blocks) => {
    if (!blocks.length) return;
    const last = messages.at(-1);
    if (last && last.role === role) last.content.push(...blocks);
    else messages.push({ role, content: blocks });
  };

  for (const m of payload.messages || []) {
    if (m.role === 'system') {
      const txt = typeof m.content === 'string' ? m.content : (m.content || []).map((c) => c.text || '').join('\n');
      if (txt.trim()) system.push({ text: txt });
      continue;
    }
    if (m.role === 'user') {
      const parts = Array.isArray(m.content) ? m.content : [{ type: 'text', text: m.content }];
      const blocks = [];
      for (const c of parts) {
        if (c.type === 'image_url') blocks.push(bedrockImageBlock(c.image_url?.url));
        else if (String(c.text || '').trim()) blocks.push({ text: String(c.text) });
      }
      push('user', blocks.length ? blocks : [{ text: '(empty message)' }]);
    } else if (m.role === 'assistant') {
      const blocks = [];
      if (m.content) blocks.push({ text: String(m.content) });
      for (const tc of m.tool_calls || []) {
        const fn = tc.function || tc;
        blocks.push({ toolUse: { toolUseId: String(tc.id || `tc_${blocks.length}`), name: fn.name, input: parseArgs(fn.arguments) } });
      }
      push('assistant', blocks);
    } else if (m.role === 'tool') {
      push('user', [{
        toolResult: {
          toolUseId: String(m.tool_call_id || 'tc_0'),
          content: [{ text: String(m.content || '(no output)') }],
        },
      }]);
    }
  }
  if (messages[0]?.role !== 'user') messages.unshift({ role: 'user', content: [{ text: '(continuing the conversation)' }] });

  const req = { messages };
  if (system.length) req.system = system;

  const inf = {};
  if (payload.max_tokens) inf.maxTokens = Number(payload.max_tokens);
  if (payload.temperature != null) inf.temperature = Number(payload.temperature);
  if (payload.top_p != null) inf.topP = Number(payload.top_p);
  if (payload.stop) inf.stopSequences = Array.isArray(payload.stop) ? payload.stop : [String(payload.stop)];

  if (Array.isArray(payload.tools) && payload.tools.length) {
    req.toolConfig = {
      tools: payload.tools.map((t) => {
        const fn = t.function || t;
        return {
          toolSpec: {
            name: fn.name,
            description: fn.description || fn.name,
            inputSchema: { json: fn.parameters || { type: 'object', properties: {} } },
          },
        };
      }),
    };
  }

  const effort = String(payload.reasoning_effort || '').toLowerCase();
  if (EFFORT_LEVELS.includes(effort) && /claude/i.test(String(payload.model || ''))) {
    const budget = EFFORT_BUDGET[effort];
    req.additionalModelRequestFields = { thinking: { type: 'enabled', budget_tokens: budget } };
    delete inf.temperature;
    if (!inf.maxTokens || inf.maxTokens <= budget) inf.maxTokens = budget + 4096;
  }

  if (Object.keys(inf).length) req.inferenceConfig = inf;
  return req;
}

export function bedrockUsageToOpenAi(u) {
  if (!u || typeof u !== 'object') return null;
  const cached = Number(u.cacheReadInputTokens) || 0;
  const cacheWrite = Number(u.cacheWriteInputTokens) || 0;
  const input = (Number(u.inputTokens) || 0) + cached + cacheWrite;
  const output = Number(u.outputTokens) || 0;
  return {
    prompt_tokens: input,
    completion_tokens: output,
    total_tokens: input + output,
    prompt_tokens_details: { cached_tokens: cached },
    ...(cacheWrite ? { cache_write_tokens: cacheWrite } : {}),
  };
}

export function bedrockConverseToOpenAiJson(json, modelId) {
  const blocks = json?.output?.message?.content || [];
  let text = '';
  let reasoning = '';
  const toolCalls = [];
  for (const b of blocks) {
    if (typeof b.text === 'string') text += b.text;
    else if (b.reasoningContent?.reasoningText?.text) reasoning += b.reasoningContent.reasoningText.text;
    else if (b.toolUse) {
      toolCalls.push({
        id: b.toolUse.toolUseId,
        type: 'function',
        function: { name: b.toolUse.name, arguments: JSON.stringify(b.toolUse.input ?? {}) },
      });
    }
  }
  const usage = bedrockUsageToOpenAi(json?.usage);
  return {
    id: `bedrock_${Date.now().toString(36)}`,
    object: 'chat.completion',
    model: modelId,
    choices: [{
      index: 0,
      message: {
        role: 'assistant',
        content: text || null,
        ...(reasoning ? { reasoning_content: reasoning } : {}),
        ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
      },
      finish_reason: json?.stopReason === 'tool_use' ? 'tool_calls' : 'stop',
    }],
    ...(usage ? { usage } : {}),
  };
}

function makeSseStream(producer) {
  const enc = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      const emit = (obj) => controller.enqueue(enc.encode(`data: ${JSON.stringify(obj)}\n\n`));
      const done = () => controller.enqueue(enc.encode('data: [DONE]\n\n'));
      try {
        await producer(emit);
        done();
      } catch (e) {
        emit({ error: { message: e?.message || String(e) } });
        done();
      } finally {
        controller.close();
      }
    },
  });
}

// Send an OpenAI-style chat payload to AWS Bedrock Converse / ConverseStream and return a fetch-compatible Response
// carrying OpenAI SSE (when payload.stream !== false) or OpenAI JSON (when payload.stream === false).
export async function bedrockRequest(payload, { config = {}, baseUrl = '', env = process.env, homeDir = os.homedir(), fetchImpl = fetch, signal, date } = {}) {
  const creds = resolveAwsCredentials(config, { env, homeDir });
  if (!creds) {
    throw new Error('No AWS Bedrock credentials found. Set AWS_BEARER_TOKEN_BEDROCK, AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY, ~/.aws/credentials, or configure AWS Bedrock in Settings → Models & keys.');
  }
  const modelId = String(payload?.model || '').trim();
  if (!modelId) throw new Error('AWS Bedrock request requires a model ID.');
  const stream = payload?.stream !== false;
  const hostBase = String(baseUrl || config?.baseUrl || `https://bedrock-runtime.${creds.region}.amazonaws.com`).trim().replace(/\/+$/, '');
  const url = `${hostBase}/model/${encodeURIComponent(modelId)}/${stream ? 'converse-stream' : 'converse'}`;
  const bodyObj = toBedrockConverse(payload);
  const bodyStr = JSON.stringify(bodyObj);

  let headers;
  if (creds.mode === 'bearer') {
    headers = {
      'content-type': 'application/json',
      accept: stream ? 'application/vnd.amazon.eventstream' : 'application/json',
      authorization: `Bearer ${creds.bearerToken}`,
    };
  } else {
    const signed = signAwsV4({
      method: 'POST',
      url,
      headers: {
        'content-type': 'application/json',
        accept: stream ? 'application/vnd.amazon.eventstream' : 'application/json',
      },
      body: bodyStr,
      accessKeyId: creds.accessKeyId,
      secretAccessKey: creds.secretAccessKey,
      sessionToken: creds.sessionToken,
      region: creds.region,
      service: 'bedrock',
      includePayloadHashHeader: true,
      date,
    });
    headers = signed.headers;
  }

  const upstream = await fetchImpl(url, { method: 'POST', headers, body: bodyStr, signal });
  if (!upstream.ok) {
    const txt = await upstream.text().catch(() => '');
    let msg = txt;
    try { const j = JSON.parse(txt); msg = j.message || j.error?.message || txt; } catch { /* plain text */ }
    return new Response(JSON.stringify({ error: { message: `AWS Bedrock (${upstream.status}): ${String(msg || upstream.statusText).slice(0, 400)}` } }), {
      status: upstream.status,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  }

  if (!stream) {
    const j = await upstream.json();
    return new Response(JSON.stringify(bedrockConverseToOpenAiJson(j, modelId)), {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  }

  // Translate AWS EventStream binary frames -> OpenAI SSE.
  const sseBody = makeSseStream(async (emit) => {
    const toolIndices = new Map(); // contentBlockIndex -> tool_call index
    let nextToolIdx = 0;
    for await (const frame of decodeEventStream(upstream.body)) {
      const msgType = frame.headers[':message-type'];
      const evType = frame.headers[':event-type'];
      const p = frame.payload || {};
      if (msgType === 'exception') {
        throw new Error(p?.message || frame.headers[':exception-type'] || 'Bedrock stream exception');
      }
      if (evType === 'contentBlockStart' && p.start?.toolUse) {
        const idx = nextToolIdx++;
        toolIndices.set(p.contentBlockIndex, idx);
        emit({
          model: modelId,
          choices: [{ index: 0, delta: { tool_calls: [{ index: idx, id: p.start.toolUse.toolUseId, type: 'function', function: { name: p.start.toolUse.name, arguments: '' } }] } }],
        });
      } else if (evType === 'contentBlockDelta' && p.delta) {
        if (typeof p.delta.text === 'string') {
          emit({ model: modelId, choices: [{ index: 0, delta: { content: p.delta.text } }] });
        } else if (typeof p.delta.reasoningContent?.text === 'string') {
          emit({ model: modelId, choices: [{ index: 0, delta: { reasoning_content: p.delta.reasoningContent.text } }] });
        } else if (p.delta.toolUse && typeof p.delta.toolUse.input === 'string') {
          const idx = toolIndices.get(p.contentBlockIndex) ?? 0;
          emit({ model: modelId, choices: [{ index: 0, delta: { tool_calls: [{ index: idx, function: { arguments: p.delta.toolUse.input } }] } }] });
        }
      } else if (evType === 'metadata' && p.usage) {
        emit({ model: modelId, choices: [], usage: bedrockUsageToOpenAi(p.usage) });
      }
    }
  });

  return new Response(sseBody, {
    status: 200,
    headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store' },
  });
}

// -------------------------------------------------------------------- Google Vertex AI Auth (JWT / ADC / gcloud)

export const VERTEX_SCOPE = 'https://www.googleapis.com/auth/cloud-platform';
export const DEFAULT_GOOGLE_TOKEN_URI = 'https://oauth2.googleapis.com/token';

export function createServiceAccountJwt(sa, { scope = VERTEX_SCOPE, nowSec = Math.floor(Date.now() / 1000), expiresInSec = 3600 } = {}) {
  if (!sa?.client_email || !sa?.private_key) {
    throw new Error('Service account JSON must contain client_email and private_key.');
  }
  const aud = sa.token_uri || DEFAULT_GOOGLE_TOKEN_URI;
  const header = { alg: 'RS256', typ: 'JWT', ...(sa.private_key_id ? { kid: sa.private_key_id } : {}) };
  const claims = {
    iss: sa.client_email,
    sub: sa.client_email,
    scope,
    aud,
    iat: nowSec,
    exp: nowSec + expiresInSec,
  };
  const signingInput = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const sig = signer.sign(sa.private_key);
  return `${signingInput}.${b64url(sig)}`;
}

export function verifyJwtRs256(jwt, publicKeyPem) {
  const parts = String(jwt || '').split('.');
  if (parts.length !== 3) return { valid: false, error: 'Malformed JWT' };
  const [h, p, s] = parts;
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${h}.${p}`);
  verifier.end();
  const sigBuf = Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  const valid = verifier.verify(publicKeyPem, sigBuf);
  const header = JSON.parse(Buffer.from(h.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  const claims = JSON.parse(Buffer.from(p.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  return { valid, header, claims };
}

export function defaultAdcPath({ platform = process.platform, env = process.env, homeDir = os.homedir() } = {}) {
  if (platform === 'win32' && env.APPDATA) {
    return path.join(env.APPDATA, 'gcloud', 'application_default_credentials.json');
  }
  return path.join(homeDir, '.config', 'gcloud', 'application_default_credentials.json');
}

function readAdcCredentials(config = {}, { env = process.env, homeDir = os.homedir(), platform = process.platform } = {}) {
  if (config?.serviceAccountJson) {
    const raw = typeof config.serviceAccountJson === 'string' ? JSON.parse(config.serviceAccountJson) : config.serviceAccountJson;
    return { data: raw, source: 'settings:serviceAccountJson' };
  }
  const candidates = [
    config?.credentialsPath ? [config.credentialsPath, 'settings:credentialsPath'] : null,
    env.GOOGLE_APPLICATION_CREDENTIALS ? [env.GOOGLE_APPLICATION_CREDENTIALS, 'env:GOOGLE_APPLICATION_CREDENTIALS'] : null,
    [defaultAdcPath({ platform, env, homeDir }), 'adc:default'],
  ].filter(Boolean);
  for (const [file, source] of candidates) {
    try {
      if (file && fs.existsSync(file)) {
        const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
        return { data: raw, source };
      }
    } catch { /* try next */ }
  }
  return null;
}

function runGcloudToken({ execFileImpl = execFile, timeoutMs = 10000 } = {}) {
  const bin = process.platform === 'win32' ? 'gcloud.cmd' : 'gcloud';
  return new Promise((resolve, reject) => {
    execFileImpl(bin, ['auth', 'print-access-token'], { timeout: timeoutMs, windowsHide: true, encoding: 'utf8', shell: process.platform === 'win32' }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error(stderr?.trim() || err.message || 'gcloud auth print-access-token failed'));
        return;
      }
      const token = String(stdout || '').trim();
      if (!token) { reject(new Error('gcloud returned an empty access token.')); return; }
      resolve(token);
    });
  });
}

const vertexTokenCache = new Map(); // cacheKey -> { accessToken, expiresAt, projectId, source }

export function clearVertexTokenCache() {
  vertexTokenCache.clear();
}

export async function resolveVertexAuth(config = {}, { env = process.env, homeDir = os.homedir(), platform = process.platform, fetchImpl = fetch, execFileImpl = execFile, now = () => Date.now(), tokenUriOverride = '' } = {}) {
  const cfg = config && typeof config === 'object' ? config : {};
  const adc = readAdcCredentials(cfg, { env, homeDir, platform });
  const projectId = String(cfg.projectId || env.GOOGLE_CLOUD_PROJECT || env.GCLOUD_PROJECT || env.VERTEX_PROJECT || adc?.data?.project_id || adc?.data?.quota_project_id || '').trim();
  const location = String(cfg.location || env.GOOGLE_CLOUD_LOCATION || env.VERTEX_LOCATION || 'us-central1').trim();

  if (cfg.accessToken) {
    return { accessToken: String(cfg.accessToken).trim(), projectId, location, source: 'settings:accessToken' };
  }

  const cacheKey = sha256Hex(JSON.stringify({
    src: adc?.source || 'gcloud',
    email: adc?.data?.client_email || adc?.data?.client_id || '',
    projectId,
    location,
    tokenUriOverride,
  }));
  const cached = vertexTokenCache.get(cacheKey);
  if (cached && cached.expiresAt - now() > 60_000) {
    return { accessToken: cached.accessToken, projectId: projectId || cached.projectId, location, source: cached.source };
  }

  if (adc?.data?.type === 'service_account') {
    const sa = tokenUriOverride ? { ...adc.data, token_uri: tokenUriOverride } : adc.data;
    const assertion = createServiceAccountJwt(sa, { nowSec: Math.floor(now() / 1000) });
    const tokenUri = sa.token_uri || DEFAULT_GOOGLE_TOKEN_URI;
    const body = new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    });
    const r = await fetchImpl(tokenUri, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) {
      throw new Error(`Vertex OAuth token exchange failed (${r.status}): ${j.error_description || j.error || 'unknown error'}`);
    }
    const expiresAt = now() + (Number(j.expires_in) || 3600) * 1000;
    vertexTokenCache.set(cacheKey, { accessToken: j.access_token, expiresAt, projectId, source: adc.source });
    return { accessToken: j.access_token, projectId, location, source: adc.source };
  }

  if (adc?.data?.type === 'authorized_user' && adc.data.refresh_token && adc.data.client_id) {
    const tokenUri = tokenUriOverride || adc.data.token_uri || DEFAULT_GOOGLE_TOKEN_URI;
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: adc.data.client_id,
      ...(adc.data.client_secret ? { client_secret: adc.data.client_secret } : {}),
      refresh_token: adc.data.refresh_token,
    });
    const r = await fetchImpl(tokenUri, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) {
      throw new Error(`Vertex ADC refresh failed (${r.status}): ${j.error_description || j.error || 'unknown error'}`);
    }
    const expiresAt = now() + (Number(j.expires_in) || 3600) * 1000;
    vertexTokenCache.set(cacheKey, { accessToken: j.access_token, expiresAt, projectId, source: adc.source });
    return { accessToken: j.access_token, projectId, location, source: adc.source };
  }

  // Fallback: gcloud CLI if installed on PATH
  try {
    const token = await runGcloudToken({ execFileImpl });
    vertexTokenCache.set(cacheKey, { accessToken: token, expiresAt: now() + 45 * 60_000, projectId, source: 'gcloud' });
    return { accessToken: token, projectId, location, source: 'gcloud' };
  } catch (e) {
    throw new Error(`No Google Vertex AI credentials available (configure a service-account JSON path in Settings → Models & keys, set GOOGLE_APPLICATION_CREDENTIALS, or sign in with gcloud): ${e.message}`);
  }
}

// -------------------------------------------------------------------- Vertex AI Endpoints (Anthropic-on-Vertex & Gemini-on-Vertex)

export function isVertexAnthropicModel(modelId) {
  return /^(publishers\/anthropic\/models\/|anthropic\/)?claude/i.test(String(modelId || '').trim());
}

export function cleanVertexModelId(modelId) {
  return String(modelId || '')
    .trim()
    .replace(/^publishers\/(anthropic|google)\/models\//i, '')
    .replace(/^(anthropic|google)\//i, '');
}

export function vertexHostFor(location, baseUrlOverride = '') {
  if (baseUrlOverride) return String(baseUrlOverride).trim().replace(/\/+$/, '');
  const loc = String(location || 'us-central1').trim();
  return loc === 'global' ? 'https://aiplatform.googleapis.com' : `https://${loc}-aiplatform.googleapis.com`;
}

export function buildVertexUrl({ modelId, projectId, location, stream = true, baseUrl = '' }) {
  const host = vertexHostFor(location, baseUrl);
  const clean = cleanVertexModelId(modelId);
  const encoded = encodeURIComponent(clean);
  if (isVertexAnthropicModel(modelId)) {
    const action = stream ? 'streamRawPredict' : 'rawPredict';
    return `${host}/v1/projects/${encodeURIComponent(projectId)}/locations/${encodeURIComponent(location)}/publishers/anthropic/models/${encoded}:${action}`;
  }
  const action = stream ? 'streamGenerateContent?alt=sse' : 'generateContent';
  return `${host}/v1/projects/${encodeURIComponent(projectId)}/locations/${encodeURIComponent(location)}/publishers/google/models/${encoded}:${action}`;
}

export function toVertexAnthropicPayload(payload = {}) {
  const { system, messages } = toAnthropic(payload.messages || []);
  const req = {
    anthropic_version: 'vertex-2023-10-16',
    max_tokens: Number(payload.max_tokens) || 8192,
    messages,
    ...(payload.stream !== false ? { stream: true } : {}),
  };
  if (system) req.system = system;
  if (Array.isArray(payload.tools) && payload.tools.length) {
    req.tools = payload.tools.map((t) => {
      const fn = t.function || t;
      return { name: fn.name, description: fn.description || fn.name, input_schema: fn.parameters || { type: 'object', properties: {} } };
    });
  }
  const effort = String(payload.reasoning_effort || '').toLowerCase();
  if (EFFORT_LEVELS.includes(effort)) {
    const budget = EFFORT_BUDGET[effort];
    req.thinking = { type: 'enabled', budget_tokens: budget };
    if (req.max_tokens <= budget) req.max_tokens = budget + 4096;
  } else if (payload.temperature != null) {
    req.temperature = Number(payload.temperature);
  }
  return req;
}

export function toVertexGeminiPayload(payload = {}) {
  const sysParts = [];
  const contents = [];
  const callNames = new Map(); // tool_call_id -> function name

  const push = (role, parts) => {
    if (!parts.length) return;
    const last = contents.at(-1);
    if (last && last.role === role) last.parts.push(...parts);
    else contents.push({ role, parts });
  };

  for (const m of payload.messages || []) {
    if (m.role === 'system') {
      const txt = typeof m.content === 'string' ? m.content : (m.content || []).map((c) => c.text || '').join('\n');
      if (txt.trim()) sysParts.push({ text: txt });
      continue;
    }
    if (m.role === 'user') {
      const items = Array.isArray(m.content) ? m.content : [{ type: 'text', text: m.content }];
      const parts = [];
      for (const c of items) {
        if (c.type === 'image_url') {
          const dm = /^data:([^;]+);base64,(.*)$/i.exec(String(c.image_url?.url || ''));
          if (dm) parts.push({ inlineData: { mimeType: dm[1], data: dm[2] } });
          else parts.push({ text: '[image]' });
        } else if (String(c.text || '').trim()) {
          parts.push({ text: String(c.text) });
        }
      }
      push('user', parts.length ? parts : [{ text: '(empty message)' }]);
    } else if (m.role === 'assistant') {
      const parts = [];
      if (m.content) parts.push({ text: String(m.content) });
      for (const tc of m.tool_calls || []) {
        const fn = tc.function || tc;
        if (tc.id && fn?.name) callNames.set(tc.id, fn.name);
        parts.push({ functionCall: { name: fn.name, args: parseArgs(fn.arguments) } });
      }
      push('model', parts);
    } else if (m.role === 'tool') {
      const name = m.name || callNames.get(m.tool_call_id) || 'tool';
      push('user', [{ functionResponse: { name, response: { output: String(m.content || '(no output)') } } }]);
    }
  }

  const req = { contents };
  if (sysParts.length) req.systemInstruction = { parts: sysParts };
  if (Array.isArray(payload.tools) && payload.tools.length) {
    req.tools = [{
      functionDeclarations: payload.tools.map((t) => {
        const fn = t.function || t;
        return { name: fn.name, description: fn.description || fn.name, parameters: fn.parameters || { type: 'object', properties: {} } };
      }),
    }];
  }
  const gen = {};
  if (payload.max_tokens) gen.maxOutputTokens = Number(payload.max_tokens);
  if (payload.temperature != null) gen.temperature = Number(payload.temperature);
  if (payload.top_p != null) gen.topP = Number(payload.top_p);
  const effort = String(payload.reasoning_effort || '').toLowerCase();
  if (effort === 'off' || effort === 'none') gen.thinkingConfig = { thinkingBudget: 0 };
  else if (EFFORT_LEVELS.includes(effort)) gen.thinkingConfig = { thinkingBudget: EFFORT_BUDGET[effort], includeThoughts: true };
  if (Object.keys(gen).length) req.generationConfig = gen;
  return req;
}

async function* readSseJson(res) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).replace(/\r$/, '');
      buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      try { yield JSON.parse(data); } catch { /* ignore partial/keepalive */ }
    }
  }
}

function anthropicUsageToOpenAi(u) {
  if (!u || typeof u !== 'object') return null;
  const cached = Number(u.cache_read_input_tokens) || 0;
  const cacheWrite = Number(u.cache_creation_input_tokens) || 0;
  const prompt = (Number(u.input_tokens) || 0) + cached + cacheWrite;
  const completion = Number(u.output_tokens) || 0;
  return {
    prompt_tokens: prompt,
    completion_tokens: completion,
    total_tokens: prompt + completion,
    prompt_tokens_details: { cached_tokens: cached },
    ...(cacheWrite ? { cache_write_tokens: cacheWrite } : {}),
  };
}

function geminiUsageToOpenAi(u) {
  if (!u || typeof u !== 'object') return null;
  const prompt = Number(u.promptTokenCount) || 0;
  const completion = (Number(u.candidatesTokenCount) || 0) + (Number(u.thoughtsTokenCount) || 0);
  const cached = Number(u.cachedContentTokenCount) || 0;
  return {
    prompt_tokens: prompt,
    completion_tokens: completion,
    total_tokens: prompt + completion,
    prompt_tokens_details: { cached_tokens: cached },
  };
}

// Send an OpenAI-style chat payload to Google Vertex AI (Anthropic-on-Vertex or Gemini-on-Vertex) and return a
// fetch-compatible Response carrying OpenAI SSE (streaming) or OpenAI JSON (non-streaming).
export async function vertexRequest(payload, { config = {}, baseUrl = '', env = process.env, homeDir = os.homedir(), platform = process.platform, fetchImpl = fetch, execFileImpl = execFile, signal, now = () => Date.now(), tokenUriOverride = '' } = {}) {
  const auth = await resolveVertexAuth(config, { env, homeDir, platform, fetchImpl, execFileImpl, now, tokenUriOverride });
  if (!auth.projectId) {
    throw new Error('Google Vertex AI requires a project ID (set projectId in Settings → Models & keys, GOOGLE_CLOUD_PROJECT, or use a service-account JSON containing project_id).');
  }
  const modelId = String(payload?.model || '').trim();
  if (!modelId) throw new Error('Google Vertex AI request requires a model ID.');
  const stream = payload?.stream !== false;
  const isAnthropic = isVertexAnthropicModel(modelId);
  const url = buildVertexUrl({ modelId, projectId: auth.projectId, location: auth.location, stream, baseUrl: baseUrl || config?.baseUrl || '' });
  const bodyObj = isAnthropic ? toVertexAnthropicPayload(payload) : toVertexGeminiPayload(payload);

  const upstream = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${auth.accessToken}`,
    },
    body: JSON.stringify(bodyObj),
    signal,
  });

  if (!upstream.ok) {
    const txt = await upstream.text().catch(() => '');
    let msg = txt;
    try { const j = JSON.parse(txt); msg = j.error?.message || j.message || txt; } catch { /* plain text */ }
    return new Response(JSON.stringify({ error: { message: `Google Vertex AI (${upstream.status}): ${String(msg || upstream.statusText).slice(0, 400)}` } }), {
      status: upstream.status,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  }

  if (isAnthropic) {
    if (!stream) {
      const j = await upstream.json();
      const text = (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
      const reasoning = (j.content || []).filter((b) => b.type === 'thinking').map((b) => b.thinking).join('');
      const toolCalls = (j.content || []).filter((b) => b.type === 'tool_use').map((b) => ({
        id: b.id, type: 'function', function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) },
      }));
      return new Response(JSON.stringify({
        id: j.id || `vertex_${Date.now().toString(36)}`,
        object: 'chat.completion',
        model: modelId,
        choices: [{ index: 0, message: { role: 'assistant', content: text || null, ...(reasoning ? { reasoning_content: reasoning } : {}), ...(toolCalls.length ? { tool_calls: toolCalls } : {}) }, finish_reason: toolCalls.length ? 'tool_calls' : 'stop' }],
        ...(j.usage ? { usage: anthropicUsageToOpenAi(j.usage) } : {}),
      }), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8' } });
    }

    const sseBody = makeSseStream(async (emit) => {
      let rawUsage = {};
      const toolIndices = new Map();
      let nextTool = 0;
      for await (const j of readSseJson(upstream)) {
        if (j.type === 'error') throw new Error(j.error?.message || 'Vertex Anthropic error');
        if (j.type === 'message_start' && j.message?.usage) rawUsage = { ...j.message.usage };
        else if (j.type === 'content_block_start' && j.content_block?.type === 'tool_use') {
          const idx = nextTool++;
          toolIndices.set(j.index, idx);
          emit({ model: modelId, choices: [{ index: 0, delta: { tool_calls: [{ index: idx, id: j.content_block.id, type: 'function', function: { name: j.content_block.name, arguments: '' } }] } }] });
        } else if (j.type === 'content_block_delta') {
          const d = j.delta || {};
          if (d.type === 'text_delta' && d.text) emit({ model: modelId, choices: [{ index: 0, delta: { content: d.text } }] });
          else if (d.type === 'thinking_delta' && d.thinking) emit({ model: modelId, choices: [{ index: 0, delta: { reasoning_content: d.thinking } }] });
          else if (d.type === 'input_json_delta' && d.partial_json) {
            const idx = toolIndices.get(j.index) ?? 0;
            emit({ model: modelId, choices: [{ index: 0, delta: { tool_calls: [{ index: idx, function: { arguments: d.partial_json } }] } }] });
          }
        } else if (j.type === 'message_delta' && j.usage) {
          rawUsage = { ...rawUsage, ...j.usage };
        }
      }
      if (Object.keys(rawUsage).length) emit({ model: modelId, choices: [], usage: anthropicUsageToOpenAi(rawUsage) });
    });
    return new Response(sseBody, { status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store' } });
  }

  // Gemini-on-Vertex
  if (!stream) {
    const j = await upstream.json();
    const parts = j.candidates?.[0]?.content?.parts || [];
    let text = ''; let reasoning = ''; const toolCalls = [];
    for (const part of parts) {
      if (part.thought && typeof part.text === 'string') reasoning += part.text;
      else if (typeof part.text === 'string') text += part.text;
      else if (part.functionCall) {
        toolCalls.push({
          id: `vcall_${toolCalls.length}_${Date.now().toString(36)}`,
          type: 'function',
          function: { name: part.functionCall.name, arguments: JSON.stringify(part.functionCall.args ?? {}) },
        });
      }
    }
    return new Response(JSON.stringify({
      id: `vertex_${Date.now().toString(36)}`,
      object: 'chat.completion',
      model: modelId,
      choices: [{ index: 0, message: { role: 'assistant', content: text || null, ...(reasoning ? { reasoning_content: reasoning } : {}), ...(toolCalls.length ? { tool_calls: toolCalls } : {}) }, finish_reason: toolCalls.length ? 'tool_calls' : 'stop' }],
      ...(j.usageMetadata ? { usage: geminiUsageToOpenAi(j.usageMetadata) } : {}),
    }), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8' } });
  }

  const sseBody = makeSseStream(async (emit) => {
    let toolIdx = 0;
    let lastUsage = null;
    for await (const j of readSseJson(upstream)) {
      if (j.error) throw new Error(j.error.message || 'Vertex Gemini error');
      const parts = j.candidates?.[0]?.content?.parts || [];
      for (const part of parts) {
        if (part.thought && typeof part.text === 'string') {
          emit({ model: modelId, choices: [{ index: 0, delta: { reasoning_content: part.text } }] });
        } else if (typeof part.text === 'string') {
          emit({ model: modelId, choices: [{ index: 0, delta: { content: part.text } }] });
        } else if (part.functionCall) {
          const idx = toolIdx++;
          emit({
            model: modelId,
            choices: [{ index: 0, delta: { tool_calls: [{ index: idx, id: `vcall_${idx}_${Date.now().toString(36)}`, type: 'function', function: { name: part.functionCall.name, arguments: JSON.stringify(part.functionCall.args ?? {}) } }] } }],
          });
        }
      }
      if (j.usageMetadata) lastUsage = j.usageMetadata;
    }
    if (lastUsage) emit({ model: modelId, choices: [], usage: geminiUsageToOpenAi(lastUsage) });
  });
  return new Response(sseBody, { status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store' } });
}

// Non-secret status summary for publicSettings() and UI. Never returns keys, tokens, or credential file paths.
export function cloudAuthStatus(cloudAuth = {}, { env = process.env, homeDir = os.homedir(), platform = process.platform } = {}) {
  const bCfg = cloudAuth?.bedrock || {};
  const bCreds = resolveAwsCredentials(bCfg, { env, homeDir });
  const vCfg = cloudAuth?.vertex || {};
  const adc = readAdcCredentials(vCfg, { env, homeDir, platform });
  const vProject = String(vCfg.projectId || env.GOOGLE_CLOUD_PROJECT || env.GCLOUD_PROJECT || env.VERTEX_PROJECT || adc?.data?.project_id || adc?.data?.quota_project_id || '').trim();
  const vLocation = String(vCfg.location || env.GOOGLE_CLOUD_LOCATION || env.VERTEX_LOCATION || 'us-central1').trim();
  return {
    bedrock: {
      configured: Boolean(bCreds),
      mode: bCreds?.mode || '',
      source: bCreds?.source || '',
      region: bCfg.region || bCreds?.region || 'us-east-1',
      profile: bCfg.profile || '',
      hasKeys: Boolean(bCfg.accessKeyId && bCfg.secretAccessKey),
      hasBearer: Boolean(bCfg.bearerToken),
      hasCredentialsFile: Boolean(bCfg.credentialsFile),
    },
    vertex: {
      configured: Boolean(vProject && (vCfg.serviceAccountJson || vCfg.credentialsPath || adc || vCfg.useGcloud)),
      projectId: vProject,
      location: vLocation,
      source: adc?.source || (vCfg.useGcloud ? 'gcloud' : ''),
      hasServiceAccount: Boolean(vCfg.serviceAccountJson),
      hasCredentialsPath: Boolean(vCfg.credentialsPath),
      useGcloud: Boolean(vCfg.useGcloud),
    },
  };
}
