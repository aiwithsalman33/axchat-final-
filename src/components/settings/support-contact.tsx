'use client';

import { useCallback, useEffect, useState } from 'react';
import { History, LifeBuoy, Loader2, Mail, MessageCircle, Send } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { brand } from '@/config/brand';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/use-auth';
import {
  buildSupportMessage,
  SUPPORT_CATEGORIES,
  SUPPORT_MESSAGE_MAX,
  supportWhatsAppUrl,
  type SupportCategory,
} from '@/lib/support/whatsapp';
import { SettingsPanelHead } from './settings-panel-head';

const MIN_MESSAGE = 10;

interface OwnTicket {
  id: string;
  number: number;
  subject: string;
  status: 'open' | 'in_progress' | 'resolved';
  created_at: string;
}

const STATUS_CLASS: Record<OwnTicket['status'], string> = {
  open: 'bg-status-warning-bg text-status-warning',
  in_progress: 'bg-primary-soft text-link',
  resolved: 'bg-status-good-bg text-status-good-text',
};

/** The caller's latest tickets; null when they couldn't be loaded. */
async function fetchOwnTickets(): Promise<OwnTicket[] | null> {
  try {
    const res = await fetch('/api/support/tickets', { cache: 'no-store' });
    if (!res.ok) return null;
    return ((await res.json()) as { tickets: OwnTicket[] }).tickets;
  } catch {
    return null;
  }
}

/**
 * Settings → Help & support. The user fills in their details and the
 * issue; sending saves a ticket (shown to platform admins in
 * /admin/support, and below as "Your requests") and opens WhatsApp (app
 * or web) with the same write-up and the ticket number, addressed to
 * the support team's number. If saving fails, WhatsApp still opens.
 */
export function SupportContact() {
  const t = useTranslations('Settings.support');
  const format = useFormatter();
  const { user, profile, account } = useAuth();

  // null = not edited yet: show who they are from the profile.
  const [nameInput, setName] = useState<string | null>(null);
  const [emailInput, setEmail] = useState<string | null>(null);
  const name = nameInput ?? profile?.full_name ?? '';
  const email = emailInput ?? profile?.email ?? user?.email ?? '';
  const [phone, setPhone] = useState('');
  const [category, setCategory] = useState<SupportCategory>('problem');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [tickets, setTickets] = useState<OwnTicket[] | null>(null);

  const loadTickets = useCallback(async () => {
    const next = await fetchOwnTickets();
    if (next) setTickets(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchOwnTickets().then((next) => {
      if (!cancelled && next) setTickets(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * "Submit" saves the request for the support team (it shows in
   * /admin/support) and stops there. "Send on WhatsApp" saves it too and
   * also opens WhatsApp with the write-up.
   */
  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending) return;
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const viaWhatsApp = submitter?.value === 'whatsapp';
    if (!name.trim() || !email.trim()) {
      toast.error(t('errors.details'));
      return;
    }
    if (!subject.trim()) {
      toast.error(t('errors.subject'));
      return;
    }
    if (message.trim().length < MIN_MESSAGE) {
      toast.error(t('errors.message', { min: MIN_MESSAGE }));
      return;
    }

    // Open the WhatsApp tab now, while we still have the click: browsers
    // block pop-ups opened after an await. It gets its address once the
    // ticket is saved. No 'noopener' feature: with it window.open always
    // returns null and a blocked pop-up can't be told apart.
    const tab = viaWhatsApp ? window.open('', '_blank') : null;
    if (tab) tab.opener = null;

    setSending(true);
    const page = window.location.origin;
    let ticketNumber: number | null = null;
    try {
      const res = await fetch('/api/support/tickets', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, email, phone, category, subject, message, page }),
      });
      if (res.ok) {
        const data = (await res.json()) as { ticket: OwnTicket };
        ticketNumber = data.ticket.number;
      } else if (res.status === 400) {
        // The server disagrees with the form: say why, send nothing.
        tab?.close();
        const body = (await res.json().catch(() => null)) as { code?: string } | null;
        toast.error(body?.code === 'email' ? t('errors.email') : t('errors.details'));
        setSending(false);
        return;
      }
    } catch {
      // Saving failed (network): WhatsApp still goes out below.
    }

    if (!viaWhatsApp) {
      setSending(false);
      if (ticketNumber) {
        toast.success(t('submitted', { number: ticketNumber }));
        setSubject('');
        setMessage('');
        void loadTickets();
      } else {
        toast.error(t('submitFailed'));
      }
      return;
    }

    const url = supportWhatsAppUrl(
      buildSupportMessage({
        name,
        email,
        phone,
        workspace: account?.name,
        workspaceId: account?.id,
        category,
        subject,
        message,
        page,
        ticketNumber,
      }),
    );

    if (ticketNumber) {
      toast.success(t('saved', { number: ticketNumber }));
      setSubject('');
      setMessage('');
      void loadTickets();
    } else {
      toast.warning(t('saveFailed'));
    }
    setSending(false);

    if (tab && !tab.closed) {
      tab.location.href = url;
    } else {
      // Pop-up blocked: same tab instead (the user comes back with Back).
      window.location.assign(url);
    }
  };

  return (
    <section className="max-w-2xl animate-in fade-in-50 duration-150">
      <SettingsPanelHead title={t('title')} description={t('description')} />

      <form onSubmit={onSubmit} className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <LifeBuoy className="size-4 text-link" />
              {t('formTitle')}
            </CardTitle>
            <CardDescription>{t('formDesc')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="support-name">{t('name')}</Label>
                <Input id="support-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="support-email">{t('email')}</Label>
                <Input id="support-email" type="email" value={email} maxLength={200} onChange={(e) => setEmail(e.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="support-phone">{t('phone')}</Label>
                <Input
                  id="support-phone"
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  maxLength={40}
                  placeholder={t('phonePlaceholder')}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="support-category">{t('category')}</Label>
                <select
                  id="support-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SupportCategory)}
                  className="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm text-foreground outline-none"
                >
                  {SUPPORT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {t(`categories.${c}`)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="support-subject">{t('subject')}</Label>
              <Input
                id="support-subject"
                value={subject}
                maxLength={150}
                placeholder={t('subjectPlaceholder')}
                onChange={(e) => setSubject(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="support-message">{t('message')}</Label>
              <Textarea
                id="support-message"
                value={message}
                rows={6}
                maxLength={SUPPORT_MESSAGE_MAX}
                placeholder={t('messagePlaceholder')}
                onChange={(e) => setMessage(e.target.value)}
                required
              />
              <p className="text-right text-xs text-muted-foreground tabular-nums">
                {message.length}/{SUPPORT_MESSAGE_MAX}
              </p>
            </div>

            {account?.name ? (
              <p className="text-xs text-muted-foreground">{t('includes', { workspace: account.name })}</p>
            ) : null}
          </CardContent>
        </Card>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <MessageCircle className="size-3.5" aria-hidden />
            {t('sendsTo', { number: brand.contact.whatsappDisplay })}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" name="via" value="submit" disabled={sending}>
              {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              {sending ? t('sending') : t('submit')}
            </Button>
            <Button
              type="submit"
              name="via"
              value="whatsapp"
              variant="outline"
              disabled={sending}
              className="border-[#25D366] text-[#128C4B] hover:bg-[#25D366]/10 dark:text-[#25D366]"
            >
              <MessageCircle className="size-4" />
              {t('send')}
            </Button>
          </div>
        </div>
      </form>

      {tickets && tickets.length > 0 ? (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <History className="size-4 text-link" />
              {t('history.title')}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y divide-border">
              {tickets.map((tk) => (
                <li key={tk.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                  <span className="shrink-0 font-mono text-xs text-muted-foreground">#{tk.number}</span>
                  <span className="min-w-0 flex-1 truncate text-foreground">{tk.subject}</span>
                  <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
                    {format.dateTime(new Date(tk.created_at), { dateStyle: 'medium', timeStyle: 'short' })}
                  </span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CLASS[tk.status]}`}>
                    {t(`history.status.${tk.status}`)}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <p className="mt-6 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Mail className="size-3.5" aria-hidden />
        {t('emailAlt')}{' '}
        <a href={`mailto:${brand.contact.email}`} className="font-medium text-link hover:underline">
          {brand.contact.email}
        </a>
      </p>
    </section>
  );
}
