const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { loadConfig } = require('../src/config/env');
const { createNdjsonParser } = require('../src/utils/streamParser');
const { createConversationService } = require('../src/services/conversationService');
const { createOllamaService } = require('../src/services/ollamaService');
const { createApp } = require('../src/app');

async function startTestServer(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((res) => server.close(res)),
      });
    });
  });
}

function createNdjsonStream(chunks) {
  const encoder = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
        await new Promise((r) => setTimeout(r, 5));
      }
      controller.close();
    },
  });
}

describe('env config validation', () => {
  it('loads defaults and rejects invalid values', () => {
    const cfg = loadConfig({
      PORT: '5050',
      OLLAMA_BASE_URL: 'http://localhost:11434/',
      OLLAMA_MODEL: 'llama3.2',
      CLIENT_URL: 'http://localhost:5173',
    });
    assert.equal(cfg.port, 5050);
    assert.equal(cfg.ollamaBaseUrl, 'http://localhost:11434');
    assert.equal(cfg.ollamaModel, 'llama3.2');

    assert.throws(() => loadConfig({ PORT: '99999' }), /PORT/);
    assert.throws(() => loadConfig({ OLLAMA_BASE_URL: 'ftp://bad' }), /OLLAMA_BASE_URL/);
    assert.throws(() => loadConfig({ OLLAMA_MODEL: '   ' }), /OLLAMA_MODEL/);
  });
});

describe('NDJSON stream parser', () => {
  it('handles partial lines split across chunks', () => {
    const objects = [];
    const parser = createNdjsonParser((obj) => objects.push(obj));

    parser.push('{"message":{"content":"Hel');
    parser.push('lo"},"done":false}\n{"message":{"content":" world"},"done":true}\n');
    parser.flush();

    assert.equal(objects.length, 2);
    assert.equal(objects[0].message.content, 'Hello');
    assert.equal(objects[1].message.content, ' world');
    assert.equal(objects[1].done, true);
  });
});

describe('conversationService context & isolation', () => {
  it('isolates conversations and enforces context limits', () => {
    const config = loadConfig({
      MAX_CONTEXT_MESSAGES: '4',
      MAX_CONTEXT_CHARS: '2000',
    });
    const service = createConversationService({ config });

    const convA = service.createConversation('Topic A');
    const convB = service.createConversation('Topic B');

    service.appendTurn(convA.id, 'What is React?', 'React is a UI library.');
    service.appendTurn(convA.id, 'What are its advantages?', 'Reusable components and declarative UI.');
    service.appendTurn(convB.id, 'What is Python?', 'Python is a programming language.');

    const ctxA = service.buildContextMessages(convA.id, 'Explain the first one.');
    const ctxB = service.buildContextMessages(convB.id, 'Give an example.');

    assert.equal(ctxA[0].role, 'system');
    // Oldest orphaned assistant turn was trimmed to keep valid user->assistant ordering
    assert.equal(ctxA[1].role, 'user');
    assert.ok(ctxA.some((m) => m.content.includes('Reusable components and declarative UI.')));
    assert.ok(!ctxA.some((m) => m.content.includes('Python')));

    assert.ok(ctxB.some((m) => m.content.includes('Python is a programming language.')));
    assert.ok(!ctxB.some((m) => m.content.includes('React')));
  });
});

describe('Express API & Ollama integration', () => {
  it('returns health status and handles Ollama available / missing model / offline', async () => {
    const config = loadConfig({ OLLAMA_MODEL: 'llama3.2' });

    // 1. Model present
    const { app: okApp } = createApp({
      config,
      disableRateLimit: true,
      fetchImpl: async (url) => {
        if (url.endsWith('/api/tags')) {
          return new Response(JSON.stringify({ models: [{ name: 'llama3.2:latest', size: 1024 }] }), {
            status: 200,
          });
        }
        throw new Error('Unexpected URL');
      },
    });
    const okSrv = await startTestServer(okApp);
    try {
      const health = await fetch(`${okSrv.baseUrl}/api/health`).then((r) => r.json());
      assert.equal(health.success, true);
      assert.equal(health.data.status, 'ok');

      const status = await fetch(`${okSrv.baseUrl}/api/ai/status`).then((r) => r.json());
      assert.equal(status.data.ollamaRunning, true);
      assert.equal(status.data.modelAvailable, true);
      assert.equal(status.data.ready, true);

      const models = await fetch(`${okSrv.baseUrl}/api/ai/models`).then((r) => r.json());
      assert.equal(models.data.activeModel, 'llama3.2');
      assert.equal(models.data.models.length, 1);
    } finally {
      await okSrv.close();
    }

    // 2. Model missing
    const { app: missingModelApp } = createApp({
      config,
      disableRateLimit: true,
      fetchImpl: async () =>
        new Response(JSON.stringify({ models: [{ name: 'mistral:latest' }] }), { status: 200 }),
    });
    const missingSrv = await startTestServer(missingModelApp);
    try {
      const status = await fetch(`${missingSrv.baseUrl}/api/ai/status`).then((r) => r.json());
      assert.equal(status.data.ollamaRunning, true);
      assert.equal(status.data.modelAvailable, false);
      assert.equal(status.data.ready, false);
      assert.ok(status.data.instructions.steps.some((s) => s.includes('ollama pull llama3.2')));
    } finally {
      await missingSrv.close();
    }

    // 3. Ollama offline
    const { app: offlineApp } = createApp({
      config,
      disableRateLimit: true,
      fetchImpl: async () => {
        throw new Error('connect ECONNREFUSED 127.0.0.1:11434');
      },
    });
    const offlineSrv = await startTestServer(offlineApp);
    try {
      const status = await fetch(`${offlineSrv.baseUrl}/api/ai/status`).then((r) => r.json());
      assert.equal(status.data.ollamaRunning, false);
      assert.equal(status.data.ready, false);

      const chatRes = await fetch(`${offlineSrv.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'Hello?' }),
      });
      assert.equal(chatRes.status, 503);
      const chatJson = await chatRes.json();
      assert.equal(chatJson.success, false);
      assert.equal(chatJson.error.code, 'OLLAMA_UNAVAILABLE');
    } finally {
      await offlineSrv.close();
    }
  });

  it('validates empty and oversized messages and invalid conversation IDs', async () => {
    const config = loadConfig({ MAX_MESSAGE_LENGTH: '20' });
    const { app } = createApp({
      config,
      disableRateLimit: true,
      fetchImpl: async () => new Response('{}', { status: 200 }),
    });
    const srv = await startTestServer(app);
    try {
      const emptyRes = await fetch(`${srv.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: '   ' }),
      });
      assert.equal(emptyRes.status, 400);

      const longRes = await fetch(`${srv.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'This message is definitely longer than 20 characters.' }),
      });
      assert.equal(longRes.status, 400);

      const badIdRes = await fetch(`${srv.baseUrl}/api/conversations/bad$id`);
      assert.equal(badIdRes.status, 400);
    } finally {
      await srv.close();
    }
  });

  it('supports multi-turn chat, SSE streaming, conversation CRUD, and stream errors', async () => {
    const config = loadConfig({ OLLAMA_MODEL: 'llama3.2' });
    const capturedRequests = [];

    const { app } = createApp({
      config,
      disableRateLimit: true,
      fetchImpl: async (url, init) => {
        const body = init?.body ? JSON.parse(init.body) : null;
        capturedRequests.push({ url, body });

        if (body?.stream === false) {
          return new Response(
            JSON.stringify({
              model: 'llama3.2',
              message: { role: 'assistant', content: 'React is a UI library.' },
              done: true,
            }),
            { status: 200 }
          );
        }

        if (body?.stream === true) {
          const lastMsg = body.messages[body.messages.length - 1].content;
          if (lastMsg === 'trigger-missing-model') {
            return new Response('model "llama3.2" not found', { status: 404 });
          }

          return new Response(
            createNdjsonStream([
              '{"model":"llama3.2","message":{"content":"Declarative "},"done":fa',
              'lse}\n{"model":"llama3.2","message":{"content":"UI and hooks."},"done":true}\n',
            ]),
            { status: 200 }
          );
        }

        throw new Error('Unexpected call');
      },
    });

    const srv = await startTestServer(app);
    try {
      // Turn 1 (non-streaming)
      const turn1Res = await fetch(`${srv.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'What is React?' }),
      });
      assert.equal(turn1Res.status, 200);
      const turn1 = await turn1Res.json();
      const convId = turn1.data.conversationId;
      assert.equal(turn1.data.assistantMessage.content, 'React is a UI library.');

      // Turn 2 (SSE streaming follow-up in same conversation)
      const sseRes = await fetch(`${srv.baseUrl}/api/chat/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: convId,
          message: 'What are its advantages?',
        }),
      });
      assert.equal(sseRes.status, 200);
      assert.ok(sseRes.headers.get('content-type').includes('text/event-stream'));
      const sseText = await sseRes.text();
      assert.ok(sseText.includes('event: start'));
      assert.ok(sseText.includes('event: chunk'));
      assert.ok(sseText.includes('Declarative '));
      assert.ok(sseText.includes('UI and hooks.'));
      assert.ok(sseText.includes('event: done'));

      // Verify Turn 2 sent Turn 1 context to Ollama
      const secondCallMessages = capturedRequests[1].body.messages;
      assert.ok(secondCallMessages.some((m) => m.content === 'What is React?'));
      assert.ok(secondCallMessages.some((m) => m.content === 'React is a UI library.'));

      // Verify conversation stored both turns
      const convData = await fetch(`${srv.baseUrl}/api/conversations/${convId}`).then((r) =>
        r.json()
      );
      assert.equal(convData.data.messages.length, 4);

      // Stream error event when model missing
      const errSse = await fetch(`${srv.baseUrl}/api/chat/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'trigger-missing-model' }),
      });
      const errText = await errSse.text();
      assert.ok(errText.includes('event: error'));
      assert.ok(errText.includes('MODEL_NOT_FOUND'));

      // Clear and delete conversation
      const clearRes = await fetch(`${srv.baseUrl}/api/conversations/${convId}/clear`, {
        method: 'POST',
      }).then((r) => r.json());
      assert.equal(clearRes.data.messages.length, 0);

      const delRes = await fetch(`${srv.baseUrl}/api/conversations/${convId}`, {
        method: 'DELETE',
      }).then((r) => r.json());
      assert.equal(delRes.data.deleted, true);
    } finally {
      await srv.close();
    }
  });

  it('supports cancelling an active Ollama stream via AbortController', async () => {
    const config = loadConfig({ OLLAMA_MODEL: 'llama3.2' });
    const ollamaService = createOllamaService({
      config,
      fetchImpl: async (_url, init) => {
        return new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => {
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
          });
        });
      },
    });

    const controller = new AbortController();
    setTimeout(() => controller.abort(), 30);

    await assert.rejects(
      () =>
        ollamaService.streamChat({
          messages: [{ role: 'user', content: 'Hello' }],
          signal: controller.signal,
        }),
      (err) => err.code === 'REQUEST_CANCELLED'
    );
  });
});
