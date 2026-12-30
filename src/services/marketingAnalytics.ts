/**
 * Consent-Gated Marketing Analytics, UTM Attribution & Conversion Engine.
 * Strictly honors Lei n.º 22/11 (Angola) & RGPD:
 * - No third-party analytics/ad scripts are loaded before explicit user consent.
 * - Never sends passwords, phone numbers, emails, or sensitive personal data to ad platforms.
 * - Deduplicates conversion events and validates tag IDs strictly before script injection.
 */

export interface PrivacyConsentState {
  version: string;
  necessary: true;
  analytics: boolean;
  marketing: boolean;
  updatedAt: string;
}

export interface UtmAttribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
  gclid?: string;
  fbclid?: string;
  landingPath?: string;
  capturedAt?: string;
}

export type ConversionEventName =
  | 'page_view'
  | 'help_request_submitted'
  | 'donation_completed'
  | 'volunteer_registered'
  | 'org_registered'
  | 'support_point_created'
  | 'campaign_created'
  | 'help_group_created';

const CONSENT_STORAGE_KEY = 'mapajuda_privacy_consent_v1';
const UTM_STORAGE_KEY = 'mapajuda_utm_attribution_v1';

let ga4Loaded = false;
let gtmLoaded = false;
let metaPixelLoaded = false;
const dispatchedEventKeys = new Set<string>();

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    fbq?: (...args: unknown[]) => void;
  }
}

export function readStoredConsent(): PrivacyConsentState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PrivacyConsentState>;
    if (typeof parsed.analytics !== 'boolean' || typeof parsed.marketing !== 'boolean') {
      return null;
    }
    return {
      version: parsed.version || '1.0',
      necessary: true,
      analytics: parsed.analytics,
      marketing: parsed.marketing,
      updatedAt: parsed.updatedAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function savePrivacyConsent(prefs: {
  analytics: boolean;
  marketing: boolean;
}): PrivacyConsentState {
  const next: PrivacyConsentState = {
    version: '1.0',
    necessary: true,
    analytics: Boolean(prefs.analytics),
    marketing: Boolean(prefs.marketing),
    updatedAt: new Date().toISOString(),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota / private mode errors
    }
    applyConsentToTrackers(next);
  }
  return next;
}

export function captureUtmAttribution(): UtmAttribution | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const keys: Array<keyof UtmAttribution> = [
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_content',
      'utm_term',
      'gclid',
      'fbclid',
    ];
    const found: UtmAttribution = {};
    let hasAny = false;
    for (const k of keys) {
      const val = params.get(k)?.trim().slice(0, 120);
      if (val) {
        found[k] = val;
        hasAny = true;
      }
    }
    if (hasAny) {
      found.landingPath = window.location.pathname;
      found.capturedAt = new Date().toISOString();
      window.sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(found));
      return found;
    }
    const existing = window.sessionStorage.getItem(UTM_STORAGE_KEY);
    return existing ? (JSON.parse(existing) as UtmAttribution) : null;
  } catch {
    return null;
  }
}

function getValidatedEnvId(raw: string | undefined, pattern: RegExp): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed || !pattern.test(trimmed)) return null;
  return trimmed;
}

function loadGoogleAnalytics(measurementId: string): void {
  if (ga4Loaded || typeof document === 'undefined') return;
  ga4Loaded = true;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer?.push(args);
  };
  window.gtag('js', new Date());
  window.gtag('config', measurementId, {
    anonymize_ip: true,
    send_page_view: true,
  });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.appendChild(script);
}

function loadGoogleTagManager(gtmId: string): void {
  if (gtmLoaded || typeof document === 'undefined') return;
  gtmLoaded = true;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtmId)}`;
  document.head.appendChild(script);
}

function loadMetaPixel(pixelId: string): void {
  if (metaPixelLoaded || typeof document === 'undefined') return;
  metaPixelLoaded = true;

  if (!window.fbq) {
    const queue: unknown[][] = [];
    const fbqStub = (...args: unknown[]) => {
      queue.push(args);
    };
    (fbqStub as unknown as { queue?: unknown[][]; loaded?: boolean; version?: string }).queue =
      queue;
    (fbqStub as unknown as { loaded?: boolean }).loaded = true;
    (fbqStub as unknown as { version?: string }).version = '2.0';
    window.fbq = fbqStub;
  }

  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://connect.facebook.net/en_US/fbevents.js';
  document.head.appendChild(script);

  window.fbq('init', pixelId);
  window.fbq('track', 'PageView');
}

export function applyConsentToTrackers(consent: PrivacyConsentState): void {
  if (typeof window === 'undefined') return;

  const ga4Id = getValidatedEnvId(import.meta.env.VITE_GA4_MEASUREMENT_ID, /^G-[A-Z0-9]{6,16}$/);
  const gtmId = getValidatedEnvId(import.meta.env.VITE_GTM_ID, /^GTM-[A-Z0-9]{4,12}$/);
  const metaPixelId = getValidatedEnvId(import.meta.env.VITE_META_PIXEL_ID, /^\d{8,20}$/);

  if (consent.analytics) {
    if (ga4Id) loadGoogleAnalytics(ga4Id);
    if (gtmId) loadGoogleTagManager(gtmId);
  }
  if (consent.marketing && metaPixelId) {
    loadMetaPixel(metaPixelId);
  }
}

export function initializeConsentAwareAnalytics(): void {
  captureUtmAttribution();
  const stored = readStoredConsent();
  if (stored) {
    applyConsentToTrackers(stored);
  }
}

/**
 * Tracks a non-PII conversion or navigation event ONLY if user granted consent.
 */
export function trackConversionEvent(
  eventName: ConversionEventName,
  params: Record<string, string | number | boolean> = {},
  dedupeKey?: string
): void {
  if (typeof window === 'undefined') return;
  const consent = readStoredConsent();
  if (!consent || (!consent.analytics && !consent.marketing)) return;

  if (dedupeKey) {
    if (dispatchedEventKeys.has(dedupeKey)) return;
    dispatchedEventKeys.add(dedupeKey);
  }

  const utm = captureUtmAttribution();
  const safePayload: Record<string, string | number | boolean> = {
    ...params,
    ...(utm?.utm_source ? { utm_source: utm.utm_source } : {}),
    ...(utm?.utm_campaign ? { utm_campaign: utm.utm_campaign } : {}),
  };

  if (consent.analytics && typeof window.gtag === 'function') {
    window.gtag('event', eventName, safePayload);
  }

  if (consent.marketing && typeof window.fbq === 'function') {
    if (eventName === 'donation_completed') {
      window.fbq('track', 'Donate', { currency: 'AOA' });
    } else if (eventName === 'volunteer_registered' || eventName === 'org_registered') {
      window.fbq('track', 'CompleteRegistration');
    } else if (eventName === 'help_request_submitted') {
      window.fbq('trackCustom', 'HelpRequestSubmitted', { category: params.category || 'social' });
    }
  }
}
