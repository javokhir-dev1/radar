/**
 * Oddiy migratsiya yuruvchi: db/migrations/*.sql fayllarini nom tartibida
 * bir marta bajaradi va schema_migrations jadvalida belgilab boradi.
 *
 *   node tools/db/migrate.mjs           — kutilayotgan migratsiyalarni bajaradi
 *   node tools/db/migrate.mjs --status  — holatni ko'rsatadi, hech nima o'zgartirmaydi
 *   node tools/db/migrate.mjs --reset   — public sxemani BUTUNLAY o'chiradi (faqat lokal)
 */

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';

import { createPool, isLocalDatabase, withTransaction } from '../lib/db.mjs';
import { ROOT, log } from '../lib/env.mjs';

const MIGRATIONS_DIR = path.join(ROOT, 'db', 'migrations');

const args = new Set(process.argv.slice(2));
const doReset = args.has('--reset');
const statusOnly = args.has('--status');

async function ensureMigrationsTable(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name        TEXT PRIMARY KEY,
      applied_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
}

async function confirmReset() {
  if (!isLocalDatabase()) {
    log.err(
      "--reset faqat lokal ma'lumotlar bazasida ishlaydi.\n" +
        `   Joriy DATABASE_URL lokal emas. Xavfsizlik uchun to'xtatildi.`,
    );
    process.exit(1);
  }
  if (args.has('--yes')) return;

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(
    "\n⚠  BU AMAL 'public' SXEMASINI VA UNDAGI BARCHA MA'LUMOTNI O'CHIRADI.\n" +
      "   Davom etish uchun 'ha' deb yozing: ",
  );
  rl.close();
  if (answer.trim().toLowerCase() !== 'ha') {
    log.info('Bekor qilindi.');
    process.exit(0);
  }
}

async function main() {
  const pool = createPool();

  try {
    await pool.query('SELECT 1');
  } catch (err) {
    log.err(
      "Ma'lumotlar bazasiga ulanib bo'lmadi.\n" +
        '   Konteynerlar ishlayaptimi?   npm run infra:up\n' +
        `   Xato: ${err.message}`,
    );
    process.exit(1);
  }

  if (doReset) {
    await confirmReset();
    log.step("public sxemasi o'chirilmoqda...");
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    log.ok('sxema tozalandi');
  }

  await ensureMigrationsTable(pool);

  const files = (await readdir(MIGRATIONS_DIR))
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const { rows } = await pool.query('SELECT name FROM schema_migrations');
  const applied = new Set(rows.map((r) => r.name));

  if (statusOnly) {
    log.step('Migratsiyalar holati');
    for (const f of files) {
      console.log(`   ${applied.has(f) ? '✔' : '·'}  ${f}`);
    }
    await pool.end();
    return;
  }

  const pending = files.filter((f) => !applied.has(f));
  if (pending.length === 0) {
    log.ok("Barcha migratsiyalar allaqachon qo'llangan.");
    await pool.end();
    return;
  }

  for (const file of pending) {
    log.step(`qo'llanmoqda: ${file}`);
    const sql = await readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
    // Har bir migratsiya o'z tranzaksiyasida — yarim bajarilgan holat qolmaydi.
    await withTransaction(pool, async (client) => {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
    });
    log.ok(file);
  }

  log.ok(`\n${pending.length} ta migratsiya qo'llandi.`);
  await pool.end();
}

main().catch((err) => {
  log.err(err.stack ?? err.message);
  process.exit(1);
});
