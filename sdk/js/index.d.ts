export class ComedyError extends Error {
  status: number;
  body: unknown;
  constructor(message: string, status?: number, body?: unknown);
}

export interface ComedyClientOptions {
  baseUrl?: string;
  token?: string;
  tokenFile?: string;
  dataDir?: string;
  fetchImpl?: typeof fetch;
}

export interface CreateSessionOptions {
  id?: string;
  title?: string;
  workspace?: string;
  model?: string | { provider: string; name: string };
  mode?: 'agent' | 'plan' | 'goal' | 'boost' | 'chat';
  effort?: 'off' | 'on' | 'low' | 'medium' | 'high';
  permission?: 'ask' | 'reads' | 'workspace' | 'sandbox' | 'all' | 'turbo' | 'dontask' | 'auto';
}

export interface PromptOptions {
  model?: string;
  mode?: 'agent' | 'plan' | 'goal' | 'boost' | 'chat';
  effort?: 'off' | 'on' | 'low' | 'medium' | 'high';
  permission?: 'ask' | 'reads' | 'workspace' | 'sandbox' | 'all' | 'turbo' | 'dontask' | 'auto';
  workspace?: string;
  signal?: AbortSignal;
}

export interface SdkEvent {
  type: string;
  subtype?: string;
  seq?: number;
  session_id?: string;
  ts?: number;
  [key: string]: unknown;
}

export interface ApproveOptions {
  behavior?: 'allow' | 'deny';
  decision?: 'once' | 'always' | 'allow' | 'deny';
  allow?: boolean;
  always?: boolean;
  signal?: AbortSignal;
}

export interface RewindOptions {
  turn?: string;
  file?: string;
  dryRun?: boolean;
  force?: boolean;
  signal?: AbortSignal;
}

export function defaultDataDir(): string;
export function readSdkToken(opts?: { token?: string; tokenFile?: string; dataDir?: string }): string;

export class ComedyClient {
  baseUrl: string;
  token: string;
  constructor(opts?: ComedyClientOptions);
  info(opts?: { signal?: AbortSignal }): Promise<{ version: string; routes: string[]; activeSessions: number }>;
  listSessions(opts?: { signal?: AbortSignal }): Promise<Array<Record<string, unknown>>>;
  getSession(sessionId: string, opts?: { signal?: AbortSignal }): Promise<Record<string, unknown>>;
  createSession(opts?: CreateSessionOptions, reqOpts?: { signal?: AbortSignal }): Promise<Record<string, unknown>>;
  deleteSession(sessionId: string, opts?: { signal?: AbortSignal }): Promise<{ ok: boolean; id: string }>;
  prompt(sessionId: string, promptText: string, opts?: PromptOptions): AsyncGenerator<SdkEvent, void, unknown>;
  promptSync(sessionId: string, promptText: string, opts?: PromptOptions): Promise<{
    sessionId: string;
    result: string;
    is_error: boolean;
    error?: string;
    usage: Record<string, unknown> | null;
    events: SdkEvent[];
  }>;
  steer(sessionId: string, message: string, opts?: { mode?: 'steer' | 'queue' | 'interrupt'; signal?: AbortSignal }): Promise<{ ok: boolean; mode: string }>;
  cancel(sessionId: string, opts?: { signal?: AbortSignal }): Promise<{ ok: boolean; cancelled: boolean }>;
  streamEvents(sessionId: string, opts?: { since?: number; signal?: AbortSignal }): AsyncGenerator<SdkEvent, void, unknown>;
  approve(sessionId: string, requestId: string, opts?: ApproveOptions | 'allow' | 'deny' | 'always'): Promise<Record<string, unknown>>;
  approve(sessionId: string, body: Record<string, unknown>): Promise<Record<string, unknown>>;
  listCheckpoints(sessionId: string, opts?: { signal?: AbortSignal }): Promise<Array<Record<string, unknown>>>;
  rewind(sessionId: string, opts?: RewindOptions): Promise<Record<string, unknown>>;
  exportSession(sessionId: string, opts?: { format?: 'json' | 'md' | 'markdown'; sanitize?: boolean; signal?: AbortSignal }): Promise<Record<string, unknown> | string>;
}

export default ComedyClient;
