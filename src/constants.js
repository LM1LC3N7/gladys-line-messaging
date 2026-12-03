// -----------------------------------------------------------------------------
// Keys of the manifest, bounds and delays. The manifest keys are forever: a
// renamed key is a removed key for every scene and configuration using it.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';

/** The version of this integration, from package.json (copied in the image). */
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

export const VERSION = pkg.version;
export const USER_AGENT = `gladys-line-messaging/${VERSION} (+https://github.com/LM1LC3N7/gladys-line-messaging)`;

/**
 * The LINE Messaging API (https://developers.line.biz/en/reference/messaging-api/,
 * read on 2026-12-03). Bearer auth: the channel access token of the user's
 * LINE Official Account.
 */
export const API_BASE = 'https://api.line.me';
export const PUSH_PATH = '/v2/bot/message/push';
export const BOT_INFO_PATH = '/v2/bot/info';
export const QUOTA_PATH = '/v2/bot/message/quota';
export const CONSUMPTION_PATH = '/v2/bot/message/quota/consumption';

export const CONFIG = {
  TOKEN: 'channel_access_token',
  RECIPIENTS: 'recipients',
  MAX_PER_DAY: 'max_messages_per_day',
  MAX_LENGTH: 'max_length',
  SILENT: 'silent',
};

export const ACTIONS = { CHECK: 'check_channel', TEST: 'send_test' };
export const SCENE_ACTION = 'send_message';

/** Defaults, mirrored by the manifest (test/manifest.test.js ties them). */
export const DEFAULTS = {
  [CONFIG.MAX_PER_DAY]: 6,
  [CONFIG.MAX_LENGTH]: 1000,
  [CONFIG.SILENT]: false,
};
/** Integer bounds [min, max] of the numeric options. */
export const BOUNDS = {
  [CONFIG.MAX_PER_DAY]: [1, 200],
  // LINE: a text message holds 5000 characters at most (UTF-16 code units).
  [CONFIG.MAX_LENGTH]: [20, 5000],
};

/** At most this many recipients in the configured list. */
export const MAX_RECIPIENTS = 10;
/** The window of the daily cap (rolling), in ms. */
export const CAP_WINDOW = 24 * 60 * 60_000;

/** One request, from the first byte to the last byte of the answer. */
export const HTTP_TIMEOUT = 10_000;
/** The answers read are small: anything larger is cut. */
export const MAX_ANSWER_BYTES = 64 * 1024;
/**
 * Scene action budget: the manifest's timeout_seconds (60 s) counts from the
 * moment the scene reaches the action, Gladys' own wait for the connection
 * (up to 15 s) included: 40 s here leave that room.
 */
export const SCENE_BUDGET = 40_000;
/** Test button budget: under the manifest's timeout_seconds (30 s). */
export const BUTTON_BUDGET = 25_000;
/** Jobs waiting for their turn (one request in flight at a time). */
export const MAX_QUEUE = 20;

/** Pause after a 429 or a 5xx: Retry-After when given, bounded, growing on repeat. */
export const PAUSE_MIN = 60_000;
export const PAUSE_MAX = 6 * 60 * 60_000;

/** /data: a read taking longer counts as unreadable (read again every 10 s). */
export const LOAD_TIMEOUT = 3_000;
/** /data: read again every 10 s while unreadable; a save never waits longer than this. */
export const STORE_RETRY = 10_000;
export const SAVE_TIMEOUT = 3_000;
export const STATUS_TIMEOUT = 4_000;
export const MAX_STATE_BYTES = 64 * 1024;
/**
 * Spare budget while /data is unreadable or a save fails: a send past it is
 * refused, since its count could not survive a restart. Counted in memory over
 * the same rolling 24 hours.
 */
export const SPARE_MESSAGES = 2;
/** Sends remembered for the cap (at most 200 per 24 h). */
export const MAX_SENDS_KEPT = 400;

/**
 * What a request needs before the deadline: the save before it, the request,
 * the save after it, and a margin.
 */
export const SEND_MARGIN = HTTP_TIMEOUT + 2 * SAVE_TIMEOUT + 500;
