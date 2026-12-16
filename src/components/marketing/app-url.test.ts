import { afterEach, describe, expect, it, vi } from 'vitest';
import { appUrl } from './primitives';

describe('appUrl (Sign in / Start free links)', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('one domain: stays on the current host, whatever NEXT_PUBLIC_APP_URL says', () => {
    vi.stubEnv('NEXT_PUBLIC_MARKETING_URL', '');
    for (const app of ['', 'https://axchat.axxeler.in', 'https://old.example.com']) {
      vi.stubEnv('NEXT_PUBLIC_APP_URL', app);
      expect(appUrl('/login')).toBe('/login');
    }
  });

  it('marketing URL on the same origin is still one domain', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://axchat.axxeler.in');
    vi.stubEnv('NEXT_PUBLIC_MARKETING_URL', 'https://axchat.axxeler.in/');
    expect(appUrl('/signup')).toBe('/signup');
  });

  it('two domains: the website links to the app origin', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://axchat.axxeler.in/');
    vi.stubEnv('NEXT_PUBLIC_MARKETING_URL', 'https://automatepanuai.axxeler.in');
    expect(appUrl('/login')).toBe('https://axchat.axxeler.in/login');
  });
});
