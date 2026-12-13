'use client';

import { useEffect } from 'react';

import { useAuth } from '@/hooks/use-auth';
import {
  BRAND_BOOT_STYLE_ID,
  BRAND_COLOR_STORAGE_KEY,
  brandThemeCss,
  normalizeBrandColor,
} from '@/lib/brand-color';

/**
 * Applies the workspace's theme colour (accounts.brand_color) to the
 * user panel: one <style> with the accent tokens, scoped to
 * data-surface="app" so the admin panel and the website never get it.
 *
 * The boot script in src/app/layout.tsx already painted the colour this
 * browser saw last. Once the account has loaded this takes over: it
 * drops the boot <style> (the colour may have changed, or been reset)
 * and remembers the current colour for the next page load.
 */
export function BrandTheme() {
  const { account, profileLoading } = useAuth();
  const loaded = !profileLoading && !!account;
  const saved = loaded ? normalizeBrandColor(account.brand_color) : null;

  useEffect(() => {
    if (!loaded) return;
    try {
      if (saved) localStorage.setItem(BRAND_COLOR_STORAGE_KEY, saved);
      else localStorage.removeItem(BRAND_COLOR_STORAGE_KEY);
    } catch {
      // Private mode or storage full: only the first-paint shortcut is lost.
    }
    document.getElementById(BRAND_BOOT_STYLE_ID)?.remove();
  }, [loaded, saved]);

  if (!saved) return null;
  // The CSS is built from a validated #rrggbb only.
  return <style data-brand-theme="" dangerouslySetInnerHTML={{ __html: brandThemeCss(saved) }} />;
}
