import { test } from 'node:test';
import assert from 'node:assert/strict';
import { App, keyMark } from '../src/app.js';
import { USER_AGENT } from '../src/constants.js';
import { credentialsOf, normalizeConfig } from '../src/config.js';
import { createMemoryStore } from '../src/store.js';
import {
  BASE_CONFIG,
  GROUP,
  HOUR,
  MINUTE,
  NOW,
  SECOND,
  TOKEN,
  UA,
  UB,
  accepted,
  json,
  leaked,
  setup,
} from './helpers/app.js';

const status = (gladys) => gladys.fake.connectionStatus;
const sendsOf = (store) => store.data?.sends ?? [];
const DAY = 24 * HOUR;
/** One allowed recipient: one request per scene action. */
const ONE = { ...BASE_CONFIG, recipients: UA };
const CREDS = credentialsOf(normalizeConfig(BASE_CONFIG));
const toOf = (r) => r.body.to;

test('nothing is sent at start, on a reconnection nor on a configuration change', async () => {
  const ctx = await setup();
  await ctx.gladys.fake.configUpdated({ ...BASE_CONFIG, max_messages_per_day: 5 });
  await ctx.gladys.disconnect();
  await ctx.gladys.connect();
  await ctx.wait(2 * DAY);
  assert.equal(ctx.api.requests.length, 0);
  assert.equal(status(ctx.gladys).connected, true);
  assert.match(
    status(ctx.gladys).message.fr,
    /2 destinataire\(s\) autorisé\(s\), 5 messages par 24 heures au plus/,
  );
  await ctx.app.stop();
});

test('a scene sends to every allowed recipient, with the documented request', async () => {
  const ctx = await setup();
  const ack = await ctx.scene({ text: 'Alarm: intrusion in the living room' });
  assert.equal(ack.success, true, ack.error);
  assert.equal(ack.data.outputs.sent, 2);
  assert.equal(ack.data.outputs.not_sent, 0);
  assert.equal(ack.data.outputs.truncated, false);
  assert.match(ack.data.outputs.message_ids, /^\d{18},\d{18}$/);
  const [r] = ctx.api.requests;
  assert.equal(r.url, 'https://api.line.me/v2/bot/message/push');
  assert.equal(r.method, 'POST');
  assert.equal(r.headers.Authorization, `Bearer ${TOKEN}`);
  assert.equal(r.headers.Accept, 'application/json');
  assert.equal(r.headers['Content-Type'], 'application/json');
  assert.equal(r.headers['User-Agent'], USER_AGENT);
  assert.equal(r.init.redirect, 'manual');
  assert.ok(r.init.signal, 'a timeout');
  assert.deepEqual(r.body, {
    to: UA,
    messages: [{ type: 'text', text: 'Alarm: intrusion in the living room' }],
  });
  assert.deepEqual(ctx.api.sends().map(toOf), [UA, UB]);
  await ctx.app.stop();
});

test('silent option: notificationDisabled', async () => {
  const ctx = await setup({ config: { ...ONE, silent: true } });
  await ctx.scene({ text: 'x' });
  assert.equal(ctx.api.sends()[0].body.notificationDisabled, true);
  await ctx.app.stop();
});

test('the recipients of the action must be allowed; a subset is sent once each', async () => {
  const ctx = await setup({ config: { ...BASE_CONFIG, recipients: `${UA}, ${UB}, ${GROUP}` } });
  const ack = await ctx.scene({
    text: 'Window open',
    recipients: `${GROUP.toUpperCase().replace(/^C/, 'C')}; ${GROUP}`,
  });
  assert.equal(ack.success, true, ack.error);
  assert.equal(ack.data.outputs.sent, 1, 'duplicates sent once, hex case ignored');
  assert.equal(ctx.api.sends()[0].body.to, GROUP);
  const outside = `U${'d4'.repeat(16)}`;
  for (const [recipients, pattern] of [
    [outside, /not among the allowed recipients/],
    [`${UA}, ${outside}`, /not among the allowed recipients/],
    ['u' + 'a1'.repeat(16), /does not read/],
    ['Uabc', /does not read/],
    [`X${'a1'.repeat(16)}`, /does not read/],
  ]) {
    const refused = await ctx.scene({ text: 'x', recipients });
    assert.equal(refused.success, false, recipients);
    assert.match(refused.error, pattern);
    assert.doesNotMatch(refused.error, /d4d4|a1a1/, 'an id is never echoed');
  }
  assert.equal(ctx.api.sends().length, 1, 'nothing sent outside the list');
  await ctx.app.stop();
});

test('a recipient removed from the list while its job waits is not sent', async () => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const ctx = await setup({
    handler: async () => {
      await gate;
      return undefined;
    },
  });
  const pending = ctx.scene({ text: 'x' });
  await ctx.clock.advance(0);
  await ctx.gladys.fake.configUpdated(ONE);
  release();
  const ack = await pending;
  assert.equal(ack.data.outputs.sent, 1);
  assert.equal(ack.data.outputs.not_sent, 1);
  assert.deepEqual(ctx.api.sends().map(toOf), [UA]);
  await ctx.app.stop();
});

test('a text too long is cut to the maximum length, and said', async () => {
  const ctx = await setup({ config: { ...ONE, max_length: 50 } });
  const ack = await ctx.scene({ text: 'a'.repeat(1000) });
  assert.equal(ack.data.outputs.truncated, true);
  const text = ctx.api.sends()[0].body.messages[0].text;
  assert.equal(text.length, 50);
  assert.ok(text.endsWith('…'));
  await ctx.app.stop();
});

test('refused before any request: token, list, empty text', async () => {
  for (const [config, fields, pattern] of [
    [{ ...BASE_CONFIG, channel_access_token: '' }, { text: 'x' }, /no channel access token/],
    [{ ...BASE_CONFIG, channel_access_token: undefined }, { text: 'x' }, /no channel access/],
    [
      { ...BASE_CONFIG, channel_access_token: 'tok en with space 1234567' },
      { text: 'x' },
      /token does not read/,
    ],
    [{ ...BASE_CONFIG, channel_access_token: 'short' }, { text: 'x' }, /token does not read/],
    [{ ...BASE_CONFIG, recipients: '' }, { text: 'x' }, /no allowed recipient/],
    [{ ...BASE_CONFIG, recipients: 'Uabc' }, { text: 'x' }, /allowed recipients .* do not read/],
    [{ ...BASE_CONFIG, recipients: 'Uabc' }, { text: 'x', recipients: UA }, /do not read/],
    [BASE_CONFIG, { text: ' \u0007 \n ' }, /text is empty/],
  ]) {
    const ctx = await setup({ config });
    const ack = await ctx.scene(fields);
    assert.equal(ack.success, false, JSON.stringify(fields));
    assert.match(ack.error, pattern);
    assert.match(ack.error, /^Nothing sent: .* \| Rien envoyé : /);
    assert.equal(ctx.api.requests.length, 0);
    assert.equal(status(ctx.gladys).connected, fields.text === 'x' ? false : true);
    await ctx.app.stop();
  }
});

test('the daily cap counts messages over 24 hours, then frees them', async () => {
  const ctx = await setup({ config: { ...ONE, max_messages_per_day: 3 } });
  assert.equal((await ctx.scene({ text: 'one' })).success, true);
  await ctx.wait(10 * HOUR);
  assert.equal((await ctx.scene({ text: 'b'.repeat(4000) })).success, true, 'a long text is one');
  assert.equal((await ctx.scene({ text: 'three' })).success, true);
  const refused = await ctx.scene({ text: 'four' });
  assert.equal(refused.success, false);
  assert.match(refused.error, /cap of messages per 24 hours/);
  assert.equal(ctx.api.sends().length, 3);
  // The first message leaves the window 24 hours after it was sent.
  await ctx.wait(14 * HOUR - SECOND);
  assert.equal((await ctx.scene({ text: 'four' })).success, false, 'not one second early');
  await ctx.wait(2 * SECOND);
  assert.equal((await ctx.scene({ text: 'four' })).success, true);
  await ctx.app.stop();
});

test('the cap counts one per recipient: the second one past the cap is not sent', async () => {
  const ctx = await setup({ config: { ...BASE_CONFIG, max_messages_per_day: 1 } });
  const ack = await ctx.scene({ text: 'x' });
  assert.equal(ack.data.outputs.sent, 1);
  assert.equal(ack.data.outputs.not_sent, 1);
  assert.equal(ctx.api.sends().length, 1);
  await ctx.app.stop();
});

test('the cap survives a restart through /data; a future date counts as now', async () => {
  const store = createMemoryStore({
    sends: [{ wall: NOW - 25 * HOUR }, { wall: NOW - 23 * HOUR }, { wall: NOW + 10 * HOUR }],
  });
  const ctx = await setup({ store, config: { ...ONE, max_messages_per_day: 3 } });
  assert.equal((await ctx.scene({ text: 'a' })).success, true);
  assert.equal((await ctx.scene({ text: 'b' })).success, false, '2 kept + 1 = 3');
  // The message of 23 hours ago leaves the window one hour later.
  await ctx.wait(61 * MINUTE);
  assert.equal((await ctx.scene({ text: 'c' })).success, true);
  assert.ok(sendsOf(store).every((s) => s.wall <= ctx.clock.now()));
  await ctx.app.stop();
});

test('a send that may have left is never tried again, and stays counted', async () => {
  for (const failure of ['timeout', 'ECONNRESET', 500, 503, 409, 408, 415, 418]) {
    const ctx = await setup({
      config: { ...BASE_CONFIG, max_messages_per_day: 3 },
      handler: () => (typeof failure === 'number' ? json({}, failure) : failure),
    });
    const ack = await ctx.scene({ text: 'x' });
    assert.equal(ack.success, false);
    assert.match(ack.error, /without confirmation/, `${failure}`);
    assert.match(ack.error, /not tried again/);
    assert.equal(
      ctx.api.sends().length,
      1,
      `${failure}: one request, the second recipient left alone`,
    );
    assert.equal(sendsOf(ctx.store).length, 1, `${failure}: counted in the cap`);
    ctx.api.handler = undefined;
    await ctx.wait(7 * HOUR);
    assert.equal(ctx.api.sends().length, 1, `${failure}: never sent again by itself`);
    await ctx.app.stop();
  }
});

test('a 200 that does not read is still accepted (LINE documents 200 as sent), without id', async () => {
  for (const body of [
    '',
    'x'.repeat(100_000),
    '{"sentMessages":[{"id',
    '{"sentMessages":[{"id":1e400}]}',
  ]) {
    const ctx = await setup({
      config: { ...ONE, max_messages_per_day: 1 },
      handler: () => new Response(body, { status: 200 }),
    });
    const ack = await ctx.scene({ text: 'x' });
    assert.equal(ack.success, true);
    assert.equal(ack.data.outputs.message_ids, '');
    assert.equal(sendsOf(ctx.store).length, 1);
    await ctx.app.stop();
  }
});

test('a send that surely did not leave gives its slot back', async () => {
  for (const failure of ['ENOTFOUND', 'ECONNREFUSED', 'CERT_HAS_EXPIRED', 400, 404, 413]) {
    const ctx = await setup({
      config: { ...ONE, max_messages_per_day: 1 },
      handler: () => (typeof failure === 'number' ? json({ message: 'x' }, failure) : failure),
    });
    const ack = await ctx.scene({ text: 'x' });
    assert.equal(ack.success, false);
    assert.match(ack.error, /not sent/);
    assert.doesNotMatch(ack.error, /without confirmation/);
    ctx.api.handler = undefined;
    assert.equal((await ctx.scene({ text: 'y' })).success, true, `${failure}: the slot is free`);
    await ctx.app.stop();
  }
});

test('a refused recipient (400) does not stop the next one; a redirect sends nothing', async () => {
  const ctx = await setup({
    handler: (r) =>
      toOf(r) === UA ? json({ message: 'Failed to send messages <script>' }, 400) : undefined,
  });
  const ack = await ctx.scene({ text: 'x' });
  assert.equal(ack.success, true);
  assert.equal(ack.data.outputs.sent, 1);
  assert.equal(ack.data.outputs.not_sent, 1);
  assert.equal(ctx.api.sends().length, 2);
  assert.doesNotMatch(leaked(ctx), /script|a1a1a1/);
  await ctx.app.stop();
  const redirect = await setup({
    handler: () => new Response(null, { status: 302, headers: { location: 'https://x' } }),
  });
  const redirected = await redirect.scene({ text: 'x' });
  assert.equal(redirected.success, false);
  assert.match(redirected.error, /redirect/);
  assert.equal(redirect.api.sends().length, 1);
  await redirect.app.stop();
});

test('5xx: a pause of 60 s, doubled on repeat, kept in /data across a restart', async () => {
  const store = createMemoryStore();
  const ctx = await setup({ store, config: ONE, handler: () => json({}, 503) });
  await ctx.scene({ text: 'x' });
  assert.equal(status(ctx.gladys).connected, false);
  assert.match(status(ctx.gladys).message.en, /failing \(5xx\).*before 09:01 UTC/);
  const paused = await ctx.scene({ text: 'x' });
  assert.match(paused.error, /pause/);
  assert.equal(ctx.api.sends().length, 1);
  await ctx.wait(61 * SECOND);
  assert.equal(status(ctx.gladys).connected, true, 'the status says when the pause ends');
  await ctx.scene({ text: 'x' });
  assert.equal(ctx.api.sends().length, 2);
  assert.equal(store.data.pause.streak, 2);
  // A restart 70 s later: still paused (120 s), without a request.
  await ctx.app.stop();
  const again = await setup({ store, config: ONE, now: ctx.clock.now() + 70 * SECOND });
  assert.match((await again.scene({ text: 'x' })).error, /pause/, 'the second pause is 120 s');
  assert.equal(again.api.requests.length, 0);
  await again.wait(51 * SECOND);
  assert.equal((await again.scene({ text: 'x' })).success, true);
  assert.equal(again.store.data.pause.streak, 0, 'a success resets the growth');
  await again.app.stop();
});

test('429 rate limit: Retry-After followed within 60 s .. 6 h, nothing counted', async () => {
  for (const [header, expected] of [
    ['120', 120 * SECOND],
    ['1', 60 * SECOND],
    ['999999', 6 * HOUR],
    [undefined, 60 * SECOND],
  ]) {
    const ctx = await setup({
      config: ONE,
      handler: () =>
        json(
          { message: 'The API rate limit has been exceeded. Try again later.' },
          429,
          header ? { 'retry-after': header } : {},
        ),
    });
    await ctx.scene({ text: 'x' });
    assert.equal(sendsOf(ctx.store).length, 0, 'a 429 is a refusal: the slot is given back');
    ctx.api.handler = undefined;
    await ctx.wait(expected - SECOND);
    assert.match((await ctx.scene({ text: 'x' })).error, /pause/, `${header}: still paused`);
    await ctx.wait(2 * SECOND);
    assert.equal((await ctx.scene({ text: 'x' })).success, true, `${header}: resumed`);
    await ctx.app.stop();
  }
});

test('429 monthly limit: 6 hours without a try, said; a check with room left lifts it', async () => {
  const store = createMemoryStore();
  const ctx = await setup({
    store,
    handler: (r) =>
      r.method === 'POST'
        ? json({ message: 'You have reached your monthly limit.' }, 429)
        : undefined,
  });
  const ack = await ctx.scene({ text: 'x' });
  assert.equal(ack.success, false);
  assert.match(ack.error, /monthly message limit/);
  assert.equal(ctx.api.sends().length, 1, 'the second recipient is not tried');
  assert.equal(sendsOf(store).length, 0);
  assert.match(status(ctx.gladys).message.en, /monthly message limit .* before 15:00 UTC/);
  assert.equal(store.data.pause.why, 'monthly_limit');
  assert.match((await ctx.scene({ text: 'x' })).error, /monthly message limit/);
  assert.equal(ctx.api.sends().length, 1);
  // A restart keeps it.
  await ctx.app.stop();
  const again = await setup({ store, now: ctx.clock.now() + HOUR });
  assert.match((await again.scene({ text: 'x' })).error, /monthly/);
  assert.equal(again.api.requests.length, 0);
  // The check reads the quota even during this pause; LINE says 200 of 200: kept.
  again.api.handler = (r) =>
    r.path === '/v2/bot/message/quota/consumption' ? json({ totalUsage: 200 }) : undefined;
  const full = await again.gladys.fake.action('check_channel', {});
  assert.match(full.data.message.en, /200 of 200 messages used/);
  assert.match((await again.scene({ text: 'x' })).error, /monthly/);
  // A new month: 3 of 200 used, the pause is lifted.
  again.api.handler = (r) =>
    r.path === '/v2/bot/message/quota/consumption' ? json({ totalUsage: 3 }) : undefined;
  await again.gladys.fake.action('check_channel', {});
  assert.equal((await again.scene({ text: 'x' })).success, true);
  await again.app.stop();
});

test('401 on a send: never sent again by a scene; a button success lifts it', async () => {
  const store = createMemoryStore();
  const ctx = await setup({
    store,
    handler: () => json({ message: 'Authentication failed' }, 401),
  });
  const ack = await ctx.scene({ text: 'x' });
  assert.match(ack.error, /refused \(401\)/);
  assert.equal(ctx.api.sends().length, 1, 'the second recipient is not tried');
  assert.equal(status(ctx.gladys).connected, false);
  assert.match(status(ctx.gladys).message.en, /refused the channel access token/);
  assert.equal(store.data.refused.length, 2);
  for (const mark of store.data.refused) assert.match(mark, /^[0-9a-f]{2}$/);
  ctx.api.handler = undefined;
  assert.match((await ctx.scene({ text: 'x' })).error, /refused/);
  assert.equal(ctx.api.sends().length, 1);
  // A restart remembers it.
  await ctx.app.stop();
  const again = await setup({ store });
  assert.match((await again.scene({ text: 'x' })).error, /refused/);
  assert.equal(again.api.requests.length, 0);
  // The check button's success lifts it.
  const check = await again.gladys.fake.action('check_channel', {});
  assert.equal(
    check.data.message.en,
    'LINE accepted the channel access token (bot "Maison"). This month: 12 of 200 messages used.',
  );
  assert.equal(store.data.refused, null);
  assert.equal((await again.scene({ text: 'x' })).success, true);
  await again.app.stop();
});

/** A token whose two marks under `salt` match `refused` (both, or the first only). */
function collidingToken(salt, refused, both = true) {
  for (let i = 0; ; i += 1) {
    const token = `${TOKEN}-${i}`;
    const creds = credentialsOf(normalizeConfig({ ...BASE_CONFIG, channel_access_token: token }));
    const a = keyMark(salt, creds, 'a') === refused[0];
    const b = keyMark(salt, creds, 'b') === refused[1];
    if (a && (both ? b : !b)) return token;
  }
}

test('a new token during the run is always tried, even if both marks match', async () => {
  const store = createMemoryStore();
  const ctx = await setup({ store, handler: () => json({}, 401) });
  await ctx.scene({ text: 'x' });
  ctx.api.handler = undefined;
  const other = collidingToken(store.data.salt, store.data.refused);
  await ctx.gladys.fake.configUpdated({ ...BASE_CONFIG, channel_access_token: other });
  assert.equal((await ctx.scene({ text: 'x' })).success, true);
  assert.equal(store.data.refused, null);
  assert.equal(status(ctx.gladys).connected, true);
  // The same token saved again (no change) keeps a refusal.
  ctx.api.handler = () => json({}, 401);
  await ctx.scene({ text: 'x' });
  await ctx.gladys.fake.configUpdated({ ...BASE_CONFIG, channel_access_token: other });
  ctx.api.handler = undefined;
  assert.match((await ctx.scene({ text: 'x' })).error, /refused/);
  await ctx.app.stop();
});

test('after a restart, a token matching one mark only is tried', async () => {
  const salt = 'd'.repeat(32);
  const refused = [keyMark(salt, CREDS, 'a'), keyMark(salt, CREDS, 'b')];
  const other = collidingToken(salt, refused, false);
  const store = createMemoryStore({ salt, refused, sends: [] });
  const blocked = await setup({ store });
  assert.match((await blocked.scene({ text: 'x' })).error, /refused/);
  await blocked.app.stop();
  const ctx = await setup({ store, config: { ...BASE_CONFIG, channel_access_token: other } });
  assert.equal((await ctx.scene({ text: 'x' })).success, true);
  await ctx.app.stop();
});

test('the test button tries a refused token again, only to an allowed recipient', async () => {
  const ctx = await setup({ handler: () => json({}, 401) });
  await ctx.scene({ text: 'x' });
  ctx.api.handler = undefined;
  const ack = await ctx.gladys.fake.action('send_test', { recipient: ` ${UB} ` });
  assert.match(ack.data.message.en, /1 message\(s\) accepted by LINE/);
  assert.equal(ctx.api.sends().at(-1).body.to, UB);
  assert.equal(
    ctx.api.sends().at(-1).body.messages[0].text,
    'Gladys: test message from the LINE integration.',
  );
  assert.equal((await ctx.scene({ text: 'x' })).success, true);
  const first = await ctx.gladys.fake.action('send_test', {});
  assert.match(first.data.message.en, /1 message\(s\) accepted/);
  assert.equal(ctx.api.sends().at(-1).body.to, UA, 'empty: the first allowed');
  const count = ctx.api.sends().length;
  const outside = await ctx.gladys.fake.action('send_test', { recipient: `U${'e5'.repeat(16)}` });
  assert.match(outside.data.message.en, /not among the allowed/);
  const bad = await ctx.gladys.fake.action('send_test', { recipient: 'Ue5e5' });
  assert.match(bad.data.message.en, /does not read/);
  assert.doesNotMatch(JSON.stringify([outside, bad]), /e5e5/);
  assert.equal(ctx.api.sends().length, count);
  await ctx.app.stop();
});

test('check button: neither 403 nor 401 is a refusal for sending, a 5xx pauses; no message', async () => {
  const ctx = await setup({ config: ONE, handler: () => json({}, 403) });
  const ok = await ctx.gladys.fake.action('check_channel', {});
  assert.match(ok.data.message.en, /accepted the channel access token; the channel does not/);
  assert.equal(status(ctx.gladys).connected, true);
  ctx.api.handler = () => json({}, 401);
  const refused = await ctx.gladys.fake.action('check_channel', {});
  assert.match(refused.data.message.en, /bot info route \(401\)\. This alone does not block/);
  assert.equal(status(ctx.gladys).connected, true, 'the bot info route is secondary');
  assert.equal(ctx.store.data?.refused ?? null, null);
  ctx.api.handler = (r) => (r.method === 'POST' ? undefined : json({}, 401));
  assert.equal((await ctx.scene({ text: 'x' })).success, true, 'scenes still send');
  // Already refused for sending: the button does not say sending is free.
  ctx.api.handler = () => json({}, 401);
  await ctx.scene({ text: 'x' });
  const blocked = await ctx.gladys.fake.action('check_channel', {});
  assert.match(blocked.data.message.en, /already refused it for sending/);
  assert.doesNotMatch(blocked.data.message.en, /does not block/);
  ctx.api.handler = (r) => (r.method === 'POST' ? undefined : json({}, 401));
  await ctx.gladys.fake.action('send_test', {});
  ctx.api.handler = () => json({}, 502);
  await ctx.gladys.fake.action('check_channel', {});
  const paused = await ctx.gladys.fake.action('check_channel', {});
  assert.match(paused.data.message.en, /pause/);
  const gets = ctx.api.requests.filter((r) => r.method === 'GET');
  assert.ok(gets.every((r) => r.path === '/v2/bot/info'));
  assert.equal(gets.length, 4, 'nothing during the pause');
  assert.equal(ctx.api.sends().length, 3, 'only the scenes and the test button sent a message');
  await ctx.app.stop();
});

test('check button: quota routes failing or odd are left out; a name is cleaned and bounded', async () => {
  const ctx = await setup({
    handler: (r) => {
      if (r.path === '/v2/bot/info')
        return json({ displayName: `"Maison"\u0007 ${'x'.repeat(60)}` });
      if (r.path === '/v2/bot/message/quota') return json({}, 500);
      return json({ totalUsage: '12; drop' });
    },
  });
  const ack = await ctx.gladys.fake.action('check_channel', {});
  assert.equal(
    ack.data.message.en,
    `LINE accepted the channel access token (bot "Maison ${'x'.repeat(23)}").`,
  );
  assert.equal(status(ctx.gladys).connected, true, 'a secondary 5xx does not pause');
  ctx.api.handler = (r) => (r.path === '/v2/bot/message/quota' ? json({ type: 'none' }) : json({}));
  const none = await ctx.gladys.fake.action('check_channel', {});
  assert.match(none.data.message.en, /token\. No monthly limit is set/);
  await ctx.app.stop();
});

test('403 on a send: the next recipients are not tried, the status says why', async () => {
  const ctx = await setup({ handler: () => json({}, 403) });
  const ack = await ctx.scene({ text: 'x' });
  assert.equal(ack.success, false);
  assert.equal(ctx.api.sends().length, 1);
  assert.match(status(ctx.gladys).message.en, /rights of the channel/);
  assert.equal(status(ctx.gladys).connected, false);
  assert.equal(sendsOf(ctx.store).length, 0, 'not counted: the slot is given back');
  ctx.api.handler = undefined;
  assert.equal((await ctx.scene({ text: 'x' })).success, true, 'not blocking: LINE decides');
  assert.equal(status(ctx.gladys).connected, true);
  await ctx.app.stop();
});

test('one request in flight; a full queue refuses', async () => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const ctx = await setup({
    config: { ...ONE, max_messages_per_day: 200 },
    handler: async () => {
      await gate;
      return undefined;
    },
  });
  const acks = [];
  for (let i = 0; i < 21; i += 1) acks.push(ctx.scene({ text: `n${i}` }));
  await ctx.clock.advance(0);
  release();
  const results = await Promise.all(acks);
  assert.equal(ctx.api.peak, 1);
  assert.equal(results.filter((a) => a.success).length, 20);
  assert.match(results.find((a) => !a.success).error, /waiting for their turn/);
  await ctx.app.stop();
});

test('a job whose time is over sends nothing', async () => {
  const ctx = await setup({
    handler: async () => {
      // LINE takes 26 s (the virtual clock moves; the real timeout is not reached):
      // 14 s are left, less than a request and its two saves need.
      await ctx.clock.advance(26 * SECOND);
      return undefined;
    },
  });
  const ack = await ctx.scene({ text: 'x' });
  assert.equal(ack.data.outputs.sent, 1);
  assert.equal(ack.data.outputs.not_sent, 1, 'the second has 14 s left: not enough');
  assert.equal(ctx.api.sends().length, 1);
  await ctx.app.stop();
});

test('getConfig failing in connected: retried, spaced, the status says it, then it works', async () => {
  let fail = 2;
  let calls = 0;
  const ctx = await setup({
    start: false,
    config: ONE,
    getConfig: async () => {
      calls += 1;
      // The first read is the SDK's own, inside connect().
      if (calls > 1 && fail > 0) {
        fail -= 1;
        throw new Error('503');
      }
      return ONE;
    },
  });
  await ctx.gladys.connect();
  await ctx.wait(0);
  assert.equal(status(ctx.gladys).connected, false);
  assert.match(status(ctx.gladys).message.en, /new try in 5 s/);
  const early = await ctx.scene({ text: 'x' });
  assert.match(early.error, /configuration is not read yet/);
  assert.equal(ctx.api.requests.length, 0);
  await ctx.wait(5 * SECOND);
  assert.match(status(ctx.gladys).message.en, /new try in 10 s/);
  await ctx.wait(10 * SECOND);
  assert.equal(calls, 4, 'SDK, app, retry at 5 s, retry at 10 s');
  assert.equal(status(ctx.gladys).connected, true);
  assert.equal((await ctx.scene({ text: 'x' })).success, true);
  await ctx.app.stop();
});

test('/data unreadable: sends go, nothing overwritten, read again every 10 s', async () => {
  const store = createMemoryStore({ sends: [{ wall: NOW - MINUTE }], salt: 'a'.repeat(32) });
  store.unreadable = true;
  const ctx = await setup({ store, config: { ...ONE, max_messages_per_day: 2 } });
  assert.match(status(ctx.gladys).message.en, /\/data is unreadable/);
  assert.equal((await ctx.scene({ text: 'a' })).success, true);
  assert.equal(store.saves, 0, 'never written over');
  store.unreadable = false;
  await ctx.wait(10 * SECOND);
  // Read back: the message of before plus this run's one fill the cap.
  assert.match((await ctx.scene({ text: 'b' })).error, /cap/);
  assert.equal(store.data.sends.length, 2);
  assert.equal(store.data.salt, 'a'.repeat(32));
  await ctx.app.stop();
});

test('a /data save that fails does not stop the send; the cap still holds in memory', async () => {
  const store = createMemoryStore();
  const ctx = await setup({ store, config: { ...ONE, max_messages_per_day: 1 } });
  store.failSave = true;
  assert.equal((await ctx.scene({ text: 'a' })).success, true);
  assert.match((await ctx.scene({ text: 'b' })).error, /cap/);
  await ctx.app.stop();
});

test('stop: a queued job sends nothing, and nothing leaves afterwards', async () => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const ctx = await setup({
    config: ONE,
    handler: async () => {
      await gate;
      return undefined;
    },
  });
  const first = ctx.scene({ text: 'a' });
  const second = ctx.scene({ text: 'b' });
  await ctx.clock.advance(0);
  const stopping = ctx.app.stop();
  release();
  await stopping;
  assert.equal((await first).success, true, 'the one in flight finishes');
  assert.match((await second).error, /integration stopped/);
  assert.equal(ctx.api.sends().length, 1);
  assert.equal(ctx.store.data.sends.length, 1, 'nothing counted nor written for the queued job');
  await ctx.wait(HOUR);
  assert.equal(ctx.api.sends().length, 1);
  assert.equal(ctx.clock.pending, 0, 'no timer left');
});

test('the token, whole ids and texts never reach the logs, the statuses nor /data', async () => {
  const ctx = await setup({
    handler: (r) => (r.body && toOf(r) === UB ? 'timeout' : undefined),
  });
  await ctx.scene({ text: 'secret text' });
  ctx.api.handler = () => json({}, 401);
  await ctx.scene({ text: 'x' });
  await ctx.gladys.fake.action('check_channel', {});
  const all = leaked(ctx);
  for (const secret of [TOKEN, UA, UB, UA.slice(1), UB.slice(1, 12), 'secret text']) {
    assert.ok(!all.includes(secret), secret);
  }
  assert.match(all, /Ua1a1…/, 'masked ids are logged');
  await ctx.app.stop();
});

test('the token fingerprint has 8 bits: every value is shared by many tokens', () => {
  const salt = 'b'.repeat(32);
  const seen = new Map();
  for (let i = 0; i < 4096; i += 1) {
    const mark = keyMark(salt, `key-${i}`);
    assert.match(mark, /^[0-9a-f]{2}$/);
    seen.set(mark, (seen.get(mark) ?? 0) + 1);
  }
  assert.equal(seen.size, 256);
  assert.ok(Math.min(...seen.values()) >= 2, 'no mark points to one token');
  assert.notEqual(
    keyMark(salt, 'k', 'a') + keyMark(salt, 'k', 'b'),
    keyMark(salt, 'k', 'a').repeat(2),
  );
});

test('App: a send before start is refused', async () => {
  const app = new App({ gladys: {}, store: createMemoryStore(), logger: { warn() {} } });
  await assert.rejects(app.send({ text: 'x', budget: 1000 }), /config_unread/);
});

/** A memory store whose load waits for `release()` (a slow or hung /data). */
function slowStore(initial) {
  const store = createMemoryStore(initial);
  const load = store.load;
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  store.release = release;
  store.load = async () => {
    await gate;
    return load();
  };
  return store;
}

/** Makes the next saves of `store` wait for the returned `release()`. */
function holdSaves(store) {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const save = store.save;
  store.save = async (data) => {
    await gate;
    return save(data);
  };
  return release;
}

test('a send waits for the first /data read: a slow read does not bypass the cap', async () => {
  const store = slowStore({ sends: [1, 2, 3].map((i) => ({ wall: NOW - i * MINUTE })) });
  const ctx = await setup({ store, config: { ...ONE, max_messages_per_day: 3 } });
  const pending = ctx.scene({ text: 'x' });
  await ctx.clock.advance(2 * SECOND);
  store.release();
  const ack = await pending;
  assert.match(ack.error, /cap/);
  assert.equal(ctx.api.requests.length, 0);
  await ctx.app.stop();
});

test('a /data read that hangs: unreadable after 3 s (status), sends go, written when it ends', async () => {
  const store = slowStore({ sends: [{ wall: NOW - MINUTE }] });
  const ctx = await setup({ store, config: { ...ONE, max_messages_per_day: 5 } });
  const pending = ctx.scene({ text: 'x' });
  await ctx.clock.advance(3200);
  const ack = await pending;
  assert.equal(ack.success, true, ack.error);
  assert.match(status(ctx.gladys).message.en, /\/data is unreadable/);
  assert.equal(store.saves, 0, 'nothing written over a /data not read');
  await ctx.wait(30 * SECOND);
  assert.equal(ctx.api.sends().length, 1);
  store.release();
  await ctx.wait(0);
  await ctx.wait(0);
  assert.equal(store.data.sends.length, 2, 'the send of this run is written with the old one');
  assert.doesNotMatch(status(ctx.gladys).message.en, /unreadable/);
  await ctx.app.stop();
});

test('the send is written to /data before its request leaves (a crash keeps it counted)', async () => {
  const store = createMemoryStore();
  let seen;
  const first = await setup({
    store,
    config: { ...ONE, max_messages_per_day: 1 },
    handler: () => {
      seen = store.data?.sends?.length;
      return new Promise(() => {}); // the process dies during the request
    },
  });
  first.scene({ text: 'x' });
  await first.clock.advance(0);
  await first.clock.advance(0);
  assert.equal(seen, 1, 'counted in /data when the request left');
  const again = await setup({ store, config: { ...ONE, max_messages_per_day: 1 } });
  assert.match((await again.scene({ text: 'y' })).error, /cap/);
  assert.equal(again.api.requests.length, 0);
  await again.app.stop();
});

test('stop during the save before a send: the request never leaves', async () => {
  const store = createMemoryStore();
  const ctx = await setup({ store, config: ONE });
  const release = holdSaves(store);
  const pending = ctx.scene({ text: 'x' });
  await ctx.clock.advance(0);
  const stopping = ctx.app.stop();
  release();
  await stopping;
  assert.match((await pending).error, /integration stopped/);
  assert.equal(ctx.api.requests.length, 0);
});

test('the check button waits in the same queue: one request in flight, queue bounded', async () => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const ctx = await setup({
    config: { ...ONE, max_messages_per_day: 200 },
    handler: async () => {
      await gate;
      return undefined;
    },
  });
  const acks = [];
  for (let i = 0; i < 20; i += 1) acks.push(ctx.scene({ text: `n${i}` }));
  await ctx.clock.advance(0);
  const full = await ctx.gladys.fake.action('check_channel', {});
  assert.match(full.data.message.en, /waiting for their turn/);
  release();
  await Promise.all(acks);
  let releaseLast;
  const last = new Promise((resolve) => (releaseLast = resolve));
  ctx.api.handler = async (r) => {
    if (r.method === 'POST') await last;
    return undefined;
  };
  const slow = ctx.scene({ text: 'last' });
  await ctx.clock.advance(0);
  const check = ctx.gladys.fake.action('check_channel', {});
  await ctx.clock.advance(0);
  assert.equal(ctx.api.requests.filter((r) => r.method === 'GET').length, 0, 'waits its turn');
  releaseLast();
  await Promise.all([slow, check]);
  assert.equal(ctx.api.peak, 1);
  assert.equal(ctx.api.requests.filter((r) => r.method === 'GET').length, 3);
  await ctx.app.stop();
});

test('a refusal seen before /data is read is kept under the salt of /data', async () => {
  const store = createMemoryStore({ salt: 'c'.repeat(32), refused: null, sends: [] });
  store.unreadable = true;
  const ctx = await setup({ store, handler: () => json({}, 401) });
  await ctx.scene({ text: 'x' });
  ctx.api.handler = undefined;
  store.unreadable = false;
  await ctx.wait(10 * SECOND);
  assert.equal(store.data.salt, 'c'.repeat(32));
  assert.deepEqual(store.data.refused, [
    keyMark('c'.repeat(32), CREDS, 'a'),
    keyMark('c'.repeat(32), CREDS, 'b'),
  ]);
  assert.match((await ctx.scene({ text: 'x' })).error, /refused/);
  await ctx.app.stop();
});

test('a /data write that fails is said in the status, and cleared by the next success', async () => {
  const store = createMemoryStore();
  const ctx = await setup({ store, config: ONE });
  store.failSave = true;
  await ctx.scene({ text: 'x' });
  await ctx.wait(0);
  assert.match(status(ctx.gladys).message.en, /could not be written/);
  assert.equal(status(ctx.gladys).connected, true);
  store.failSave = false;
  await ctx.scene({ text: 'y' });
  await ctx.wait(0);
  assert.doesNotMatch(status(ctx.gladys).message.en, /written/);
  await ctx.app.stop();
});

test('a send with /data neither read nor being read is refused (no request)', async () => {
  const api = [];
  const app = new App({
    gladys: { setConnectionStatus: async () => {} },
    store: createMemoryStore(),
    logger: { info() {}, warn() {} },
    fetchImpl: async (...args) => {
      api.push(args);
      return accepted();
    },
  });
  app.running = true;
  app.config = normalizeConfig(BASE_CONFIG);
  await assert.rejects(app.send({ text: 'x', budget: 30_000 }), /data_pending/);
  assert.equal(api.length, 0);
  app.running = false;
});

test('/data unreadable: 2 messages per 24 h at most, the status says it; a restart keeps it', async () => {
  const store = createMemoryStore({ sends: [], salt: 'a'.repeat(32) });
  store.unreadable = true;
  const config = { ...ONE, max_messages_per_day: 20 };
  for (let run = 0; run < 2; run += 1) {
    const ctx = await setup({ store, config });
    assert.match(status(ctx.gladys).message.en, /2 messages per 24 hours at most leave/);
    assert.match(status(ctx.gladys).message.fr, /2 messages par 24 heures au plus/);
    assert.equal((await ctx.scene({ text: 'a' })).success, true);
    assert.equal((await ctx.scene({ text: 'b' })).success, true);
    const third = await ctx.scene({ text: 'c' });
    assert.equal(third.success, false);
    assert.match(third.error, /\/data is unreadable or could not be written/);
    assert.equal(ctx.api.sends().length, 2, `run ${run}: the spare budget, never the cap`);
    await ctx.wait(24 * HOUR);
    assert.equal((await ctx.scene({ text: 'd' })).success, true);
    assert.equal(store.saves, 0, 'never written over');
    await ctx.app.stop();
  }
});

test('cap 2, /data unreadable, restart: the spare budget never adds to sends already kept', async () => {
  const store = createMemoryStore();
  const config = { ...ONE, max_messages_per_day: 2 };
  const first = await setup({ store, config });
  assert.equal((await first.scene({ text: 'a' })).success, true);
  assert.equal((await first.scene({ text: 'b' })).success, true);
  await first.app.stop();
  store.unreadable = true;
  const ctx = await setup({ store, config, now: NOW + MINUTE });
  store.unreadable = false;
  await ctx.wait(10 * SECOND);
  assert.match((await ctx.scene({ text: 'c' })).error, /cap/);
  assert.equal(ctx.api.sends().length, 0);
  await ctx.app.stop();
});

test('a /data save that fails: 2 messages at most, until a save works again', async () => {
  const store = createMemoryStore();
  const ctx = await setup({ store, config: { ...ONE, max_messages_per_day: 20 } });
  // A send saved before counts in the cap, never in the spare budget.
  assert.equal((await ctx.scene({ text: 'saved' })).success, true);
  store.failSave = true;
  assert.equal((await ctx.scene({ text: 'a' })).success, true);
  assert.equal((await ctx.scene({ text: 'b' })).success, true);
  const third = await ctx.scene({ text: 'c' });
  assert.match(third.error, /could not be written: 2 messages per 24 hours at most/);
  assert.equal(ctx.api.sends().length, 3);
  await ctx.wait(0);
  assert.match(status(ctx.gladys).message.en, /could not be written: until it is, 2 messages/);
  store.failSave = false;
  assert.equal((await ctx.scene({ text: 'd' })).success, true, 'saved again: normal cap');
  assert.equal(store.data.sends.length, 4, 'the sends of the failed saves are written now');
  await ctx.app.stop();
});

test('a save that hangs before a send counts as failed: the spare budget applies', async () => {
  const store = createMemoryStore();
  const ctx = await setup({ store, config: { ...ONE, max_messages_per_day: 20 } });
  holdSaves(store);
  const acks = ['a', 'b', 'c'].map((text) => ctx.scene({ text }));
  for (let i = 0; i < 40; i += 1) await ctx.clock.advance(SECOND);
  const results = await Promise.all(acks);
  assert.deepEqual(
    results.map((r) => r.success),
    [true, true, false],
  );
  assert.match(results[2].error, /could not be written/);
  assert.equal(ctx.api.sends().length, 2);
  await ctx.app.stop();
});

test('/data really missing at the first start: the normal cap', async () => {
  const store = createMemoryStore();
  const ctx = await setup({ store, config: { ...ONE, max_messages_per_day: 20 } });
  for (const text of ['a', 'b', 'c', 'd']) assert.equal((await ctx.scene({ text })).success, true);
  assert.equal(store.data.sends.length, 4);
  await ctx.app.stop();
});

test('/data entries that do not read count as sends of now; a list that does not read: unreadable', async () => {
  const store = createMemoryStore({ sends: [{ wall: 'x' }, { wall: NOW - MINUTE }, null] });
  const ctx = await setup({ store, config: { ...ONE, max_messages_per_day: 3 } });
  assert.match((await ctx.scene({ text: 'a' })).error, /cap of messages/);
  await ctx.wait(24 * HOUR);
  assert.equal((await ctx.scene({ text: 'b' })).success, true, 'counted as of the start');
  await ctx.app.stop();
  for (const sends of ['x', undefined]) {
    const odd = createMemoryStore({ sends, salt: 'b'.repeat(32) });
    const run = await setup({ store: odd, config: { ...ONE, max_messages_per_day: 20 } });
    assert.match(status(run.gladys).message.en, /\/data is unreadable/);
    await run.scene({ text: 'a' });
    assert.equal(odd.saves, 0, 'never written over');
    await run.app.stop();
  }
});

test('recipients of another type than text are refused, never "every recipient"', async () => {
  const ctx = await setup();
  for (const recipients of [[UA], 12, { to: UA }, true]) {
    const ack = await ctx.scene({ recipients, text: 'x' });
    assert.equal(ack.success, false);
    assert.match(ack.error, /a recipient does not read/);
  }
  assert.equal(ctx.api.requests.length, 0);
  for (const recipients of [undefined, null, '  ']) {
    assert.equal((await ctx.scene({ recipients, text: 'x' })).data.outputs.sent, 2);
  }
  await ctx.app.stop();
});

test('the token removed during the save before the request: no request', async () => {
  const store = createMemoryStore();
  const ctx = await setup({ store, config: ONE });
  const release = holdSaves(store);
  const pending = ctx.scene({ text: 'x' });
  await ctx.clock.advance(0);
  await ctx.gladys.fake.configUpdated({ ...ONE, channel_access_token: '' });
  release();
  const ack = await pending;
  assert.equal(ack.success, false);
  assert.match(ack.error, /no channel access token/);
  assert.equal(ctx.api.requests.length, 0);
  assert.equal(ctx.app.sends.length, 0, 'the slot is given back');
  await ctx.app.stop();
});

test('the cap reached during the save before the request: no request', async () => {
  const store = createMemoryStore();
  const ctx = await setup({ store, config: { ...BASE_CONFIG, max_messages_per_day: 2 } });
  const release = holdSaves(store);
  const pending = ctx.scene({ recipients: UA, text: 'x' });
  await ctx.clock.advance(0);
  await ctx.gladys.fake.configUpdated({ ...BASE_CONFIG, max_messages_per_day: 1 });
  ctx.app.sends.push({ mono: ctx.clock.monotonic(), wall: NOW });
  release();
  assert.match((await pending).error, /cap of messages/);
  assert.equal(ctx.api.requests.length, 0);
  await ctx.app.stop();
});

test('a new token at a reconnection lifts the refusal, even if both marks match', async () => {
  let config = BASE_CONFIG;
  const store = createMemoryStore();
  const ctx = await setup({ store, handler: () => json({}, 401), getConfig: async () => config });
  await ctx.scene({ text: 'x' });
  ctx.api.handler = undefined;
  const other = collidingToken(store.data.salt, store.data.refused);
  config = { ...BASE_CONFIG, channel_access_token: other };
  await ctx.app.connected();
  await ctx.wait(0);
  assert.equal((await ctx.scene({ text: 'x' })).success, true);
  // The same token read again keeps a refusal.
  ctx.api.handler = () => json({}, 401);
  await ctx.scene({ text: 'x' });
  ctx.api.handler = undefined;
  await ctx.app.connected();
  assert.match((await ctx.scene({ text: 'x' })).error, /refused/);
  await ctx.app.stop();
});
