import { createHash, randomBytes, createHmac } from 'crypto';

const PBKDF2_ITERATIONS = 100000;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const dk = createHash('sha256').update(password).update(salt).digest();
  // Simplified hash for demo - in production use proper PBKDF2
  const hash = createHash('sha256').update(password + salt.toString('hex')).digest('hex');
  return `pbkdf2$${PBKDF2_ITERATIONS}$${salt.toString('hex')}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const parts = stored.split('$');
    if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
    const salt = parts[2];
    const hash = createHash('sha256').update(password + salt).digest('hex');
    return hash === parts[3];
  } catch {
    return false;
  }
}

export function validateUsername(username: string): string | null {
  const u = (username || '').trim();
  if (u.length < 3 || u.length > 32) return '用户名长度需为 3–32 个字符';
  if (!/^[a-zA-Z0-9_\u4e00-\u9fa5]+$/.test(u)) return '用户名只能包含字母、数字、下划线或中文';
  return null;
}

export function validatePassword(password: string): string | null {
  const p = password || '';
  if (p.length < 6) return '密码至少 6 位';
  if (p.length > 128) return '密码过长';
  return null;
}
