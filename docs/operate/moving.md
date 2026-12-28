# Move from Usage Tracker

Theoros was called Usage Tracker before version 1.1. Your data, accounts and project keys stay as they are.

## On your websites

Nothing breaks: the address of the script is the same, and the old name works until version 2.0. The console shows a warning where it is still used.

| Was | Is now |
|---|---|
| `UsageTracker.init(…)` | `Theoros.init(…)` |
| `@araneadev/usage-tracker-sdk` | [`@araneadev/theoros`](../sdk/browser.md#in-a-bundle) |
| `UsageTracker` in Node.js, PHP, Python and .NET | [`Theoros`](../sdk/servers.md) |

A tag with only `src` and `data-key` needs no change.

## The server

The database moves from PostgreSQL 15 to 18 at the first start of the new version. The container does that itself:

1. It writes a dump to `before-18.sql.gz`.
2. It fills a new database from that dump, and compares the number of rows.
3. It keeps the old files in the folder `15`, next to the new ones in `18`.

The dashboard is not reachable until this is done. You need free disk space for a second copy of the database. If something fails, the old files are still there and the container says what went wrong.

When everything works, delete the folder `15` in the data directory to get the space back.

To go back to the old version, stop the container and move the contents of `15` back to where they were. Events recorded since then are lost.

## From the setup with several containers

Before version 1.0 there were separate containers for nginx, the server, the dashboard, PostgreSQL and Redis. In a clone of the repository, with those containers still running:

```sh
bash scripts/migrate-to-single-container.sh --env=prod
```

It builds the image, makes a backup, stops the old containers, starts the new one and compares the number of rows. Settings that start with `REDIS_` have no use any more.
