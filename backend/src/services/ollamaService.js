const AppError = require('../utils/AppError');
const { createNdjsonParser } = require('../utils/streamParser');

function modelMatches(installedName, configuredName) {
  if (!installedName || !configuredName) return false;
  if (installedName === configuredName) return true;
  if (!configuredName.includes(':') && installedName === `${configuredName}:latest`) {
    return true;
  }
  return false;
}

function buildMissingModelInstructions(modelName, installedModels) {
  const installedNames = installedModels.map((m) => m.name);
  return {
    summary: `Configured Ollama model "${modelName}" is not installed locally.`,
    steps: [
      `Pull the model manually: ollama pull ${modelName}`,
      installedNames.length > 0
        ? `Or update OLLAMA_MODEL in backend/.env to one of your installed models: ${installedNames.join(', ')}`
        : 'Or update OLLAMA_MODEL in backend/.env after pulling a compatible chat model (e.g. ollama pull llama3.2).',
    ],
  };
}

function buildOllamaOfflineInstructions() {
  return {
    summary: 'Cannot connect to the local Ollama service.',
    steps: [
      'Install Ollama from https://ollama.com/download/windows (or your OS package manager).',
      'Start the Ollama server (on Windows, launch the Ollama app or run: ollama serve).',
      'Verify Ollama is responding and has a model installed using: ollama list',
    ],
  };
}

function createOllamaService({ config, fetchImpl = global.fetch }) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('A fetch implementation is required by ollamaService.');
  }

  async function fetchInstalledModels(timeoutMs = 4000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(`${config.ollamaBaseUrl}/api/tags`, {
        method: 'GET',
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new AppError(
          'Local AI engine returned an unexpected status.',
          503,
          'OLLAMA_UNAVAILABLE'
        );
      }

      const data = await response.json();
      const models = Array.isArray(data?.models) ? data.models : [];
      return models.map((model) => ({
        name: model.name,
        size: model.size || null,
        modifiedAt: model.modified_at || null,
        family: model.details?.family || null,
        parameterSize: model.details?.parameter_size || null,
      }));
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (error.name === 'AbortError') {
        throw new AppError(
          'Timed out while checking the local Ollama service.',
          503,
          'OLLAMA_TIMEOUT'
        );
      }
      throw new AppError(
        'Local Ollama AI engine is not running or unreachable.',
        503,
        'OLLAMA_UNAVAILABLE',
        buildOllamaOfflineInstructions()
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async function getStatus() {
    try {
      const models = await fetchInstalledModels();
      const modelAvailable = models.some((m) => modelMatches(m.name, config.ollamaModel));

      return {
        ollamaRunning: true,
        model: config.ollamaModel,
        modelAvailable,
        ready: modelAvailable,
        installedModelsCount: models.length,
        installedModels: models.map((m) => m.name),
        instructions: modelAvailable
          ? null
          : buildMissingModelInstructions(config.ollamaModel, models),
      };
    } catch (error) {
      return {
        ollamaRunning: false,
        model: config.ollamaModel,
        modelAvailable: false,
        ready: false,
        installedModelsCount: 0,
        installedModels: [],
        errorCode: error.code || 'OLLAMA_UNAVAILABLE',
        instructions: buildOllamaOfflineInstructions(),
      };
    }
  }

  async function listModels() {
    const models = await fetchInstalledModels();
    return {
      activeModel: config.ollamaModel,
      models,
    };
  }

  function mapOllamaHttpError(status, bodyText) {
    const lower = (bodyText || '').toLowerCase();
    if (status === 404 || lower.includes('not found') || lower.includes('try pulling')) {
      return new AppError(
        `Configured model "${config.ollamaModel}" is not installed in Ollama. Run "ollama pull ${config.ollamaModel}" or update OLLAMA_MODEL in backend/.env.`,
        404,
        'MODEL_NOT_FOUND',
        { model: config.ollamaModel }
      );
    }
    return new AppError(
      'AI generation request failed in local Ollama engine.',
      502,
      'OLLAMA_ERROR'
    );
  }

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

  async function chat({ messages, signal: externalSignal }) {
    const { signal, didTimeout, cleanup } = createCombinedAbortSignal(
      externalSignal,
      config.requestTimeoutMs
    );

    try {
      const response = await fetchImpl(`${config.ollamaBaseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: config.ollamaModel,
          messages,
          stream: false,
        }),
        signal,
      });

      if (!response.ok) {
        const errorBody = await response.text().catch(() => '');
        throw mapOllamaHttpError(response.status, errorBody);
      }

      const data = await response.json();
      const content = data?.message?.content;
      if (typeof content !== 'string') {
        throw new AppError('Invalid response received from AI engine.', 502, 'INVALID_AI_RESPONSE');
      }

      return {
        model: data.model || config.ollamaModel,
        content,
        doneReason: data.done_reason || 'stop',
        evalCount: data.eval_count || null,
      };
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (error.name === 'AbortError') {
        if (didTimeout()) {
          throw new AppError('AI response timed out. Please try again.', 504, 'AI_TIMEOUT');
        }
        throw new AppError('Request was cancelled.', 499, 'REQUEST_CANCELLED');
      }
      throw new AppError(
        'Unable to reach the local Ollama AI service. Ensure Ollama is running.',
        503,
        'OLLAMA_UNAVAILABLE',
        buildOllamaOfflineInstructions()
      );
    } finally {
      cleanup();
    }
  }

  async function streamChat({ messages, signal: externalSignal, onToken, onDone }) {
    const { signal, didTimeout, cleanup } = createCombinedAbortSignal(
      externalSignal,
      config.requestTimeoutMs
    );

    let fullContent = '';
    let completed = false;

    try {
      const response = await fetchImpl(`${config.ollamaBaseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: config.ollamaModel,
          messages,
          stream: true,
        }),
        signal,
      });

      if (!response.ok) {
        const errorBody = await response.text().catch(() => '');
        throw mapOllamaHttpError(response.status, errorBody);
      }

      if (!response.body) {
        throw new AppError('AI engine did not return a readable stream.', 502, 'STREAM_UNAVAILABLE');
      }

      const parser = createNdjsonParser((chunk) => {
        if (chunk.error) {
          throw mapOllamaHttpError(500, chunk.error);
        }

        const token = chunk?.message?.content || '';
        if (token) {
          fullContent += token;
          onToken?.(token);
        }

        if (chunk.done && !completed) {
          completed = true;
          onDone?.({
            model: chunk.model || config.ollamaModel,
            content: fullContent,
            doneReason: chunk.done_reason || 'stop',
          });
        }
      });

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value, { stream: true });
        parser.push(text);
      }

      const trailing = decoder.decode();
      if (trailing) {
        parser.push(trailing);
      }
      parser.flush();

      if (!completed) {
        completed = true;
        onDone?.({
          model: config.ollamaModel,
          content: fullContent,
          doneReason: 'stop',
        });
      }

      return {
        model: config.ollamaModel,
        content: fullContent,
      };
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (error.name === 'AbortError') {
        if (didTimeout()) {
          throw new AppError('AI response timed out.', 504, 'AI_TIMEOUT');
        }
        const cancelError = new AppError('Generation stopped by user.', 499, 'REQUEST_CANCELLED');
        cancelError.partialContent = fullContent;
        throw cancelError;
      }
      throw new AppError(
        'Unable to reach the local Ollama AI service. Ensure Ollama is running.',
        503,
        'OLLAMA_UNAVAILABLE',
        buildOllamaOfflineInstructions()
      );
    } finally {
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
  createOllamaService,
  modelMatches,
};
