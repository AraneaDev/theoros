---
title: Login & security
description: Authentication, two-factor authentication, account lockout, password requirements, and session handling.
---

# Login & security

Usage Tracker takes security seriously. Every account is protected by password authentication, with optional (or mandatory) two-factor authentication. Accounts are automatically locked after repeated failed login attempts.

## Signing in

Enter your email address and password on the login screen. If your account has two-factor authentication enabled, you'll be asked for a verification code after entering your credentials.

## Two-factor authentication (2FA)

Usage Tracker supports Time-based One-Time Password (TOTP) authentication, which works with apps like Google Authenticator, Authy, Microsoft Authenticator, and other TOTP-compatible apps.

### Setting up 2FA

After your first login, the 2FA setup screen is presented automatically. Here's what to do:

1. Open your authenticator app on your mobile device.
2. Scan the QR code displayed on screen, or manually enter the secret key.
3. Enter the six-digit confirmation code from your authenticator app.
4. After successful verification, you'll get 8 recovery codes. **Store these in a safe place.** Each recovery code can only be used once, and they're your backup if you lose access to your authenticator app.

<ScreenshotPair dark="/screenshots/2fa-setup.png" light="/screenshots/2fa-setup-light.png" caption="The two-factor authentication setup screen showing the QR code and confirmation input." />

<HighlightBox type="security" title="Recovery codes">
Your 8 recovery codes are shown only once during 2FA setup. Write them down or store them in a password manager. If you lose both your authenticator device and your recovery codes, an administrator will need to reset your 2FA.
</HighlightBox>

## Account lockout

To protect against brute-force attacks, accounts are automatically locked after 10 consecutive failed login attempts. The lockout lasts 15 minutes, after which you can try again. If you think your account was locked by mistake, contact your administrator.

## Password requirements

All passwords must meet these minimum strength requirements:

- At least 12 characters long (administrators can adjust this via the `password_min_length` setting).
- At least one uppercase letter.
- At least one lowercase letter.
- At least one digit.

## Changing your password

You can change your password at any time from the user menu in the top-right corner of the dashboard. Click your account name, select the password change option, enter your current password, and then type your new password twice to confirm.

<ScreenshotPair dark="/screenshots/change-password.png" light="/screenshots/change-password-light.png" caption="The change password dialog accessible from the user menu." />

## Token management and session handling

Authentication uses JSON Web Tokens (JWT) stored in `localStorage`, which keeps tokens available across browser tabs and sessions. Tokens are valid for 8 hours by default. The dashboard includes a silent token refresh mechanism that automatically renews your token in the background before it expires, so you won't get interrupted by unexpected logouts while actively using the app. If a token can't be refreshed (for example, after a long period of inactivity), you'll be redirected to the login page with a clear status message. Administrators can adjust the session timeout duration in the system settings (see Section 18: Administration).
