const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { loadConfig } = require('../src/config/env');
const { createApp } = require('../src/app');

const runLive = process.env.LIVE_OLLAMA === '1';

async function startLiveServer(overrides = {}) {
  const config = loadConfig(overrides);
  const { app } = createApp({ config, disableRateLimit: true });
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((res) => server.close(res)),
      });
    });
  });
}

describe('Live Ollama integration tests', { skip: !runLive }, () => {
  it('checks live Ollama status, models, streaming multi-turn conversation, and isolation', async () => {
    const srv = await startLiveServer();
    try {
      const statusRes = await fetch(`${srv.baseUrl}/api/ai/status`).then((r) => r.json());
      assert.equal(statusRes.success, true);
      assert.equal(statusRes.data.ollamaRunning, true);
      assert.equal(statusRes.data.modelAvailable, true);
      assert.equal(statusRes.data.ready, true);

      const modelsRes = await fetch(`${srv.baseUrl}/api/ai/models`).then((r) => r.json());
      assert.equal(modelsRes.success, true);
      assert.ok(modelsRes.data.models.length >= 1);

      // Turn 1: Basic + programming question via SSE stream
      const sse1 = await fetch(`${srv.baseUrl}/api/chat/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'Give a 2-sentence explanation of React and include a tiny JSX snippet.',
        }),
      });
      assert.equal(sse1.status, 200);
      const sse1Text = await sse1.text();
      assert.ok(sse1Text.includes('event: start'));
      assert.ok(sse1Text.includes('event: chunk'));
      assert.ok(sse1Text.includes('event: done'));

      const doneMatch = sse1Text.match(/event: done\ndata: (.+)\n/);
      assert.ok(doneMatch, 'Expected done event payload');
      const donePayload = JSON.parse(doneMatch[1]);
      const convId = donePayload.conversationId;
      assert.ok(donePayload.assistantMessage.content.length > 20);

      // Turn 2: Follow-up in same conversation
      const turn2 = await fetch(`${srv.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: convId,
          message: 'In one sentence, what library did I just ask about?',
        }),
      }).then((r) => r.json());
      assert.equal(turn2.success, true);
      assert.match(turn2.data.assistantMessage.content, /react/i);

      // Isolated second conversation should not know about React from Conv 1
      const conv2Turn = await fetch(`${srv.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'Say the single word: PYTHON_ISOLATED',
        }),
      }).then((r) => r.json());
      assert.equal(conv2Turn.success, true);
      assert.notEqual(conv2Turn.data.conversationId, convId);
    } finally {
      await srv.close();
    }
  });

  it('gracefully handles a missing model against live Ollama', async () => {
    const srv = await startLiveServer({ OLLAMA_MODEL: 'nonexistent-model-xyz:latest' });
    try {
      const status = await fetch(`${srv.baseUrl}/api/ai/status`).then((r) => r.json());
      assert.equal(status.data.ollamaRunning, true);
      assert.equal(status.data.modelAvailable, false);
      assert.equal(status.data.ready, false);

      const chatRes = await fetch(`${srv.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'Hello' }),
      });
      assert.equal(chatRes.status, 404);
      const body = await chatRes.json();
      assert.equal(body.error.code, 'MODEL_NOT_FOUND');
    } finally {
      await srv.close();
    }
  });
});
