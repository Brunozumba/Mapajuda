import { handleApiRequest } from '../../src/server/apiHandler';
import type { RuntimeEnv } from '../../src/server/edgeAuth';

interface CloudflarePagesContext {
  request: Request;
  env: RuntimeEnv;
}

/**
 * Cloudflare Pages Functions catch-all handler for /api/*
 * Uses 100% Edge-safe Web Crypto + @neondatabase/serverless HTTP driver (zero TCP sockets).
 */
export async function onRequest(context: CloudflarePagesContext): Promise<Response> {
  return handleApiRequest(context.request, context.env || {});
}
