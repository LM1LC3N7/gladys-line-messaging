import { test } from 'node:test';
import assert from 'node:assert/strict';
import { credentialsOf, integerOption, normalizeConfig, validToken } from '../src/config.js';
import { TOKEN, UA, UB, GROUP } from './helpers/app.js';

test('integer options: strict, bounded, defaults on anything else', () => {
  assert.equal(integerOption(50, 'max_messages_per_day'), 50);
  assert.equal(integerOption('50', 'max_messages_per_day'), 50);
  assert.equal(integerOption(0, 'max_messages_per_day'), 1);
  assert.equal(integerOption(-5, 'max_messages_per_day'), 1);
  assert.equal(integerOption(1e9, 'max_messages_per_day'), 200);
  assert.equal(integerOption('', 'max_messages_per_day'), 6, "'' is not 0");
  assert.equal(integerOption(null, 'max_messages_per_day'), 6);
  assert.equal(integerOption(2.5, 'max_messages_per_day'), 6, 'a decimal is refused');
  assert.equal(integerOption('2.5', 'max_length'), 1000);
  assert.equal(integerOption(NaN, 'max_length'), 1000);
  assert.equal(integerOption(9999, 'max_length'), 5000);
  assert.equal(integerOption(1, 'max_length'), 20);
});

test('token check: printable ASCII without a space, 20 to 2000 characters', () => {
  assert.ok(validToken(TOKEN));
  assert.ok(validToken(`${'Ab+/'.repeat(43)}=`));
  for (const bad of [
    'short',
    'with space token 12345',
    'line\nbreak-token-1234567',
    'clé-accentuée-xxxxxxxxx',
    'x'.repeat(2001),
  ]) {
    assert.ok(!validToken(bad), bad);
  }
});

test('normalizeConfig: issues by code, never the value; silent off unless true', () => {
  const c = normalizeConfig({
    channel_access_token: ` ${TOKEN} `,
    recipients: `${UA}\n${UB};${GROUP}`,
  });
  assert.deepEqual(c.issues, []);
  assert.equal(c.token, TOKEN);
  assert.deepEqual(c.recipients, [UA, UB, GROUP]);
  assert.equal(c.silent, false);
  assert.equal(c.maxPerDay, 6);
  assert.equal(c.maxLength, 1000);
  assert.equal(credentialsOf(c), TOKEN);
  for (const v of ['1', 1, 'yes', {}, null]) {
    assert.equal(normalizeConfig({ silent: v }).silent, false, String(v));
  }
  assert.equal(normalizeConfig({ silent: 'true' }).silent, true);
  const bad = normalizeConfig({ channel_access_token: 'bad token', recipients: 'U123' });
  assert.deepEqual(bad.issues.sort(), ['bad_recipients', 'bad_token']);
  assert.equal(bad.token, '');
  assert.deepEqual(normalizeConfig({}).issues.sort(), ['no_recipients', 'no_token']);
  const many = Array.from({ length: 11 }, (_, i) => `U${i.toString(16).padStart(32, '0')}`);
  assert.deepEqual(normalizeConfig({ recipients: many.join(',') }).issues, [
    'no_token',
    'bad_recipients',
  ]);
});
