// -----------------------------------------------------------------------------
// The configuration typed in Gladys, read strictly. An option out of its
// bounds is brought back inside them; an empty or unreadable one takes its
// default. The token and the recipients are checked here; what is wrong is
// said by a code (`issues`), never by echoing the value.
// -----------------------------------------------------------------------------

import { BOUNDS, CONFIG, DEFAULTS } from './constants.js';
import { RecipientError, parseRecipients } from './recipients.js';

/** A strict integer option: '' or text = the default; a decimal refused; bounded. */
export function integerOption(raw, key) {
  const [min, max] = BOUNDS[key];
  let n;
  if (typeof raw === 'number') n = raw;
  else if (typeof raw === 'string' && /^\s*-?\d+\s*$/.test(raw)) n = Number(raw);
  if (!Number.isInteger(n)) return DEFAULTS[key];
  return Math.min(max, Math.max(min, n));
}

/**
 * A channel access token: printable ASCII without a space, 20 to 2000
 * characters (LINE long-lived tokens are about 170 base64 characters, JWT
 * ones longer): never CR, LF, a control or a space (it goes in a header).
 */
export const validToken = (token) =>
  typeof token === 'string' && /^[\x21-\x7e]{20,2000}$/.test(token);

/** `true` only for an explicit true: anything else leaves the option off. */
const isTrue = (raw) => raw === true || raw === 'true';

export function normalizeConfig(raw = {}) {
  const issues = [];
  const token = typeof raw[CONFIG.TOKEN] === 'string' ? raw[CONFIG.TOKEN].trim() : '';
  if (!token) issues.push('no_token');
  else if (!validToken(token)) issues.push('bad_token');

  let recipients = [];
  try {
    recipients = parseRecipients(raw[CONFIG.RECIPIENTS]);
  } catch (err) {
    if (!(err instanceof RecipientError)) throw err;
    issues.push('bad_recipients');
  }
  if (!recipients.length && !issues.includes('bad_recipients')) issues.push('no_recipients');

  return {
    token: issues.includes('bad_token') ? '' : token,
    recipients,
    maxPerDay: integerOption(raw[CONFIG.MAX_PER_DAY], CONFIG.MAX_PER_DAY),
    maxLength: integerOption(raw[CONFIG.MAX_LENGTH], CONFIG.MAX_LENGTH),
    silent: isTrue(raw[CONFIG.SILENT]),
    issues,
  };
}

/** The credentials as one value (for the refusal mark and change detection). */
export const credentialsOf = (config) => config.token;
