const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { loadConfig, DEFAULT_CLIENT_ORIGINS } = require('../src/config/env');
const { createApp } = require('../src/app');
const m = require('./helpers/mockGroq');

const PROD_ORIGIN = 'https://orbit52.onrender.com';
const LOCAL_ORIGIN = 'http://localhost:5173';

function preflight(baseUrl, path, origin, method = 'POST', headers = 'content-type') {
  return fetch(`${baseUrl}${path}`, {
    method: 'OPTIONS',
    headers: {
      Origin: origin,
      'Access-Control-Request-Method': method,
      'Access-Control-Request-Headers': headers,
    },
  });
}

describe('CORS configuration (CLIENT_URL)', () => {
  it('always includes the production and local origins', () => {
    assert.deepEqual([...DEFAULT_CLIENT_ORIGINS], [LOCAL_ORIGIN, PROD_ORIGIN]);
    const cfg = loadConfig({ CLIENT_URL: '' });
    assert.ok(cfg.clientOrigins.includes(PROD_ORIGIN));
    assert.ok(cfg.clientOrigins.includes(LOCAL_ORIGIN));
  });

  it('normalizes trailing slashes, paths, quotes, case and merges multiple values', () => {
    const cfg = loadConfig({
      CLIENT_URL: ' "https://Orbit52.onrender.com/chat/" , https://staging.example.com/ ',
    });
    assert.deepEqual(cfg.clientOrigins, ['https://orbit52.onrender.com', 'https://staging.example.com', LOCAL_ORIGIN]);
  });

  it('rejects invalid and wildcard origins', () => {
    assert.throws(() => loadConfig({ CLIENT_URL: '*' }), /CLIENT_URL/);
    assert.throws(() => loadConfig({ CLIENT_URL: 'https://*.onrender.com' }), /CLIENT_URL/);
    assert.throws(() => loadConfig({ CLIENT_URL: 'ftp://orbit52.onrender.com' }), /CLIENT_URL/);
    assert.throws(() => loadConfig({ CLIENT_URL: 'not a url' }), /CLIENT_URL/);
  });
});

describe('CORS HTTP behavior', () => {
  let srv;

  before(async () => {
    // CLIENT_URL deliberately set to something else: production must still be allowed.
    const { app } = createApp({
      config: m.testConfig({ CLIENT_URL: 'https://staging.example.com' }),
      fetchImpl: async () => m.sseStreamResponse([m.tokenFrame('Hi'), m.finishFrame(), m.DONE_FRAME]),
    });
    srv = await m.startTestServer(app);
  });

  after(async () => {
    await srv.close();
  });

  it('answers the production preflight for POST /api/chat/stream', async () => {
    const res = await preflight(srv.baseUrl, '/api/chat/stream', PROD_ORIGIN);
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('access-control-allow-origin'), PROD_ORIGIN);
    const methods = res.headers.get('access-control-allow-methods').split(',');
    for (const method of ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS']) {
      assert.ok(methods.includes(method), `missing method ${method}`);
    }
    const allowedHeaders = res.headers.get('access-control-allow-headers').toLowerCase();
    assert.ok(allowedHeaders.includes('content-type'));
    assert.ok(allowedHeaders.includes('authorization'));
    assert.equal(res.headers.get('access-control-allow-credentials'), null);
    assert.equal(res.headers.get('access-control-max-age'), '600');
    assert.match(res.headers.get('vary') || '', /Origin/i);
  });

  it('answers preflights for other API routes and methods', async () => {
    const del = await preflight(srv.baseUrl, '/api/conversations/abc', PROD_ORIGIN, 'DELETE', '');
    assert.equal(del.status, 204);
    assert.equal(del.headers.get('access-control-allow-origin'), PROD_ORIGIN);

    const patch = await preflight(srv.baseUrl, '/api/conversations/abc', PROD_ORIGIN, 'PATCH', 'content-type,authorization');
    assert.equal(patch.status, 204);
    assert.equal(patch.headers.get('access-control-allow-origin'), PROD_ORIGIN);
  });

  it('keeps localhost and CLIENT_URL origins allowed', async () => {
    for (const origin of [LOCAL_ORIGIN, 'https://staging.example.com']) {
      const res = await preflight(srv.baseUrl, '/api/chat/stream', origin);
      assert.equal(res.status, 204);
      assert.equal(res.headers.get('access-control-allow-origin'), origin);
    }
  });

  it('adds CORS headers to the actual SSE response and to error responses', async () => {
    const sse = await fetch(`${srv.baseUrl}/api/chat/stream`, {
      method: 'POST',
      headers: { Origin: PROD_ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Hello' }),
    });
    assert.equal(sse.status, 200);
    assert.equal(sse.headers.get('access-control-allow-origin'), PROD_ORIGIN);
    assert.ok(sse.headers.get('content-type').includes('text/event-stream'));
    const events = m.parseSseEvents(await sse.text()).map((e) => e.event);
    assert.deepEqual(events, ['start', 'chunk', 'done']);

    const invalid = await fetch(`${srv.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { Origin: PROD_ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: '   ' }),
    });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.headers.get('access-control-allow-origin'), PROD_ORIGIN);
  });

  it('rejects unknown origins without CORS headers and never uses a wildcard', async () => {
    for (const origin of ['https://evil.example.com', 'https://orbit52.onrender.com.evil.com', 'null']) {
      const res = await preflight(srv.baseUrl, '/api/chat/stream', origin);
      assert.equal(res.status, 403);
      assert.equal(res.headers.get('access-control-allow-origin'), null);
      const body = await res.json();
      assert.equal(body.error.code, 'CORS_FORBIDDEN');
    }
  });

  it('still serves requests without an Origin header', async () => {
    const res = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  });
});
