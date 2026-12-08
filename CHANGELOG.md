# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [0.1.3] - 2026-12-08

### Changed

- Cover: the LINE logo removed (the LINE brand rules forbid it on a background or with other elements); the trademark notice stays

## [0.1.2] - 2026-12-08

### Changed

- Cover: the official logo of LINE (with its trademark notice)

## [0.1.1] - 2026-12-03

### Added

- The scene action "Send a LINE message": a text to some or all of the allowed
  recipients, through the LINE Messaging API (push); outputs `sent`,
  `not_sent`, `message_ids` and `truncated`.
- The buttons "Check the channel" (token, bot name, messages used this month;
  no message sent) and "Send a test message".
- Allowed recipients (user, group or room ids, 10 at most): no message goes
  anywhere else; the list is read again before each request.
- A cap of messages per rolling 24 hours (1 to 200, 6 by default), kept in
  `/data` across a restart; a maximum text length (20 to 5000); silent
  messages as an option.
- No second try of a message that may have left (timeout, cut connection,
  5xx, 409, an undocumented 4xx); one request at a time; a pause after a 429
  (Retry-After, 60 s to 6 h), 6 hours after "monthly limit" (lifted by the
  check when messages are left), and after a 5xx (60 s, doubled, 6 h at most);
  a refused token (401) never used again by a scene until it changes or a
  button succeeds; 2 messages per 24 hours at most while `/data` cannot keep
  the count.
- Recipient ids masked in the logs; the token never logged nor kept in `/data`.
- `THIRD_PARTY_NOTICES.md`, shipped in the image with `LICENSE`.

[Unreleased]: https://github.com/LM1LC3N7/gladys-line-messaging/compare/v0.1.3...HEAD
[0.1.3]: https://github.com/LM1LC3N7/gladys-line-messaging/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/LM1LC3N7/gladys-line-messaging/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/LM1LC3N7/gladys-line-messaging/releases/tag/v0.1.1
