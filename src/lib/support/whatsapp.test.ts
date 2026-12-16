import { describe, expect, it } from 'vitest';

import { buildSupportMessage, SUPPORT_MESSAGE_MAX, supportWhatsAppUrl } from './whatsapp';

describe('buildSupportMessage', () => {
  it('writes up the details and the issue', () => {
    const text = buildSupportMessage({
      name: '  Priya  ',
      email: 'priya@example.com',
      phone: '+91 98765 43210',
      workspace: 'Acme',
      workspaceId: 'acc-1',
      category: 'whatsapp',
      subject: 'Number disconnected',
      message: 'Since this morning messages are not sending.\nPlease help.',
      page: 'https://axchat.axxeler.in/settings',
    });
    expect(text).toContain('*Topic:* WhatsApp connection');
    expect(text).toContain('*Subject:* Number disconnected');
    expect(text).toContain('Since this morning messages are not sending.\nPlease help.');
    expect(text).toContain('Name: Priya');
    expect(text).toContain('Email: priya@example.com');
    expect(text).toContain('Phone: +91 98765 43210');
    expect(text).toContain('Workspace: Acme');
    expect(text).toContain('Workspace ID: acc-1');
    expect(text).toContain('Page: https://axchat.axxeler.in/settings');
  });

  it('leaves out optional lines that are empty and caps the issue', () => {
    const text = buildSupportMessage({
      name: 'A',
      email: 'a@b.co',
      category: 'other',
      subject: 'x',
      message: 'y'.repeat(SUPPORT_MESSAGE_MAX + 50),
    });
    expect(text).not.toContain('Phone:');
    expect(text).not.toContain('Workspace:');
    expect(text).toContain('y'.repeat(SUPPORT_MESSAGE_MAX));
    expect(text).not.toContain('y'.repeat(SUPPORT_MESSAGE_MAX + 1));
  });
});

describe('supportWhatsAppUrl', () => {
  it('targets the support number with the message encoded', () => {
    expect(supportWhatsAppUrl('Hi & bye', '+91 86104 18890')).toBe(
      'https://wa.me/918610418890?text=Hi%20%26%20bye',
    );
  });

  it('defaults to the brand support number', () => {
    expect(supportWhatsAppUrl('x')).toMatch(/^https:\/\/wa\.me\/918610418890\?text=x$/);
  });
});
