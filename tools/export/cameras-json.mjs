/**
 * Radar to'plamini mobil ilova asseti sifatida eksport qiladi.
 *
 * Nega baza emas: ilovaning birinchi versiyasi serversiz ishlaydi — radar bazasi
 * APK ichiga yuklanadi. Bu ikki muammoni bir yo'la hal qiladi:
 *   - trassada internet yo'q (offline talab),
 *   - backend hali tayyor emas.
 * Keyinchalik ilova bazani serverdan delta-sync bilan yangilaydi, lekin bu fayl
 * baribir "zavod holati" bo'lib qoladi.
 *
 * Manba — PostGIS. Ilgari bu skript to'g'ridan-to'g'ri OSM'dan o'qirdi, ammo
 * endi baza bir nechta manbani birlashtiradi (IIV rasmiy ro'yxati + OSM), va
 * dublikatlar `merge-sources.mjs` da tozalanadi. Faqat OSM'dan o'qish rasmiy
 * nuqtalarni ilovaga yetkazmagan bo'lardi.
 *
 * Oldindan bajarilishi kerak:  npm run import:official && npm run import:cameras
 *                              && npm run merge:sources
 *
 *   node tools/export/cameras-json.mjs
 */

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { createPool } from '../lib/db.mjs';
import { ROOT, log } from '../lib/env.mjs';

const OUT_DIR = path.join(ROOT, 'apps', 'mobile', 'assets', 'data');
const OUT_FILE = path.join(OUT_DIR, 'cameras.json');

const CAMERAS_SQL = `
  SELECT id,
         ST_Y(geom::geometry) AS lat,
         ST_X(geom::geometry) AS lon,
         type, maxspeed, direction, bidirectional
    FROM cameras
   WHERE deleted_at IS NULL
     AND status = 'verified'
   ORDER BY id
`;

const ZONES_SQL = `
  SELECT id, maxspeed, ST_AsGeoJSON(geom::geometry) AS geojson
    FROM avg_speed_zones
   WHERE status = 'verified'
   ORDER BY id
`;

/** Manbalar ro'yxati — assetda litsenziya ko'rsatilishi shart. */
const SOURCE_SQL = `
  SELECT DISTINCT source FROM cameras WHERE deleted_at IS NULL ORDER BY source
`;

const SOURCE_LABELS = {
  osm: 'OpenStreetMap (ODbL)',
  official: "IIV rasmiy fotoradar ro'yxati (ochiq ma'lumot)",
  user: 'Foydalanuvchilar',
};

async function main() {
  const pool = createPool();

  log.step("Bazadan o'qilmoqda");
  const [{ rows: cameras }, { rows: zones }, { rows: sources }] = await Promise.all([
    pool.query(CAMERAS_SQL),
    pool.query(ZONES_SQL),
    pool.query(SOURCE_SQL),
  ]);
  await pool.end();

  if (cameras.length === 0) {
    throw new Error(
      "Bazada tasdiqlangan kamera yo'q.\n" +
        '   Avval import qiling:  npm run import:official && npm run import:cameras',
    );
  }
  log.info(`kameralar: ${cameras.length}, kesma zonalari: ${zones.length}`);

  // Fayl hajmi muhim — APK ichiga kiradi va ishga tushishda parse qilinadi.
  // Shuning uchun qisqa kalitlar va faqat ilovaga kerakli maydonlar.
  const payload = {
    version: 1,
    generatedAt: new Date().toISOString(),
    source: sources.map((s) => SOURCE_LABELS[s.source] ?? s.source).join(' + '),
    count: cameras.length,
    cameras: cameras.map((c) => ({
      i: c.id,
      y: Number(Number(c.lat).toFixed(6)), // ~0.1 m aniqlik — bundan ortig'i shovqin
      x: Number(Number(c.lon).toFixed(6)),
      t: c.type,
      s: c.maxspeed ?? null,
      d: c.direction ?? null,
      b: c.bidirectional ? 1 : 0,
    })),
    zones: zones.map((z) => ({
      i: z.id,
      s: z.maxspeed ?? null,
      c: JSON.parse(z.geojson).coordinates.map(([lon, lat]) => [
        Number(lon.toFixed(6)),
        Number(lat.toFixed(6)),
      ]),
    })),
  };

  await mkdir(OUT_DIR, { recursive: true });
  const json = JSON.stringify(payload);
  await writeFile(OUT_FILE, json, 'utf8');

  const withDirection = cameras.filter(
    (c) => c.direction !== null || c.bidirectional,
  ).length;
  const pct = (n) => Math.round((n / cameras.length) * 100);

  log.step('Natija');
  log.ok(`${path.relative(ROOT, OUT_FILE)}`);
  log.info(`kameralar: ${cameras.length}`);
  log.info(`yo'nalishi ma'lum: ${withDirection} (${pct(withDirection)}%)`);
  log.info(`tezlik cheklovi bor: ${cameras.filter((c) => c.maxspeed).length}`);
  log.info(`kesma zonalari: ${zones.length}`);
  log.info(`fayl hajmi: ${(json.length / 1024).toFixed(0)} KB`);
}

main().catch((err) => {
  log.err(err.stack ?? err.message);
  process.exit(1);
});
