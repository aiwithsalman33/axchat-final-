import { describe, expect, it } from 'vitest';

import { readBrandingRequest, readImageUpload, readLogoUpload, sniffImageMime, sniffLogoMime } from './server';
import { AVATAR_MAX_BYTES, avatarUrl } from '@/lib/avatars/server';
import { adminLogoUrl, LOGO_MAX_BYTES, ownLogoUrl } from './shared';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]);
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

/**
 * A multipart upload whose body is already-encoded bytes, as a real request
 * read off the socket is. (A FormData body is streamed by undici in the
 * background; cancelling it mid-way, as the size cap does, raises an
 * unhandled rejection inside undici that never happens in production.)
 */
async function upload(bytes: Uint8Array<ArrayBuffer>, type = 'image/png', name = 'logo.png'): Promise<Request> {
  const form = new FormData();
  form.append('file', new File([bytes], name, { type }));
  const encoded = new Response(form);
  return new Request('http://localhost/api/account/logo', {
    method: 'POST',
    headers: { 'content-type': encoded.headers.get('content-type')! },
    body: await encoded.arrayBuffer(),
  });
}

describe('sniffLogoMime', () => {
  it('recognises PNG, JPEG and WebP by their bytes', () => {
    expect(sniffLogoMime(PNG)).toBe('image/png');
    expect(sniffLogoMime(JPEG)).toBe('image/jpeg');
    expect(sniffLogoMime(WEBP)).toBe('image/webp');
  });

  it('refuses SVG, other formats and truncated files', () => {
    expect(sniffLogoMime(SVG)).toBeNull();
    expect(sniffLogoMime(new Uint8Array([0x47, 0x49, 0x46, 0x38]))).toBeNull(); // GIF
    expect(sniffLogoMime(PNG.slice(0, 4))).toBeNull();
    expect(sniffLogoMime(new Uint8Array())).toBeNull();
  });
});

describe('readLogoUpload', () => {
  it('accepts a PNG and takes the type from its bytes, not the declared one', async () => {
    const r = await readLogoUpload(await upload(PNG, 'image/jpeg', 'logo.jpg'));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.mime).toBe('image/png');
      expect(r.bytes.length).toBe(PNG.length);
    }
  });

  it('refuses an SVG declared as PNG', async () => {
    const r = await readLogoUpload(await upload(SVG, 'image/png'));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.response.status).toBe(415);
  });

  it('refuses an empty file', async () => {
    const r = await readLogoUpload(await upload(new Uint8Array()));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.response.status).toBe(400);
  });

  it('refuses a file over the size limit', async () => {
    const big = new Uint8Array(LOGO_MAX_BYTES + 1);
    big.set(PNG);
    const r = await readLogoUpload(await upload(big));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.response.status).toBe(413);
  });

  it('refuses a body that is not multipart', async () => {
    const req = new Request('http://localhost/api/account/logo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    const r = await readLogoUpload(req);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.response.status).toBe(400);
  });
});

describe('logo URLs', () => {
  it('are null without a logo and versioned with one', () => {
    expect(ownLogoUrl(null)).toBeNull();
    expect(adminLogoUrl('a', undefined)).toBeNull();
    const at = '2026-12-11T10:00:00.000Z';
    const v = new Date(at).getTime();
    expect(ownLogoUrl(at)).toBe(`/api/account/logo?v=${v}`);
    expect(adminLogoUrl('acc-1', at)).toBe(`/api/admin/workspaces/acc-1/logo?v=${v}`);
  });
});

describe('profile photo uploads (readImageUpload + sniffImageMime)', () => {
  const GIF = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0]);

  it('recognises GIF for photos, but logos still refuse it', () => {
    expect(sniffImageMime(GIF)).toBe('image/gif');
    expect(sniffImageMime(PNG)).toBe('image/png');
    expect(sniffImageMime(SVG)).toBeNull();
    expect(sniffLogoMime(GIF)).toBeNull();
  });

  it('accepts a 1.5 MB photo that a logo would refuse', async () => {
    const big = new Uint8Array(1.5 * 1024 * 1024);
    big.set(JPEG);
    const photo = await readImageUpload(await upload(big, 'image/jpeg', 'me.jpg'), {
      maxBytes: AVATAR_MAX_BYTES,
      sniff: sniffImageMime,
    });
    expect(photo.ok && photo.mime).toBe('image/jpeg');
    const logo = await readLogoUpload(await upload(big, 'image/jpeg', 'me.jpg'));
    expect(logo.ok).toBe(false);
  });

  it('refuses a photo over 2 MB', async () => {
    const big = new Uint8Array(AVATAR_MAX_BYTES + 1);
    big.set(PNG);
    const r = await readImageUpload(await upload(big), { maxBytes: AVATAR_MAX_BYTES, sniff: sniffImageMime });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.response.status).toBe(413);
  });
});

describe('avatarUrl', () => {
  it('versions the photo URL by its update time', () => {
    const at = '2026-12-11T17:49:00.000Z';
    expect(avatarUrl('u-1', at)).toBe(`/api/profile/avatar/u-1?v=${new Date(at).getTime()}`);
  });
});

describe('readBrandingRequest', () => {
  async function ask(fields: Record<string, string | File>): Promise<Request> {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    const encoded = new Response(form);
    return new Request('http://localhost/api/account/branding', {
      method: 'POST',
      headers: { 'content-type': encoded.headers.get('content-type')! },
      body: await encoded.arrayBuffer(),
    });
  }
  const logo = () => new File([PNG], 'logo.png', { type: 'image/png' });

  it('reads a logo and a colour from one request', async () => {
    const r = await readBrandingRequest(await ask({ file: logo(), color: '#DC2626' }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.change.color).toBe('#dc2626');
    expect(r.change.logo).toMatchObject({ mime: 'image/png' });
  });

  it('leaves out what was not asked for', async () => {
    const r = await readBrandingRequest(await ask({ color: 'default' }));
    expect(r).toEqual({ ok: true, change: { color: null } });
    const removal = await readBrandingRequest(await ask({ logo: 'remove' }));
    expect(removal).toEqual({ ok: true, change: { logo: 'remove' } });
  });

  it('refuses an empty request, a bad colour and a bad image', async () => {
    for (const [fields, status] of [
      [{ note: 'hi' }, 400],
      [{ color: 'red' }, 400],
      [{ color: '' }, 400],
      [{ file: new File([SVG], 'logo.png', { type: 'image/png' }), color: '#dc2626' }, 415],
    ] as const) {
      const r = await readBrandingRequest(await ask(fields));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.response.status).toBe(status);
    }
  });
});
