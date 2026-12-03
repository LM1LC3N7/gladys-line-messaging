import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SendError, readBounded, request, retryAfterMs, sentIdOf } from '../src/http.js';
import { USER_AGENT } from '../src/constants.js';
import { TOKEN, fetchError, json } from './helpers/app.js';

const call = (out, { get = false, seen } = {}) =>
  request('/v2/bot/message/push', {
    token: TOKEN,
    body: get ? undefined : { x: 1 },
    fetchImpl: async (url, init) => {
      seen?.push({ url, init });
      if (typeof out === 'string') throw fetchError(out);
      return out;
    },
    now: () => Date.parse('2026-11-14T09:00:00Z'),
  });

test('Retry-After: seconds or an HTTP date, nothing else', () => {
  const now = Date.parse('2026-11-14T09:00:00Z');
  assert.equal(retryAfterMs('120', now), 120_000);
  assert.equal(retryAfterMs('Sat, 14 Nov 2026 09:05:00 GMT', now), 300_000);
  assert.equal(retryAfterMs('Sat, 14 Nov 2026 08:00:00 GMT', now), 0);
  for (const bad of [undefined, '', '-5', '1.5', '2026-11-14', 'x'.repeat(100)]) {
    assert.equal(retryAfterMs(bad, now), undefined, String(bad));
  }
});

test('a body larger than the bound is cut before being read whole', async () => {
  const declared = new Response('x', { headers: { 'content-length': '999999' } });
  await assert.rejects(readBounded(declared, 100), { code: 'too_large' });
  let pulled = 0;
  const stream = new ReadableStream({
    pull(controller) {
      pulled += 1;
      controller.enqueue(new Uint8Array(1000));
      if (pulled > 1000) controller.close();
    },
  });
  await assert.rejects(readBounded(new Response(stream), 5000), { code: 'too_large' });
  assert.ok(pulled < 20, `stopped early (${pulled} chunks)`);
  assert.equal(await readBounded(new Response('{"a":1}'), 100), '{"a":1}');
});

test('each status says whether the message may have left', async () => {
  const monthly = () => json({ message: 'You have reached your monthly limit.' }, 429);
  for (const [out, code, sent] of [
    ['timeout', 'timeout', 'maybe'],
    ['ECONNRESET', 'network', 'maybe'],
    ['ENOTFOUND', 'network', 'no'],
    ['ECONNREFUSED', 'network', 'no'],
    ['CERT_HAS_EXPIRED', 'network', 'no'],
    [json({}, 500), 'server', 'maybe'],
    [json({}, 503), 'server', 'maybe'],
    [json({}, 401), 'refused', 'no'],
    [json({}, 403), 'forbidden', 'no'],
    [json({ message: 'Failed to send messages' }, 400), 'invalid', 'no'],
    [json({}, 404), 'http', 'no'],
    [json({}, 413), 'http', 'no'],
    [json({}, 409), 'duplicate', 'maybe'],
    [json({}, 408), 'http', 'maybe'],
    [json({}, 415), 'http', 'maybe'],
    [json({}, 499), 'http', 'maybe'],
    [
      json({ message: 'The API rate limit has been exceeded. Try again later.' }, 429),
      'rate_limited',
      'no',
    ],
    [json({}, 429), 'rate_limited', 'no'],
    [new Response('not json', { status: 429 }), 'rate_limited', 'no'],
    [monthly(), 'monthly_limit', 'no'],
    [new Response(null, { status: 301, headers: { location: 'https://x' } }), 'redirect', 'no'],
  ]) {
    await assert.rejects(call(out), (err) => {
      assert.ok(err instanceof SendError);
      assert.equal(err.code, code, String(out?.status ?? out));
      assert.equal(err.sent, sent, String(out?.status ?? out));
      assert.doesNotMatch(err.message, /You have|Try again/, 'LINE words never echoed');
      return true;
    });
  }
  // A GET never "may have left".
  await assert.rejects(call('timeout', { get: true }), { code: 'timeout', sent: 'no' });
  await assert.rejects(call(json({}, 502), { get: true }), { code: 'server', sent: 'no' });
  await assert.rejects(call(json({}, 409), { get: true }), { code: 'duplicate', sent: 'no' });
});

test('a 2xx resolves even when its body does not read', async () => {
  assert.deepEqual(await call(json({ a: 1 })), { status: 200, json: { a: 1 } });
  assert.deepEqual(await call(new Response('{', { status: 200 })), {
    status: 200,
    json: undefined,
  });
  const big = new Response('x'.repeat(100_000), { status: 200 });
  assert.deepEqual(await call(big), { status: 200, json: undefined });
});

test('sentIdOf: a numeric id as text, anything else left out', () => {
  assert.equal(sentIdOf({ sentMessages: [{ id: '468789577898262530' }] }), '468789577898262530');
  assert.equal(sentIdOf({ sentMessages: [{ id: 12345 }] }), '12345');
  for (const body of [
    undefined,
    {},
    { sentMessages: [] },
    { sentMessages: [{ id: 'a<b' }] },
    { sentMessages: [{ id: 4.5 }] },
    { sentMessages: [{ id: 1e300 }] },
    { sentMessages: [{ id: -1 }] },
    { sentMessages: [{ id: '1'.repeat(31) }] },
    { sentMessages: 'x' },
  ]) {
    assert.equal(sentIdOf(body), undefined, JSON.stringify(body));
  }
});

test('a 429 carries Retry-After, read against the server date', async () => {
  await assert.rejects(call(json({}, 429, { 'retry-after': '90' })), { retryAfter: 90_000 });
  await assert.rejects(
    call(
      json({}, 429, {
        'retry-after': 'Sat, 14 Nov 2026 10:02:00 GMT',
        date: 'Sat, 14 Nov 2026 10:00:00 GMT',
      }),
    ),
    { retryAfter: 120_000 },
  );
});

test('headers: Bearer token, JSON both ways, User-Agent; GET without a body', async () => {
  const seen = [];
  await call(json({}), { seen });
  await call(json({}), { seen, get: true });
  const [post, get] = seen;
  assert.equal(post.url, 'https://api.line.me/v2/bot/message/push');
  assert.equal(post.init.method, 'POST');
  assert.equal(post.init.headers.Authorization, `Bearer ${TOKEN}`);
  assert.equal(post.init.headers['User-Agent'], USER_AGENT);
  assert.match(
    USER_AGENT,
    /^gladys-line-messaging\/\d+\.\d+\.\d+ \(\+https:\/\/github\.com\/LM1LC3N7\/gladys-line-messaging\)$/,
  );
  assert.equal(post.init.headers.Accept, 'application/json');
  assert.equal(post.init.headers['Content-Type'], 'application/json');
  assert.equal(post.init.body, '{"x":1}');
  assert.equal(post.init.redirect, 'manual');
  assert.equal(get.init.method, 'GET');
  assert.equal(get.init.body, undefined);
  assert.equal(get.init.headers['Content-Type'], undefined);
});

test('a 429 body is read up to 4 KB only; other error bodies are not read', async () => {
  for (const status of [429, 400]) {
    let pulled = 0;
    const stream = new ReadableStream({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new TextEncoder().encode('{"message":"x",' + ' '.repeat(1000)));
        if (pulled > 10_000) controller.close();
      },
    });
    await assert.rejects(call(new Response(stream, { status })), {
      code: status === 429 ? 'rate_limited' : 'invalid',
    });
    assert.ok(pulled < 20, `stopped early (${pulled} chunks)`);
  }
});
