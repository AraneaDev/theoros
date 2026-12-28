# Log in

## Two-factor authentication

After your first login you set up a second step:

1. Open an authenticator app, such as Google Authenticator, Authy or 1Password.
2. Scan the code on the screen, or type the key.
3. Enter the six digits that the app shows.
4. Store the 8 recovery codes. They are shown once, and each works once.

![Setting up two-factor authentication with a code to scan](../images/dashboard/2fa-setup.png)

## Something is wrong

| Problem | What to do |
|---|---|
| Phone lost | Use a recovery code in place of the six digits |
| Recovery codes lost too | An administrator resets it under [Users](users.md), or on the server: `docker compose exec app ut reset-2fa you@example.com` |
| Password forgotten | An administrator sets a new one, or on the server: `docker compose exec app ut reset-password you@example.com "new password"` |
| Account locked | Wait 15 minutes. It locks after 10 failed attempts. |
| The six digits are refused | Check the clock of your phone and of the server |

## Change your password

Open the menu with your name and choose the password. You need the current one.

![The window for changing a password](../images/dashboard/change-password.png)

## Stay logged in

You stay logged in while you use the dashboard. After 8 hours without activity you log in again, unless an administrator chose another time.
