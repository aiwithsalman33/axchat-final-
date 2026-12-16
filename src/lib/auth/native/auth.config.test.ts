/**
 * Tripwires on the native-auth configuration. These fail the build if
 * someone ever weakens CSRF protection, widens the trusted origins, or
 * scopes session cookies beyond the app host.
 */
import { describe, expect, it } from 'vitest';
import type { Pool } from 'pg';
import { brand } from '@/config/brand';
import {
  AUTH_CAPTCHA_ENDPOINTS,
  authCaptchaConfig,
  authTrustedOrigins,
  nativeAuthOptions,
  type AuthCaptchaConfig,
} from './auth';

const env = (e: Record<string, string>) => e as unknown as NodeJS.ProcessEnv;

function opts(
  trustedOrigins = ['https://axchat.axxeler.in'],
  captcha: AuthCaptchaConfig | null = null
) {
  return nativeAuthOptions({
    pool: {} as Pool,
    mailer: { send: async () => {} },
    secret: 'x'.repeat(40),
    baseURL: 'https://axchat.axxeler.in',
    trustedOrigins,
    production: true,
    captcha,
  });
}

describe('CSRF protection can never be disabled', () => {
  const advanced = opts().advanced as Record<string, unknown>;

  it('origin check is explicitly ON (Better Auth turns it off in test envs when unset)', () => {
    expect(advanced.disableOriginCheck).toBe(false);
  });

  it('the separate CSRF check is not disabled', () => {
    expect(advanced.disableCSRFCheck).not.toBe(true);
  });

  it('no option anywhere disables origin/CSRF checks', () => {
    const json = JSON.stringify(opts());
    expect(json).not.toMatch(/"disableCSRFCheck":true/);
    expect(json).not.toMatch(/"disableOriginCheck":true/);
  });
});

describe('trusted origins: only the real app domain', () => {
  it('production env → exactly https://axchat.axxeler.in', () => {
    expect(
      authTrustedOrigins(
        env({
          NODE_ENV: 'production',
          NEXT_PUBLIC_APP_URL: 'https://axchat.axxeler.in',
          NEXT_PUBLIC_MARKETING_URL: 'https://automatepanuai.axxeler.in',
        })
      )
    ).toEqual(['https://axchat.axxeler.in']);
  });

  it('defaults to the brand app domain', () => {
    expect(authTrustedOrigins(env({ NODE_ENV: 'production' }))).toEqual([
      brand.urls.app,
    ]);
    expect(brand.urls.app).toBe('https://axchat.axxeler.in');
  });

  it('never includes the marketing domain or a wildcard', () => {
    const origins = authTrustedOrigins(
      env({
        NODE_ENV: 'production',
        NEXT_PUBLIC_MARKETING_URL: 'https://automatepanuai.axxeler.in',
      })
    );
    expect(origins).not.toContain('https://automatepanuai.axxeler.in');
    expect(origins.some((o) => o.includes('*'))).toBe(false);
    expect(origins).toHaveLength(1);
  });

  it('strips paths and keeps only the origin', () => {
    expect(
      authTrustedOrigins(
        env({
          NODE_ENV: 'production',
          NEXT_PUBLIC_APP_URL: 'https://axchat.axxeler.in/login?x=1',
        })
      )
    ).toEqual(['https://axchat.axxeler.in']);
  });

  it('refuses plain http in production', () => {
    expect(() =>
      authTrustedOrigins(
        env({
          NODE_ENV: 'production',
          NEXT_PUBLIC_APP_URL: 'http://axchat.axxeler.in',
        })
      )
    ).toThrow(/https/);
  });

  it('the options pass the list through unchanged', () => {
    expect(opts().trustedOrigins).toEqual(['https://axchat.axxeler.in']);
  });
});

describe('session cookies are host-only (axchat.axxeler.in, not .axxeler.in)', () => {
  const advanced = opts().advanced as Record<string, unknown>;

  it('cross-subdomain cookies are explicitly disabled', () => {
    expect(advanced.crossSubDomainCookies).toEqual({ enabled: false });
  });

  it('no cookie Domain attribute is configured anywhere', () => {
    expect(JSON.stringify(opts())).not.toMatch(/"domain"\s*:/i);
  });

  it('secure cookies in production', () => {
    expect(advanced.useSecureCookies).toBe(true);
  });
});

describe('Cloudflare Turnstile on login, sign-up and password reset', () => {
  const ids = (o: ReturnType<typeof opts>) => o.plugins.map((p) => p.id);
  const keys = { TURNSTILE_SITE_KEY: 'site', TURNSTILE_SECRET_KEY: 'secret' };

  it('is off unless both keys are set', () => {
    expect(authCaptchaConfig(env({}))).toBeNull();
    expect(authCaptchaConfig(env({ TURNSTILE_SECRET_KEY: 'secret' }))).toBeNull();
    expect(authCaptchaConfig(env({ TURNSTILE_SITE_KEY: 'site' }))).toBeNull();
    expect(ids(opts())).toEqual(['next-cookies']);
  });

  it('with keys: the captcha plugin runs, and nextCookies stays last', () => {
    expect(ids(opts(undefined, { secretKey: 'secret' }))).toEqual(['captcha', 'next-cookies']);
  });

  it('covers every unauthenticated entry point (admins sign in through /sign-in/email too)', () => {
    const plugin = opts(undefined, { secretKey: 'secret' }).plugins[0] as unknown as {
      options: { provider: string; endpoints: string[]; secretKey: string };
    };
    expect(plugin.options.provider).toBe('cloudflare-turnstile');
    expect(plugin.options.secretKey).toBe('secret');
    expect([...plugin.options.endpoints].sort()).toEqual(
      ['/request-password-reset', '/sign-in/email', '/sign-up/email']
    );
    expect([...AUTH_CAPTCHA_ENDPOINTS].sort()).toEqual([...plugin.options.endpoints].sort());
  });

  it('production tokens are pinned to the app hostname', () => {
    expect(
      authCaptchaConfig(env({ ...keys, NODE_ENV: 'production', NEXT_PUBLIC_APP_URL: 'https://axchat.axxeler.in' }))
    ).toEqual({ secretKey: 'secret', allowedHostnames: ['axchat.axxeler.in'] });
  });

  it('outside production any hostname is accepted (Turnstile test keys report example.com)', () => {
    expect(authCaptchaConfig(env({ ...keys, NODE_ENV: 'development' }))).toEqual({ secretKey: 'secret' });
  });
});
