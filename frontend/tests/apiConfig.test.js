import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PRODUCTION_BACKEND = 'https://ani-ai-v2-0-2.onrender.com';

test('production API configuration', async (t) => {
  await t.test('production builds target the current backend', () => {
    const env = readFileSync(join(root, '.env.production'), 'utf8');
    const match = env.match(/^VITE_API_URL=(.*)$/m);
    assert.ok(match, 'VITE_API_URL must be defined in .env.production');
    assert.equal(match[1].trim(), PRODUCTION_BACKEND);
  });

  await t.test('the suspended previous backend is not referenced', () => {
    const files = ['.env.production', 'src/services/apiClient.js'];
    for (const file of files) {
      assert.doesNotMatch(readFileSync(join(root, file), 'utf8'), /ani-ai-v2-0-1\.onrender\.com/, file);
    }
  });

  await t.test('production env file contains only public VITE_ settings', () => {
    const env = readFileSync(join(root, '.env.production'), 'utf8');
    const settings = env.split(/\r?\n/).filter((line) => line.trim() && !line.trim().startsWith('#'));
    assert.deepEqual(
      settings.map((line) => line.split('=')[0].trim()),
      ['VITE_API_URL']
    );
    for (const line of settings) {
      assert.doesNotMatch(line, /GROQ|API_KEY|SECRET|gsk_/i);
    }
  });
});
