const AppError = require('../utils/AppError');
const { createSseParser } = require('../utils/streamParser');
const {
  buildMissingKeyInstructions,
  buildMissingModelInstructions,
  instructionsForCode,
  classifyProviderError,
  buildHttpError,
  buildEmptyCompletionError,
  normalizeTransportError,
} = require('./aiErrors');

const PROVIDER = 'groq';
const DEFAULT_STATUS_CACHE_TTL_MS = 30000;
const STATUS_TIMEOUT_MS = 5000;

function createCombinedAbortSignal(externalSignal, timeoutMs) {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error('REQUEST_TIMEOUT'));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal.reason || new Error('CLIENT_ABORTED'));
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExternalAbort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

function createGroqService({
  config,
  fetchImpl = global.fetch,
  statusCacheTtlMs = DEFAULT_STATUS_CACHE_TTL_MS,
  now = () => Date.now(),
}) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('A fetch implementation is required by groqService.');
  }

  const model = config.groqModel;
  const baseUrl = config.groqBaseUrl;
  const supportsReasoningControls = /^openai\/gpt-oss/i.test(model);
  let statusCache = null;
  let statusInFlight = null;

  function ensureConfigured() {
    if (!config.groqApiKey) {
      throw new AppError(
        'The AI service is not configured on the server.',
        503,
        'AI_NOT_CONFIGURED',
        buildMissingKeyInstructions()
      );
    }
  }

  function authHeaders(extra = {}) {
    return { Authorization: `Bearer ${config.groqApiKey}`, ...extra };
  }

  function buildChatBody(messages, stream) {
    const body = {
      model,
      messages,
      stream,
      max_completion_tokens: config.maxCompletionTokens,
    };
    if (supportsReasoningControls) {
      body.reasoning_effort = config.reasoningEffort;
      body.include_reasoning = false;
    }
    return body;
  }

  async function postChatCompletion(messages, stream, signal) {
    const response = await fetchImpl(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(buildChatBody(messages, stream)),
      signal,
    });
    if (!response.ok) {
      throw await buildHttpError(response, model);
    }
    return response;
  }

  async function fetchModels() {
    ensureConfigured();
    const { signal, didTimeout, cleanup } = createCombinedAbortSignal(null, STATUS_TIMEOUT_MS);
    try {
      const response = await fetchImpl(`${baseUrl}/models`, {
        method: 'GET',
        headers: authHeaders(),
        signal,
      });
      if (!response.ok) {
        throw await buildHttpError(response, model);
      }
      const data = await response.json().catch(() => null);
      if (!Array.isArray(data?.data)) {
        throw new AppError('Invalid response received from AI service.', 502, 'AI_PROVIDER_ERROR');
      }
      return data.data
        .filter((m) => m && typeof m.id === 'string')
        .map((m) => ({
          name: m.id,
          ownedBy: m.owned_by || null,
          contextWindow: m.context_window || null,
          active: m.active !== false,
        }));
    } catch (error) {
      throw normalizeTransportError(error, signal, didTimeout);
    } finally {
      cleanup();
    }
  }

  function baseStatus() {
    return {
      provider: PROVIDER,
      providerReachable: false,
      model,
      modelAvailable: false,
      ready: false,
      instructions: null,
    };
  }

  async function computeStatus() {
    if (!config.groqApiKey) {
      return {
        ...baseStatus(),
        errorCode: 'AI_NOT_CONFIGURED',
        instructions: buildMissingKeyInstructions(),
      };
    }
    try {
      const models = await fetchModels();
      const modelAvailable = models.some((m) => m.name === model && m.active);
      return {
        ...baseStatus(),
        providerReachable: true,
        modelAvailable,
        ready: modelAvailable,
        ...(modelAvailable
          ? {}
          : { errorCode: 'MODEL_NOT_FOUND', instructions: buildMissingModelInstructions(model, models) }),
      };
    } catch (error) {
      const errorCode = error.code || 'AI_UNAVAILABLE';
      return {
        ...baseStatus(),
        providerReachable: errorCode !== 'AI_UNAVAILABLE' && errorCode !== 'AI_TIMEOUT',
        errorCode,
        instructions: instructionsForCode(errorCode, model),
      };
    }
  }

  /** Cached for statusCacheTtlMs (success and failure) to avoid repeated provider calls. */
  async function getStatus() {
    if (statusCache && now() < statusCache.expiresAt) {
      return statusCache.value;
    }
    if (!statusInFlight) {
      statusInFlight = computeStatus()
        .then((value) => {
          statusCache = { value, expiresAt: now() + statusCacheTtlMs };
          return value;
        })
        .finally(() => {
          statusInFlight = null;
        });
    }
    return statusInFlight;
  }

  async function listModels() {
    const models = await fetchModels();
    return {
      provider: PROVIDER,
      activeModel: model,
      models,
    };
  }

  function extractStreamError(chunk) {
    const errorObj = chunk?.error || chunk?.x_groq?.error;
    if (!errorObj) return null;
    const obj = typeof errorObj === 'object' ? errorObj : { message: String(errorObj) };
    const status = Number(obj.status_code || obj.status) || 0;
    return classifyProviderError({ status, errorObj: obj, model });
  }

  async function chat({ messages, signal: externalSignal }) {
    ensureConfigured();
    const { signal, didTimeout, cleanup } = createCombinedAbortSignal(
      externalSignal,
      config.requestTimeoutMs
    );

    try {
      const response = await postChatCompletion(messages, false, signal);
      const data = await response.json().catch((err) => {
        if (signal.aborted) throw err;
        return null;
      });

      const providerError = extractStreamError(data);
      if (providerError) throw providerError;

      const choice = Array.isArray(data?.choices) ? data.choices[0] : null;
      const content = choice?.message?.content;
      if (!choice || (content !== undefined && content !== null && typeof content !== 'string')) {
        throw new AppError('Invalid response received from AI service.', 502, 'AI_PROVIDER_ERROR');
      }
      if (typeof content !== 'string' || !content.trim()) {
        throw buildEmptyCompletionError(choice.finish_reason);
      }

      return {
        model: data.model || model,
        content,
        doneReason: choice.finish_reason || 'stop',
        evalCount: data.usage?.completion_tokens ?? null,
      };
    } catch (error) {
      throw normalizeTransportError(error, signal, didTimeout);
    } finally {
      cleanup();
    }
  }

  async function streamChat({ messages, signal: externalSignal, onToken, onDone }) {
    ensureConfigured();
    const { signal, didTimeout, cleanup } = createCombinedAbortSignal(
      externalSignal,
      config.requestTimeoutMs
    );

    let fullContent = '';
    let finishReason = null;
    let streamModel = model;
    let reader = null;
    let readerFinished = false;

    try {
      const response = await postChatCompletion(messages, true, signal);
      if (!response.body) {
        throw new AppError('AI service did not return a readable stream.', 502, 'STREAM_UNAVAILABLE');
      }

      const parser = createSseParser({
        onData: (chunk) => {
          const providerError = extractStreamError(chunk);
          if (providerError) throw providerError;

          if (typeof chunk?.model === 'string' && chunk.model) streamModel = chunk.model;
          const choice = Array.isArray(chunk?.choices) ? chunk.choices[0] : null;
          if (!choice) return;

          // Only assistant content is forwarded; delta.reasoning is deliberately ignored.
          const token = choice.delta?.content;
          if (typeof token === 'string' && token.length > 0) {
            fullContent += token;
            onToken?.(token);
          }
          if (choice.finish_reason) finishReason = choice.finish_reason;
        },
        // Malformed frames are skipped; an all-malformed stream ends as an empty completion.
        onMalformed: () => {},
      });

      reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');

      while (!parser.isDone()) {
        const { done, value } = await reader.read();
        if (done) {
          readerFinished = true;
          break;
        }
        parser.push(decoder.decode(value, { stream: true }));
      }

      if (!parser.isDone()) {
        parser.push(decoder.decode());
        parser.flush();
      }

      if (!fullContent.trim()) {
        throw buildEmptyCompletionError(finishReason);
      }

      const result = { model: streamModel, content: fullContent, doneReason: finishReason || 'stop' };
      onDone?.(result);
      return result;
    } catch (error) {
      throw normalizeTransportError(error, signal, didTimeout, fullContent);
    } finally {
      if (reader && !readerFinished) {
        reader.cancel().catch(() => {});
      }
      cleanup();
    }
  }

  return {
    getStatus,
    listModels,
    chat,
    streamChat,
  };
}

module.exports = {
  createGroqService,
};
