import type { Doc } from './server';

export type SocialCategory = Doc<'helpRequests'>['category'];
export type RequestKind = Doc<'helpRequests'>['kind'];
export type StaffPermission = Doc<'staffAccess'>['permissions'][number];

export const ALL_STAFF_PERMISSIONS: readonly StaffPermission[] = [
  'dashboard',
  'requests',
  'accounts',
  'points',
  'campaigns',
  'broadcasts',
  'cms_texts',
  'analytics',
  'audit_logs',
  'staff_manage',
  'settings',
  'attachments_view',
] as const;

export function cleanText(value: unknown, maxLen = 240): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export function cleanMultilineText(value: unknown, maxLen = 12000): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[<>]/g, '').trim().slice(0, maxLen);
}

export function cleanEmail(value: unknown): string {
  const cleaned = cleanText(value, 160).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) return '';
  return cleaned;
}

export function cleanOptionalHttpsUrl(value: unknown, maxLen = 360): string | undefined {
  const raw = cleanText(value, maxLen);
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function clampAngolaLat(value: number | undefined, fallback = -8.8383): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(-4.0, Math.max(-18.5, value));
}

export function clampAngolaLng(value: number | undefined, fallback = 13.2344): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(24.5, Math.max(11.0, value));
}

/**
 * Applies ~400m privacy jitter to citizen coordinates (Lei n.º 22/11 compliance).
 */
export function applyPrivacyJitter(lat: number, lng: number): { lat: number; lng: number } {
  const offsetLat = (Math.random() - 0.5) * 0.008;
  const offsetLng = (Math.random() - 0.5) * 0.008;
  return {
    lat: Number((lat + offsetLat).toFixed(5)),
    lng: Number((lng + offsetLng).toFixed(5)),
  };
}

export function inferRequestKind(category: SocialCategory): RequestKind {
  if (category === 'seguranca') return 'safety_report';
  if (category === 'agua' || category === 'energia') return 'utility_report';
  return 'help_request';
}

export function maskPhoneNumber(rawPhone: string): string {
  const clean = cleanText(rawPhone, 40);
  if (!clean) return '100% Anónimo · Mediado pela Rede MapaJuda';
  if (clean.length <= 6) return 'Contacto opcional protegido';
  return `Contacto opcional registado (${clean.slice(0, 4)}***${clean.slice(-2)})`;
}

export function generateTrackingPin(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = '';
  for (let i = 0; i < bytes.length; i += 1) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return `MJ-${code}`;
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashTrackingPin(pin: string, salt: string): Promise<string> {
  const normalized = pin.trim().toUpperCase();
  return sha256Hex(`mapajuda-pin-v1:${salt}:${normalized}`);
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}
