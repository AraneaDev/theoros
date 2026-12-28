/**
 * Webhook Payload Formatters
 *
 * Transforms the generic WebhookPayload into platform-specific JSON
 * for Slack, Discord, Microsoft Teams, Google Chat, or generic webhooks.
 */
import type { WebhookPayload } from './webhookDispatcher.js';

export type WebhookType = 'slack' | 'discord' | 'teams' | 'google_chat' | 'generic';

export const WEBHOOK_TYPES: readonly WebhookType[] = ['slack', 'discord', 'teams', 'google_chat', 'generic'] as const;

export interface FormattedPayload {
  body: string;
  contentType: string;
}

// ── Color mapping per event type ──────────────────────────────

interface ColorSet {
  slack: string;   // hex for attachment fallback
  discord: number; // decimal integer
  teams: string;   // Adaptive Card color keyword
}

const EVENT_COLORS: Record<string, ColorSet> = {
  'uptime:silent':  { slack: '#e74c3c', discord: 15158332, teams: 'Attention' },
  'error:spike':    { slack: '#e74c3c', discord: 15158332, teams: 'Attention' },
  'goal:completed': { slack: '#2ecc71', discord: 3066993,  teams: 'Good' },
  'test':           { slack: '#6366f1', discord: 6505713,  teams: 'Accent' },
  'recovery:probe':      { slack: '#9ca3af', discord: 10263708, teams: 'Default' },
  'anomaly:traffic':     { slack: '#f59e0b', discord: 16096011, teams: 'Warning' },
  'anomaly:conversion':  { slack: '#f59e0b', discord: 16096011, teams: 'Warning' },
  'anomaly:performance': { slack: '#f59e0b', discord: 16096011, teams: 'Warning' },
  'report:digest':       { slack: '#6366f1', discord: 6505713,  teams: 'Accent' },
};

function getColors(event: string): ColorSet {
  return EVENT_COLORS[event] ?? { slack: '#6366f1', discord: 6505713, teams: 'Accent' };
}

// ── Emoji per event type ──────────────────────────────────────

const EVENT_EMOJI: Record<string, string> = {
  'uptime:silent':  '🔴',
  'error:spike':    '🔴',
  'goal:completed': '🟢',
  'test':           '🔔',
  'recovery:probe':      '🔄',
  'anomaly:traffic':     '📉',
  'anomaly:conversion':  '📉',
  'anomaly:performance': '🐢',
  'report:digest':       '📊',
};

function getEmoji(event: string): string {
  return EVENT_EMOJI[event] ?? '📊';
}

// ── Title per event type ──────────────────────────────────────

const EVENT_TITLES: Record<string, string> = {
  'uptime:silent':  'Uptime Alert',
  'error:spike':    'Error Spike Alert',
  'goal:completed': 'Goal Completed',
  'test':           'Test Notification',
  'recovery:probe':      'Recovery Probe',
  'anomaly:traffic':     'Traffic Anomaly',
  'anomaly:conversion':  'Conversion Anomaly',
  'anomaly:performance': 'Performance Anomaly',
  'report:digest':       'Scheduled Report',
};

function getTitle(event: string): string {
  return EVENT_TITLES[event] ?? 'Usage Tracker Alert';
}

// ── Slack (Block Kit) ─────────────────────────────────────────

function formatSlack(payload: WebhookPayload): FormattedPayload {
  const emoji = getEmoji(payload.event);
  const title = getTitle(payload.event);

  const fields: Array<{ type: string; text: string }> = [
    { type: 'mrkdwn', text: `*Project:*\n${payload.project.name}` },
    { type: 'mrkdwn', text: `*Event:*\n${payload.event}` },
  ];

  // Add detail fields (max 8 to stay within Slack limits)
  const detailEntries = Object.entries(payload.details).slice(0, 6);
  for (const [key, value] of detailEntries) {
    fields.push({ type: 'mrkdwn', text: `*${key}:*\n${value}` });
  }

  const body = {
    text: `${emoji} ${payload.message}`,
    blocks: [
      {
        type: 'header',
        text: { type: 'plain_text', text: `${emoji} ${title}`, emoji: true },
      },
      {
        type: 'section',
        text: { type: 'mrkdwn', text: payload.message },
      },
      {
        type: 'section',
        fields,
      },
      {
        type: 'context',
        elements: [
          { type: 'mrkdwn', text: `Usage Tracker • ${payload.timestamp}` },
        ],
      },
    ],
  };

  return { body: JSON.stringify(body), contentType: 'application/json' };
}

// ── Discord (Embeds) ──────────────────────────────────────────

function formatDiscord(payload: WebhookPayload): FormattedPayload {
  const colors = getColors(payload.event);
  const title = getTitle(payload.event);

  const fields: Array<{ name: string; value: string; inline: boolean }> = [
    { name: 'Project', value: payload.project.name, inline: true },
    { name: 'Event', value: payload.event, inline: true },
  ];

  const detailEntries = Object.entries(payload.details).slice(0, 8);
  for (const [key, value] of detailEntries) {
    fields.push({ name: key, value: String(value), inline: true });
  }

  const body = {
    username: 'Usage Tracker',
    embeds: [
      {
        title,
        description: payload.message,
        color: colors.discord,
        fields,
        footer: { text: 'Usage Tracker' },
        timestamp: payload.timestamp,
      },
    ],
  };

  return { body: JSON.stringify(body), contentType: 'application/json' };
}

// ── Microsoft Teams (Adaptive Card v1.4) ──────────────────────

function formatTeams(payload: WebhookPayload): FormattedPayload {
  const colors = getColors(payload.event);
  const emoji = getEmoji(payload.event);
  const title = getTitle(payload.event);

  const facts: Array<{ title: string; value: string }> = [
    { title: 'Project', value: payload.project.name },
    { title: 'Event', value: payload.event },
    { title: 'Time', value: payload.timestamp },
  ];

  const detailEntries = Object.entries(payload.details).slice(0, 6);
  for (const [key, value] of detailEntries) {
    facts.push({ title: key, value: String(value) });
  }

  const body = {
    type: 'message',
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        contentUrl: null,
        content: {
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
          type: 'AdaptiveCard',
          version: '1.4',
          body: [
            {
              type: 'TextBlock',
              size: 'Medium',
              weight: 'Bolder',
              text: `${emoji} ${title}`,
              color: colors.teams,
            },
            {
              type: 'TextBlock',
              text: payload.message,
              wrap: true,
            },
            {
              type: 'FactSet',
              facts,
            },
          ],
        },
      },
    ],
  };

  return { body: JSON.stringify(body), contentType: 'application/json' };
}

// ── Google Chat (Cards V2) ────────────────────────────────────

function formatGoogleChat(payload: WebhookPayload): FormattedPayload {
  const emoji = getEmoji(payload.event);
  const title = getTitle(payload.event);

  const widgets: Array<Record<string, unknown>> = [
    {
      decoratedText: {
        topLabel: 'Project',
        text: payload.project.name,
      },
    },
    {
      decoratedText: {
        topLabel: 'Event',
        text: payload.event,
      },
    },
    {
      decoratedText: {
        topLabel: 'Time',
        text: payload.timestamp,
      },
    },
  ];

  const detailEntries = Object.entries(payload.details).slice(0, 6);
  for (const [key, value] of detailEntries) {
    widgets.push({
      decoratedText: {
        topLabel: key,
        text: String(value),
      },
    });
  }

  const body = {
    text: `${emoji} ${payload.message}`,
    cardsV2: [
      {
        cardId: `ut-${payload.event}-${Date.now()}`,
        card: {
          header: {
            title: `${emoji} ${title}`,
            subtitle: payload.project.name,
          },
          sections: [
            {
              widgets: [
                {
                  textParagraph: { text: payload.message },
                },
                ...widgets,
              ],
            },
          ],
        },
      },
    ],
  };

  return { body: JSON.stringify(body), contentType: 'application/json' };
}

// ── Generic (unchanged) ───────────────────────────────────────

function formatGeneric(payload: WebhookPayload): FormattedPayload {
  return { body: JSON.stringify(payload), contentType: 'application/json' };
}

// ── Public API ────────────────────────────────────────────────

const FORMATTERS: Record<WebhookType, (payload: WebhookPayload) => FormattedPayload> = {
  slack: formatSlack,
  discord: formatDiscord,
  teams: formatTeams,
  google_chat: formatGoogleChat,
  generic: formatGeneric,
};

/**
 * Format a webhook payload for the target platform.
 */
export function formatPayload(type: WebhookType, payload: WebhookPayload): FormattedPayload {
  const formatter = FORMATTERS[type] ?? FORMATTERS.generic;
  return formatter(payload);
}

/**
 * Auto-detect webhook platform type from URL.
 */
export function detectWebhookType(url: string): WebhookType {
  try {
    const hostname = new URL(url).hostname;
    if (hostname === 'hooks.slack.com') return 'slack';
    if (hostname === 'discord.com' || hostname === 'discordapp.com') return 'discord';
    if (hostname.endsWith('.logic.azure.com') || hostname.endsWith('.webhook.office.com')) return 'teams';
    if (hostname === 'chat.googleapis.com') return 'google_chat';
  } catch { /* invalid URL */ }
  return 'generic';
}
