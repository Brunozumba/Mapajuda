import { handleApiRequest } from '../src/server/apiHandler';
import type { RuntimeEnv } from '../src/server/edgeAuth';

// Runs natively on Vercel Edge Runtime (also compatible with Vercel Serverless)
export const config = {
  runtime: 'edge',
};

function getVercelEnv(): RuntimeEnv {
  const raw = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env;
  return {
    NEON_DATABASE_URL: raw?.NEON_DATABASE_URL,
    DATABASE_URL: raw?.DATABASE_URL,
    SESSION_SECRET: raw?.SESSION_SECRET,
    ADMIN_PASSCODE: raw?.ADMIN_PASSCODE,
    MAPBOX_ACCESS_TOKEN: raw?.MAPBOX_ACCESS_TOKEN,
    VITE_MAPBOX_ACCESS_TOKEN: raw?.VITE_MAPBOX_ACCESS_TOKEN,
    ALLOWED_ORIGIN: raw?.ALLOWED_ORIGIN,
    APP_URL: raw?.APP_URL,
  };
}

async function handler(request: Request): Promise<Response> {
  return handleApiRequest(request, getVercelEnv());
}

export const GET = handler;
export const POST = handler;
export const PATCH = handler;
export const DELETE = handler;
export const OPTIONS = handler;
export default handler;
