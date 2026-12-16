/**
 * Turnstile on sign-in, using the plugin exactly as nativeAuthOptions
 * configures it. The bot check runs in Better Auth's onRequest hook,
 * before any credential or database is looked at.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { isCaptchaError } from '@/components/auth/auth-captcha';
import { nativeAuthOptions } from './auth';

const ORIGIN = 'https://axchat.axxeler.in';

const options = nativeAuthOptions({
  pool: {} as Pool,
  mailer: { send: async () => {} },
  secret: 'x'.repeat(40),
  baseURL: ORIGIN,
  trustedOrigins: [ORIGIN],
  production: true,
  captcha: { secretKey: 'secret', allowedHostnames: ['axchat.axxeler.in'] },
});

type OnRequest = (
  req: Request,
  ctx: unknown
) => Promise<{ response: Response } | undefined>;
const plugin = options.plugins[0] as unknown as { id: string; onRequest: OnRequest };
const ctx = {
  options,
  logger: { warn: () => {}, error: () => {}, info: () => {}, debug: () => {} },
};

/** The plugin's verdict: a Response when it blocks, undefined when it lets through. */
async function call(path: string, headers: Record<string, string> = {}) {
  const out = await plugin.onRequest(
    new Request(`${ORIGIN}/api/auth${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-real-ip': '203.0.113.9', ...headers },
      body: JSON.stringify({ email: 'a@example.com', password: 'secret-password' }),
    }),
    ctx
  );
  return out?.response;
}
const signIn = (headers?: Record<string, string>) => call('/sign-in/email', headers);

function siteverify(reply: Record<string, unknown>) {
  const real = globalThis.fetch;
  const spy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith('https://challenges.cloudflare.com/')) {
      return Response.json(reply);
    }
    return real(input, init);
  });
  vi.stubGlobal('fetch', spy);
  return spy;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sign-in needs a Turnstile token', () => {
  it('the plugin is the captcha plugin', () => {
    expect(plugin.id).toBe('captcha');
  });

  it('no token → 400 MISSING_RESPONSE', async () => {
    const res = (await signIn())!;
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('MISSING_RESPONSE');
    expect(isCaptchaError({ code: body.code, status: res.status })).toBe(true);
  });

  it('a token Cloudflare rejects → 403 VERIFICATION_FAILED', async () => {
    const spy = siteverify({ success: false, 'error-codes': ['invalid-input-response'] });
    const res = (await signIn({ 'x-captcha-response': 'bad-token' }))!;
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe('VERIFICATION_FAILED');
    expect(isCaptchaError({ code: body.code, status: res.status })).toBe(true);
    // The secret goes to Cloudflare, with the token.
    const sent = JSON.parse(String(spy.mock.calls[0][1]?.body));
    expect(sent).toMatchObject({ secret: 'secret', response: 'bad-token' });
  });

  it('a token solved on another hostname → 403', async () => {
    siteverify({ success: true, hostname: 'evil.example' });
    const res = (await signIn({ 'x-captcha-response': 'token' }))!;
    expect(res.status).toBe(403);
  });

  it('Cloudflare unreachable → fails closed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network down');
      })
    );
    const res = (await signIn({ 'x-captcha-response': 'token' }))!;
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(isCaptchaError({ code: body.code, status: res.status })).toBe(true);
  });

  it('a valid token on the app hostname passes (the request goes on to Better Auth)', async () => {
    const spy = siteverify({ success: true, hostname: 'axchat.axxeler.in' });
    expect(await signIn({ 'x-captcha-response': 'token' })).toBeUndefined();
    const sent = JSON.parse(String(spy.mock.calls[0][1]?.body));
    expect(sent.remoteip).toBe('203.0.113.9');
  });

  it('sign-up and password reset are checked too; signed-in endpoints are not', async () => {
    expect((await call('/sign-up/email'))?.status).toBe(400);
    expect((await call('/request-password-reset'))?.status).toBe(400);
    expect(await call('/sign-out')).toBeUndefined();
    expect(await call('/reset-password')).toBeUndefined();
    expect(await call('/get-session')).toBeUndefined();
  });
});

describe('isCaptchaError', () => {
  it('only captcha codes count; wrong password or a disabled account do not', () => {
    expect(isCaptchaError({ code: 'INVALID_EMAIL_OR_PASSWORD', status: 401 })).toBe(false);
    expect(isCaptchaError({ code: 'ACCOUNT_DISABLED', status: 403 })).toBe(false);
    expect(isCaptchaError({ code: 'EMAIL_NOT_VERIFIED', status: 403 })).toBe(false);
    expect(isCaptchaError({ code: 'UNKNOWN_ERROR', status: 400 })).toBe(false);
    expect(isCaptchaError(null)).toBe(false);
  });
});
