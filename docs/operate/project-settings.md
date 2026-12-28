# Project settings

The **Settings** tab of a project. The owner and administrators can change it.

![Settings of a project with its name, key, uptime and alerts](../images/dashboard/settings.png)

## Project key

The key in the script tag. **Rotate** makes a new one. Choose how long the old one keeps working: not at all, 1 hour, 24 hours or 7 days. Update your websites in that time. **Revoke** ends the old key at once.

![The project key with the choice for how long the old one keeps working](../images/dashboard/api-key-management.png)

## Alerts

Add the webhook address of Slack, Discord, Microsoft Teams or Google Chat, and choose what to hear about:

| Alert | When |
|---|---|
| Error spike | Many errors in a few minutes. The limits are in [System settings](users.md#system-settings). |
| Silence | No events for longer than the threshold, 6 hours unless you change it |
| Goal reached | A goal reached its target |
| Anomaly | Traffic, conversions or loading time differ from the last 7 days by more than your percentage |

**Test** sends an example. After 10 failures in a row a webhook is turned off until you enable it again.

Any other `https://` address gets JSON. With a secret, the header `X-Signature-256` contains `sha256=` and the HMAC-SHA256 of the body, so that you can check where it came from. Addresses inside your own network are refused.

> [!NOTE]
> Anomalies are checked every 15 minutes and compared with 7 days of data. A new project, or one with little traffic, gets no alerts.

## Reports

A summary of sessions, visitors, top pages and errors, sent to a webhook every day, week or month. A project can have 5 schedules. Times are in UTC.

## Delete

**Reset data** deletes all events and keeps the project. **Delete project** deletes everything. Only a [backup](server.md#backups) brings it back.
