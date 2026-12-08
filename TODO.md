# TODO

## Before announcing

- [ ] Test with a real LINE Official Account: "Check the channel" (bot name,
      quota and use of the month), a test message, a scene with two users and
      a group, a revoked token (401), a silent message, the monthly limit of
      the free plan reached.
- [ ] Test on a real Gladys 5.1+: install, status, the scene action and its
      outputs read by the next action, the two buttons.
- [ ] Turn on "Private vulnerability reporting" (SECURITY.md points there).
- [ ] Add the `gladys-assistant-integration` topic to publish in the store
      (after the first release: the store validator needs the GHCR image).
- [ ] Store field left out of the manifest: `keywords` (LINE, Messaging API,
      notification, message, alert, Japan, Thailand, Taiwan).

## Decisions

- Version 0.1.0 set by hand (package.json, lock, manifest, `docker_image`)
  when leaving the template. The User-Agent reads the version from
  package.json; no test pins a version.
- Built on gladys-clicksend (approved, same author): queue, /data, cap, pause,
  refusal, "may have left", spare budget. Differences below.
- Official API only: `POST /v2/bot/message/push` with the long-lived channel
  access token (Bearer). One request per recipient (push takes one `to`), one
  text message object per request: a timeout leaves one message uncertain,
  and the cap counts message by message. Multicast (users only) and
  broadcast left out.
- Recipients fixed in the configuration (`recipients`, required, 10 at most):
  user `U`, group `C` or room `R` followed by 32 hex digits (LINE's documented
  formats); the hex part is read case-insensitively, the kind letter must be
  upper case. A scene may pick some of them, never another id; the list is
  read again just before each request. The ids are personal data: masked in
  the logs (`U1a2b…`).
- Cap per rolling 24 hours (not per calendar month: LINE does not document
  the time zone of its monthly reset), 6 by default (about 180 a month, under
  the 200 of the Japanese free plan, the only figure the LINE developer pages
  give), 200 at most. A group counts once here but once per member in LINE's
  quota: said in the field description and the docs, not guessed in code (the
  member count needs another request and is not documented for rooms).
- Statuses: 400, 401, 403, 404, 413 and 429 are documented by LINE as
  refusals: "not sent", the place in the cap given back. 409 ("retry key
  already accepted"; this module sends no retry key) and any other 4xx,
  timeouts, cut connections and 5xx are "may have left": counted, never sent
  again. A 2xx is accepted whatever its body (LINE documents 200 as sent;
  the message id is read when it is a numeric string or a safe integer).
- 429: the body is read (4 KB at most) only to tell "You have reached your
  monthly limit." from a rate limit; its text is never echoed. Monthly limit:
  a 6-hour pause kept in /data (each later try is a free refusal, but the
  pause avoids hammering), lifted by "Check the channel" when LINE reports
  `totalUsage < value` (or no limit). Rate limit: Retry-After when present
  (LINE does not document one), else 60 s growing, 6 h at most.
- "Check the channel": `GET /v2/bot/info` decides; quota and consumption are
  secondary (left out when they fail, never a pause). A 401 of bot info is not
  a refusal for sending (fiche: a secondary route never decides); its 403
  means the token authenticates. The bot name is cleaned, quotes removed, 30
  characters at most. Three GETs in the same queue as the sends (one request
  in flight); manifest timeout 45 s.
- Text: controls, invisible characters and lone surrogates removed, cut in
  UTF-16 units (LINE's unit) at `max_length` (20 to 5000, 1000 by default)
  with "…", never inside an emoji.
- `silent` (boolean, off by default) sets `notificationDisabled`.
- Refused token: two 8-bit salted fingerprints (labels a and b, 1 in 65 536
  after a restart); during a run, any change of the token lifts the refusal
  (compared in memory).
- /data unreadable, too slow, or a save that fails: spare budget of 2
  messages per rolling 24 hours, counted in memory (lot 26 rule).
- Statuses name UTC times, scene errors are English first.
- No `countries` (LINE serves Japan, Thailand, Taiwan, Indonesia and more),
  so `gladys_version: ">=5.1.0"`.
- CI: `timeout-minutes: 30` added to both jobs of `.github/workflows/ci.yml`
  (as in gladys-clicksend).

## To confirm

- [ ] The exact body LINE gives to a 429 "monthly limit" (the module looks for
      "monthly limit" in `message`, case-insensitive).
- [ ] Whether `sentMessages[].id` is a string or a number in real answers
      (both are read; a number past 2^53 is left out).
- [ ] Whether a 401 of `/v2/bot/info` can happen with a token that may push.
- [ ] Whether LINE ever sends Retry-After with a 429.
- [ ] The free quota per country (Thailand, Taiwan…): LINE's developer pages
      only link to the business sites.

## Ideas

- A `communication` channel once the core lets a channel refuse the system
  messages.
- `X-Line-Retry-Key` to make an uncertain push safe to try again (409 = it
  left): not used in v1, where nothing is ever sent twice.
- Multicast to several users in one request; broadcast to every friend
  (behind an option, it can use the whole quota at once).
- Images, stickers, Flex messages; receiving messages (needs a webhook).

## Next patch

- Review r1 minors (`_lots/lot27/reviews/line-messaging-r1.md`): a 3xx is reported as "nothing sent" (`src/http.js:155`); 404 is called documented although LINE documents it for profiles only (`src/http.js:177`, docs en/fr); an entry stays in /data after a late refusal (`src/app.js:573`); a 403 has no pause.
- `test/realclock.test.js`: `budget: 55_000` at ×9600 leaves ~5.7 ms of real time, so under load the first send is refused "time" and the test crashes on `requests[0]` (seen in bird-sms r1 and clickatell r1). Give a real budget (e.g. `6 * 60 * 60_000`) and assert the sends happened before reading them. Test only, no effect on users.
- 2026-12-08 — Logo: permitted; LINE brand icon downloaded from https://line.me/static/logo/top/LINE_Brand_icon.zip (guidelines https://line.me/en/logo: use as is, unaltered; prohibits use on a background/with other elements, the cover card is the batch-wide compromise, to review); holder read there: LY Corporation.
- 2026-12-08 — Logo removed: the LINE brand rules (https://line.me/en/logo) forbid placing the logo on a background or with other elements, which our cover card does; cover back to the logo-free drawing (scripts/cover.mjs), notice kept.
