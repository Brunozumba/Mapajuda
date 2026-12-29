/**
 * Centralised, read-only runtime configuration for the Convex + Better Auth frontend layer.
 * Never holds private keys or R2 credentials — only public deployment URLs.
 */

const rawConvexUrl = (import.meta.env.VITE_CONVEX_URL ?? '').trim();
const rawConvexSiteUrl = (import.meta.env.VITE_CONVEX_SITE_URL ?? '').trim();
const rawAppUrl = (import.meta.env.VITE_APP_URL ?? '').trim();

function normalizeOptionalHttpsUrl(value: string): string | null {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().replace(/\/+$/, '');
    }
    return null;
  } catch {
    return null;
  }
}

export const CONVEX_URL = normalizeOptionalHttpsUrl(rawConvexUrl);
export const CONVEX_SITE_URL = normalizeOptionalHttpsUrl(rawConvexSiteUrl);
export const PUBLIC_APP_URL = normalizeOptionalHttpsUrl(rawAppUrl);

export function isConvexBackendConfigured(): boolean {
  return Boolean(CONVEX_URL);
}

export function isBetterAuthConvexConfigured(): boolean {
  return Boolean(CONVEX_URL && CONVEX_SITE_URL);
}
