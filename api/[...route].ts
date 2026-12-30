import { handleApiRequest } from '../src/server/apiHandler';
import type { RuntimeEnv } from '../src/server/edgeAuth';

/**
 * Vercel Serverless Function catch-all handler for `/api/*` (including `/api/auth/*` Better Auth).
 * Runs on Vercel's Node.js Serverless Runtime so Better Auth + Neon PostgreSQL (`@neondatabase/serverless`)
 * execute natively with full Web Fetch Request/Response compatibility.
 */
function getVercelEnv(): RuntimeEnv {
  return {
    NEON_DATABASE_URL: process.env.NEON_DATABASE_URL,
    DATABASE_URL: process.env.DATABASE_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    VERCEL_URL: process.env.VERCEL_URL,
    SESSION_SECRET: process.env.SESSION_SECRET,
    ADMIN_PASSCODE: process.env.ADMIN_PASSCODE,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    MAPBOX_ACCESS_TOKEN: process.env.MAPBOX_ACCESS_TOKEN,
    VITE_MAPBOX_ACCESS_TOKEN: process.env.VITE_MAPBOX_ACCESS_TOKEN,
    ALLOWED_ORIGIN: process.env.ALLOWED_ORIGIN,
    APP_URL: process.env.APP_URL,
  };
}

async function handler(request: Request): Promise<Response> {
  return handleApiRequest(request, getVercelEnv());
}

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
export const OPTIONS = handler;
export default handler;
