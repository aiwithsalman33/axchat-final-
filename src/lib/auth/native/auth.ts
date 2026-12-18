/**
 * Native authentication (Better Auth), checkpoint 1b, decision D2.
 *
 * Replaces Supabase Auth: email + password, email verification, password
 * reset, change email (old and new address both confirm), DB-backed
 * revocable sessions ("sign out of all devices"), and a Redis-backed
 * login/sign-up rate limit. Users live in auth.users; the existing
 * signup trigger turns every new user into a personal account + owner
 * profile, exactly as on Supabase.
 *
 * Wiring: GET/POST /api/auth/* (src/app/api/auth/[...all]/route.ts).
 * Inert unless isNativeAuthConfigured().
 */
import { betterAuth, type BetterAuthOptions } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { nextCookies } from 'better-auth/next-js';
import { captcha } from 'better-auth/plugins/captcha';
import type { Pool } from 'pg';
import { appOrigin } from '@/config/brand';
import { mailer as defaultMailer, type Mailer } from '@/lib/email/mailer';
import {
  changeEmailMessage,
  resetPasswordMessage,
  verifyEmailMessage,
} from '@/lib/email/templates';
import { turnstileKeys } from '@/lib/forms/turnstile';
import { authPool } from './db';
import { hashPassword, needsRehash, verifyPassword } from './password';
import { redisSecondaryStorage } from './secondary-storage';
import { claimInvitation, inviteTokenFromCallback } from './staff';

export const SESSION_EXPIRES_IN_S = 60 * 60 * 24 * 30; // 30 days
export const SESSION_UPDATE_AGE_S = 60 * 60 * 24; // token refreshed daily
export const MIN_PASSWORD_LENGTH = 6; // Supabase's default; imported users keep working
export const MAX_PASSWORD_LENGTH = 128;

/** Auth rate limits (per IP, per window in seconds). */
export const AUTH_RATE_LIMITS = {
  '/sign-in/email': { window: 60, max: 5 },
  '/sign-up/email': { window: 60 * 60, max: 10 },
  '/request-password-reset': { window: 60 * 60, max: 5 },
  '/send-verification-email': { window: 60 * 60, max: 5 },
  '/change-email': { window: 60 * 60, max: 5 },
} as const;

/**
 * Endpoints that need a Cloudflare Turnstile token (header
 * x-captcha-response) when the Turnstile keys are set: everything a
 * bot could hammer without a session. Admins sign in through the same
 * /sign-in/email, so they are covered too. Reset-by-token, verify-email
 * and the signed-in endpoints carry their own secret and are left alone.
 */
export const AUTH_CAPTCHA_ENDPOINTS = [
  '/sign-in/email',
  '/sign-up/email',
  '/request-password-reset',
] as const;

export interface AuthCaptchaConfig {
  secretKey: string;
  /** Hostnames a token must have been issued on (production only). */
  allowedHostnames?: string[];
}

/**
 * Turnstile on sign-in / sign-up / password reset, or null when the keys
 * are not both set (then the pages show no widget either: both sides
 * read the same turnstileKeys()). In production a token is only good
 * for the app's own hostname, so a token solved on another site that
 * shares the site key can't be replayed here.
 */
export function authCaptchaConfig(
  env: NodeJS.ProcessEnv = process.env
): AuthCaptchaConfig | null {
  const keys = turnstileKeys(env);
  if (!keys) return null;
  return env.NODE_ENV === 'production'
    ? {
        secretKey: keys.secret,
        allowedHostnames: [new URL(appOrigin(env)).hostname],
      }
    : { secretKey: keys.secret };
}

export function isNativeAuthConfigured(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  return (
    !!env.DATABASE_URL && !!env.AUTH_SECRET && env.AUTH_SECRET.length >= 32
  );
}

type AfterHookContext = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];

/**
 * Upgrade migrated bcrypt hashes to scrypt after a successful password
 * sign-in. Runs after Better Auth verified the password, so the
 * plaintext is known-good. Failures are logged and never block sign-in.
 */
async function rehashPassword(ctx: AfterHookContext) {
  if (ctx.path !== '/sign-in/email') return;
  const session = ctx.context.newSession;
  const password = (ctx.body as { password?: unknown } | undefined)?.password;
  if (!session || typeof password !== 'string') return;
  try {
    const credential = await ctx.context.internalAdapter.findCredentialAccount(
      session.user.id
    );
    if (credential?.password && needsRehash(credential.password)) {
      await ctx.context.internalAdapter.updatePassword(
        session.user.id,
        await hashPassword(password)
      );
    }
  } catch (err) {
    console.error('[auth] password rehash failed (sign-in unaffected):', err);
  }
}

export const rehashAfterSignIn = createAuthMiddleware(rehashPassword);

/**
 * Sign-ups through a workspace's invite link claim the invitation at once,
 * so the workspace (not the platform admin) approves them (staff.ts).
 * The sign-up page carries the token in callbackURL. A claim that fails
 * (expired, already used) leaves an ordinary sign-up; it never fails the
 * sign-up itself.
 */
export async function claimInviteAfterSignUp(
  pool: Pick<Pool, 'query'>,
  ctx: Pick<AfterHookContext, 'path' | 'body' | 'context'>
) {
  if (ctx.path !== '/sign-up/email') return;
  const token = inviteTokenFromCallback(
    (ctx.body as { callbackURL?: unknown } | undefined)?.callbackURL
  );
  const returned = ctx.context.returned as { user?: { id?: unknown } } | undefined;
  const userId = returned && !(returned instanceof Error) ? returned.user?.id : undefined;
  if (!token || typeof userId !== 'string') return;
  try {
    await claimInvitation(pool, userId, token);
  } catch (err) {
    console.error('[auth] invitation claim failed (sign-up unaffected):', err);
  }
}

/** Error code a disabled user gets from sign-in (the login page maps it). */
export const ACCOUNT_DISABLED_CODE = 'ACCOUNT_DISABLED';

/** Error code a user gets from sign-in while an admin hasn't approved them. */
export const ACCOUNT_PENDING_APPROVAL_CODE = 'ACCOUNT_PENDING_APPROVAL';

/** The same, for a staff sign-up its workspace hasn't approved yet. */
export const ACCOUNT_PENDING_TEAM_APPROVAL_CODE = 'ACCOUNT_PENDING_TEAM_APPROVAL';

/**
 * Session-create gate: no new session, by any path, for a user who
 *   - was disabled by a platform admin (auth.users.disabled_at), or
 *   - has not been approved by one yet (auth.users.approved_at is NULL;
 *     platform admins themselves never need approval).
 * Runs only after Better Auth accepted the credentials, so it reveals
 * nothing to someone guessing passwords. Existing sessions are revoked
 * when an account is disabled (src/app/admin/actions.ts).
 */
export function blockUsersWithoutAccess(pool: Pick<Pool, 'query'>) {
  return async (session: { userId: string }) => {
    const { rows } = await pool.query<{
      disabled_at: Date | null;
      approved: boolean;
      staff: boolean;
    }>(
      `SELECT u.disabled_at,
              (u.approved_at IS NOT NULL OR EXISTS (
                SELECT 1 FROM auth.platform_admins p WHERE p.user_id = u.id
              )) AS approved,
              EXISTS (
                SELECT 1 FROM public.account_invitations i
                 WHERE i.claimed_by_user_id = u.id AND i.accepted_at IS NULL
              ) AS staff
         FROM auth.users u WHERE u.id = $1`,
      [session.userId]
    );
    if (rows[0]?.disabled_at) {
      throw new APIError('FORBIDDEN', {
        message:
          'This account has been disabled. Contact the administrator for help.',
        code: ACCOUNT_DISABLED_CODE,
      });
    }
    if (!rows[0]?.approved && rows[0]?.staff) {
      throw new APIError('FORBIDDEN', {
        message:
          'Your account is waiting for approval by the workspace that invited you.',
        code: ACCOUNT_PENDING_TEAM_APPROVAL_CODE,
      });
    }
    if (!rows[0]?.approved) {
      throw new APIError('FORBIDDEN', {
        message:
          'Your account is waiting for approval by an administrator.',
        code: ACCOUNT_PENDING_APPROVAL_CODE,
      });
    }
  };
}

export interface NativeAuthDeps {
  pool: Pool;
  mailer: Mailer;
  secret: string;
  baseURL?: string;
  /**
   * Origins allowed to make cookie-authenticated state changes (CSRF) and
   * to be used as callback/redirect targets. ONLY the app's own origin:
   * the marketing site links to the app but never calls auth.
   */
  trustedOrigins: string[];
  secondaryStorage?: BetterAuthOptions['secondaryStorage'];
  production?: boolean;
  /** Cloudflare Turnstile on the public auth endpoints; null/absent = off. */
  captcha?: AuthCaptchaConfig | null;
}

/**
 * Trusted origins for this deployment: exactly the app origin
 * (NEXT_PUBLIC_APP_URL / NEXT_PUBLIC_SITE_URL, else the brand default
 * https://axchat.axxeler.in). Never the marketing domain, never a
 * wildcard, and never plain http in production.
 */
export function authTrustedOrigins(
  env: NodeJS.ProcessEnv = process.env
): string[] {
  const origin = appOrigin(env);
  if (env.NODE_ENV === 'production' && !origin.startsWith('https://')) {
    throw new Error(
      `auth trusted origin must be https in production, got ${origin}`
    );
  }
  return [origin];
}

export function nativeAuthOptions(deps: NativeAuthDeps) {
  const ts = { createdAt: 'created_at', updatedAt: 'updated_at' } as const;
  return {
    appName: 'wacrm',
    basePath: '/api/auth',
    baseURL: deps.baseURL,
    trustedOrigins: deps.trustedOrigins,
    secret: deps.secret,
    database: deps.pool,
    secondaryStorage: deps.secondaryStorage,
    // Never phone home.
    telemetry: { enabled: false },

    user: {
      modelName: 'users',
      fields: { emailVerified: 'email_verified', ...ts },
      changeEmail: {
        enabled: true,
        // Old address confirms first; the new address then gets the
        // normal verification email (same as Supabase's double confirm).
        sendChangeEmailConfirmation: async ({ user, newEmail, url }) => {
          await deps.mailer.send(changeEmailMessage(user.email, url, newEmail));
        },
      },
    },
    session: {
      modelName: 'sessions',
      fields: {
        userId: 'user_id',
        expiresAt: 'expires_at',
        ipAddress: 'ip_address',
        userAgent: 'user_agent',
        ...ts,
      },
      expiresIn: SESSION_EXPIRES_IN_S,
      updateAge: SESSION_UPDATE_AGE_S,
      // Sessions stay in Postgres (revocable, durable) even though Redis
      // is configured; Redis only backs the rate limiter.
      storeSessionInDatabase: true,
    },
    account: {
      modelName: 'identities',
      fields: {
        userId: 'user_id',
        providerId: 'provider_id',
        accountId: 'account_id',
        accessToken: 'access_token',
        refreshToken: 'refresh_token',
        idToken: 'id_token',
        accessTokenExpiresAt: 'access_token_expires_at',
        refreshTokenExpiresAt: 'refresh_token_expires_at',
        ...ts,
      },
    },
    verification: {
      modelName: 'verifications',
      fields: { expiresAt: 'expires_at', ...ts },
    },

    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: MAX_PASSWORD_LENGTH,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      password: { hash: hashPassword, verify: verifyPassword },
      sendResetPassword: async ({ user, url }) => {
        await deps.mailer.send(
          resetPasswordMessage(user.email, url, user.name)
        );
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      // Never sign in from the emailed link: a new account still needs an
      // admin's approval, and the refused session would show as a raw
      // error page. The link lands on /login?verified=1 instead.
      autoSignInAfterVerification: false,
      sendVerificationEmail: async ({ user, url }) => {
        await deps.mailer.send(verifyEmailMessage(user.email, url, user.name));
      },
    },

    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
      customRules: AUTH_RATE_LIMITS,
      storage: deps.secondaryStorage ? 'secondary-storage' : 'memory',
    },

    advanced: {
      // Better Auth silently turns its origin/CSRF check OFF when it
      // detects a test environment unless this is set explicitly. Pin it
      // on, so the check can never be disabled implicitly (e.g. a stray
      // NODE_ENV=test in a deployment) and the tests exercise the real one.
      disableOriginCheck: false,
      database: { generateId: 'uuid' },
      cookiePrefix: 'wacrm',
      // Host-only session cookies (no Domain attribute): they belong to
      // axchat.axxeler.in alone and are never sent to the marketing site or
      // any other *.axxeler.in host. Pinned by native-auth tests.
      crossSubDomainCookies: { enabled: false },
      useSecureCookies: deps.production ?? false,
      ipAddress: { ipAddressHeaders: ['x-real-ip', 'x-forwarded-for'] },
    },

    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        await rehashPassword(ctx);
        await claimInviteAfterSignUp(deps.pool, ctx);
      }),
    },
    databaseHooks: {
      session: { create: { before: blockUsersWithoutAccess(deps.pool) } },
    },

    plugins: [
      ...(deps.captcha
        ? [
            captcha({
              provider: 'cloudflare-turnstile',
              secretKey: deps.captcha.secretKey,
              endpoints: [...AUTH_CAPTCHA_ENDPOINTS],
              allowedHostnames: deps.captcha.allowedHostnames,
            }),
          ]
        : []),
      // Must stay last: lets server actions set the session cookie.
      nextCookies(),
    ],
  } satisfies BetterAuthOptions;
}

export function createNativeAuth(deps: NativeAuthDeps) {
  return betterAuth(nativeAuthOptions(deps));
}

type NativeAuth = ReturnType<typeof createNativeAuth>;
let instance: NativeAuth | null = null;

/** The app's auth instance (lazy: env is read on first use, not at import). */
export function nativeAuth(): NativeAuth {
  if (instance) return instance;
  if (!isNativeAuthConfigured()) {
    throw new Error(
      'native auth is not configured (DATABASE_URL and AUTH_SECRET ≥ 32 chars)'
    );
  }
  instance = createNativeAuth({
    pool: authPool(),
    mailer: defaultMailer(),
    secret: process.env.AUTH_SECRET!,
    baseURL: appOrigin(),
    trustedOrigins: authTrustedOrigins(),
    secondaryStorage: redisSecondaryStorage(),
    production: process.env.NODE_ENV === 'production',
    captcha: authCaptchaConfig(),
  });
  return instance;
}
