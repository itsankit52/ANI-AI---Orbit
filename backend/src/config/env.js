const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const DEFAULT_GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-20b';
const REASONING_EFFORTS = ['low', 'medium', 'high'];
// Always allowed, in addition to CLIENT_URL: local Vite dev server and the production frontend.
const DEFAULT_CLIENT_ORIGINS = Object.freeze(['http://localhost:5173', 'https://orbit52.onrender.com']);

function parsePositiveInt(value, fallback, name) {
  if (value === undefined || value === '') {
    return fallback;
  }
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`Invalid environment variable ${name}: must be a positive integer.`);
  }
  return parsed;
}

function validateUrl(value, fallback, name) {
  const raw = value && value.trim() ? value.trim() : fallback;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`Invalid environment variable ${name}: must be a valid URL.`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Invalid environment variable ${name}: must use http or https protocol.`);
  }
  return raw.replace(/\/+$/, '');
}

/**
 * Reduces a configured URL to its exact browser origin (scheme://host[:port]).
 * Tolerates surrounding quotes, trailing slashes, paths and uppercase hosts,
 * which otherwise silently break exact Origin matching. Wildcards are rejected.
 */
function normalizeOrigin(value, name = 'CLIENT_URL') {
  const cleaned = value.trim().replace(/^['"]+|['"]+$/g, '').trim();
  let parsed;
  try {
    parsed = new URL(cleaned);
  } catch {
    throw new Error(`Invalid environment variable ${name}: "${cleaned}" is not a valid URL origin.`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Invalid environment variable ${name}: "${cleaned}" must use http or https.`);
  }
  if (parsed.hostname.includes('*')) {
    throw new Error(`Invalid environment variable ${name}: wildcard origins are not allowed.`);
  }
  return parsed.origin;
}

/** CLIENT_URL (comma-separated) merged with the built-in local and production origins. */
function parseClientOrigins(rawOrigins) {
  const configured = (rawOrigins || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
    .map((origin) => normalizeOrigin(origin));

  return [...new Set([...configured, ...DEFAULT_CLIENT_ORIGINS])];
}

function loadConfig(overrides = {}) {
  const env = { ...process.env, ...overrides };

  const port = parsePositiveInt(env.PORT, 5001, 'PORT');
  if (port > 65535) {
    throw new Error('Invalid environment variable PORT: must be between 1 and 65535.');
  }

  const groqBaseUrl = validateUrl(env.GROQ_BASE_URL, DEFAULT_GROQ_BASE_URL, 'GROQ_BASE_URL');

  const groqModel = (env.GROQ_MODEL || DEFAULT_GROQ_MODEL).trim();
  if (!groqModel) {
    throw new Error('Invalid environment variable GROQ_MODEL: cannot be empty.');
  }

  // A missing key must not block startup; /api/ai/status reports ready:false instead.
  const groqApiKey = typeof env.GROQ_API_KEY === 'string' ? env.GROQ_API_KEY.trim() : '';

  const reasoningEffort = (env.AI_REASONING_EFFORT || 'low').trim().toLowerCase();
  if (!REASONING_EFFORTS.includes(reasoningEffort)) {
    throw new Error(
      `Invalid environment variable AI_REASONING_EFFORT: must be one of ${REASONING_EFFORTS.join(', ')}.`
    );
  }

  const clientOrigins = parseClientOrigins(env.CLIENT_URL);

  const config = {
    nodeEnv: env.NODE_ENV || 'development',
    port,
    aiProvider: 'groq',
    groqBaseUrl,
    groqModel,
    hasGroqApiKey: groqApiKey.length > 0,
    maxCompletionTokens: parsePositiveInt(
      env.AI_MAX_COMPLETION_TOKENS,
      4096,
      'AI_MAX_COMPLETION_TOKENS'
    ),
    reasoningEffort,
    clientOrigins,
    requestTimeoutMs: parsePositiveInt(env.REQUEST_TIMEOUT_MS, 120000, 'REQUEST_TIMEOUT_MS'),
    maxMessageLength: parsePositiveInt(env.MAX_MESSAGE_LENGTH, 8000, 'MAX_MESSAGE_LENGTH'),
    maxContextMessages: parsePositiveInt(env.MAX_CONTEXT_MESSAGES, 20, 'MAX_CONTEXT_MESSAGES'),
    maxContextChars: parsePositiveInt(env.MAX_CONTEXT_CHARS, 24000, 'MAX_CONTEXT_CHARS'),
  };

  // Non-enumerable so the secret never appears in JSON.stringify, console.log or spreads.
  Object.defineProperty(config, 'groqApiKey', {
    value: groqApiKey,
    enumerable: false,
    writable: false,
    configurable: false,
  });

  return Object.freeze(config);
}

const config = loadConfig();

module.exports = {
  config,
  loadConfig,
  DEFAULT_CLIENT_ORIGINS,
};
