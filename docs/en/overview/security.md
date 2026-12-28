---
title: Security & Administration
description: Authentication, two-factor security, admin panel, user management, and team collaboration
---

# Security & Administration

## Authentication & Access Control

<ScreenshotPair dark="/screenshots/login.png" light="/screenshots/login-light.png" caption="Login page with email/password authentication and demo account support" />

### Authentication System

- **JWT tokens** - 8-hour validity, stored in `localStorage` for persistence across tabs and browser sessions
- **Silent token refresh** - Tokens are automatically refreshed in the background before expiration, so active users are never logged out
- **Session expiry handling** - When a token expires and can't be refreshed, the user is gracefully redirected to the login page with a status message
- **Bcrypt password hashing** - 12 rounds salt
- **Password requirements** - Minimum 12 characters, maximum 128 characters, uppercase, lowercase, digit

### Security Measures

| Measure | Details |
| --- | --- |
| **CSRF protection** | Origin/Referer validation on state-changing requests |
| **Rate limiting - Login** | 10 attempts per minute |
| **Rate limiting - Global** | 100 requests per minute |
| **Rate limiting - Ingest** | 1,000 events per minute per API key |
| **Rate limiting - WebSocket** | 10 messages per second per connection |
| **MIME sniffing prevention** | `X-Content-Type-Options: nosniff` |
| **Clickjacking protection** | `X-Frame-Options: SAMEORIGIN` |
| **Content Security Policy** | Strict CSP headers |
| **HSTS** | Strict Transport Security in production |
| **Cache control** | `no-store, no-cache, must-revalidate` |
| **Referrer policy** | `strict-origin-when-cross-origin` |
| **Max password length** | 128 characters (prevents bcrypt DoS) |
| **Input validation** | Type, length and format checks on all API endpoints |
| **TOTP code validation** | Strict format validation on 2FA codes (6 digits / alphanumeric) |

### API Key Security

- **Generation** - 32-character random hex strings (16 bytes entropy)
- **Key rotation** - API keys can be rotated with an optional expiration date
- **Per-project isolation** - Each project has its own API key
- **Grace period** - Optional `gracePeriodHours` parameter on rotation. Options are: Immediate (0), 1 hour, 24 hours, 7 days (168 hours). The dashboard warns when the grace period is about to expire
- **Automatic rejection** - Expired keys are rejected at ingest with a descriptive error message

<ScreenshotPair dark="/screenshots/api-key-management.png" light="/screenshots/api-key-management-light.png" caption="API key management with key age, rotation history and expiration date settings" />

### Two-Factor Authentication (2FA)

Usage Tracker supports two-factor authentication (2FA) based on TOTP (Time-based One-Time Password). By default, 2FA is mandatory for all accounts (configurable by administrators via system settings), with the exception of the demo account.

- **TOTP-based** - Compatible with any authenticator app (Google Authenticator, Authy, 1Password, etc.)
- **Mandatory by default** - After first login, 2FA setup is enforced (configurable via admin settings, except demo account)
- **QR code & manual entry** - Scan the QR code or enter the secret key manually
- **Backup codes** - Single-use emergency codes are shown after setup for account recovery
- **Admin reset** - Administrators can reset 2FA for users who have lost their device

<ScreenshotPair dark="/screenshots/2fa-setup.png" light="/screenshots/2fa-setup-light.png" caption="2FA setup with QR code and secret key for manual entry in an authenticator app" />

### Change Password

Users can change their own password through the user menu in the dashboard. You need to enter your current password for verification, then set the new one.

- **Verification** - Current password is required to confirm the change
- **Password requirements** - New password must meet the same requirements (min. 12 characters, uppercase, lowercase, digit)

<ScreenshotPair dark="/screenshots/change-password.png" light="/screenshots/change-password-light.png" caption="Change password via the user menu in the dashboard" />

## Admin Panel

The admin panel is available to administrators and gives full control over users, system settings, and data retention. It's built as a tabbed interface with four tabs: Users, Invites, Settings, and Data Retention.

<ScreenshotPair dark="/screenshots/admin-users.png" light="/screenshots/admin-users-light.png" caption="Admin panel - Users tab with search bar, role filter, pagination and user actions" />

- **User management** - Create, edit, disable, delete users. Reset passwords and 2FA.
- **Invite tokens** - Generate invitation links with optional email, role, and expiration.
- **System settings** - Configure security, data retention, and rate limits grouped by category.
- **Data retention** - View storage statistics, run manual cleanup with dry-run option.
- **Server-side caching** - In-memory LRU cache. Admin API for cache stats and clearing.

For full details on all admin panel features, see [Administration](/en/manual/administration).

### Multi-project Support

Usage Tracker supports multiple projects (websites) within a single installation. Each project has its own API key, separate data storage, and independent statistics. Administrators can see all projects, while regular users only see their own.

### Project Health & Uptime Awareness

Each project shows a live status indicator based on recent event activity:

- **Green (active)** - Events received within the threshold
- **Yellow (silent)** - No events within the threshold, but was active today
- **Grey (inactive)** - No events in 24+ hours

The silence threshold is configurable per project (default 6 hours, range 5 min to 24 hours). Status transitions are pushed via WebSocket to connected dashboards.

### Onboarding Setup Wizard

After creating a new project, an interactive setup wizard walks you through the integration in three steps:

1. **Copy snippet** - Integration code with framework-specific hints (HTML, Vue, React)
2. **Send test event** - Verify the complete pipeline with a synthetic event
3. **Receive first event** - Real-time confirmation via WebSocket when the first real event arrives

Empty dashboard tabs show helpful messages with links to the setup instructions instead of empty charts.

## Team Collaboration

Projects can be shared with other users through a role-based access system. This lets multiple team members access the same project statistics.

<ScreenshotPair dark="/screenshots/share-modal.png" light="/screenshots/share-modal-light.png" caption="Project sharing modal with member overview, role assignment and invite capability" />

### Project Roles

| Role | Statistics | Export | Delete Data | Delete Project |
| --- | --- | --- | --- | --- |
| **Viewer** | Yes | No | No | No |
| **Editor** | Yes | Yes | Yes | No |
| **Owner** | Yes | Yes | Yes | Yes |

### Project List

- **Grouped view** - Projects are shown in two groups: "My Projects" and "Shared with me"
- **Role display** - For shared projects, the assigned role is shown

### Manage Members

- **Add members** - Add users by email address with a chosen role (viewer, editor)
- **Change role** - Adjust the role of an existing member
- **Remove member** - Remove a member's access to the project
- **Owner** - The owner is always shown at the top and cannot be removed
- **Access control** - Only the owner and administrators can manage members
