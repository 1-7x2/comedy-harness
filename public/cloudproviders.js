// Cloud accounts (roadmap step 19.2): AI models through the user's own AWS or Google Cloud account instead of an API
// key. Requests are signed on this PC (lib/cloudauth.js: SigV4 for AWS Bedrock, Application Default Credentials or a
// service account for Google Vertex AI) and the answers come back in the OpenAI shape every other provider uses.
// Shared by the server (cloudTarget), the page (model menu, Settings → Models & keys) and the terminal.
//
// The model lists are a starting point: a cloud account can use only the models it was given access to, so other
// IDs are typed in by hand (Settings: "Other model IDs", kept in settings.extraModels like any provider's), and the
// opt-in models.dev sync (lib/modelcatalog.js) adds the rest with their prices.
export const CLOUD_ACCOUNT_PROVIDERS = [
  {
    id: 'bedrock', name: 'AWS Bedrock', wire: 'openai', cloudAccount: true, discover: false, keyUrl: 'console.aws.amazon.com/bedrock',
    models: [
      { id: 'us.anthropic.claude-sonnet-4-5-20250929-v1:0', name: 'Claude Sonnet 4.5', ctx: 200000, think: 1, vision: 1, maxOut: 64000 },
      { id: 'us.anthropic.claude-opus-4-1-20250805-v1:0', name: 'Claude Opus 4.1', ctx: 200000, think: 1, vision: 1, maxOut: 32000 },
      { id: 'us.anthropic.claude-haiku-4-5-20251001-v1:0', name: 'Claude Haiku 4.5', ctx: 200000, think: 1, vision: 1, maxOut: 64000 },
      { id: 'us.amazon.nova-pro-v1:0', name: 'Amazon Nova Pro', ctx: 300000, vision: 1, maxOut: 5000 },
      { id: 'us.meta.llama3-3-70b-instruct-v1:0', name: 'Llama 3.3 70B', ctx: 128000, maxOut: 8192 },
    ],
  },
  {
    id: 'vertex', name: 'Google Vertex AI', wire: 'openai', cloudAccount: true, discover: false, keyUrl: 'console.cloud.google.com/vertex-ai',
    models: [
      { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', ctx: 1048576, think: 1, vision: 1, maxOut: 65536 },
      { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash', ctx: 1048576, think: 1, vision: 1, maxOut: 65536 },
      { id: 'claude-sonnet-4-5@20250929', name: 'Claude Sonnet 4.5', ctx: 200000, think: 1, vision: 1, maxOut: 64000 },
      { id: 'claude-opus-4-1@20250805', name: 'Claude Opus 4.1', ctx: 200000, think: 1, vision: 1, maxOut: 32000 },
      { id: 'claude-haiku-4-5@20251001', name: 'Claude Haiku 4.5', ctx: 200000, think: 1, vision: 1, maxOut: 64000 },
    ],
  },
];
export const CLOUD_ACCOUNT_MAP = Object.fromEntries(CLOUD_ACCOUNT_PROVIDERS.map((p) => [p.id, p]));

// The settings each account takes. secret: sealed on disk (lib/secrets.js) and never sent to the page, which sees
// only whether one is saved.
export const CLOUD_ACCOUNT_FIELDS = {
  bedrock: [
    { key: 'region', label: 'Region', placeholder: 'us-east-1' },
    { key: 'profile', label: 'AWS profile', placeholder: 'default (from ~/.aws/credentials)' },
    { key: 'accessKeyId', label: 'Access key ID', secret: true },
    { key: 'secretAccessKey', label: 'Secret access key', secret: true },
    { key: 'sessionToken', label: 'Session token (optional)', secret: true },
    { key: 'bearerToken', label: 'Bedrock API key (bearer token)', secret: true },
  ],
  vertex: [
    { key: 'projectId', label: 'Project ID', placeholder: 'my-project' },
    { key: 'location', label: 'Location', placeholder: 'us-central1' },
    { key: 'credentialsPath', label: 'Credentials file (optional)', placeholder: 'Application Default Credentials' },
    { key: 'serviceAccountJson', label: 'Service account JSON (optional)', secret: true },
    { key: 'useGcloud', label: 'Use the gcloud command on this PC', check: true },
  ],
};
export const CLOUD_SECRET_KEYS = Object.fromEntries(Object.entries(CLOUD_ACCOUNT_FIELDS).map(([id, f]) => [id, f.filter((x) => x.secret).map((x) => x.key)]));
