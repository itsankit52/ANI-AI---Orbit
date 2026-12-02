const AppError = require('../utils/AppError');

const MAX_ERROR_BODY_CHARS = 4096;

function buildMissingKeyInstructions() {
  return {
    summary: 'The GroqCloud API key is not configured on the server.',
    steps: [
      'Create an API key at https://console.groq.com/keys.',
      'Set GROQ_API_KEY in backend/.env for local development, or in your hosting provider environment variables (e.g. Render).',
      'Restart the backend server.',
    ],
  };
}

function buildAuthInstructions() {
  return {
    summary: 'GroqCloud rejected the configured API key.',
    steps: [
      'Verify that GROQ_API_KEY is correct and has not been revoked at https://console.groq.com/keys.',
      'Update the key in backend/.env or your hosting provider environment variables, then restart the backend.',
    ],
  };
}

function buildUnreachableInstructions() {
  return {
    summary: 'Cannot reach the GroqCloud API.',
    steps: [
      'Check the server internet connection and firewall settings.',
      'Verify GROQ_BASE_URL (default: https://api.groq.com/openai/v1).',
      'Check https://groqstatus.com for service incidents, then try again.',
    ],
  };
}

function buildMissingModelInstructions(modelName, availableModels = []) {
  const names = availableModels.map((m) => m.name).slice(0, 10);
  return {
    summary: `Configured model "${modelName}" is not available on GroqCloud for this API key.`,
    steps: [
      names.length > 0
        ? `Set GROQ_MODEL to an available model, e.g.: ${names.join(', ')}`
        : 'Set GROQ_MODEL to a model listed at https://console.groq.com/docs/models.',
      'Restart the backend server after changing GROQ_MODEL.',
    ],
  };
}

function buildRateLimitInstructions() {
  return {
    summary: 'GroqCloud rate limit reached.',
    steps: ['Wait a moment and try again.', 'Review your plan limits at https://console.groq.com/settings/limits.'],
  };
}

function instructionsForCode(code, model) {
  switch (code) {
    case 'AI_NOT_CONFIGURED':
      return buildMissingKeyInstructions();
    case 'AI_AUTH_FAILED':
      return buildAuthInstructions();
    case 'MODEL_NOT_FOUND':
      return buildMissingModelInstructions(model);
    case 'AI_RATE_LIMITED':
      return buildRateLimitInstructions();
    default:
      return buildUnreachableInstructions();
  }
}

function parseRetryAfterSeconds(headers) {
  const raw = headers && typeof headers.get === 'function' ? headers.get('retry-after') : null;
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const dateMs = Date.parse(raw);
  if (Number.isNaN(dateMs)) return null;
  return Math.max(0, Math.ceil((dateMs - Date.now()) / 1000));
}

const CONTEXT_PATTERN = /context[ _-]?(length|window)|too many tokens|reduce the length|request too large/;

/**
 * Maps a provider failure (HTTP status and/or OpenAI-style error object) to a
 * sanitized AppError. Raw provider messages are only inspected, never returned.
 */
function classifyProviderError({ status = 0, errorObj = null, retryAfterSeconds = null, model }) {
  const code = String(errorObj?.code || '').toLowerCase();
  const type = String(errorObj?.type || '').toLowerCase();
  const message = String(errorObj?.message || '').toLowerCase();

  if (status === 401 || status === 403 || code === 'invalid_api_key' || type.includes('authentication') || type.includes('permission')) {
    return new AppError(
      'The AI service rejected the server credentials. Please contact the administrator.',
      503,
      'AI_AUTH_FAILED',
      buildAuthInstructions()
    );
  }

  if (status === 404 || code === 'model_not_found' || code === 'model_decommissioned') {
    return new AppError(
      `Configured AI model "${model}" is not available. Update GROQ_MODEL on the server.`,
      404,
      'MODEL_NOT_FOUND',
      { model }
    );
  }

  if (status === 413 || code === 'context_length_exceeded' || CONTEXT_PATTERN.test(message)) {
    return new AppError(
      'The conversation is too long for the AI model. Please start a new conversation or send a shorter message.',
      413,
      'CONTEXT_TOO_LONG'
    );
  }

  if (status === 429 || code === 'rate_limit_exceeded' || type.includes('rate_limit') || type === 'tokens' || type === 'requests') {
    const waitText = retryAfterSeconds !== null ? ` Please retry in about ${retryAfterSeconds} seconds.` : ' Please try again shortly.';
    return new AppError(
      `The AI service is receiving too many requests.${waitText}`,
      429,
      'AI_RATE_LIMITED',
      retryAfterSeconds !== null ? { retryAfterSeconds } : null
    );
  }

  if (status === 400 || status === 422 || type.includes('invalid_request')) {
    return new AppError('The AI service could not process this request.', 400, 'AI_BAD_REQUEST');
  }

  return new AppError(
    'The AI service encountered an error. Please try again.',
    502,
    'AI_PROVIDER_ERROR'
  );
}

async function buildHttpError(response, model) {
  let errorObj = null;
  try {
    const text = (await response.text()).slice(0, MAX_ERROR_BODY_CHARS);
    const parsed = JSON.parse(text);
    errorObj = parsed?.error && typeof parsed.error === 'object' ? parsed.error : null;
  } catch {
    errorObj = null;
  }
  return classifyProviderError({
    status: response.status,
    errorObj,
    retryAfterSeconds: parseRetryAfterSeconds(response.headers),
    model,
  });
}

function buildEmptyCompletionError(finishReason) {
  const message =
    finishReason === 'length'
      ? 'The AI reached its response length limit before producing an answer. Please try again or ask a shorter question.'
      : 'The AI returned an empty response. Please try again.';
  return new AppError(message, 502, 'EMPTY_AI_RESPONSE', finishReason ? { finishReason } : null);
}

/**
 * Converts low-level fetch/abort failures to AppErrors. Native fetch rejects
 * with signal.reason (not always an AbortError), so check signal.aborted too.
 */
function normalizeTransportError(error, signal, didTimeout, partialContent) {
  if (error instanceof AppError) return error;
  if (signal.aborted || error?.name === 'AbortError') {
    if (didTimeout()) {
      return new AppError('AI response timed out. Please try again.', 504, 'AI_TIMEOUT');
    }
    const cancelError = new AppError('Generation stopped by user.', 499, 'REQUEST_CANCELLED');
    if (partialContent !== undefined) cancelError.partialContent = partialContent;
    return cancelError;
  }
  return new AppError(
    'Unable to reach the AI service. Please try again shortly.',
    503,
    'AI_UNAVAILABLE',
    buildUnreachableInstructions()
  );
}

module.exports = {
  buildMissingKeyInstructions,
  buildMissingModelInstructions,
  instructionsForCode,
  parseRetryAfterSeconds,
  classifyProviderError,
  buildHttpError,
  buildEmptyCompletionError,
  normalizeTransportError,
};
