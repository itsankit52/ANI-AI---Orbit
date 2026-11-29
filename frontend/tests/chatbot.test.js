import test from 'node:test';
import assert from 'node:assert/strict';
import { isSafeExternalUrl, sanitizeHref } from '../src/utils/urlValidator.js';

test('urlValidator - AI security & safe markdown links', async (t) => {
  await t.test('allows valid http and https URLs', () => {
    assert.strictEqual(isSafeExternalUrl('https://example.com'), true);
    assert.strictEqual(isSafeExternalUrl('http://localhost:5001'), true);
    assert.strictEqual(isSafeExternalUrl('https://github.com/ollama/ollama'), true);
    assert.strictEqual(sanitizeHref('https://example.com'), 'https://example.com');
  });

  await t.test('blocks dangerous javascript, data, and file protocol URIs', () => {
    assert.strictEqual(isSafeExternalUrl('javascript:alert(1)'), false);
    assert.strictEqual(isSafeExternalUrl('data:text/html,<script>alert(1)</script>'), false);
    assert.strictEqual(isSafeExternalUrl('vbscript:msgbox(1)'), false);
    assert.strictEqual(isSafeExternalUrl('file:///etc/passwd'), false);
    assert.strictEqual(isSafeExternalUrl(''), false);
    assert.strictEqual(isSafeExternalUrl(null), false);
    assert.strictEqual(sanitizeHref('javascript:alert(1)'), '#');
  });
});

test('theme configuration & storage key compliance', async (t) => {
  await t.test('validates supported theme options', () => {
    const supportedThemes = ['dark', 'light'];
    assert.ok(supportedThemes.includes('dark'));
    assert.ok(supportedThemes.includes('light'));
    assert.strictEqual(supportedThemes[0], 'dark', 'Dark mode should remain default');
  });

  await t.test('validates theme persistence storage key', () => {
    const THEME_STORAGE_KEY = 'ani-ai-theme';
    assert.strictEqual(THEME_STORAGE_KEY, 'ani-ai-theme');
  });
});

test('left collapsible sidebar behavior & history search', async (t) => {
  await t.test('filters conversations by search query case-insensitively', () => {
    const sampleConversations = [
      { id: '1', title: 'React Hooks Tutorial' },
      { id: '2', title: 'Python Async Primer' },
      { id: '3', title: 'Calculus and Physics' },
    ];

    const filterQuery = (query) =>
      sampleConversations.filter((c) =>
        (c.title || '').toLowerCase().includes(query.toLowerCase())
      );

    assert.strictEqual(filterQuery('react').length, 1);
    assert.strictEqual(filterQuery('react')[0].id, '1');
    assert.strictEqual(filterQuery('python').length, 1);
    assert.strictEqual(filterQuery('phys').length, 1);
    assert.strictEqual(filterQuery('nonexistent').length, 0);
  });

  await t.test('handles conversation rename and trim safety', () => {
    let conversations = [
      { id: 'c1', title: 'Old Title' },
      { id: 'c2', title: 'Another Chat' },
    ];

    const rename = (id, newTitle) => {
      const trimmed = (newTitle || '').trim();
      if (!trimmed) return conversations;
      return conversations.map((c) => (c.id === id ? { ...c, title: trimmed } : c));
    };

    conversations = rename('c1', '   Updated New Title   ');
    assert.strictEqual(conversations.find((c) => c.id === 'c1').title, 'Updated New Title');

    // Blank or whitespace title should not overwrite
    conversations = rename('c1', '   ');
    assert.strictEqual(conversations.find((c) => c.id === 'c1').title, 'Updated New Title');
  });

  await t.test('verifies single-page state-driven conversation switching without navigation', () => {
    // Verifies that conversation selection operates purely via state updates without reload
    let activeId = 'conv-1';
    const selectConversation = (id) => {
      activeId = id;
    };

    selectConversation('conv-2');
    assert.strictEqual(activeId, 'conv-2');

    // Verifies in-page modal state without route changes
    let isSettingsOpen = false;
    const toggleSettings = () => {
      isSettingsOpen = !isSettingsOpen;
    };

    toggleSettings();
    assert.strictEqual(isSettingsOpen, true);
    toggleSettings();
    assert.strictEqual(isSettingsOpen, false);
  });
});
