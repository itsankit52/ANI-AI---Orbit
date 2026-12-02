const http = require('node:http');
const { loadConfig } = require('../../src/config/env');

// Obviously fake key used only by mocked unit tests. Never a real credential.
const FAKE_KEY = 'gsk_test_fake_key_for_unit_tests_only';
const TEST_MODEL = 'openai/gpt-oss-20b';
const TEST_BASE_URL = 'https://api.groq.test/openai/v1';

function testConfig(overrides = {}) {
  return loadConfig({
    GROQ_API_KEY: FAKE_KEY,
    GROQ_MODEL: TEST_MODEL,
    GROQ_BASE_URL: TEST_BASE_URL,
    AI_REASONING_EFFORT: 'low',
    AI_MAX_COMPLETION_TOKENS: '4096',
    REQUEST_TIMEOUT_MS: '120000',
    ...overrides,
  });
}

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function errorResponse(status, error = {}, headers = {}) {
  return jsonResponse({ error: { message: 'raw provider text SHOULD_NOT_LEAK', ...error } }, status, headers);
}

function modelsResponse(ids = [TEST_MODEL]) {
  return jsonResponse({
    object: 'list',
    data: ids.map((id) => ({ id, object: 'model', owned_by: 'test', active: true, context_window: 131072 })),
  });
}

function completionResponse(content, { finishReason = 'stop', model = TEST_MODEL } = {}) {
  return jsonResponse({
    id: 'chatcmpl-test',
    object: 'chat.completion',
    model,
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: finishReason }],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  });
}

function sseFrame(obj) {
  return `data: ${JSON.stringify(obj)}\n\n`;
}

function deltaFrame(delta, finishReason = null) {
  return sseFrame({
    id: 'chatcmpl-test',
    object: 'chat.completion.chunk',
    model: TEST_MODEL,
    choices: [{ index: 0, delta, finish_reason: finishReason }],
  });
}

const tokenFrame = (content) => deltaFrame({ content });
const finishFrame = (reason = 'stop') => deltaFrame({}, reason);
const DONE_FRAME = 'data: [DONE]\n\n';

/** Streams the given string chunks; if `signal` is given and `hang` is true, waits for abort. */
function sseStreamResponse(chunks, { signal = null, hang = false, delayMs = 2 } = {}) {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
        await new Promise((r) => setTimeout(r, delayMs));
      }
      if (hang && signal) {
        const fail = () => {
          try {
            controller.error(signal.reason || new Error('aborted'));
          } catch {
            // already closed
          }
        };
        if (signal.aborted) fail();
        else signal.addEventListener('abort', fail, { once: true });
        return;
      }
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

/** Mimics native fetch: rejects with signal.reason when the request is aborted. */
function hangingFetch() {
  return (_url, init) =>
    new Promise((_resolve, reject) => {
      const fail = () => reject(init.signal.reason || new DOMException('Aborted', 'AbortError'));
      if (init.signal.aborted) fail();
      else init.signal.addEventListener('abort', fail, { once: true });
    });
}

async function startTestServer(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () =>
          new Promise((res) => {
            server.closeAllConnections?.();
            server.close(res);
          }),
      });
    });
  });
}

function parseSseEvents(text) {
  return text
    .split(/\n\n/)
    .filter((block) => block.trim())
    .map((block) => {
      const event = /^event: (.+)$/m.exec(block)?.[1];
      const data = /^data: (.+)$/m.exec(block)?.[1];
      return { event, data: data ? JSON.parse(data) : null };
    });
}

module.exports = {
  FAKE_KEY,
  TEST_MODEL,
  TEST_BASE_URL,
  testConfig,
  jsonResponse,
  errorResponse,
  modelsResponse,
  completionResponse,
  sseFrame,
  deltaFrame,
  tokenFrame,
  finishFrame,
  DONE_FRAME,
  sseStreamResponse,
  hangingFetch,
  startTestServer,
  parseSseEvents,
};
