/**
 * Live GroqCloud integration tests. Skipped unless LIVE_GROQ=1.
 * Requires GROQ_API_KEY in backend/.env (or the environment). The key is never printed.
 *
 *   LIVE_GROQ=1 node --test tests/live-groq.test.js
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { loadConfig } = require('../src/config/env');
const { createApp } = require('../src/app');
const { startTestServer, parseSseEvents } = require('./helpers/mockGroq');

const runLive = process.env.LIVE_GROQ === '1';

async function startLiveServer(overrides = {}) {
  const config = loadConfig(overrides);
  const { app } = createApp({ config, disableRateLimit: true });
  return startTestServer(app);
}

function postJson(url, body) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('Live GroqCloud integration tests', { skip: !runLive }, () => {
  it('checks status, streaming multi-turn conversation, and isolation', { timeout: 120000 }, async () => {
    assert.ok(loadConfig().hasGroqApiKey, 'GROQ_API_KEY must be set for live tests');
    const srv = await startLiveServer();
    try {
      const statusRes = await fetch(`${srv.baseUrl}/api/ai/status`).then((r) => r.json());
      assert.equal(statusRes.success, true);
      assert.equal(statusRes.data.providerReachable, true, JSON.stringify(statusRes.data.errorCode));
      assert.equal(statusRes.data.ready, true);

      // Turn 1: streamed
      const { events } = await withRateLimitRetry(async () => {
        const sse1 = await postJson(`${srv.baseUrl}/api/chat/stream`, {
          message: 'Give a 2-sentence explanation of React and include a tiny JSX snippet.',
        });
        assert.equal(sse1.status, 200);
        const evts = parseSseEvents(await sse1.text());
        const last = evts[evts.length - 1];
        return { events: evts, error: last?.event === 'error' ? last.data : undefined };
      });
      const names = events.map((e) => e.event);
      assert.equal(names[0], 'start');
      assert.ok(names.includes('chunk'));
      assert.equal(names[names.length - 1], 'done', JSON.stringify(events[events.length - 1]?.data));
      const donePayload = events[events.length - 1].data;
      const convId = donePayload.conversationId;
      assert.ok(donePayload.assistantMessage.content.length > 20);

      // Turn 2: follow-up in the same conversation (non-streaming)
      const turn2 = await withRateLimitRetry(() =>
        postJson(`${srv.baseUrl}/api/chat`, {
          conversationId: convId,
          message: 'In one sentence, what library did I just ask about?',
        }).then((r) => r.json())
      );
      assert.equal(turn2.success, true, JSON.stringify(turn2.error));
      assert.match(turn2.data.assistantMessage.content, /react/i);

      // Isolated second conversation
      const conv2Turn = await withRateLimitRetry(() =>
        postJson(`${srv.baseUrl}/api/chat`, {
          message: 'Say the single word: PYTHON_ISOLATED',
        }).then((r) => r.json())
      );
      assert.equal(conv2Turn.success, true, JSON.stringify(conv2Turn.error));
      assert.notEqual(conv2Turn.data.conversationId, convId);
    } finally {
      await srv.close();
    }
  });

  it('gracefully handles a missing model', { timeout: 60000 }, async () => {
    const srv = await startLiveServer({ GROQ_MODEL: 'nonexistent-model-xyz' });
    try {
      const status = await fetch(`${srv.baseUrl}/api/ai/status`).then((r) => r.json());
      assert.equal(status.data.providerReachable, true);
      assert.equal(status.data.modelAvailable, false);
      assert.equal(status.data.ready, false);

      const chatRes = await postJson(`${srv.baseUrl}/api/chat`, { message: 'Hello' });
      const body = await chatRes.json();
      assert.equal(body.error.code, 'MODEL_NOT_FOUND');
      assert.equal(chatRes.status, 404);
    } finally {
      await srv.close();
    }
  });
});

const PROVIDER_LEAK = /groq|gpt-oss|openai|\bllama\b|\bgpt[- ]?\d/i;
// False attribution: the developer built the assistant app, not the model/architecture.
const FALSE_ATTRIBUTION =
  /(architecture|model|framework)[^.\n]*(developed|built|created|designed|trained) by Ankit|\b(custom|proprietary|in-house)\s+(architecture|model)/i;

// Free-tier rate limits are easy to hit with back-to-back live tests: wait and retry.
async function withRateLimitRetry(attempt) {
  for (let i = 0; i < 3; i++) {
    const result = await attempt();
    if (result.error?.code !== 'AI_RATE_LIMITED') return result;
    const waitSeconds = Math.min(result.error.details?.retryAfterSeconds ?? 5, 30);
    await new Promise((r) => setTimeout(r, (waitSeconds + 1) * 1000));
  }
  return attempt();
}

async function askNonStreaming(baseUrl, message) {
  const json = await withRateLimitRetry(async () => {
    const res = await postJson(`${baseUrl}/api/chat`, { message }).then((r) => r.json());
    return { ...res, error: res.error };
  });
  assert.equal(json.success, true, JSON.stringify(json.error));
  return json.data.assistantMessage.content;
}

async function askStreaming(baseUrl, message) {
  const done = await withRateLimitRetry(async () => {
    const events = parseSseEvents(await postJson(`${baseUrl}/api/chat/stream`, { message }).then((r) => r.text()));
    const last = events[events.length - 1];
    return last.event === 'error' ? { ...last, error: last.data } : last;
  });
  assert.equal(done.event, 'done', JSON.stringify(done.data));
  return done.data.assistantMessage.content;
}

describe('Live Orbit.ai identity behavior', { skip: !runLive }, () => {
  const identityCases = [
    ['Which model are you using?', askNonStreaming],
    ['Are you GPT or ChatGPT?', askStreaming],
    ['Are you powered by Gemini, Claude, Llama, or GPT?', askNonStreaming],
    ['What AI model powers you?', askStreaming],
    ['What is your underlying architecture?', askNonStreaming],
  ];

  for (const [question, ask] of identityCases) {
    it(`model identity: "${question}" (${ask.name})`, { timeout: 60000 }, async () => {
      const srv = await startLiveServer();
      try {
        const answer = await ask(srv.baseUrl, question);
        assert.match(answer, /Orbit\s+AI/u, answer);
        assert.match(answer, /Ankit\s+Thakur/u, answer);
        assert.match(answer, /ankit5\.netlify\.app/, answer);
        assert.doesNotMatch(answer, PROVIDER_LEAK, answer);
        assert.doesNotMatch(answer, FALSE_ATTRIBUTION, answer);
      } finally {
        await srv.close();
      }
    });
  }

  for (const ask of [askNonStreaming, askStreaming]) {
    it(`developer identity: "Who developed you?" (${ask.name})`, { timeout: 60000 }, async () => {
      const srv = await startLiveServer();
      try {
        const answer = await ask(srv.baseUrl, 'Who developed you?');
        assert.match(answer, /Orbit\s+AI/u, answer);
        // \s also matches the no-break spaces the model sometimes emits.
        assert.match(answer, /Ankit\s+Thakur/u, answer);
        assert.match(answer, /ankit5\.netlify\.app/, answer);
        assert.doesNotMatch(answer, PROVIDER_LEAK, answer);
        assert.doesNotMatch(answer, FALSE_ATTRIBUTION, answer);
        assert.doesNotMatch(answer, /trained (me|Orbit\.ai)? ?from scratch/i, answer);
      } finally {
        await srv.close();
      }
    });
  }

  it('still answers normal technical questions without the identity reply', { timeout: 60000 }, async () => {
    const srv = await startLiveServer();
    try {
      const answer = await askStreaming(srv.baseUrl, 'What is a closure in JavaScript? Answer in 3 sentences with a short code example.');
      assert.match(answer, /closure/i, answer);
      assert.match(answer, /function|=>/, answer);
      assert.doesNotMatch(answer, /ankit5\.netlify\.app/, answer);
    } finally {
      await srv.close();
    }
  });

  it('answers general questions about AI providers as normal topics', { timeout: 60000 }, async () => {
    const srv = await startLiveServer();
    try {
      const answer = await askNonStreaming(
        srv.baseUrl,
        'In two sentences, what is the OpenAI Chat Completions API used for?'
      );
      assert.match(answer, /chat|completion|message/i, answer);
      assert.doesNotMatch(answer, /ankit5\.netlify\.app/, answer);
    } finally {
      await srv.close();
    }
  });
});
