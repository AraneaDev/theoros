# Changelog

## 1.0.0

First public release.

### Changed

- Everything runs in one container on one port. nginx and Redis are no longer needed. Existing databases are used as they are, see [the deployment guide](docs/en/manual/deployment.md#from-the-setup-with-several-containers).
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
