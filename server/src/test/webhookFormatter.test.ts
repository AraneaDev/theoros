import { describe, it, expect } from 'vitest';
import { formatPayload, detectWebhookType, WEBHOOK_TYPES } from '../services/webhookFormatter.js';
import type { WebhookPayload } from '../services/webhookDispatcher.js';

const SAMPLE_PAYLOAD: WebhookPayload = {
  event: 'uptime:silent',
  project: { id: 'p1', name: 'My Project' },
  message: 'No events received for 2 hours',
  timestamp: '2026-02-25T12:00:00.000Z',
  details: { silentForMinutes: 120, lastEventAt: '2026-02-25T10:00:00.000Z' },
};

describe('webhookFormatter', () => {
  describe('WEBHOOK_TYPES', () => {
    it('should contain all expected types', () => {
      expect(WEBHOOK_TYPES).toEqual(['slack', 'discord', 'teams', 'google_chat', 'generic']);
    });
  });

  describe('formatPayload — generic', () => {
    it('should return the raw payload as JSON', () => {
      const result = formatPayload('generic', SAMPLE_PAYLOAD);
      expect(result.contentType).toBe('application/json');
      expect(JSON.parse(result.body)).toEqual(SAMPLE_PAYLOAD);
    });
  });

  describe('formatPayload — slack', () => {
    it('should produce valid Slack Block Kit JSON', () => {
      const result = formatPayload('slack', SAMPLE_PAYLOAD);
      const body = JSON.parse(result.body);

      // Must have text fallback (Slack requirement)
      expect(body.text).toContain(SAMPLE_PAYLOAD.message);

      // Must have blocks array
      expect(body.blocks).toBeDefined();
      expect(Array.isArray(body.blocks)).toBe(true);

      // Header block with emoji
      const header = body.blocks.find((b: any) => b.type === 'header');
      expect(header).toBeDefined();
      expect(header.text.text).toContain('Uptime Alert');

      // Section with message
      const section = body.blocks.find((b: any) => b.type === 'section' && b.text);
      expect(section).toBeDefined();
      expect(section.text.text).toBe(SAMPLE_PAYLOAD.message);

      // Fields section with project and event
      const fieldsSection = body.blocks.find((b: any) => b.type === 'section' && b.fields);
      expect(fieldsSection).toBeDefined();
      const fieldTexts = fieldsSection.fields.map((f: any) => f.text);
      expect(fieldTexts.some((t: string) => t.includes('My Project'))).toBe(true);
      expect(fieldTexts.some((t: string) => t.includes('uptime:silent'))).toBe(true);

      // Context block with timestamp
      const context = body.blocks.find((b: any) => b.type === 'context');
      expect(context).toBeDefined();
    });

    it('should include detail fields in Slack payload', () => {
      const result = formatPayload('slack', SAMPLE_PAYLOAD);
      const body = JSON.parse(result.body);
      const fieldsSection = body.blocks.find((b: any) => b.type === 'section' && b.fields);
      const fieldTexts = fieldsSection.fields.map((f: any) => f.text);
      expect(fieldTexts.some((t: string) => t.includes('silentForMinutes'))).toBe(true);
    });
  });

  describe('formatPayload — discord', () => {
    it('should produce valid Discord embed JSON', () => {
      const result = formatPayload('discord', SAMPLE_PAYLOAD);
      const body = JSON.parse(result.body);

      expect(body.username).toBe('Usage Tracker');
      expect(body.embeds).toBeDefined();
      expect(body.embeds).toHaveLength(1);

      const embed = body.embeds[0];
      expect(embed.title).toBe('Uptime Alert');
      expect(embed.description).toBe(SAMPLE_PAYLOAD.message);
      expect(typeof embed.color).toBe('number');
      expect(embed.timestamp).toBe(SAMPLE_PAYLOAD.timestamp);
      expect(embed.footer.text).toBe('Usage Tracker');

      // Fields
      expect(embed.fields.some((f: any) => f.name === 'Project' && f.value === 'My Project')).toBe(true);
      expect(embed.fields.some((f: any) => f.name === 'Event' && f.value === 'uptime:silent')).toBe(true);
    });

    it('should use red color for alert events', () => {
      const result = formatPayload('discord', SAMPLE_PAYLOAD);
      const body = JSON.parse(result.body);
      // 0xE74C3C = 15158332
      expect(body.embeds[0].color).toBe(15158332);
    });

    it('should use green color for goal:completed', () => {
      const payload = { ...SAMPLE_PAYLOAD, event: 'goal:completed' };
      const result = formatPayload('discord', payload);
      const body = JSON.parse(result.body);
      // 0x2ECC71 = 3066993
      expect(body.embeds[0].color).toBe(3066993);
    });
  });

  describe('formatPayload — teams', () => {
    it('should produce valid Adaptive Card v1.4 JSON', () => {
      const result = formatPayload('teams', SAMPLE_PAYLOAD);
      const body = JSON.parse(result.body);

      expect(body.type).toBe('message');
      expect(body.attachments).toHaveLength(1);

      const card = body.attachments[0];
      expect(card.contentType).toBe('application/vnd.microsoft.card.adaptive');
      expect(card.content.type).toBe('AdaptiveCard');
      expect(card.content.version).toBe('1.4');

      // Title TextBlock
      const titleBlock = card.content.body.find((b: any) => b.weight === 'Bolder');
      expect(titleBlock).toBeDefined();
      expect(titleBlock.text).toContain('Uptime Alert');

      // Message TextBlock
      const messageBlock = card.content.body.find((b: any) => b.text === SAMPLE_PAYLOAD.message);
      expect(messageBlock).toBeDefined();

      // FactSet
      const factSet = card.content.body.find((b: any) => b.type === 'FactSet');
      expect(factSet).toBeDefined();
      expect(factSet.facts.some((f: any) => f.title === 'Project' && f.value === 'My Project')).toBe(true);
    });
  });

  describe('formatPayload — google_chat', () => {
    it('should produce valid Google Chat Cards V2 JSON', () => {
      const result = formatPayload('google_chat', SAMPLE_PAYLOAD);
      const body = JSON.parse(result.body);

      // Must have text fallback
      expect(body.text).toContain(SAMPLE_PAYLOAD.message);

      // Must have cardsV2
      expect(body.cardsV2).toBeDefined();
      expect(body.cardsV2).toHaveLength(1);

      const card = body.cardsV2[0].card;
      expect(card.header.title).toContain('Uptime Alert');
      expect(card.header.subtitle).toBe('My Project');
      expect(card.sections).toHaveLength(1);

      // Widgets should include message and decorated text items
      const widgets = card.sections[0].widgets;
      expect(widgets[0].textParagraph.text).toBe(SAMPLE_PAYLOAD.message);
      expect(widgets.some((w: any) => w.decoratedText?.topLabel === 'Project')).toBe(true);
    });
  });

  describe('formatPayload — unknown type fallback', () => {
    it('should fall back to generic for unknown types', () => {
      const result = formatPayload('nonexistent' as any, SAMPLE_PAYLOAD);
      expect(JSON.parse(result.body)).toEqual(SAMPLE_PAYLOAD);
    });
  });

  describe('detectWebhookType', () => {
    it('should detect Slack from URL', () => {
      expect(detectWebhookType('https://hooks.slack.com/services/T/B/xxx')).toBe('slack');
    });

    it('should detect Discord from discord.com URL', () => {
      expect(detectWebhookType('https://discord.com/api/webhooks/123/abc')).toBe('discord');
    });

    it('should detect Discord from discordapp.com URL', () => {
      expect(detectWebhookType('https://discordapp.com/api/webhooks/123/abc')).toBe('discord');
    });

    it('should detect Teams from webhook.office.com URL', () => {
      expect(detectWebhookType('https://tenant.webhook.office.com/webhookb2/xxx')).toBe('teams');
    });

    it('should detect Teams from logic.azure.com URL', () => {
      expect(detectWebhookType('https://prod-00.westus.logic.azure.com/workflows/xxx')).toBe('teams');
    });

    it('should detect Google Chat from chat.googleapis.com URL', () => {
      expect(detectWebhookType('https://chat.googleapis.com/v1/spaces/xxx/messages?key=yyy')).toBe('google_chat');
    });

    it('should return generic for unknown URLs', () => {
      expect(detectWebhookType('https://example.com/webhook')).toBe('generic');
    });

    it('should return generic for invalid URLs', () => {
      expect(detectWebhookType('not-a-url')).toBe('generic');
    });
  });
});
