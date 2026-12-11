'use client';

import { useState } from 'react';
import { LifeBuoy, Mail, MessageCircle, Send } from 'lucide-react';
import { useTranslations } from 'next-intl';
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

/**
 * Settings → Help & support. The user fills in their details and the
 * issue; "Send on WhatsApp" opens WhatsApp (app or web) with the whole
 * write-up addressed to the support team's number, ready to send.
 */
export function SupportContact() {
  const t = useTranslations('Settings.support');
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

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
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
    const text = buildSupportMessage({
      name,
      email,
      phone,
      workspace: account?.name,
      workspaceId: account?.id,
      category,
      subject,
      message,
      page: typeof window !== 'undefined' ? window.location.origin : null,
    });
    const url = supportWhatsAppUrl(text);
    // No 'noopener' feature: with it window.open always returns null and
    // a blocked pop-up can't be told apart. Detach the opener by hand.
    const opened = window.open(url, '_blank');
    if (!opened) {
      // Pop-up blocked: same tab instead (the user comes back with Back).
      window.location.assign(url);
      return;
    }
    opened.opener = null;
    toast.success(t('opened'));
  };

  return (
    <section className="max-w-2xl animate-in fade-in-50 duration-200">
      <SettingsPanelHead title={t('title')} description={t('description')} />

      <form onSubmit={onSubmit} className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-foreground">
              <LifeBuoy className="size-4 text-primary" />
              {t('formTitle')}
            </CardTitle>
            <CardDescription className="text-muted-foreground">{t('formDesc')}</CardDescription>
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
                  className="h-9 w-full rounded-lg border border-border bg-muted px-2.5 text-sm text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary"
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
          <Button type="submit" className="bg-[#25D366] text-white hover:bg-[#1ebe5b]">
            <Send className="size-4" />
            {t('send')}
          </Button>
        </div>
      </form>

      <p className="mt-6 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Mail className="size-3.5" aria-hidden />
        {t('emailAlt')}{' '}
        <a href={`mailto:${brand.contact.email}`} className="font-medium text-primary hover:underline">
          {brand.contact.email}
        </a>
      </p>
    </section>
  );
}
