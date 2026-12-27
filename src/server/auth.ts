import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { AccountRole, AccountUser } from '../types/index.ts';

const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

export interface AuthSession {
  token: string;
  userId: string;
  role: AccountRole;
  name: string;
  email: string;
  createdAt: number;
}

const activeSessions = new Map<string, AuthSession>();

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const storedBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}

export function verifyPlainSecret(candidate: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export function issueSession(user: Pick<AccountUser, 'id' | 'role' | 'name' | 'email'>): AuthSession {
  const raw = crypto.randomBytes(24).toString('hex');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${raw}:${user.id}:${user.role}`)
    .digest('hex')
    .slice(0, 24);
  const token = `${raw}.${sig}`;
  const session: AuthSession = {
    token,
    userId: user.id,
    role: user.role,
    name: user.name,
    email: user.email,
    createdAt: Date.now(),
  };
  activeSessions.set(token, session);
  return session;
}

export function revokeSession(token: string): void {
  activeSessions.delete(token);
}

export function getSessionFromRequest(req: Request): AuthSession | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  if (!token) return null;
  const session = activeSessions.get(token);
  if (!session) return null;
  // Expire sessions after 24 hours
  if (Date.now() - session.createdAt > 24 * 60 * 60 * 1000) {
    activeSessions.delete(token);
    return null;
  }
  return session;
}

export interface AuthedRequest extends Request {
  session?: AuthSession;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const session = getSessionFromRequest(req);
  if (!session) {
    res.status(401).json({ error: 'Inicie sessão para continuar.' });
    return;
  }
  req.session = session;
  next();
}

export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  const session = getSessionFromRequest(req);
  if (!session) {
    res.status(401).json({ error: 'Autenticação de administrador necessária.' });
    return;
  }
  if (session.role !== 'admin') {
    res.status(403).json({ error: 'Acesso restrito a administradores.' });
    return;
  }
  req.session = session;
  next();
}
