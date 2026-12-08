# gladys-line-messaging

Unofficial [Gladys Assistant](https://gladysassistant.com) external integration:
your scenes send **LINE text messages** from your own LINE Official Account,
through the official [LINE Messaging API](https://developers.line.biz/en/reference/messaging-api/)
(`https://api.line.me/v2/bot/message/push`). Not affiliated with LY
Corporation.

- Scene action "Send a LINE message" (outputs `sent`, `not_sent`,
  `message_ids`, `truncated`); buttons "Check the channel" (token, bot name,
  messages used this month) and "Send a test message".
- Messages go only to the ids listed in the configuration (users, groups,
  rooms; 10 at most).
- A cap of messages per rolling 24 hours (6 by default) against a runaway
  scene and the monthly quota of the LINE plan; a text cut at a chosen length
  (5000 at most).
- A message that may have left is never sent again; a 429 or a 5xx pauses;
  "monthly limit" pauses 6 hours; a refused token is no longer used by scenes.
- Never tested with a real LINE account: built from the official documentation
  and tested against a fake server.

Guides: [English](docs/en.md), [français](docs/fr.md).

## Development

```bash
npm install
npm test
npm run lint
npm run format:check
```

See `CLAUDE.md` for the architecture and the rules, `TODO.md` for the
decisions and what is left to confirm.

## Licence

Apache-2.0 (`LICENSE`); third-party notices in `THIRD_PARTY_NOTICES.md`.

LINE and its logo are trademarks of LY Corporation. This integration is unofficial and is not affiliated with, endorsed or sponsored by LY Corporation.
