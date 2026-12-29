# Changelog

## [1.1.2](https://github.com/AraneaDev/theoros/compare/v1.1.1...v1.1.2) (2026-12-29)


### Fixes

* **install:** open the port only to this machine by default ([#10](https://github.com/AraneaDev/theoros/issues/10)) ([85c891e](https://github.com/AraneaDev/theoros/commit/85c891e485911c6f04a19bfb732d5681c39ca47f))

## [1.1.1](https://github.com/AraneaDev/theoros/compare/v1.1.0...v1.1.1) (2026-12-28)


### Fixes

* **install:** install in the current folder instead of the home folder ([ad94c24](https://github.com/AraneaDev/theoros/commit/ad94c243460f60105e574a7cea0151bb8346a8a9))

## [1.1.0](https://github.com/AraneaDev/theoros/compare/v1.0.0...v1.1.0) (2026-12-28)


### Features

* one-line installers for the server and the SDKs ([072d5ea](https://github.com/AraneaDev/theoros/commit/072d5ea18d0c2e392cf2b04a2ef059ccef08ed2a))
* PostgreSQL 18, with automatic conversion from 15 ([d6e8ef8](https://github.com/AraneaDev/theoros/commit/d6e8ef84460f922d5205b145e8e33ec3d1bced96))
* rename Usage Tracker to Theoros ([bdf4ece](https://github.com/AraneaDev/theoros/commit/bdf4ecedc3a6b5b6d6f631fc2a063a4fbc2ac6c4))
* **sdk:** send events with Theoros.track() ([b9e8d90](https://github.com/AraneaDev/theoros/commit/b9e8d90a87b84d1379e62c7f72e63be627a91c8b))


### Dependencies

* update all packages to their newest versions ([fd22730](https://github.com/AraneaDev/theoros/commit/fd2273032b1f525bb190abaa1b95e0f5cdae33ae))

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
