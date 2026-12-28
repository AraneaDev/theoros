# Commands

Run these in the folder with `compose.yaml`, which is the folder where you installed Theoros.

| Command | What it does |
|---|---|
| `docker compose up -d` | Start, or apply a change in `.env` |
| `docker compose stop` | Stop. Waiting events are written first. |
| `docker compose logs -f` | Follow the log |
| `docker compose exec app ut create-admin you@example.com "password"` | Add an administrator |
| `docker compose exec app ut reset-password you@example.com "password"` | Set a new password |
| `docker compose exec app ut reset-2fa you@example.com` | Let somebody set up two-factor authentication again |
| `docker compose exec app ut backup` | Make a backup now |
| `docker compose exec app ut seed-demo` | Add a project with made-up data to look around |
| `docker compose exec app ut demo-events` | Send made-up events to that project until you stop it |
| `docker compose exec app ut psql` | Open the database |

A password on the command line can end up in the history of your shell. Change it after the first login.

## Remove Theoros

```sh
docker compose down
```

This leaves your data. Delete the folder to remove that too, including the backups in it. The files in `data/` belong to other users, so that takes `sudo`.

## In a clone of the repository

Development has its own commands, in [CONTRIBUTING.md](../../CONTRIBUTING.md).
