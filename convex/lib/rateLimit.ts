import { ConvexError } from 'convex/values';
import type { MutationCtx } from './server';
import { cleanText, sha256Hex } from './validation';

export type RateLimitAction =
  | 'create_request'
  | 'safety_report'
  | 'pin_confirm'
  | 'org_register'
  | 'auth_login'
  | 'auth_recovery'
  | 'admin_op'
  | 'attachment_upload'
  | 'spam_report'
  | 'join_group'
  | 'donation_pledge'
  | 'volunteer_reg'
  | 'apply_task'
  | 'visit';

export interface RateLimitPreset {
  limit: number;
  windowMs: number;
  errorMessage: string;
}

/**
 * Action-specific sliding/fixed window defaults.
 * Limits are intentionally generous enough for legitimate citizens behind shared
 * mobile/NAT connections in Angola while blocking automated abuse and brute force.
 */
export const RATE_LIMIT_PRESETS: Record<RateLimitAction, RateLimitPreset> = {
  create_request: {
    limit: 20,
    windowMs: 60 * 60 * 1000,
    errorMessage: 'Limite temporário de pedidos atingido. Aguarde alguns minutos e tente novamente.',
  },
  safety_report: {
    limit: 15,
    windowMs: 60 * 60 * 1000,
    errorMessage: 'Limite temporário de denúncias atingido. Tente novamente mais tarde.',
  },
  pin_confirm: {
    limit: 6,
    windowMs: 15 * 60 * 1000,
    errorMessage: 'Demasiadas tentativas de confirmação de PIN. Tente novamente em 15 minutos.',
  },
  org_register: {
    limit: 5,
    windowMs: 60 * 60 * 1000,
    errorMessage: 'Limite temporário de registos institucionais atingido. Tente novamente mais tarde.',
  },
  auth_login: {
    limit: 10,
    windowMs: 15 * 60 * 1000,
    errorMessage: 'Demasiadas tentativas de início de sessão. Aguarde 15 minutos.',
  },
  auth_recovery: {
    limit: 4,
    windowMs: 60 * 60 * 1000,
    errorMessage: 'Demasiados pedidos de recuperação de conta. Aguarde 1 hora.',
  },
  admin_op: {
    limit: 120,
    windowMs: 60 * 1000,
    errorMessage: 'Ritmo de operações administrativas temporariamente limitado. Aguarde instantes.',
  },
  attachment_upload: {
    limit: 20,
    windowMs: 60 * 60 * 1000,
    errorMessage: 'Limite temporário de carregamento de anexos atingido. Tente novamente mais tarde.',
  },
  spam_report: {
    limit: 1,
    windowMs: 24 * 60 * 60 * 1000,
    errorMessage: 'Já sinalizou este registo recentemente.',
  },
  join_group: {
    limit: 1,
    windowMs: 24 * 60 * 60 * 1000,
    errorMessage: 'A sua participação neste grupo já foi registada.',
  },
  donation_pledge: {
    limit: 10,
    windowMs: 60 * 60 * 1000,
    errorMessage: 'Limite temporário de intenções de doação atingido.',
  },
  volunteer_reg: {
    limit: 5,
    windowMs: 60 * 60 * 1000,
    errorMessage: 'Limite temporário de inscrições de voluntariado atingido.',
  },
  apply_task: {
    limit: 1,
    windowMs: 24 * 60 * 60 * 1000,
    errorMessage: 'Já se candidatou a esta missão.',
  },
  visit: {
    limit: 120,
    windowMs: 60 * 60 * 1000,
    errorMessage: 'Limite temporário de eventos de visita atingido.',
  },
};

export interface RateLimitOptions {
  bucketKey: string;
  limit: number;
  windowMs: number;
  errorMessage?: string;
}

/**
 * Builds a privacy-preserving hashed bucket key.
 * Combining action + scope (e.g. entityId or client session fingerprint) avoids
 * punishing unrelated citizens sharing the same ISP/CGNAT gateway in Angola.
 */
export async function buildRateLimitBucketKey(
  action: RateLimitAction,
  subjectKey?: string,
  scopeKey?: string
): Promise<string> {
  const safeSubject = cleanText(subjectKey, 120) || 'public-anon';
  const safeScope = cleanText(scopeKey, 120) || 'global';
  const digest = (await sha256Hex(`${action}|${safeScope}|${safeSubject}`)).slice(0, 28);
  return `${action}:${digest}`;
}

/**
 * Persistent, database-backed rate limiter stored in the Convex `rateLimits` table.
 */
export async function enforceRateLimit(
  ctx: MutationCtx,
  options: RateLimitOptions
): Promise<{ remaining: number; resetAt: number }> {
  const now = Date.now();
  const safeLimit = Math.max(1, Math.floor(options.limit));
  const safeWindowMs = Math.max(1_000, Math.floor(options.windowMs));

  const existing = await ctx.db
    .query('rateLimits')
    .withIndex('by_bucket_key', (q) => q.eq('bucketKey', options.bucketKey))
    .unique();

  if (!existing || existing.expiresAt <= now) {
    const expiresAt = now + safeWindowMs;
    if (existing) {
      await ctx.db.patch(existing._id, {
        windowStart: now,
        count: 1,
        expiresAt,
      });
    } else {
      await ctx.db.insert('rateLimits', {
        bucketKey: options.bucketKey,
        windowStart: now,
        count: 1,
        expiresAt,
      });
    }
    return { remaining: safeLimit - 1, resetAt: expiresAt };
  }

  if (existing.count >= safeLimit) {
    throw new ConvexError({
      code: 'RATE_LIMITED',
      message:
        options.errorMessage ||
        'Limite temporário de pedidos atingido. Aguarde alguns minutos antes de tentar novamente.',
      retryAfterMs: Math.max(1_000, existing.expiresAt - now),
    });
  }

  const nextCount = existing.count + 1;
  await ctx.db.patch(existing._id, { count: nextCount });
  return {
    remaining: Math.max(0, safeLimit - nextCount),
    resetAt: existing.expiresAt,
  };
}

/**
 * Convenience helper applying action presets with SHA-256 hashed composite keys.
 */
export async function enforceActionRateLimit(
  ctx: MutationCtx,
  action: RateLimitAction,
  subjectKey?: string,
  scopeKey?: string,
  overrides?: Partial<RateLimitPreset>
): Promise<{ remaining: number; resetAt: number }> {
  const preset = RATE_LIMIT_PRESETS[action];
  const bucketKey = await buildRateLimitBucketKey(action, subjectKey, scopeKey);
  return enforceRateLimit(ctx, {
    bucketKey,
    limit: overrides?.limit ?? preset.limit,
    windowMs: overrides?.windowMs ?? preset.windowMs,
    errorMessage: overrides?.errorMessage ?? preset.errorMessage,
  });
}
