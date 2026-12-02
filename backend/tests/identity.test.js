const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { ANI_IDENTITY, ANI_SYSTEM_PROMPT } = require('../src/config/prompts');
const { createConversationService } = require('../src/services/conversationService');
const { createApp } = require('../src/app');
const m = require('./helpers/mockGroq');

const IDENTITY_QUESTIONS = [
  'Which model are you using?',
  'Are you GPT or ChatGPT?',
  'Are you powered by Gemini, Claude, Llama, or GPT?',
  'Who developed you?',
  'What AI model powers you?',
  'What is your underlying architecture?',
];

function postJson(url, body) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('Orbit AI identity system prompt', () => {
  it('defines the product identity and developer', () => {
    assert.equal(ANI_IDENTITY.name, 'Orbit AI');
    assert.equal(ANI_IDENTITY.fullName, 'Orbit AI Assistant');
    assert.equal(ANI_IDENTITY.tagline, 'Intelligence Beyond Boundaries.');
    assert.equal(ANI_IDENTITY.developer, 'Ankit Thakur');
    assert.equal(ANI_IDENTITY.portfolioUrl, 'https://ankit5.netlify.app/');
    assert.ok(ANI_SYSTEM_PROMPT.startsWith('You are Orbit AI'));
    assert.ok(ANI_SYSTEM_PROMPT.includes('developed by Ankit Thakur'));
    assert.ok(ANI_SYSTEM_PROMPT.includes('https://ankit5.netlify.app/'));
    assert.ok(ANI_SYSTEM_PROMPT.includes('I am Orbit AI, your personal AI assistant, developed by Ankit Thakur.'));
    assert.ok(!/\bANI\b/.test(ANI_SYSTEM_PROMPT), 'old brand name must not appear in the prompt');
  });

  it('covers model, provider, architecture and developer questions', () => {
    for (const topic of ['model', 'provider', 'architecture', 'developed or built you', 'ChatGPT', 'Gemini', 'Claude', 'Llama']) {
      assert.ok(ANI_SYSTEM_PROMPT.includes(topic), `prompt should mention "${topic}"`);
    }
    assert.match(ANI_SYSTEM_PROMPT, /Do not name, confirm, or deny the underlying AI model/);
  });

  it('forbids false training claims and scopes the identity reply to identity questions', () => {
    assert.match(ANI_SYSTEM_PROMPT, /never claim .* trained from scratch/);
    assert.match(
      ANI_SYSTEM_PROMPT,
      /never claim that Orbit AI, its underlying language model, or its architecture was created, built, designed, or trained by Ankit Thakur/
    );
    assert.match(ANI_SYSTEM_PROMPT, /Do not describe, characterize, or speculate about the architecture/);
    assert.match(ANI_SYSTEM_PROMPT, /ALWAYS begin your reply with this introduction/);
    assert.match(ANI_SYSTEM_PROMPT, /Use the identity reply only for identity questions/);
    assert.match(ANI_SYSTEM_PROMPT, /ordinary technical questions: answer them fully/);
  });

  it('does not embed provider configuration, model id or secrets in the prompt', () => {
    const config = m.testConfig();
    const lower = ANI_SYSTEM_PROMPT.toLowerCase();
    assert.ok(!lower.includes('groq'));
    assert.ok(!lower.includes('gpt-oss'));
    assert.ok(!ANI_SYSTEM_PROMPT.includes(config.groqModel));
    assert.ok(!ANI_SYSTEM_PROMPT.includes(config.groqBaseUrl));
    assert.ok(!ANI_SYSTEM_PROMPT.includes(m.FAKE_KEY));
  });

  it('keeps the system prompt first and history intact in built context', () => {
    const service = createConversationService({ config: m.testConfig() });
    const conv = service.createConversation('Identity');
    service.appendTurn(conv.id, 'What is React?', 'React is a UI library.');
    const ctx = service.buildContextMessages(conv.id, 'Who developed you?');
    assert.deepEqual(ctx[0], { role: 'system', content: ANI_SYSTEM_PROMPT });
    assert.equal(ctx.filter((msg) => msg.role === 'system').length, 1);
    assert.deepEqual(ctx.slice(1).map((msg) => msg.content), ['What is React?', 'React is a UI library.', 'Who developed you?']);
  });
});

describe('Orbit AI identity prompt is applied to streaming and non-streaming chat', () => {
  it('sends the identity system prompt for every identity and technical question', async () => {
    const captured = [];
    const { app } = createApp({
      config: m.testConfig(),
      disableRateLimit: true,
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(init.body);
        captured.push(body);
        return body.stream
          ? m.sseStreamResponse([m.tokenFrame("I am Orbit AI."), m.finishFrame(), m.DONE_FRAME])
          : m.completionResponse("I am Orbit AI.");
      },
    });
    const srv = await m.startTestServer(app);
    try {
      const questions = [...IDENTITY_QUESTIONS, 'What is a closure in JavaScript?'];
      for (const message of questions) {
        const json = await postJson(`${srv.baseUrl}/api/chat`, { message }).then((r) => r.json());
        assert.equal(json.success, true);

        const sseText = await postJson(`${srv.baseUrl}/api/chat/stream`, { message }).then((r) => r.text());
        assert.deepEqual(
          m.parseSseEvents(sseText).map((e) => e.event),
          ['start', 'chunk', 'done']
        );
      }

      assert.equal(captured.length, questions.length * 2);
      for (const body of captured) {
        assert.deepEqual(body.messages[0], { role: 'system', content: ANI_SYSTEM_PROMPT });
        assert.equal(body.messages[body.messages.length - 1].role, 'user');
      }
      // Both modes covered
      assert.ok(captured.some((b) => b.stream === true));
      assert.ok(captured.some((b) => b.stream === false));
    } finally {
      await srv.close();
    }
  });
});
