import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

// Internal identifiers intentionally kept (theme storage key, stylesheet filename).
const INTERNAL_IDENTIFIERS = /ani-ai-theme|styles\/ani\.css/g;

test('Orbit AI branding', async (t) => {
  await t.test('HTML metadata uses Orbit AI title, description, and favicon', () => {
    const html = read('index.html');
    assert.match(html, /<title>Orbit AI Assistant \| Intelligence Beyond Boundaries\.<\/title>/);
    assert.match(html, /<meta\s+name="description"\s+content="Orbit AI Assistant[^"]*Ankit Thakur/);
    assert.match(html, /rel="icon" type="image\/svg\+xml" href="\/favicon\.svg"/);
    assert.match(read('public/favicon.svg'), /<svg[\s\S]*Orbit AI/);
  });

  await t.test('header, sidebar, chat, and footer show Orbit AI', () => {
    assert.match(read('src/components/Header.jsx'), /<h1>Orbit AI<\/h1>/);
    assert.match(read('src/components/SidebarHeader.jsx'), />Orbit AI<\/span>/);
    assert.match(read('src/components/ChatMessage.jsx'), /'ORBIT AI'/);
    assert.match(read('src/components/ChatMessage.jsx'), /Orbit AI is thinking/);
    assert.match(read('src/components/ChatPanel.jsx'), /Welcome to Orbit AI/);
    assert.match(read('src/components/ChatPanel.jsx'), /Intelligence Beyond Boundaries\./);
    const footer = read('src/components/Footer.jsx');
    assert.match(footer, /Orbit AI Assistant/);
    assert.match(footer, /href="https:\/\/ankit5\.netlify\.app\/"/);
    assert.match(footer, /rel="noopener noreferrer"/);
  });

  await t.test('no user-facing ANI branding remains in the UI source', () => {
    const files = [
      'index.html',
      ...readdirSync(join(root, 'src/components')).map((f) => `src/components/${f}`),
      'src/hooks/useChatStream.js',
      'src/App.jsx',
      'src/main.jsx',
    ];
    for (const file of files) {
      const text = read(file).replace(INTERNAL_IDENTIFIERS, '');
      assert.doesNotMatch(text, /\bANI\b/, `${file} still contains "ANI"`);
    }
  });
});
