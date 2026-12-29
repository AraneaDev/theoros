# Install Theoros

Theoros runs in one Docker container with its own PostgreSQL database. One line installs it, and the same line updates it later.

## What you need

- A Linux or macOS machine, or WSL, with [Docker](https://docs.docker.com/engine/install/) and Docker Compose v2
- About 2 GB of memory
- For a public website: a domain name and a web server that handles HTTPS

## Install

```sh
curl -fsSL https://github.com/AraneaDev/theoros/releases/latest/download/install.sh | sh
```

It makes a folder `theoros` where you run it and puts everything in there. It also makes the secrets, starts the container and prints the address and the password of your account. Open the address and log in. You are asked to set up two-factor authentication the first time.

![The login page of the dashboard](../images/dashboard/login.png)

## Options

Options go after `sh -s --`. For a server with a public address:

```sh
curl -fsSL https://github.com/AraneaDev/theoros/releases/latest/download/install.sh \
  | sh -s -- --url https://stats.example.com --email you@example.com
```

| Option | Default | What it does |
|---|---|---|
| `--url` | `http://localhost:9000` | The address you open the dashboard on. Without it, or with `https://`, the port only listens on the machine itself. With another `http://` address it is open to your network. |
| `--email` | `admin@example.com` | Login of the first account |
| `--port` | `9000` | Port on this machine |
| `--dir` | `theoros`, in the folder you are in | Where to install, such as `/srv/theoros` |
| `--dry-run` | | Says what would happen and changes nothing |

With a public address, [put HTTPS in front of it](../operate/server.md#https) next.

Version 1.1.1 and older opened the port to the network without `--url` too. An update keeps that setting: [limit it yourself](../operate/server.md#who-can-reach-the-port).

## Read the script first

```sh
curl -fsSLO https://github.com/AraneaDev/theoros/releases/latest/download/install.sh
less install.sh
sh install.sh
```

## What is in the folder

| Path | Contents |
|---|---|
| `.env` | Settings and secrets, readable by you only. Keep a copy somewhere safe. |
| `compose.yaml` | The container |
| `data/` | The database and events that still have to be written |
| `backups/` | A compressed dump for every day |

> [!WARNING]
> `TOTP_ENCRYPTION_KEY` in `.env` encrypts the two-factor secrets in the database. Without it, everyone has to set up two-factor authentication again.

## Update

Run the same line again in the same place, or inside the folder of Theoros. From anywhere else, add `--dir` with that folder. Your settings, data and an edited `compose.yaml` stay as they are.

## Next

[Track your first website](projects.md).
