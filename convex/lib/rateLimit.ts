import { ConvexError } from 'convex/values';
import type { MutationCtx } from './server';

export interface RateLimitOptions {
  bucketKey: string;
  limit: number;
  windowMs: number;
  errorMessage?: string;
}

/**
 * Persistent, database-backed rate limiter stored in the Convex `rateLimits` table.
 * Replaces the legacy in-memory Map so limits survive cold starts and distributed instances.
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
