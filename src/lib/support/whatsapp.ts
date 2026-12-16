import { brand } from '@/config/brand';

/**
 * "Contact support" (Settings → Help & support): the user's details and
 * issue, written up as one WhatsApp message to the support team's
 * number (brand.contact.whatsapp) through a wa.me link. The message is
 * in English whatever the UI language: it is for the support team.
 */

export const SUPPORT_CATEGORIES = [
  'problem',
  'whatsapp',
  'billing',
  'feature',
  'other',
] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];

const CATEGORY_EN: Record<SupportCategory, string> = {
  problem: 'Something is not working',
  whatsapp: 'WhatsApp connection',
  billing: 'Billing & plans',
  feature: 'Feature request',
  other: 'Other',
};

/** Longest description we put in the link (keeps the URL a sane size). */
export const SUPPORT_MESSAGE_MAX = 1500;

export interface SupportRequest {
  name: string;
  email: string;
  phone?: string;
  workspace?: string | null;
  workspaceId?: string | null;
  category: SupportCategory;
  subject: string;
  message: string;
  /** Where the user was, e.g. https://axchat.axxeler.in/settings. */
  page?: string | null;
  /** The saved ticket's number (#1001…), when saving it worked. */
  ticketNumber?: number | null;
}

const clean = (v: string | null | undefined, max = 200) =>
  (v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** The text sent to the support team. */
export function buildSupportMessage(r: SupportRequest): string {
  const lines = [
    r.ticketNumber
      ? `*Support request #${r.ticketNumber} · ${brand.name}*`
      : `*Support request · ${brand.name}*`,
    '',
    `*Topic:* ${CATEGORY_EN[r.category] ?? CATEGORY_EN.other}`,
    `*Subject:* ${clean(r.subject, 150) || '—'}`,
    '',
    '*Issue:*',
    (r.message ?? '').trim().slice(0, SUPPORT_MESSAGE_MAX) || '—',
    '',
    '*From*',
    `Name: ${clean(r.name, 120) || '—'}`,
    `Email: ${clean(r.email, 200) || '—'}`,
  ];
  if (clean(r.phone)) lines.push(`Phone: ${clean(r.phone, 40)}`);
  if (clean(r.workspace)) lines.push(`Workspace: ${clean(r.workspace, 120)}`);
  if (clean(r.workspaceId)) lines.push(`Workspace ID: ${clean(r.workspaceId, 64)}`);
  if (clean(r.page)) lines.push(`Page: ${clean(r.page, 300)}`);
  return lines.join('\n');
}

/** wa.me link that opens a chat with support, the message filled in. */
export function supportWhatsAppUrl(text: string, number: string = brand.contact.whatsapp): string {
  return `https://wa.me/${number.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}
