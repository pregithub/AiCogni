import type { D1Database } from '@cloudflare/workers-types';

const SESSION_TTL_DAYS = 30;

export function extractToken(request: Request): string | null {
  const auth = request.headers.get('Authorization') || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  
  const cookie = request.headers.get('Cookie') || '';
  const match = cookie.match(/(?:^|;\s*)aicogni_token=([^;]+)/);
  if (match) return match[1];
  
  const url = new URL(request.url);
  return url.searchParams.get('token');
}

export async function createSession(db: D1Database, userId: string): Promise<string> {
  const token = crypto.randomUUID() + crypto.randomUUID();
  const expires = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').bind(token, userId, expires).run();
  return token;
}

export async function destroySession(db: D1Database, token: string): Promise<void> {
  if (!token) return;
  await db.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
}

export async function destroyUserSessions(db: D1Database, userId: string): Promise<void> {
  await db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run();
}

export async function getCurrentUser(db: D1Database, request: Request): Promise<any> {
  const token = extractToken(request);
  if (!token) return null;
  
  const now = new Date().toISOString();
  const result = await db.prepare(`
    SELECT u.* FROM users u
    JOIN sessions s ON s.user_id = u.id
    WHERE s.token = ? AND s.expires_at > ?
  `).bind(token, now).first();
  
  return result || null;
}
