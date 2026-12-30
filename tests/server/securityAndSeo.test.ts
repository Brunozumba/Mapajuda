import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  handleApiRequest,
  hasValidMediaMagicBytes,
  resetRateLimitStoreForTests,
} from '../../src/server/apiHandler';
import { resetLocalBetterAuthMemoryForTests } from '../../src/server/betterAuth';
import { getRouteSeoMeta } from '../../src/services/seoManager';
import type { RuntimeEnv } from '../../src/server/edgeAuth';

const TEST_ENV: RuntimeEnv = {
  BETTER_AUTH_SECRET: 'test-security-seo-secret-key-minimum-32-chars-angola',
  BETTER_AUTH_URL: 'https://mapajuda.ao',
  APP_URL: 'https://mapajuda.ao',
  ALLOWED_ORIGIN: 'https://mapajuda.ao',
  ADMIN_PASSCODE: 'AdminSuperSecret2026!',
};

describe('Security, Upload Validation, Rate Limiting & Technical SEO Suite', () => {
  beforeEach(() => {
    resetLocalBetterAuthMemoryForTests();
    resetRateLimitStoreForTests();
  });

  it('1. attaches defense-in-depth security headers and strict CORS on API responses', async () => {
    const trustedReq = new Request('https://mapajuda.ao/api/health', {
      headers: { Origin: 'https://mapajuda.ao' },
    });
    const trustedRes = await handleApiRequest(trustedReq, TEST_ENV);
    expect(trustedRes.status).toBe(200);
    expect(trustedRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(trustedRes.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(trustedRes.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(trustedRes.headers.get('cache-control')).toBe('no-store');
    expect(trustedRes.headers.get('access-control-allow-origin')).toBe('https://mapajuda.ao');

    const untrustedReq = new Request('https://mapajuda.ao/api/health', {
      headers: { Origin: 'https://evil-attacker.example' },
    });
    const untrustedRes = await handleApiRequest(untrustedReq, TEST_ENV);
    expect(untrustedRes.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('2. validates real binary magic bytes on uploaded media and rejects spoofed files', () => {
    // Real JPEG magic header FF D8 FF E0
    const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString('base64');
    // Real PNG magic header 89 50 4E 47 0D 0A 1A 0A
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64');
    // Disguised HTML/XSS script claiming to be image/jpeg
    const fakeHtml = Buffer.from('<html><script>alert(1)</script></html>').toString('base64');

    expect(hasValidMediaMagicBytes('image/jpeg', validJpeg)).toBe(true);
    expect(hasValidMediaMagicBytes('image/png', validPng)).toBe(true);
    expect(hasValidMediaMagicBytes('image/jpeg', fakeHtml)).toBe(false);
    expect(hasValidMediaMagicBytes('image/png', fakeHtml)).toBe(false);
    expect(hasValidMediaMagicBytes('image/png', validJpeg)).toBe(false);
  });

  it('3. enforces brute-force rate limiting with HTTP 429 and Retry-After on admin login', async () => {
    let lastStatus = 0;
    let retryAfter: string | null = null;

    for (let i = 0; i < 11; i++) {
      const req = new Request('https://mapajuda.ao/api/auth/admin-login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '203.0.113.42',
          Origin: 'https://mapajuda.ao',
        },
        body: JSON.stringify({ password: 'wrong-password' }),
      });
      const res = await handleApiRequest(req, TEST_ENV);
      lastStatus = res.status;
      retryAfter = res.headers.get('retry-after');
    }

    expect(lastStatus).toBe(429);
    expect(Number(retryAfter)).toBeGreaterThan(0);
  });

  it('4. verifies robots.txt, sitemap.xml, llms.txt, manifest.json, and PNG icons on disk', () => {
    const root = process.cwd();
    const robots = fs.readFileSync(path.join(root, 'public/robots.txt'), 'utf8');
    expect(robots).toContain('Disallow: /admin');
    expect(robots).toContain('Disallow: /painel-organizacao');
    expect(robots).toContain('Disallow: /api/');
    expect(robots).toContain('Sitemap:');

    const sitemap = fs.readFileSync(path.join(root, 'public/sitemap.xml'), 'utf8');
    expect(sitemap).toContain('<urlset');
    expect(sitemap).toContain('/pontos');
    expect(sitemap).toContain('/campanhas');
    expect(sitemap).not.toContain('/admin');

    const llms = fs.readFileSync(path.join(root, 'public/llms.txt'), 'utf8');
    expect(llms).toContain('# MapaJuda Angola');
    expect(llms).toContain('Lei n.º 22/11');

    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, 'public/manifest.json'), 'utf8')
    ) as { short_name: string; display: string; icons: Array<{ src: string; purpose: string }> };
    expect(manifest.short_name.length).toBeLessThanOrEqual(12);
    expect(manifest.display).toBe('standalone');
    for (const icon of manifest.icons) {
      const iconPath = path.join(root, 'public', icon.src.replace(/^\//, ''));
      expect(fs.existsSync(iconPath)).toBe(true);
    }
    expect(fs.existsSync(path.join(root, 'public/apple-touch-icon.png'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'public/og-share.png'))).toBe(true);
  });

  it('5. validates index.html JSON-LD structured data and route SEO noindex rules', () => {
    const html = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
    const jsonLdMatch = html.match(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/
    );
    expect(jsonLdMatch).not.toBeNull();
    const parsed = JSON.parse(jsonLdMatch![1]) as { '@graph': Array<{ '@type': string }> };
    const types = parsed['@graph'].map((node) => node['@type']);
    expect(types).toContain('Organization');
    expect(types).toContain('WebSite');
    expect(types).toContain('WebApplication');
    expect(types).toContain('FAQPage');

    expect(getRouteSeoMeta('admin').noindex).toBe(true);
    expect(getRouteSeoMeta('org-panel').noindex).toBe(true);
    expect(getRouteSeoMeta('map').noindex).toBeUndefined();
    expect(getRouteSeoMeta('points').path).toBe('/pontos');
  });
});
