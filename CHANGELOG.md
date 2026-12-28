# Changelog

## [1.1.1](https://github.com/AraneaDev/theoros/compare/v1.1.0...v1.1.1) (2026-12-28)


### Fixes

* **install:** install in the current folder instead of the home folder ([2749bf3](https://github.com/AraneaDev/theoros/commit/2749bf34aefd26750aadd6e7c33a6c90ce6490df))

## [1.1.0](https://github.com/AraneaDev/theoros/compare/v1.0.0...v1.1.0) (2026-12-28)


### Features

* one-line installers for the server and the SDKs ([bf23bbd](https://github.com/AraneaDev/theoros/commit/bf23bbd175a821e9b1a2d0b07fbab725671e66cd))
* PostgreSQL 18, with automatic conversion from 15 ([02201ad](https://github.com/AraneaDev/theoros/commit/02201ad2a24ce6b5ea6f971990b62d380178a7e8))
* rename Usage Tracker to Theoros ([1114343](https://github.com/AraneaDev/theoros/commit/1114343f20b7f3f0411b38eb02ddb3db8a6433bc))
* **sdk:** send events with Theoros.track() ([6ca7ef2](https://github.com/AraneaDev/theoros/commit/6ca7ef2579bc80be4823d345fbf22a595ffdd4b1))


### Dependencies

* update all packages to their newest versions ([baba6d4](https://github.com/AraneaDev/theoros/commit/baba6d4b52628a26e9e19cd5d5817bf019be4bd5))

## 1.0.0

First public release.

### Changed

- Everything runs in one container on one port. nginx and Redis are no longer needed. Existing databases are used as they are, see [the deployment guide](docs/operate/moving.md#from-the-setup-with-several-containers).
- New look for the dashboard and docs, in dark and light.
- `X-Forwarded-For` is only believed from loopback and private addresses.
- The demo seeder no longer has a built-in admin password.

### Fixed

- Backups that failed were saved as empty files. A backup is now only kept when the dump succeeded.
- Long strings made of `<` could keep the server busy for many seconds. Cleaning event text now takes linear time.
- `PORT` was ignored.
- Loading demo data into a new database failed.
- PHP SDK: an existing error handler that returns nothing no longer causes a crash. The SDK needs PHP 8.1, which it already did in practice.
- .NET SDK: updated `System.Text.Json`, which had a known vulnerability.
