import { createAuthClient } from 'better-auth/react';

let memorySessionToken: string | null = null;

export function setBetterAuthToken(token: string | null): void {
  memorySessionToken = token && token.trim() ? token.trim() : null;
}

export function getBetterAuthToken(): string | null {
  return memorySessionToken;
}

function resolveAuthBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'http://localhost:3000';
}

export const authClient = createAuthClient({
  baseURL: resolveAuthBaseUrl(),
  basePath: '/api/auth',
  fetchOptions: {
    credentials: 'include',
    onSuccess: (ctx) => {
      const token = ctx.response.headers.get('set-auth-token');
      if (token) {
        setBetterAuthToken(token);
      }
    },
    headers: () => {
      return memorySessionToken
        ? { Authorization: `Bearer ${memorySessionToken}` }
        : {};
    },
  },
});
