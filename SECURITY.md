# Security

Please do not open a public issue for a security problem. Use **Report a vulnerability** on the [Security tab](https://github.com/AraneaDev/theoros/security) of the repository, and include the version or commit and the steps to reproduce it.

Only the latest version gets fixes.

## Before you go live

- Use HTTPS and give every secret in `.env` its own random value
- Do not load the demo data in production: its demo account has a public password
- If your web server is on the same machine, let the port listen on `127.0.0.1` only. The installer does this with `--url https://…`
- Store backups on another machine
