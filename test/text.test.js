import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_INPUT, cleanText, prepareText } from '../src/text.js';

test('cleaning: line breaks kept, controls, invisible characters and lone surrogates removed', () => {
  assert.equal(cleanText('  a\r\nb\rc\td\u0007e\u200bf\ufeff  '), 'a\nb\nc def');
  assert.equal(cleanText('x\u2028y\u202ez'), 'xyz');
  assert.equal(cleanText('a\ud83db\udd25c🔥'), 'abc🔥');
  assert.equal(cleanText(undefined), '');
  assert.equal(cleanText(42), '');
  assert.equal(cleanText('a'.repeat(MAX_INPUT + 50)).length, MAX_INPUT);
});

test('prepareText: cut to the maximum length (UTF-16 units) with "…", emoji never split', () => {
  assert.deepEqual(prepareText('Fenêtre ouverte', { maxLength: 1000 }), {
    text: 'Fenêtre ouverte',
    truncated: false,
  });
  const long = prepareText('a'.repeat(400), { maxLength: 100 });
  assert.equal(long.truncated, true);
  assert.equal(long.text.length, 100);
  assert.ok(long.text.endsWith('…'));
  assert.equal(prepareText('a'.repeat(100), { maxLength: 100 }).truncated, false);
  const emoji = prepareText('🔥'.repeat(50), { maxLength: 20 });
  assert.ok(emoji.text.length <= 20);
  assert.ok(!/[\ud800-\udbff]…$/.test(emoji.text), 'no lone surrogate before the dots');
  assert.equal(emoji.text, `${'🔥'.repeat(9)}…`);
  const max = prepareText('é'.repeat(20_000), { maxLength: 5000 });
  assert.equal(max.text.length, 5000);
  const spaces = prepareText(`${'a'.repeat(15)}      bbbbbb`, { maxLength: 20 });
  assert.equal(spaces.text, `${'a'.repeat(15)}…`);
  assert.equal(prepareText(' \n\t ', { maxLength: 100 }).text, '');
});
