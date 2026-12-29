import { ConvexError } from 'convex/values';
import type { Doc, MutationCtx, QueryCtx } from './server';
import type { StaffPermission } from './validation';

export interface AuthContextProfile {
  authUserId: string;
  profile: Doc<'usersProfile'>;
  staff: Doc<'staffAccess'> | null;
  organization: Doc<'organizations'> | null;
}

/**
 * Verifies that an account is in `active` moderation status.
 * Suspended, blocked, or banned accounts are strictly blocked from protected operations.
 */
export function requireActiveAccount(profile: Doc<'usersProfile'>): Doc<'usersProfile'> {
  if (profile.moderationStatus !== 'active') {
    throw new ConvexError({
      code: 'ACCOUNT_RESTRICTED',
      moderationStatus: profile.moderationStatus,
      message:
        profile.moderationStatus === 'banned'
          ? 'Esta conta foi banida permanentemente pela administração.'
          : profile.moderationStatus === 'blocked'
          ? 'Esta conta encontra-se bloqueada.'
          : 'Esta conta encontra-se suspensa temporariamente.',
    });
  }
  return profile;
}

/**
 * Resolves the authenticated identity (issued by Better Auth via `@convex-dev/better-auth`
 * in Phase 4) to the MapaJuda `usersProfile` and enforces active account status strictly on the backend.
 *
 * IMPORTANT (Phase 3 -> Phase 4 boundary):
 * No provisional or mock auth tokens are accepted here; `ctx.auth.getUserIdentity()` relies
 * exclusively on signed JWT identities validated by the Convex runtime.
 */
export async function getAuthenticatedContext(
  ctx: QueryCtx | MutationCtx
): Promise<AuthContextProfile | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;

  const authUserId = identity.subject;
  const profile = await ctx.db
    .query('usersProfile')
    .withIndex('by_auth_user_id', (q) => q.eq('authUserId', authUserId))
    .unique();

  if (!profile) return null;

  requireActiveAccount(profile);

  const [staff, organization] = await Promise.all([
    ctx.db
      .query('staffAccess')
      .withIndex('by_user_profile', (q) => q.eq('userProfileId', profile._id))
      .unique(),
    ctx.db
      .query('organizations')
      .withIndex('by_owner_user_id', (q) => q.eq('ownerUserId', profile._id))
      .unique(),
  ]);

  return {
    authUserId,
    profile,
    staff: staff && staff.status === 'active' ? staff : null,
    organization: organization ?? null,
  };
}

/**
 * Requires an authenticated, active MapaJuda user session.
 */
export async function requireAuth(
  ctx: QueryCtx | MutationCtx
): Promise<AuthContextProfile> {
  const authCtx = await getAuthenticatedContext(ctx);
  if (!authCtx) {
    throw new ConvexError({
      code: 'UNAUTHORIZED',
      message: 'Autenticação obrigatória para realizar esta operação.',
    });
  }
  requireActiveAccount(authCtx.profile);
  return authCtx;
}

export const requireAuthenticatedContext = requireAuth;

export function isSuperAdmin(authCtx: AuthContextProfile): boolean {
  if (authCtx.profile.role === 'super_admin') return true;
  return Boolean(
    authCtx.staff &&
      authCtx.staff.status === 'active' &&
      authCtx.staff.accessLevel === 'super_admin'
  );
}

export function hasStaffPermission(
  authCtx: AuthContextProfile,
  permission: StaffPermission
): boolean {
  if (isSuperAdmin(authCtx)) return true;
  if (!authCtx.staff || authCtx.staff.status !== 'active') return false;
  return authCtx.staff.permissions.includes(permission);
}

/**
 * Enforces explicit granular staff RBAC strictly on the backend.
 * An analyst with only `['dashboard', 'analytics']` cannot execute mutations or super-admin operations.
 */
export async function requireStaffPermission(
  ctx: QueryCtx | MutationCtx,
  permission: StaffPermission
): Promise<AuthContextProfile> {
  const authCtx = await requireAuth(ctx);
  if (!hasStaffPermission(authCtx, permission)) {
    throw new ConvexError({
      code: 'FORBIDDEN',
      permission,
      message: 'Não tem permissão administrativa para executar esta operação.',
    });
  }
  return authCtx;
}

/**
 * Restricts critical operations exclusively to active Super Administrators.
 */
export async function requireSuperAdmin(
  ctx: QueryCtx | MutationCtx
): Promise<AuthContextProfile> {
  const authCtx = await requireAuth(ctx);
  if (!isSuperAdmin(authCtx)) {
    throw new ConvexError({
      code: 'FORBIDDEN',
      message: 'Operação reservada ao Super Administrador.',
    });
  }
  return authCtx;
}

/**
 * Enforces that an institutional account is active AND explicitly approved & verified
 * by an administrator before assuming/resolving cases, managing org team, or publishing campaigns.
 */
export async function requireApprovedOrg(
  ctx: QueryCtx | MutationCtx
): Promise<{ authCtx: AuthContextProfile; organization: Doc<'organizations'> }> {
  const authCtx = await requireAuth(ctx);
  if (!authCtx.organization) {
    throw new ConvexError({
      code: 'FORBIDDEN',
      message: 'Apenas organizações registadas podem aceder a esta área.',
    });
  }
  if (
    authCtx.organization.approvalStatus !== 'approved' ||
    !authCtx.organization.verified
  ) {
    throw new ConvexError({
      code: 'ORG_PENDING_APPROVAL',
      approvalStatus: authCtx.organization.approvalStatus,
      message:
        authCtx.organization.approvalStatus === 'rejected'
          ? 'O pedido de registo desta organização foi recusado pela administração.'
          : 'A sua organização ainda aguarda aprovação administrativa antes de operar.',
    });
  }
  return { authCtx, organization: authCtx.organization };
}

export const requireApprovedOrganization = requireApprovedOrg;

export async function writeAuditLog(
  ctx: MutationCtx,
  entry: {
    actorUserId?: string;
    actorName: string;
    actorRole: string;
    action: string;
    entity: string;
    entityId: string;
    details: string;
    outcome?: 'success' | 'denied' | 'error';
    ipHash?: string;
  }
): Promise<void> {
  await ctx.db.insert('auditLogs', {
    actorUserId: entry.actorUserId,
    actorName: entry.actorName,
    actorRole: entry.actorRole,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId,
    details: entry.details,
    outcome: entry.outcome ?? 'success',
    ipHash: entry.ipHash,
    createdAt: Date.now(),
  });
}
