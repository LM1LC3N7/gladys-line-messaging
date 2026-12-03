// -----------------------------------------------------------------------------
// The text of a LINE message: cleaned and cut. Pure. LINE counts the length
// of a text message in UTF-16 code units (an emoji counts two) and takes 5000
// at most; this module cuts at the configured length, never inside a pair.
// -----------------------------------------------------------------------------

/** The longest text accepted from a scene before cleaning (a guard). */
export const MAX_INPUT = 20_000;
/** Ends a cut text (one UTF-16 unit). */
export const ELLIPSIS = '…';

// Control characters (line feed apart) and invisible or direction-changing ones.
/* eslint-disable no-control-regex */
const INVISIBLE =
  /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/g;
/* eslint-enable no-control-regex */

/** Line breaks kept, tabs as spaces, every other control character removed, trimmed. */
export function cleanText(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .slice(0, MAX_INPUT)
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, ' ')
    .replace(INVISIBLE, '')
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
    .trim();
}

/** `{ text, truncated }`: the cleaned text, cut to `maxLength` UTF-16 units with "…". */
export function prepareText(raw, { maxLength }) {
  const text = cleanText(raw);
  if (text.length <= maxLength) return { text, truncated: false };
  let end = maxLength - ELLIPSIS.length;
  // Never split a surrogate pair (an emoji).
  if (/[\ud800-\udbff]/.test(text[end - 1])) end -= 1;
  return { text: `${text.slice(0, end).trimEnd()}${ELLIPSIS}`, truncated: true };
}
