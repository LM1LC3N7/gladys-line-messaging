// -----------------------------------------------------------------------------
// The only network code: one HTTPS request to the LINE Messaging API, with a
// timeout, the module's User-Agent, `Accept: application/json`, the channel
// access token as a Bearer token, no redirect followed, and an answer read up
// to a bound.
//
// Every failure says whether the message may have left (`sent`):
//   - 'no'    : nothing was taken: a status LINE documents as a refusal
//               (400, 401, 403, 404, 413, 429), a redirect, a name or a
//               connection refused before the request left;
//   - 'maybe' : the request may have reached LINE (a timeout, a connection
//               cut, a 5xx, a 409 "retry key already accepted", any other
//               4xx (408, 415, 418, a relay's 499...)). Such a send is never
//               tried again: a second try could be a second message counted
//               in the monthly quota.
// The token travels in the Authorization header only; no message here ever
// contains it, nor a recipient id, nor what LINE answered word for word (only
// a fixed code chosen here).
// -----------------------------------------------------------------------------

import { API_BASE, HTTP_TIMEOUT, MAX_ANSWER_BYTES, USER_AGENT } from './constants.js';

export class SendError extends Error {
  /**
   * `code`: 'refused' (401), 'forbidden' (403), 'invalid' (400), 'monthly_limit'
   * (429 "monthly limit"), 'rate_limited' (other 429), 'server' (5xx),
   * 'duplicate' (409), 'http' (other status), 'redirect', 'timeout', 'network',
   * 'too_large'.
   */
  constructor(code, { status, sent = 'no', retryAfter } = {}) {
    super(status ? `LINE answered ${status} (${code})` : `LINE request failed (${code})`);
    this.name = 'SendError';
    this.code = code;
    this.status = status;
    this.sent = sent;
    this.retryAfter = retryAfter;
  }
}

/** Connection failures that happen before the request is written: nothing left. */
const BEFORE_SENDING =
  /^(ENOTFOUND|EAI_AGAIN|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|EADDRNOTAVAIL|UND_ERR_CONNECT_TIMEOUT|ERR_TLS_|CERT_|DEPTH_ZERO|SELF_SIGNED|UNABLE_TO_|ERR_SSL_)/;

/** Retry-After (seconds or an HTTP date) -> milliseconds, undefined when absent or invalid. */
export function retryAfterMs(value, now) {
  if (typeof value !== 'string' || value.length > 64) return undefined;
  if (/^\d+$/.test(value.trim())) return Number(value) * 1000;
  if (!/^[A-Za-z]{3}, /.test(value)) return undefined;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - now) : undefined;
}

/** The body as text, refused past `limit` bytes (read in chunks, never whole). */
export async function readBounded(response, limit) {
  const tooLarge = () => new SendError('too_large', { status: response.status });
  const declared = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(declared) && declared > limit) {
    await response.body?.cancel?.().catch(() => {});
    throw tooLarge();
  }
  if (!response.body?.getReader) {
    const text = await response.text();
    if (Buffer.byteLength(text) > limit) throw tooLarge();
    return text;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      throw tooLarge();
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks).toString('utf8');
}

function parse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function failure(err, sentIfUnknown) {
  if (err instanceof SendError) return err;
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
    return new SendError('timeout', { sent: sentIfUnknown });
  }
  const code = String(err?.cause?.code ?? err?.code ?? '');
  return new SendError('network', { sent: BEFORE_SENDING.test(code) ? 'no' : sentIfUnknown });
}

/**
 * One request. Resolves `{ status, json }` (json undefined when a 2xx body does
 * not read); throws a SendError otherwise. `body` marks a send: a failure
 * whose outcome is unknown is then `sent: 'maybe'`.
 */
export async function request(
  path,
  {
    token,
    body,
    fetchImpl = globalThis.fetch,
    now = Date.now,
    timeout = HTTP_TIMEOUT,
    limit = MAX_ANSWER_BYTES,
  },
) {
  const post = body !== undefined;
  const unknown = post ? 'maybe' : 'no';
  const headers = {
    'User-Agent': USER_AGENT,
    Accept: 'application/json',
    Authorization: `Bearer ${token}`,
  };
  if (post) headers['Content-Type'] = 'application/json';
  const signal = AbortSignal.timeout(Math.max(1, timeout));
  let response;
  try {
    response = await fetchImpl(`${API_BASE}${path}`, {
      method: post ? 'POST' : 'GET',
      headers,
      body: post ? JSON.stringify(body) : undefined,
      signal,
      redirect: 'manual',
    });
  } catch (err) {
    throw failure(err, unknown);
  }
  const { status } = response;
  if (status >= 200 && status < 300) {
    // LINE took it: an answer that does not read never turns it into "not sent".
    let json;
    try {
      json = parse(await readBounded(response, limit));
    } catch (err) {
      if (!(err instanceof SendError)) throw failure(err, unknown);
      json = undefined;
    }
    return { status, json };
  }
  let text = '';
  try {
    if (status === 429) text = await readBounded(response, 4096);
    else await response.body?.cancel?.().catch(() => {});
  } catch {
    text = '';
  }
  if (status >= 300 && status < 400) throw new SendError('redirect', { status });
  if (status === 401) throw new SendError('refused', { status });
  if (status === 429) {
    // "You have reached your monthly limit." (free or additional messages of
    // the month used up) or a rate limit; only the fixed words are compared.
    const message = parse(text)?.message;
    if (typeof message === 'string' && /monthly limit/i.test(message.slice(0, 200))) {
      throw new SendError('monthly_limit', { status });
    }
    const served = Date.parse(response.headers?.get?.('date') ?? '');
    throw new SendError('rate_limited', {
      status,
      retryAfter: retryAfterMs(
        response.headers?.get?.('retry-after'),
        Number.isFinite(served) ? served : now(),
      ),
    });
  }
  // A 5xx to a send: LINE may have taken it before failing.
  if (status >= 500) throw new SendError('server', { status, sent: unknown });
  if (status === 403) throw new SendError('forbidden', { status });
  if (status === 400) throw new SendError('invalid', { status });
  if (status === 404 || status === 413) throw new SendError('http', { status });
  // 409: a request with the same retry key was already accepted (this module
  // sends none, so a 409 is not ours to explain): the message may have left.
  if (status === 409) throw new SendError('duplicate', { status, sent: unknown });
  // Any other 4xx (408, 415, 418, a relay's 499...) is not documented as a
  // refusal: the message may have left.
  throw new SendError('http', { status, sent: unknown });
}

/**
 * The id of the message LINE sent (`sentMessages[0].id`, a number), as text,
 * or undefined when the answer does not carry a readable one. A 2xx is
 * accepted whatever its body: LINE documents 200 as "sent".
 */
export function sentIdOf(json) {
  const id = Array.isArray(json?.sentMessages) ? json.sentMessages[0]?.id : undefined;
  if (typeof id === 'string' && /^\d{1,30}$/.test(id)) return id;
  if (typeof id === 'number' && Number.isSafeInteger(id) && id > 0) return String(id);
  return undefined;
}
