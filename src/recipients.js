// -----------------------------------------------------------------------------
// LINE recipients: a user id (U + 32 hex), a group id (C + 32 hex) or a room
// id (R + 32 hex), as LINE documents them. Pure. An id is personal data: the
// logs and the statuses show only its masked form.
// -----------------------------------------------------------------------------

import { MAX_RECIPIENTS } from './constants.js';

export class RecipientError extends Error {
  /** `code`: 'bad_id' or 'too_many'. */
  constructor(code) {
    super(code);
    this.name = 'RecipientError';
    this.code = code;
  }
}

const ID = /^[UCR][0-9a-f]{32}$/;

/** One id, trimmed, its hex part in lower case; throws RecipientError when it does not read. */
export function normalizeId(raw) {
  if (typeof raw !== 'string') throw new RecipientError('bad_id');
  const s = raw.trim();
  if (s.length !== 33) throw new RecipientError('bad_id');
  const id = s[0] + s.slice(1).toLowerCase();
  if (!ID.test(id)) throw new RecipientError('bad_id');
  return id;
}

/** A list separated by commas, semicolons, spaces or lines: unique ids, 10 at most. */
export function parseRecipients(raw) {
  if (raw === undefined || raw === null) return [];
  if (typeof raw !== 'string') throw new RecipientError('bad_id');
  if (raw.length > 2000) throw new RecipientError('too_many');
  const out = [];
  for (const item of raw.split(/[\s,;]+/)) {
    if (!item) continue;
    const id = normalizeId(item);
    if (!out.includes(id)) out.push(id);
  }
  if (out.length > MAX_RECIPIENTS) throw new RecipientError('too_many');
  return out;
}

/** "U1a2b…" : the kind letter and 4 hex digits, never the whole id. */
export const mask = (id) => (typeof id === 'string' && id.length > 5 ? `${id.slice(0, 5)}…` : '…');

/** 'user', 'group' or 'room'. */
export const kindOf = (id) => ({ U: 'user', C: 'group', R: 'room' })[id[0]];
