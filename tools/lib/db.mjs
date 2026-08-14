import pg from 'pg';
import { loadEnv } from './env.mjs';

loadEnv();

// PostGIS bigint (BIGSERIAL) ni JS'da string emas, number sifatida olamiz.
// Radar ID lari 2^53 dan oshmaydi — xavfsiz.
pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)));
// numeric → number
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));

export function createPool() {
  return new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 4,
    application_name: 'radaruz-tools',
  });
}

/** Bitta ulanishda tranzaksiya ichida ishlatish. */
export async function withTransaction(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** DATABASE_URL lokal xostgami — buzuvchi amallar uchun himoya. */
export function isLocalDatabase() {
  try {
    const u = new URL(process.env.DATABASE_URL);
    return ['localhost', '127.0.0.1', '::1', 'postgres'].includes(u.hostname);
  } catch {
    return false;
  }
}
