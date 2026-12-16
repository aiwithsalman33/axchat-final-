import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { appOrigin, brand, configuredAppOrigin, marketingOrigin } from './brand';

const env = (e: Record<string, string>) => e as unknown as NodeJS.ProcessEnv;

describe('deployment URLs come from env', () => {
  it('one variable moves the app and the website', () => {
    for (const url of ['https://dev.example.com', 'https://stage.example.com/']) {
      const e = env({ NEXT_PUBLIC_APP_URL: url });
      const origin = url.replace(/\/$/, '');
      expect(appOrigin(e)).toBe(origin);
      expect(marketingOrigin(e)).toBe(origin);
    }
  });

  it('a separate website domain still works', () => {
    const e = env({
      NEXT_PUBLIC_APP_URL: 'https://app.example.com',
      NEXT_PUBLIC_MARKETING_URL: 'https://www.example.com',
    });
    expect(marketingOrigin(e)).toBe('https://www.example.com');
    expect(appOrigin(e)).toBe('https://app.example.com');
  });

  it('empty values (Compose passes "" for unset ones) count as not set', () => {
    const e = env({ NEXT_PUBLIC_APP_URL: '', NEXT_PUBLIC_SITE_URL: '', NEXT_PUBLIC_MARKETING_URL: '' });
    expect(configuredAppOrigin(e)).toBeNull();
    expect(appOrigin(e)).toBe(brand.urls.app);
  });
});

describe('no domain is frozen into the build', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map((f) => [f.replace(/\\/g, '/'), readFileSync(join('src', f), 'utf8')] as const);
  // Comments may name them; only code counts.
  const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');

  it('never reads process.env.NEXT_PUBLIC_*_URL directly (Next inlines it at build time)', () => {
    const bad = files.filter(([, s]) => /process\.env\.NEXT_PUBLIC_(APP|SITE|MARKETING)_URL/.test(code(s)));
    expect(bad.map(([f]) => f)).toEqual([]);
  });

  it('only the brand default names the production domain', () => {
    const bad = files.filter(([f, s]) => f !== 'config/brand.ts' && /https?:\/\/[a-z]+\.axxeler\.in/.test(code(s)));
    expect(bad.map(([f]) => f)).toEqual([]);
  });
});
