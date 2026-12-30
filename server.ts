import 'dotenv/config';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { handleApiRequest } from './src/server/apiHandler.ts';
import { registerLocalPersistence } from './src/server/edgeDb.ts';
import {
  registerLocalBetterAuthPersistence,
  type LocalBetterAuthStore,
} from './src/server/betterAuth.ts';
import { buildDocumentSecurityHeaders } from './src/server/securityHeaders.ts';
import type { RuntimeEnv } from './src/server/edgeAuth.ts';
import type { MapaJudaDatabaseState } from './src/server/seedData.ts';

const DATA_ROOT = path.resolve(process.cwd(), 'data');
const LOCAL_DB_FILE = path.resolve(DATA_ROOT, 'mapajuda-db.json');
const LOCAL_AUTH_FILE = path.resolve(DATA_ROOT, 'better-auth-local.json');

function assertConfinedPath(rootDir: string, targetPath: string): string {
  const normalizedRoot = path.resolve(rootDir);
  const resolved = path.resolve(targetPath);
  if (resolved !== normalizedRoot && !resolved.startsWith(`${normalizedRoot}${path.sep}`)) {
    throw new Error('Caminho fora do diretório de dados autorizado.');
  }
  return resolved;
}

// Local Node.js JSON fallback persistence when NEON_DATABASE_URL is not configured
registerLocalPersistence({
  async load(): Promise<Partial<MapaJudaDatabaseState> | null> {
    try {
      const safeFile = assertConfinedPath(DATA_ROOT, LOCAL_DB_FILE);
      const raw = await fs.readFile(safeFile, 'utf8');
      return JSON.parse(raw) as Partial<MapaJudaDatabaseState>;
    } catch {
      return null;
    }
  },
  async save(state: MapaJudaDatabaseState): Promise<void> {
    const safeDir = assertConfinedPath(DATA_ROOT, DATA_ROOT);
    const safeFile = assertConfinedPath(DATA_ROOT, LOCAL_DB_FILE);
    await fs.mkdir(safeDir, { recursive: true });
    await fs.writeFile(safeFile, JSON.stringify(state, null, 2), 'utf8');
  },
});

registerLocalBetterAuthPersistence({
  async load(): Promise<Partial<LocalBetterAuthStore> | null> {
    try {
      const safeFile = assertConfinedPath(DATA_ROOT, LOCAL_AUTH_FILE);
      const raw = await fs.readFile(safeFile, 'utf8');
      return JSON.parse(raw) as Partial<LocalBetterAuthStore>;
    } catch {
      return null;
    }
  },
  async save(store: LocalBetterAuthStore): Promise<void> {
    const safeDir = assertConfinedPath(DATA_ROOT, DATA_ROOT);
    const safeFile = assertConfinedPath(DATA_ROOT, LOCAL_AUTH_FILE);
    await fs.mkdir(safeDir, { recursive: true });
    await fs.writeFile(safeFile, JSON.stringify(store, null, 2), 'utf8');
  },
});

function getNodeRuntimeEnv(): RuntimeEnv {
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

function buildWebRequest(req: express.Request): Request {
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.headers.host || 'localhost:3000';
  const fullUrl = `${proto}://${host}${req.originalUrl}`;

  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const v of value) headers.append(key, v);
    } else {
      headers.set(key, value);
    }
  }

  const method = req.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  let body: BodyInit | undefined;
  if (hasBody && Buffer.isBuffer(req.body) && req.body.length > 0) {
    body = new Uint8Array(req.body);
  }

  return new Request(fullUrl, {
    method,
    headers,
    body,
  });
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  // Security headers across HTML, static assets, and private routes
  app.use((req, res, next) => {
    const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol;
    const secHeaders = buildDocumentSecurityHeaders(proto === 'https');
    for (const [key, value] of Object.entries(secHeaders)) {
      res.setHeader(key, value);
    }
    const lowerPath = req.path.toLowerCase();
    if (lowerPath.startsWith('/admin') || lowerPath.startsWith('/painel-organizacao')) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
    next();
  });

  // Read raw body for /api/* up to 6mb (supports optional compressed photos/short videos)
  app.use('/api', express.raw({ type: '*/*', limit: '6mb' }), async (req, res) => {
    try {
      const webReq = buildWebRequest(req);
      const webRes = await handleApiRequest(webReq, getNodeRuntimeEnv());

      res.status(webRes.status);
      const headersWithCookies = webRes.headers as Headers & { getSetCookie?: () => string[] };
      const setCookies =
        typeof headersWithCookies.getSetCookie === 'function'
          ? headersWithCookies.getSetCookie()
          : [];

      webRes.headers.forEach((value, key) => {
        if (key.toLowerCase() === 'set-cookie') return;
        res.setHeader(key, value);
      });
      if (setCookies.length > 0) {
        res.setHeader('Set-Cookie', setCookies);
      }

      const buf = Buffer.from(await webRes.arrayBuffer());
      res.send(buf);
    } catch (error) {
      console.error('Express API bridge error:', error);
      res.status(500).json({ error: 'Erro interno no servidor MapaJuda.' });
    }
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MapaJuda server running at http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer();
}

export default createApp();
