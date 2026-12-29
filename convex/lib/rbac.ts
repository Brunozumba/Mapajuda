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
 * Resolves the authenticated Better Auth identity to the MapaJuda `usersProfile`
 * and enforces moderation status (suspended/blocked/banned) strictly on the backend.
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

export async function requireAuthenticatedContext(
  ctx: QueryCtx | MutationCtx
): Promise<AuthContextProfile> {
  const authCtx = await getAuthenticatedContext(ctx);
  if (!authCtx) {
    throw new ConvexError({
      code: 'UNAUTHORIZED',
      message: 'Autenticação obrigatória para realizar esta operação.',
    });
  }
  return authCtx;
}

export function isSuperAdmin(authCtx: AuthContextProfile): boolean {
  if (authCtx.profile.role === 'super_admin') return true;
  return Boolean(authCtx.staff && authCtx.staff.accessLevel === 'super_admin');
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
 * Enforces granular internal staff RBAC strictly on the backend.
 * Fixes the audit finding where read-only analysts could call admin mutation endpoints.
 */
export async function requireStaffPermission(
  ctx: QueryCtx | MutationCtx,
  permission: StaffPermission
): Promise<AuthContextProfile> {
  const authCtx = await requireAuthenticatedContext(ctx);
  if (!hasStaffPermission(authCtx, permission)) {
    throw new ConvexError({
      code: 'FORBIDDEN',
      message: 'Não tem permissão administrativa para executar esta operação.',
    });
  }
  return authCtx;
}

export async function requireSuperAdmin(
  ctx: QueryCtx | MutationCtx
): Promise<AuthContextProfile> {
  const authCtx = await requireAuthenticatedContext(ctx);
  if (!isSuperAdmin(authCtx)) {
    throw new ConvexError({
      code: 'FORBIDDEN',
      message: 'Operação reservada ao Super Administrador.',
    });
  }
  return authCtx;
}

/**
 * Enforces that an organization is explicitly approved and verified by an administrator
 * before assuming/resolving cases, managing org team, or publishing official campaigns.
 */
export async function requireApprovedOrganization(
  ctx: QueryCtx | MutationCtx
): Promise<{ authCtx: AuthContextProfile; organization: Doc<'organizations'> }> {
  const authCtx = await requireAuthenticatedContext(ctx);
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
    ipHash: entry.ipHash,
    createdAt: Date.now(),
  });
}
