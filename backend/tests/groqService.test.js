const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { loadConfig } = require('../src/config/env');
const { createGroqService } = require('../src/services/groqService');
const m = require('./helpers/mockGroq');

const MESSAGES = [
  { role: 'system', content: 'sys' },
  { role: 'user', content: 'Hello' },
];

function serviceWith(fetchImpl, configOverrides = {}, extra = {}) {
  return createGroqService({ config: m.testConfig(configOverrides), fetchImpl, ...extra });
}

async function expectCode(promise, code) {
  let caught;
  await assert.rejects(promise, (err) => {
    caught = err;
    return err.code === code;
  });
  // Sanitization: no raw provider text or secret in the surfaced error.
  const serialized = JSON.stringify({ m: caught.message, d: caught.details });
  assert.ok(!serialized.includes('SHOULD_NOT_LEAK'), `raw provider text leaked: ${serialized}`);
  assert.ok(!serialized.includes(m.FAKE_KEY), 'API key leaked');
  return caught;
}

describe('config: GroqCloud environment', () => {
  it('applies defaults and keeps the API key out of enumerable output', () => {
    const cfg = loadConfig({ GROQ_API_KEY: m.FAKE_KEY, GROQ_MODEL: '', GROQ_BASE_URL: '', AI_REASONING_EFFORT: '', AI_MAX_COMPLETION_TOKENS: '' });
    assert.equal(cfg.groqBaseUrl, 'https://api.groq.com/openai/v1');
    assert.equal(cfg.groqModel, 'openai/gpt-oss-20b');
    assert.equal(cfg.reasoningEffort, 'low');
    assert.equal(cfg.maxCompletionTokens, 4096);
    assert.equal(cfg.hasGroqApiKey, true);
    assert.equal(cfg.groqApiKey, m.FAKE_KEY);
    assert.ok(!JSON.stringify(cfg).includes(m.FAKE_KEY));
    assert.ok(!Object.keys(cfg).includes('groqApiKey'));
    assert.ok(!JSON.stringify({ ...cfg }).includes(m.FAKE_KEY));
  });

  it('does not throw when the API key is missing', () => {
    const cfg = loadConfig({ GROQ_API_KEY: '' });
    assert.equal(cfg.hasGroqApiKey, false);
    assert.equal(cfg.groqApiKey, '');
  });

  it('rejects invalid values', () => {
    assert.throws(() => loadConfig({ GROQ_BASE_URL: 'ftp://bad' }), /GROQ_BASE_URL/);
    assert.throws(() => loadConfig({ GROQ_MODEL: '   ' }), /GROQ_MODEL/);
    assert.throws(() => loadConfig({ AI_REASONING_EFFORT: 'extreme' }), /AI_REASONING_EFFORT/);
    assert.throws(() => loadConfig({ AI_MAX_COMPLETION_TOKENS: '-5' }), /AI_MAX_COMPLETION_TOKENS/);
  });
});

describe('groqService: request shape', () => {
  it('posts to /chat/completions with bearer auth and reasoning controls', async () => {
    const calls = [];
    const service = serviceWith(async (url, init) => {
      calls.push({ url, init, body: JSON.parse(init.body) });
      return m.completionResponse('Hi there');
    });
    const result = await service.chat({ messages: MESSAGES });

    assert.equal(calls[0].url, `${m.TEST_BASE_URL}/chat/completions`);
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(calls[0].init.headers.Authorization, `Bearer ${m.FAKE_KEY}`);
    assert.deepEqual(calls[0].body.messages, MESSAGES);
    assert.equal(calls[0].body.model, m.TEST_MODEL);
    assert.equal(calls[0].body.stream, false);
    assert.equal(calls[0].body.max_completion_tokens, 4096);
    assert.equal(calls[0].body.reasoning_effort, 'low');
    assert.equal(calls[0].body.include_reasoning, false);

    assert.deepEqual(result, { model: m.TEST_MODEL, content: 'Hi there', doneReason: 'stop', evalCount: 5 });
  });

  it('omits reasoning parameters for non gpt-oss models', async () => {
    let body;
    const service = serviceWith(
      async (_url, init) => {
        body = JSON.parse(init.body);
        return m.completionResponse('ok');
      },
      { GROQ_MODEL: 'llama-3.3-70b-versatile' }
    );
    await service.chat({ messages: MESSAGES });
    assert.equal(body.reasoning_effort, undefined);
    assert.equal(body.include_reasoning, undefined);
  });
});

describe('groqService: missing API key', () => {
  it('never calls the provider and returns configuration errors', async () => {
    let called = 0;
    const service = serviceWith(
      async () => {
        called += 1;
        return m.modelsResponse();
      },
      { GROQ_API_KEY: '' }
    );

    const status = await service.getStatus();
    assert.equal(status.ready, false);
    assert.equal(status.providerReachable, false);
    assert.equal(status.errorCode, 'AI_NOT_CONFIGURED');
    assert.ok(status.instructions.steps.some((s) => s.includes('GROQ_API_KEY')));

    await expectCode(service.chat({ messages: MESSAGES }), 'AI_NOT_CONFIGURED');
    await expectCode(service.streamChat({ messages: MESSAGES }), 'AI_NOT_CONFIGURED');
    await expectCode(service.listModels(), 'AI_NOT_CONFIGURED');
    assert.equal(called, 0);
  });
});

describe('groqService: HTTP error mapping', () => {
  const cases = [
    [401, {}, {}, 'AI_AUTH_FAILED', 503],
    [403, {}, {}, 'AI_AUTH_FAILED', 503],
    [404, { code: 'model_not_found' }, {}, 'MODEL_NOT_FOUND', 404],
    [429, { type: 'tokens', code: 'rate_limit_exceeded' }, { 'Retry-After': '7' }, 'AI_RATE_LIMITED', 429],
    [400, { type: 'invalid_request_error' }, {}, 'AI_BAD_REQUEST', 400],
    [400, { code: 'context_length_exceeded' }, {}, 'CONTEXT_TOO_LONG', 413],
    [413, {}, {}, 'CONTEXT_TOO_LONG', 413],
    [500, {}, {}, 'AI_PROVIDER_ERROR', 502],
    [503, {}, {}, 'AI_PROVIDER_ERROR', 502],
  ];

  for (const [status, error, headers, code, httpStatus] of cases) {
    it(`maps HTTP ${status}${error.code ? ` (${error.code})` : ''} to ${code}`, async () => {
      const service = serviceWith(async () => m.errorResponse(status, error, headers));
      const err = await expectCode(service.chat({ messages: MESSAGES }), code);
      assert.equal(err.statusCode, httpStatus);
      if (code === 'AI_RATE_LIMITED') {
        assert.equal(err.details.retryAfterSeconds, 7);
      }
      await expectCode(service.streamChat({ messages: MESSAGES }), code);
    });
  }

  it('maps network failures to AI_UNAVAILABLE', async () => {
    const service = serviceWith(async () => {
      throw new TypeError('fetch failed');
    });
    await expectCode(service.chat({ messages: MESSAGES }), 'AI_UNAVAILABLE');
    await expectCode(service.streamChat({ messages: MESSAGES }), 'AI_UNAVAILABLE');
  });

  it('treats an empty non-streaming completion as EMPTY_AI_RESPONSE', async () => {
    const service = serviceWith(async () => m.completionResponse('', { finishReason: 'length' }));
    const err = await expectCode(service.chat({ messages: MESSAGES }), 'EMPTY_AI_RESPONSE');
    assert.equal(err.details.finishReason, 'length');
  });
});

describe('groqService: streaming', () => {
  it('forwards content tokens only, ignoring reasoning and empty deltas', async () => {
    const tokens = [];
    let doneInfo;
    let body;
    const service = serviceWith(async (_url, init) => {
      body = JSON.parse(init.body);
      return m.sseStreamResponse([
        ': keep-alive\n\n',
        m.deltaFrame({ role: 'assistant', content: '' }),
        m.deltaFrame({ reasoning: 'secret chain of thought' }),
        m.tokenFrame('Hel'),
        // frame split across network chunks
        m.tokenFrame('lo').slice(0, 20),
        m.tokenFrame('lo').slice(20),
        m.deltaFrame({}),
        m.finishFrame('stop'),
        m.DONE_FRAME,
      ]);
    });

    const result = await service.streamChat({
      messages: MESSAGES,
      onToken: (t) => tokens.push(t),
      onDone: (info) => {
        doneInfo = info;
      },
    });

    assert.equal(body.stream, true);
    assert.deepEqual(tokens, ['Hel', 'lo']);
    assert.ok(!tokens.join('').includes('secret'));
    assert.deepEqual(doneInfo, { model: m.TEST_MODEL, content: 'Hello', doneReason: 'stop' });
    assert.equal(result.content, 'Hello');
  });

  it('handles CRLF framing and skips malformed frames', async () => {
    const tokens = [];
    const service = serviceWith(async () =>
      m.sseStreamResponse([
        m.tokenFrame('A').replace(/\n/g, '\r\n'),
        'data: {"choices":[{"delta":{"content":"BROKEN"\r\n\r\n',
        m.tokenFrame('B'),
        m.finishFrame(),
        m.DONE_FRAME,
      ])
    );
    const result = await service.streamChat({ messages: MESSAGES, onToken: (t) => tokens.push(t) });
    assert.deepEqual(tokens, ['A', 'B']);
    assert.equal(result.content, 'AB');
  });

  it('completes when the stream ends without [DONE]', async () => {
    const service = serviceWith(async () => m.sseStreamResponse([m.tokenFrame('x'), m.finishFrame('length')]));
    const result = await service.streamChat({ messages: MESSAGES });
    assert.equal(result.doneReason, 'length');
  });

  it('raises EMPTY_AI_RESPONSE for reasoning-only streams and never calls onDone', async () => {
    let doneCalled = false;
    const service = serviceWith(async () =>
      m.sseStreamResponse([
        m.deltaFrame({ reasoning: 'thinking...' }),
        m.finishFrame('length'),
        m.DONE_FRAME,
      ])
    );
    const err = await expectCode(
      service.streamChat({
        messages: MESSAGES,
        onDone: () => {
          doneCalled = true;
        },
      }),
      'EMPTY_AI_RESPONSE'
    );
    assert.equal(err.details.finishReason, 'length');
    assert.equal(doneCalled, false);
  });

  it('raises EMPTY_AI_RESPONSE when every frame is malformed', async () => {
    const service = serviceWith(async () => m.sseStreamResponse(['data: {oops\n\n', 'data: nope\n\n']));
    await expectCode(service.streamChat({ messages: MESSAGES }), 'EMPTY_AI_RESPONSE');
  });

  it('maps provider errors that occur mid-stream', async () => {
    const tokens = [];
    const service = serviceWith(async () =>
      m.sseStreamResponse([
        m.tokenFrame('partial'),
        m.sseFrame({ error: { message: 'SHOULD_NOT_LEAK', type: 'tokens', code: 'rate_limit_exceeded' } }),
        m.tokenFrame('never'),
      ])
    );
    await expectCode(service.streamChat({ messages: MESSAGES, onToken: (t) => tokens.push(t) }), 'AI_RATE_LIMITED');
    assert.deepEqual(tokens, ['partial']);
  });

  it('maps x_groq mid-stream errors', async () => {
    const service = serviceWith(async () =>
      m.sseStreamResponse([m.sseFrame({ x_groq: { error: { message: 'SHOULD_NOT_LEAK', type: 'server_error' } } })])
    );
    await expectCode(service.streamChat({ messages: MESSAGES }), 'AI_PROVIDER_ERROR');
  });
});

describe('groqService: timeout and cancellation', () => {
  it('maps a request timeout to AI_TIMEOUT (fetch rejects with signal.reason)', async () => {
    const service = serviceWith(m.hangingFetch(), { REQUEST_TIMEOUT_MS: '40' });
    await expectCode(service.chat({ messages: MESSAGES }), 'AI_TIMEOUT');
    await expectCode(service.streamChat({ messages: MESSAGES }), 'AI_TIMEOUT');
  });

  it('maps client cancellation before the response to REQUEST_CANCELLED', async () => {
    const service = serviceWith(m.hangingFetch());
    const controller = new AbortController();
    setTimeout(() => controller.abort(new Error('CLIENT_DISCONNECTED')), 20);
    await expectCode(service.streamChat({ messages: MESSAGES, signal: controller.signal }), 'REQUEST_CANCELLED');
  });

  it('keeps partial content when cancelled mid-stream', async () => {
    const controller = new AbortController();
    const service = serviceWith(async (_url, init) =>
      m.sseStreamResponse([m.tokenFrame('Partial ')], { signal: init.signal, hang: true })
    );
    const err = await expectCode(
      service.streamChat({
        messages: MESSAGES,
        signal: controller.signal,
        onToken: () => controller.abort(new Error('CLIENT_DISCONNECTED')),
      }),
      'REQUEST_CANCELLED'
    );
    assert.equal(err.partialContent, 'Partial ');
  });
});

describe('groqService: status and models', () => {
  it('reports ready when the model is listed and caches results', async () => {
    let calls = 0;
    let clock = 1000;
    const service = serviceWith(
      async (url, init) => {
        calls += 1;
        assert.equal(url, `${m.TEST_BASE_URL}/models`);
        assert.equal(init.headers.Authorization, `Bearer ${m.FAKE_KEY}`);
        return m.modelsResponse([m.TEST_MODEL, 'llama-3.1-8b-instant']);
      },
      {},
      { now: () => clock, statusCacheTtlMs: 30000 }
    );

    const [a, b] = await Promise.all([service.getStatus(), service.getStatus()]);
    assert.equal(calls, 1, 'concurrent checks share one request');
    assert.deepEqual(a, b);
    assert.deepEqual(a, {
      provider: 'groq',
      providerReachable: true,
      model: m.TEST_MODEL,
      modelAvailable: true,
      ready: true,
      instructions: null,
    });

    clock += 29000;
    await service.getStatus();
    assert.equal(calls, 1, 'served from cache within TTL');

    clock += 2000;
    await service.getStatus();
    assert.equal(calls, 2, 'refreshed after TTL');

    const models = await service.listModels();
    assert.equal(models.activeModel, m.TEST_MODEL);
    assert.equal(models.models.length, 2);
    assert.equal(models.models[0].name, m.TEST_MODEL);
  });

  it('reports a missing model with instructions', async () => {
    const service = serviceWith(async () => m.modelsResponse(['llama-3.1-8b-instant']));
    const status = await service.getStatus();
    assert.equal(status.providerReachable, true);
    assert.equal(status.modelAvailable, false);
    assert.equal(status.ready, false);
    assert.equal(status.errorCode, 'MODEL_NOT_FOUND');
    assert.ok(status.instructions.steps[0].includes('llama-3.1-8b-instant'));
  });

  it('reports an invalid key and caches failures', async () => {
    let calls = 0;
    const service = serviceWith(async () => {
      calls += 1;
      return m.errorResponse(401, { code: 'invalid_api_key' });
    });
    const status = await service.getStatus();
    await service.getStatus();
    assert.equal(calls, 1);
    assert.equal(status.providerReachable, true);
    assert.equal(status.ready, false);
    assert.equal(status.errorCode, 'AI_AUTH_FAILED');
    assert.ok(!JSON.stringify(status).includes(m.FAKE_KEY));
    assert.ok(!JSON.stringify(status).includes('SHOULD_NOT_LEAK'));
  });

  it('reports an unreachable provider', async () => {
    const service = serviceWith(async () => {
      throw new TypeError('fetch failed');
    });
    const status = await service.getStatus();
    assert.equal(status.providerReachable, false);
    assert.equal(status.ready, false);
    assert.equal(status.errorCode, 'AI_UNAVAILABLE');
  });
});
