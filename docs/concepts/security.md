# Security

What protects the dashboard and the data, and what you have to do yourself.

## Built in

| Part | Protection |
|---|---|
| Passwords | At least 12 characters with upper case, lower case and a digit, stored with bcrypt |
| Two-factor authentication | On for everyone by default, with recovery codes. Its secrets are encrypted in the database. |
| Failed logins | An account locks for 15 minutes after 10 failures |
| Sessions | Valid for 8 hours and renewed while you work. Logging out ends all of them. |
| Requests | Limited per address and per project key, and checked for their origin when they change something |
| Pages | A strict Content Security Policy without inline scripts, and no display in a frame of another website |
| Database | Only reachable inside the container |
| Webhooks | Signed, `https://` only, and refused for addresses inside your network |

## Up to you

- [Put HTTPS in front of it](../operate/server.md#https). Without it, passwords cross the network readable.
- Keep `.env` private and keep a copy. It holds the password of the database and the encryption key.
- Copy the backups to another machine. They contain everything, including accounts.
- [Update](../get-started/install.md#update) when there is a new version. The image also contains PostgreSQL and Node.js, so an update brings their fixes too.

## The project key is public

It is in the source of your website, so anyone can read it. It can only add events, never read them. Someone could send false events with it. Limits per key keep that within bounds, and you can [change the key](../operate/project-settings.md#project-key) when it happens.

## Report a problem

Report a vulnerability privately, as described in [SECURITY.md](../../SECURITY.md).
