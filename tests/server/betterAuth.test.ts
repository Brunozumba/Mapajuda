import { beforeEach, describe, expect, it } from 'vitest';
import { handleApiRequest } from '../../src/server/apiHandler';
import { resetLocalBetterAuthMemoryForTests } from '../../src/server/betterAuth';
import type { RuntimeEnv } from '../../src/server/edgeAuth';

const TEST_ENV: RuntimeEnv = {
  BETTER_AUTH_SECRET: 'test-better-auth-secret-key-minimum-32-chars-mapajuda',
  BETTER_AUTH_URL: 'http://localhost:3000',
  APP_URL: 'http://localhost:3000',
  ALLOWED_ORIGIN: 'http://localhost:3000',
  ADMIN_PASSCODE: 'MapaJudaAdmin2026!',
};

async function apiFetch(
  path: string,
  init: RequestInit = {}
): Promise<{ status: number; json: Record<string, unknown>; headers: Headers }> {
  const headers = new Headers(init.headers);
  if (!headers.has('Origin')) {
    headers.set('Origin', 'http://localhost:3000');
  }
  const req = new Request(`http://localhost:3000${path}`, {
    ...init,
    headers,
  });
  const res = await handleApiRequest(req, TEST_ENV);
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, json, headers: res.headers };
}

describe('Better Auth + MapaJuda API Backend Integration', () => {
  beforeEach(() => {
    resetLocalBetterAuthMemoryForTests();
  });

  it('1. reports better-auth engine on /api/health, /api/config and /api/auth/ok', async () => {
    const health = await apiFetch('/api/health');
    expect(health.status).toBe(200);
    expect(health.json.ok).toBe(true);
    expect(health.json.authEngine).toBe('better-auth');

    const config = await apiFetch('/api/config');
    expect(config.status).toBe(200);
    expect(config.json.authEngine).toBe('better-auth');
    expect(config.json.googleAuthEnabled).toBe(false);

    const ok = await apiFetch('/api/auth/ok');
    expect(ok.status).toBe(200);
    expect(ok.json.ok).toBe(true);
  });

  it('2. registers an institutional account via Better Auth, validates session, calls protected routes, and revokes on logout', async () => {
    const uniqueEmail = `ong-${Date.now()}@mapajuda.ao`;

    const reg = await apiFetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Maria Kiala',
        organizationName: 'Associação Solidária Cazenga',
        entityType: 'ong',
        focusAreas: ['alimentacao', 'saude'],
        email: uniqueEmail,
        phone: '+244 923 111 222',
        password: 'SenhaSegura123!',
        role: 'ong',
        province: 'Luanda',
        municipality: 'Cazenga',
      }),
    });

    expect(reg.status).toBe(201);
    expect(reg.json.authProvider).toBe('better-auth');
    expect(typeof reg.json.token).toBe('string');
    const token = reg.json.token as string;
    expect(token.length).toBeGreaterThan(10);
    expect(reg.headers.get('set-auth-token')).toBe(token);

    // Native Better Auth /api/auth/get-session works with Bearer token
    const baSession = await apiFetch('/api/auth/get-session', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(baSession.status).toBe(200);
    expect((baSession.json.user as { email: string }).email).toBe(uniqueEmail);

    // MapaJuda /api/auth/me resolves full institutional profile
    const me = await apiFetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(me.status).toBe(200);
    expect((me.json.user as { organizationName: string }).organizationName).toBe(
      'Associação Solidária Cazenga'
    );

    // Protected route works with Better Auth Bearer token
    const addMember = await apiFetch('/api/org/team', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: 'João Manuel',
        email: 'joao@mapajuda.ao',
        roleTitle: 'Coordenador de Campo',
      }),
    });
    expect(addMember.status).toBe(201);

    // Logout revokes Better Auth session server-side
    const logout = await apiFetch('/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(logout.status).toBe(200);

    // Revoked token is rejected on protected route
    const afterLogout = await apiFetch('/api/org/team', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: 'Outro',
        email: 'outro@mapajuda.ao',
        roleTitle: 'Voluntário',
      }),
    });
    expect(afterLogout.status).toBe(401);
  });

  it('3. signs in via Better Auth, rejects invalid password, and blocks suspended accounts', async () => {
    const email = `parceiro-${Date.now()}@mapajuda.ao`;

    const reg = await apiFetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Carlos Domingos',
        organizationName: 'Fundação Benguela Viva',
        entityType: 'ong',
        email,
        phone: '+244 924 000 111',
        password: 'PasswordForte99!',
        role: 'ong',
        province: 'Benguela',
        municipality: 'Benguela',
      }),
    });
    expect(reg.status).toBe(201);
    const createdUserId = (reg.json.user as { id: string }).id;

    // Wrong password rejected
    const badLogin = await apiFetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'WrongPassword!' }),
    });
    expect(badLogin.status).toBe(401);

    // Correct password succeeds via Better Auth
    const goodLogin = await apiFetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'PasswordForte99!' }),
    });
    expect(goodLogin.status).toBe(200);
    expect(goodLogin.json.authProvider).toBe('better-auth');
    const orgToken = goodLogin.json.token as string;

    // Admin suspends the account
    const adminLogin = await apiFetch('/api/auth/admin-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: TEST_ENV.ADMIN_PASSCODE }),
    });
    expect(adminLogin.status).toBe(200);
    const adminToken = adminLogin.json.token as string;

    const suspend = await apiFetch(`/api/admin/accounts/${encodeURIComponent(createdUserId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        moderationStatus: 'suspended',
        moderationReason: 'Documentação em verificação',
      }),
    });
    expect(suspend.status).toBe(200);

    // Suspended account cannot sign in or call protected org routes
    const blockedLogin = await apiFetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'PasswordForte99!' }),
    });
    expect(blockedLogin.status).toBe(403);

    const blockedOrgCall = await apiFetch('/api/org/team', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${orgToken}`,
      },
      body: JSON.stringify({
        name: 'Bloqueado',
        email: 'b@mapajuda.ao',
        roleTitle: 'Membro',
      }),
    });
    expect(blockedOrgCall.status).toBe(401);
  });

  it('4. supports native Better Auth /api/auth/sign-up/email + /api/auth/complete-profile flow', async () => {
    const email = `direto-${Date.now()}@mapajuda.ao`;

    const signUp = await apiFetch('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Cooperativa Huambo',
        email,
        password: 'MinhaSenha2026!',
      }),
    });
    expect(signUp.status).toBe(200);
    const token = (signUp.headers.get('set-auth-token') || signUp.json.token) as string;
    expect(token).toBeTruthy();

    const profile = await apiFetch('/api/auth/complete-profile', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: 'Cooperativa Huambo',
        organizationName: 'Cooperativa Agrícola Solidária do Huambo',
        entityType: 'cooperativa',
        role: 'ong',
        phone: '+244 923 555 888',
        province: 'Huambo',
        municipality: 'Huambo',
      }),
    });
    expect(profile.status).toBe(201);
    expect((profile.json.user as { province: string }).province).toBe('Huambo');
  });
});
