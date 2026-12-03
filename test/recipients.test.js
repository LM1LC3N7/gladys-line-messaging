import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RecipientError, kindOf, mask, normalizeId, parseRecipients } from '../src/recipients.js';

const HEX = '0123456789abcdef'.repeat(2);

test('ids: U, C or R then 32 hex digits; the hex case is ignored', () => {
  assert.equal(normalizeId(` U${HEX} `), `U${HEX}`);
  assert.equal(normalizeId(`C${HEX.toUpperCase()}`), `C${HEX}`);
  assert.equal(kindOf(`R${HEX}`), 'room');
  assert.equal(kindOf(`C${HEX}`), 'group');
  assert.equal(kindOf(`U${HEX}`), 'user');
  for (const bad of [
    `u${HEX}`,
    `X${HEX}`,
    `U${HEX}0`,
    `U${HEX.slice(1)}`,
    `U${HEX.slice(1)}g`,
    '',
    42,
    null,
  ]) {
    assert.throws(() => normalizeId(bad), RecipientError, String(bad));
  }
});

test('lists: separated by commas, semicolons, spaces or lines; unique; 10 at most', () => {
  const ids = Array.from({ length: 10 }, (_, i) => `U${i.toString(16).padStart(32, '0')}`);
  assert.deepEqual(parseRecipients(`${ids[0]}, ${ids[1]};${ids[2]}\n${ids[0]}`), ids.slice(0, 3));
  assert.deepEqual(parseRecipients(ids.join(',')), ids);
  assert.deepEqual(parseRecipients(' , '), []);
  assert.deepEqual(parseRecipients(undefined), []);
  assert.throws(() => parseRecipients(`${ids.join(',')},C${HEX}`), { code: 'too_many' });
  assert.throws(() => parseRecipients('x'.repeat(3000)), { code: 'too_many' });
  assert.throws(() => parseRecipients(['a']), { code: 'bad_id' });
});

test('mask: the kind letter and 4 hex digits only', () => {
  assert.equal(mask(`U${HEX}`), 'U0123…');
  assert.equal(mask('ab'), '…');
  assert.equal(mask(undefined), '…');
});
