---
title: Getting started
description: System requirements, installation process, and initial configuration for Usage Tracker.
---

# Getting started

Usage Tracker is a self-hosted web analytics platform that gives you full control over your data. This guide covers system requirements, installation, and initial configuration so you can get up and running in minutes.

## System requirements

- **Docker** - Used to run the application containers.
- **Docker Compose** - Used to orchestrate the services (PostgreSQL, API server, etc.).
- **Node.js 22+** - Only needed if you want to do local development outside of Docker.

## Installation

Clone the repository and set up your environment configuration:

```bash
git clone https://github.com/AraneaDev/usage-tracker.git
cd usage-tracker
cp .env.example .env
```

Open the `.env` file in your preferred editor and adjust the values for your environment. At a minimum, set a strong `JWT_SECRET` and `TOTP_ENCRYPTION_KEY`. Then start all services:

```bash
npm run dev
```

This uses Docker Compose to bring up the PostgreSQL database, the API server, and all supporting services. Once everything is up, the application is available at `http://localhost:9000`.

## Environment variables

Here are the key environment variables you can configure in your `.env` file:

| Variable | Description | Default / Notes |
|---|---|---|
| `POSTGRES_USER` | Username for the PostgreSQL database container. | `user` |
| `POSTGRES_PASSWORD` | Password for the PostgreSQL database container. | -- (required) |
| `POSTGRES_DB` | Name of the PostgreSQL database. | `tracker` |
| `DATABASE_URL` | PostgreSQL connection string. Docker Compose constructs this from the variables above via variable interpolation. | Auto-generated |
| `JWT_SECRET` | Secret key for signing JSON Web Tokens. Must be at least 32 characters. | Minimum 32 characters |
| `TOTP_ENCRYPTION_KEY` | Encryption key for TOTP (2FA) secrets stored in the database. Must be a 64-character hex string. | 64-char hex string |
| `CORS_ORIGINS` | Comma-separated list of allowed origins for CORS. | Comma-separated URLs |
| `ADMIN_EMAIL` | Email address for the initial administrator account. | Set during first setup |
| `ADMIN_PASSWORD` | Password for the initial administrator account. | Set during first setup |
| `NODE_ENV` | Application environment. Use `production` for deployments, `development` for local work. | `development` |
| `DATA_RETENTION_DAYS` | How many days to keep event data before it becomes eligible for cleanup. | `90` |

## Creating the first admin account

Once the services are running, create your first administrator account with the CLI:

```bash
./scripts/manage.sh admin:create -- email password
```

Replace `email` and `password` with your actual credentials. This account gets full administrative privileges, including user management and system settings.

## Accessing the application

With all services running, open your browser and go to:

```
http://localhost:9000
```

You'll see the login screen. Sign in with the credentials you created in the previous step.

<ScreenshotPair dark="/screenshots/login.png" light="/screenshots/login-light.png" caption="The Usage Tracker login screen." />
