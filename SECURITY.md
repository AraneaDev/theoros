# Security

Please do not open a public issue for a security problem. Use **Report a vulnerability** on the [Security tab](https://github.com/AraneaDev/usage-tracker/security) of the repository, and include the version or commit and the steps to reproduce it.

Only the latest version gets fixes.

## Before you go live

- Use HTTPS and give every secret in `.env` its own random value
- Do not load the demo data in production: its demo account has a public password
- If your reverse proxy is on the same machine, bind the port to `127.0.0.1`
- Store backups on another machine
