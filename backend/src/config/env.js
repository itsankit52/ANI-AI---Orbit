const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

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

function parseClientOrigins(rawOrigins) {
  const source = rawOrigins && rawOrigins.trim() ? rawOrigins : 'http://localhost:5173';
  const origins = source
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (origins.length === 0) {
    throw new Error('Invalid environment variable CLIENT_URL: at least one origin is required.');
  }
  return origins;
}

function loadConfig(overrides = {}) {
  const env = { ...process.env, ...overrides };

  const port = parsePositiveInt(env.PORT, 5001, 'PORT');
  if (port > 65535) {
    throw new Error('Invalid environment variable PORT: must be between 1 and 65535.');
  }

  const ollamaBaseUrl = validateUrl(
    env.OLLAMA_BASE_URL,
    'http://localhost:11434',
    'OLLAMA_BASE_URL'
  );

  const ollamaModel = (env.OLLAMA_MODEL || 'llama3.2').trim();
  if (!ollamaModel) {
    throw new Error('Invalid environment variable OLLAMA_MODEL: cannot be empty.');
  }

  const clientOrigins = parseClientOrigins(env.CLIENT_URL);

  return Object.freeze({
    nodeEnv: env.NODE_ENV || 'development',
    port,
    ollamaBaseUrl,
    ollamaModel,
    clientOrigins,
    requestTimeoutMs: parsePositiveInt(env.REQUEST_TIMEOUT_MS, 120000, 'REQUEST_TIMEOUT_MS'),
    maxMessageLength: parsePositiveInt(env.MAX_MESSAGE_LENGTH, 8000, 'MAX_MESSAGE_LENGTH'),
    maxContextMessages: parsePositiveInt(env.MAX_CONTEXT_MESSAGES, 20, 'MAX_CONTEXT_MESSAGES'),
    maxContextChars: parsePositiveInt(env.MAX_CONTEXT_CHARS, 24000, 'MAX_CONTEXT_CHARS'),
  });
}

const config = loadConfig();

module.exports = {
  config,
  loadConfig,
};
