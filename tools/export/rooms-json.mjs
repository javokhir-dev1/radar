/**
 * Chat xonalari ro'yxatini mobil ilova asseti sifatida eksport qiladi.
 *
 * Ro'yxat `tools/data/` da bitta joyda turadi — baza seedi ham, ilova ham
 * o'sha manbadan oladi, shuning uchun ikkisi bir-biridan uzoqlashib ketmaydi.
 *
 *   node tools/export/rooms-json.mjs
 */

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { ROOT, log } from '../lib/env.mjs';
import { REGIONS } from '../data/regions.mjs';
import { ROUTES } from '../data/routes.mjs';

const OUT_DIR = path.join(ROOT, 'apps', 'mobile', 'assets', 'data');
const OUT_FILE = path.join(OUT_DIR, 'rooms.json');

async function main() {
  const payload = {
    version: 1,
    generatedAt: new Date().toISOString(),
    rooms: [
      ...REGIONS.map((r, i) => ({
        kind: 'region',
        slug: r.code,
        titleUz: r.name_uz,
        titleRu: r.name_ru,
        sortOrder: 100 + i,
      })),
      ...ROUTES.map((r) => ({
        kind: 'route',
        slug: r.slug,
        titleUz: r.title_uz,
        titleRu: r.title_ru,
        sortOrder: r.sort_order,
      })),
    ],
  };

  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(OUT_FILE, JSON.stringify(payload), 'utf8');

  log.ok(path.relative(ROOT, OUT_FILE));
  log.info(`viloyat xonalari: ${REGIONS.length}`);
  log.info(`trassa xonalari: ${ROUTES.length}`);
}

main().catch((err) => {
  log.err(err.stack ?? err.message);
  process.exit(1);
});
