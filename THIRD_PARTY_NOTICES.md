# Third-party notices

This integration is licensed under the Apache License 2.0 (see `LICENSE`). Its
code is its own: no third-party code is copied or ported.

## LINE Messaging API

At run time the integration calls the LINE Messaging API:
`https://api.line.me/v2/bot/message/push` to send a text message,
`https://api.line.me/v2/bot/info`, `https://api.line.me/v2/bot/message/quota`
and `https://api.line.me/v2/bot/message/quota/consumption` to check the
channel, with the channel access token of the user's own LINE Official
Account. The request and answer formats come from the public reference
(`https://developers.line.biz/en/reference/messaging-api/`, read on
2026-12-03); nothing of it is shipped in this repository nor in the Docker
image. Using the API is subject to the LINE terms of the user's account.
"LINE" is a name of its owner, used here only to say which service is called.

## Runtime dependency

- `@gladysassistant/integration-sdk` (Apache-2.0), the Gladys SDK.

LINE and its logo are trademarks of LY Corporation. This integration is unofficial and is not affiliated with, endorsed or sponsored by LY Corporation.
