import type { D1Database } from '@cloudflare/workers-types';

export function getDatabase(db: D1Database) {
  return db;
}
