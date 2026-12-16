import { describe, expect, it } from 'vitest';

import { isTicketStatus, parseTicketInput } from './tickets';
import { buildSupportMessage, SUPPORT_MESSAGE_MAX } from './whatsapp';

const valid = {
  name: '  Priya  Sharma ',
  email: 'priya@example.com',
  phone: ' +91 98765 43210 ',
  category: 'whatsapp',
  subject: '  Number   disconnected ',
  message: '  Messages stopped sending this morning.\nPlease help.  ',
  page: 'https://axchat.axxeler.in',
};

describe('parseTicketInput', () => {
  it('accepts a complete ticket and tidies it', () => {
    const r = parseTicketInput(valid);
    expect(r).toEqual({
      ok: true,
      value: {
        name: 'Priya Sharma',
        email: 'priya@example.com',
        phone: '+91 98765 43210',
        category: 'whatsapp',
        subject: 'Number disconnected',
        message: 'Messages stopped sending this morning.\nPlease help.',
        page: 'https://axchat.axxeler.in',
      },
    });
  });

  it('treats an empty phone and page as missing', () => {
    const r = parseTicketInput({ ...valid, phone: '  ', page: '' });
    expect(r.ok && r.value.phone).toBeNull();
    expect(r.ok && r.value.page).toBeNull();
  });

  it.each([
    [{ ...valid, name: ' ' }, 'details'],
    [{ ...valid, email: '' }, 'details'],
    [{ ...valid, email: 'not-an-email' }, 'email'],
    [{ ...valid, category: 'hack' }, 'category'],
    [{ ...valid, subject: '   ' }, 'subject'],
    [{ ...valid, message: 'too short' }, 'message'],
  ])('refuses %o with %s', (body, error) => {
    expect(parseTicketInput(body)).toEqual({ ok: false, error });
  });

  it('refuses a body that is not an object', () => {
    expect(parseTicketInput(null)).toEqual({ ok: false, error: 'details' });
    expect(parseTicketInput('hello')).toEqual({ ok: false, error: 'details' });
  });

  it('caps long fields to what the database allows', () => {
    const r = parseTicketInput({
      ...valid,
      name: 'n'.repeat(500),
      subject: 's'.repeat(500),
      message: 'm'.repeat(SUPPORT_MESSAGE_MAX + 100),
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.name).toHaveLength(120);
      expect(r.value.subject).toHaveLength(150);
      expect(r.value.message).toHaveLength(SUPPORT_MESSAGE_MAX);
    }
  });
});

describe('isTicketStatus', () => {
  it('knows the three statuses', () => {
    expect(isTicketStatus('open')).toBe(true);
    expect(isTicketStatus('in_progress')).toBe(true);
    expect(isTicketStatus('resolved')).toBe(true);
    expect(isTicketStatus('closed')).toBe(false);
    expect(isTicketStatus(1)).toBe(false);
  });
});

describe('WhatsApp message with a ticket number', () => {
  it('puts the ticket number in the heading', () => {
    const text = buildSupportMessage({
      name: 'A',
      email: 'a@b.co',
      category: 'other',
      subject: 'x',
      message: 'something broke here',
      ticketNumber: 1042,
    });
    expect(text.split('\n')[0]).toContain('Support request #1042');
  });
});
