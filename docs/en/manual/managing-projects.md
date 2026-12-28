---
title: Managing projects
description: Creating, configuring, sharing, and deleting projects in Usage Tracker.
---

# Managing projects

Projects are the core organizational unit in Usage Tracker. Each project represents a website or application you want to track, and comes with its own API key, settings, and data.

## Creating a new project

To create a project, click the "New Project" button on the dashboard. Enter a name for your project and click create. An API key is generated automatically.

## Setup Wizard

After creating a project, the Setup Wizard walks you through the integration in three simple steps:

1. **Copy snippet** - Copy the tracking script tag and add it to your website.
2. **Verify connection** - The wizard waits for the first event to arrive, confirming the integration works.
3. **Done** - Your project is ready. Analytics data will start appearing as it flows in.

## API key management

Each project has a unique API key that the tracking SDK uses to send events. You can manage your API key from the project settings:

- **View key** - Show the current API key so you can copy it into your tracking snippet.
- **Rotate key** - Generate a new API key. The old key stays valid during a grace period, giving you time to update your tracking code without losing data.
- **Revoke key** - Immediately invalidate the current API key. No further events will be accepted until you generate a new key.

<ScreenshotPair dark="/screenshots/api-key-management.png" light="/screenshots/api-key-management-light.png" caption="The API key management panel showing the current key and rotation options." />

## Sharing projects

You can share a project with other users in your organization. When sharing, you assign one of two roles:

- **Viewer** - Can view all analytics data but cannot modify project settings or manage the API key.
- **Editor** - Can view analytics data and modify project settings, but cannot delete the project.

<ScreenshotPair dark="/screenshots/share-modal.png" light="/screenshots/share-modal-light.png" caption="The share modal for inviting users to collaborate on a project." />

## Silence threshold for uptime monitoring

Each project has a configurable silence threshold (default: 360 minutes). If no events come in within this period, the project gets flagged as potentially down. This helps you catch outages or integration issues early.

## Deleting a project

Only the project owner or an administrator can delete a project. Deleting a project permanently removes all associated analytics data, events, and settings. This cannot be undone.
