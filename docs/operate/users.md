# Users and system

The **Admin** page is for administrators. It covers the whole installation, while [project settings](project-settings.md) cover one project.

## Users

![List of users with their role and actions](../images/dashboard/admin-users.png)

Add a user with a password, or send an **invite**: a link that works until it expires, for one email address if you want. Nobody can register without an invite, unless you allow it in the system settings.

You can disable a user, set a new password, or reset two-factor authentication after somebody lost their phone. Deleting a user also deletes the projects they own.

![Invites with their role and expiry date](../images/dashboard/admin-invites.png)

## System settings

![System settings, in groups](../images/dashboard/admin-settings.png)

| Setting | Default | What it does |
|---|---|---|
| `data_retention_days` | `90` | Days until events are deleted |
| `session_timeout_hours` | `8` | Hours until somebody has to log in again |
| `password_min_length` | `12` | Shortest password allowed |
| `require_2fa` | on | Two-factor authentication for everyone |
| `allow_registration` | off | Lets anyone make an account |
| `global_rate_limit` | `100` | Requests per minute for each address |
| `ingest_rate_limit` | `1000` | Events per minute for each project key |
| `error_spike_threshold` | `10` | Errors that trigger an alert |
| `error_spike_window_minutes` | `5` | Minutes in which they have to happen |
| `max_export_rows` | `100000` | Rows in one export |
| `cache_enabled`, `cache_max_entries` | on, `1000` | Keeps results of statistics in memory |
| `log_retention_days`, `log_retention_max_rows` | `30`, `100000` | How long the log is kept |

## Data retention

Old events are deleted every day. To do it now, preview how many events that is and confirm.

![System tab with the buffer, retention and cache](../images/dashboard/admin-system.png)

## System health

Events wait in a buffer and are written to the database in batches. The gauge shows how full it is. Above 85 percent the database cannot keep up. When the buffer is full, Theoros asks the script and SDKs to try again later.

Redis shows as not in use unless you connect one. Theoros does not need it.

## Logs

The log of the server, with a filter for level and text. It holds what `docker compose logs` shows, without access to the machine.

![Log viewer with a filter for level and text](../images/dashboard/admin-logs.png)
