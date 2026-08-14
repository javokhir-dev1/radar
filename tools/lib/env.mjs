import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);

/** .env ni yuklaydi (bo'lmasa .env.example dagi defaultlar bilan davom etadi). */
export function loadEnv() {
  const envPath = path.join(ROOT, '.env');
  if (existsSync(envPath)) {
    process.loadEnvFile(envPath);
  }
  if (!process.env.DATABASE_URL) {
    process.env.DATABASE_URL =
      'postgres://radaruz:radaruz_dev_parol@localhost:5432/radaruz';
    console.warn(
      '⚠  .env topilmadi — standart lokal DATABASE_URL ishlatilmoqda.\n' +
        '   Nusxa oling:  copy .env.example .env',
    );
  }
}

export const log = {
  info: (...a) => console.log('  ', ...a),
  step: (...a) => console.log('\n▶', ...a),
  ok: (...a) => console.log('✔', ...a),
  warn: (...a) => console.warn('⚠', ...a),
  err: (...a) => console.error('✖', ...a),
};
