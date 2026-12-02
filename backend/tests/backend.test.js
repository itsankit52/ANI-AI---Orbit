const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { loadConfig } = require('../src/config/env');
const { createConversationService } = require('../src/services/conversationService');
const { ANI_SYSTEM_PROMPT } = require('../src/config/prompts');
const { createApp } = require('../src/app');
const m = require('./helpers/mockGroq');

function postJson(url, body, init = {}) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    ...init,
  });
}

describe('env config validation', () => {
  it('loads core values and rejects invalid values', () => {
    const cfg = loadConfig({
      PORT: '5050',
      GROQ_BASE_URL: 'https://api.groq.com/openai/v1/',
      GROQ_MODEL: 'openai/gpt-oss-20b',
      CLIENT_URL: 'http://localhost:5173',
    });
    assert.equal(cfg.port, 5050);
    assert.equal(cfg.groqBaseUrl, 'https://api.groq.com/openai/v1');
    assert.equal(cfg.groqModel, 'openai/gpt-oss-20b');

    assert.throws(() => loadConfig({ PORT: '99999' }), /PORT/);
    assert.throws(() => loadConfig({ GROQ_BASE_URL: 'ftp://bad' }), /GROQ_BASE_URL/);
    assert.throws(() => loadConfig({ GROQ_MODEL: '   ' }), /GROQ_MODEL/);
  });
});

describe('conversationService context & isolation', () => {
  it('isolates conversations and enforces context limits', () => {
    const config = loadConfig({
      MAX_CONTEXT_MESSAGES: '4',
      // Budget includes the system prompt; leave ~2000 chars for history.
      MAX_CONTEXT_CHARS: String(ANI_SYSTEM_PROMPT.length + 2000),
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
    assert.ok(ctxA.some((msg) => msg.content.includes('Reusable components and declarative UI.')));
    assert.ok(!ctxA.some((msg) => msg.content.includes('Python')));

    assert.ok(ctxB.some((msg) => msg.content.includes('Python is a programming language.')));
    assert.ok(!ctxB.some((msg) => msg.content.includes('React')));
  });
});

describe('Express API & GroqCloud integration', () => {
  it('returns health and AI status for ready / missing model / offline providers', async () => {
    const config = m.testConfig();

    // 1. Ready
    const { app: okApp } = createApp({
      config,
      disableRateLimit: true,
      fetchImpl: async (url) => {
        if (url.endsWith('/models')) return m.modelsResponse();
        throw new Error('Unexpected URL');
      },
    });
    const okSrv = await m.startTestServer(okApp);
    try {
      const health = await fetch(`${okSrv.baseUrl}/api/health`).then((r) => r.json());
      assert.equal(health.success, true);
      assert.equal(health.data.status, 'ok');

      const statusRes = await fetch(`${okSrv.baseUrl}/api/ai/status`);
      const statusText = await statusRes.text();
      assert.ok(!statusText.includes(m.FAKE_KEY));
      const status = JSON.parse(statusText);
      assert.equal(status.success, true);
      assert.equal(status.data.provider, 'groq');
      assert.equal(status.data.providerReachable, true);
      assert.equal(status.data.modelAvailable, true);
      assert.equal(status.data.ready, true);

      const models = await fetch(`${okSrv.baseUrl}/api/ai/models`).then((r) => r.json());
      assert.equal(models.data.activeModel, m.TEST_MODEL);
      assert.equal(models.data.models.length, 1);
    } finally {
      await okSrv.close();
    }

    // 2. Model missing
    const { app: missingModelApp } = createApp({
      config,
      disableRateLimit: true,
      fetchImpl: async () => m.modelsResponse(['llama-3.1-8b-instant']),
    });
    const missingSrv = await m.startTestServer(missingModelApp);
    try {
      const status = await fetch(`${missingSrv.baseUrl}/api/ai/status`).then((r) => r.json());
      assert.equal(status.data.providerReachable, true);
      assert.equal(status.data.modelAvailable, false);
      assert.equal(status.data.ready, false);
      assert.equal(status.data.errorCode, 'MODEL_NOT_FOUND');
    } finally {
      await missingSrv.close();
    }

    // 3. Provider unreachable
    const { app: offlineApp } = createApp({
      config,
      disableRateLimit: true,
      fetchImpl: async () => {
        throw new TypeError('fetch failed');
      },
    });
    const offlineSrv = await m.startTestServer(offlineApp);
    try {
      const status = await fetch(`${offlineSrv.baseUrl}/api/ai/status`).then((r) => r.json());
      assert.equal(status.data.providerReachable, false);
      assert.equal(status.data.ready, false);

      const chatRes = await postJson(`${offlineSrv.baseUrl}/api/chat`, { message: 'Hello?' });
      assert.equal(chatRes.status, 503);
      const chatJson = await chatRes.json();
      assert.equal(chatJson.success, false);
      assert.equal(chatJson.error.code, 'AI_UNAVAILABLE');
    } finally {
      await offlineSrv.close();
    }
  });

  it('starts without GROQ_API_KEY and reports configuration instructions', async () => {
    let providerCalls = 0;
    const { app } = createApp({
      config: m.testConfig({ GROQ_API_KEY: '' }),
      disableRateLimit: true,
      fetchImpl: async () => {
        providerCalls += 1;
        throw new Error('should not be called');
      },
    });
    const srv = await m.startTestServer(app);
    try {
      const statusRes = await fetch(`${srv.baseUrl}/api/ai/status`);
      assert.equal(statusRes.status, 200);
      const status = await statusRes.json();
      assert.equal(status.data.ready, false);
      assert.equal(status.data.errorCode, 'AI_NOT_CONFIGURED');
      assert.ok(status.data.instructions.summary.length > 0);

      const chatRes = await postJson(`${srv.baseUrl}/api/chat`, { message: 'Hi' });
      assert.equal(chatRes.status, 503);
      assert.equal((await chatRes.json()).error.code, 'AI_NOT_CONFIGURED');

      const sse = await postJson(`${srv.baseUrl}/api/chat/stream`, { message: 'Hi' });
      const events = m.parseSseEvents(await sse.text());
      assert.deepEqual(
        events.map((e) => e.event),
        ['start', 'error']
      );
      assert.equal(events[1].data.code, 'AI_NOT_CONFIGURED');
      assert.equal(providerCalls, 0);
    } finally {
      await srv.close();
    }
  });

  it('validates empty and oversized messages and invalid conversation IDs', async () => {
    const config = m.testConfig({ MAX_MESSAGE_LENGTH: '20' });
    const { app } = createApp({
      config,
      disableRateLimit: true,
      fetchImpl: async () => m.completionResponse('unused'),
    });
    const srv = await m.startTestServer(app);
    try {
      const emptyRes = await postJson(`${srv.baseUrl}/api/chat`, { message: '   ' });
      assert.equal(emptyRes.status, 400);

      const longRes = await postJson(`${srv.baseUrl}/api/chat`, {
        message: 'This message is definitely longer than 20 characters.',
      });
      assert.equal(longRes.status, 400);

      const badIdRes = await fetch(`${srv.baseUrl}/api/conversations/bad$id`);
      assert.equal(badIdRes.status, 400);
    } finally {
      await srv.close();
    }
  });

  it('supports multi-turn chat, SSE streaming, conversation CRUD, and stream errors', async () => {
    const capturedRequests = [];

    const { app } = createApp({
      config: m.testConfig(),
      disableRateLimit: true,
      fetchImpl: async (url, init) => {
        const body = init?.body ? JSON.parse(init.body) : null;
        capturedRequests.push({ url, body });

        if (body?.stream === false) {
          return m.completionResponse('React is a UI library.');
        }

        const lastMsg = body.messages[body.messages.length - 1].content;
        if (lastMsg === 'trigger-missing-model') {
          return m.errorResponse(404, { code: 'model_not_found' });
        }
        if (lastMsg === 'trigger-rate-limit') {
          return m.errorResponse(429, { code: 'rate_limit_exceeded' }, { 'Retry-After': '12' });
        }
        return m.sseStreamResponse([
          m.deltaFrame({ reasoning: 'internal thoughts' }),
          m.tokenFrame('Declarative '),
          m.tokenFrame('UI and hooks.'),
          m.finishFrame('stop'),
          m.DONE_FRAME,
        ]);
      },
    });

    const srv = await m.startTestServer(app);
    try {
      // Turn 1 (non-streaming)
      const turn1Res = await postJson(`${srv.baseUrl}/api/chat`, { message: 'What is React?' });
      assert.equal(turn1Res.status, 200);
      const turn1 = await turn1Res.json();
      const convId = turn1.data.conversationId;
      assert.deepEqual(Object.keys(turn1.data).sort(), [
        'assistantMessage',
        'conversationId',
        'conversationTitle',
        'model',
        'userMessage',
      ]);
      assert.equal(turn1.data.model, m.TEST_MODEL);
      assert.equal(turn1.data.assistantMessage.content, 'React is a UI library.');

      // Turn 2 (SSE streaming follow-up in same conversation)
      const sseRes = await postJson(`${srv.baseUrl}/api/chat/stream`, {
        conversationId: convId,
        message: 'What are its advantages?',
      });
      assert.equal(sseRes.status, 200);
      assert.ok(sseRes.headers.get('content-type').includes('text/event-stream'));
      const sseText = await sseRes.text();
      assert.ok(!sseText.includes('internal thoughts'), 'reasoning must not be streamed');

      const events = m.parseSseEvents(sseText);
      assert.deepEqual(
        events.map((e) => e.event),
        ['start', 'chunk', 'chunk', 'done']
      );
      assert.deepEqual(Object.keys(events[0].data).sort(), ['conversationId', 'messageId']);
      assert.equal(events[0].data.conversationId, convId);
      assert.deepEqual(events[1].data, { token: 'Declarative ' });
      assert.deepEqual(events[2].data, { token: 'UI and hooks.' });
      const done = events[3].data;
      assert.deepEqual(Object.keys(done).sort(), [
        'assistantMessage',
        'conversationId',
        'conversationTitle',
        'doneReason',
        'model',
        'userMessage',
      ]);
      assert.equal(done.model, m.TEST_MODEL);
      assert.equal(done.doneReason, 'stop');
      assert.equal(done.assistantMessage.content, 'Declarative UI and hooks.');

      // Turn 2 sent Turn 1 context to the provider
      const secondCallMessages = capturedRequests[1].body.messages;
      assert.equal(secondCallMessages[0].role, 'system');
      assert.ok(secondCallMessages.some((msg) => msg.content === 'What is React?'));
      assert.ok(secondCallMessages.some((msg) => msg.content === 'React is a UI library.'));

      // Conversation stored both turns
      const convData = await fetch(`${srv.baseUrl}/api/conversations/${convId}`).then((r) => r.json());
      assert.equal(convData.data.messages.length, 4);

      // Stream error event when model missing
      const errEvents = m.parseSseEvents(
        await (await postJson(`${srv.baseUrl}/api/chat/stream`, { message: 'trigger-missing-model' })).text()
      );
      assert.deepEqual(
        errEvents.map((e) => e.event),
        ['start', 'error']
      );
      assert.deepEqual(Object.keys(errEvents[1].data).sort(), ['code', 'details', 'message']);
      assert.equal(errEvents[1].data.code, 'MODEL_NOT_FOUND');

      // Stream error event with Retry-After on rate limit
      const rlEvents = m.parseSseEvents(
        await (await postJson(`${srv.baseUrl}/api/chat/stream`, { message: 'trigger-rate-limit' })).text()
      );
      assert.equal(rlEvents[1].data.code, 'AI_RATE_LIMITED');
      assert.equal(rlEvents[1].data.details.retryAfterSeconds, 12);
      assert.ok(!JSON.stringify(rlEvents).includes('SHOULD_NOT_LEAK'));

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

  it('persists partial content when the client disconnects mid-stream', async () => {
    const { app, conversationService } = createApp({
      config: m.testConfig(),
      disableRateLimit: true,
      fetchImpl: async (_url, init) =>
        m.sseStreamResponse([m.tokenFrame('Partial answer')], { signal: init.signal, hang: true }),
    });
    const srv = await m.startTestServer(app);
    try {
      const created = conversationService.createConversation('Disconnect test');
      const clientAbort = new AbortController();
      const res = await postJson(
        `${srv.baseUrl}/api/chat/stream`,
        { conversationId: created.id, message: 'Tell me something' },
        { signal: clientAbort.signal }
      );

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let received = '';
      while (!received.includes('event: chunk')) {
        const { value, done } = await reader.read();
        if (done) break;
        received += decoder.decode(value, { stream: true });
      }
      clientAbort.abort();
      await reader.cancel().catch(() => {});

      // Give the server a moment to observe the disconnect and persist.
      for (let i = 0; i < 50 && conversationService.getConversation(created.id).messages.length < 2; i++) {
        await new Promise((r) => setTimeout(r, 10));
      }
      const messages = conversationService.getConversation(created.id).messages;
      assert.equal(messages.length, 2);
      assert.equal(messages[1].content, 'Partial answer');
    } finally {
      await srv.close();
    }
  });
});
