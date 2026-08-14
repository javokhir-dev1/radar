/**
 * IIV rasmiy fotoradar ro'yxatini PostGIS ga yozadi.
 *
 * Yig'ish mantiqi `dataset.mjs` da — bu fayl faqat bazaga yozish bilan shug'ullanadi.
 *
 *   node tools/official/import-cameras.mjs [--fresh] [--dry-run]
 *
 *   --fresh    keshni chetlab o'tib, ArcGIS servisidan qaytadan yuklaydi
 *   --dry-run  bazaga yozmaydi, faqat ma'lumot sifatini ko'rsatadi
 *
 * Rasmiy manba `status='verified'` bilan yoziladi: bu e'lon qilingan ro'yxat,
 * foydalanuvchi tasdig'iga muhtoj emas. Foydalanuvchi tuzatgan yozuvlar
 * (source <> 'official') qayta import paytida tegilmaydi.
 */

import { pathToFileURL } from 'node:url';

import { createPool, withTransaction } from '../lib/db.mjs';
import { log } from '../lib/env.mjs';
import { REGIONS } from '../data/regions.mjs';
import { buildCameras, fetchOfficialGeoJson } from './dataset.mjs';

const fresh = process.argv.includes('--fresh');
const dryRun = process.argv.includes('--dry-run');

function reportQuality(cameras, stats) {
  const pct = (n) => (stats.cameras ? Math.round((n / stats.cameras) * 100) : 0);
  const withRegion = cameras.filter((c) => c.regionCode).length;
  const byType = new Map();
  for (const c of cameras) byType.set(c.type, (byType.get(c.type) ?? 0) + 1);

  log.step("Ma'lumot sifati");
  log.info(`manbadagi yozuvlar:              ${stats.features}`);
  log.info(`bir koordinataga birlashtirildi: ${stats.merged}`);
  log.ok(`ogohlantirish nuqtalari:         ${stats.cameras}`);
  for (const [type, n] of [...byType].sort((a, b) => b[1] - a[1])) {
    log.info(`  ${type}: ${n}`);
  }
  log.info(`viloyati aniqlandi:              ${withRegion} (${pct(withRegion)}%)`);

  if (stats.skippedNoGeom) {
    log.warn(`geometriyasi yo'q, tashlandi:    ${stats.skippedNoGeom}`);
  }
  for (const [raw, n] of stats.unmatchedRegions) {
    log.warn(`viloyat nomi tanilmadi: ${JSON.stringify(raw)} (${n} ta)`);
  }
  log.warn(
    "Manbada tezlik chegarasi ham, yo'nalish ham yo'q —\n" +
      "   maxspeed va direction NULL qoladi. Ularni OSM importi to'ldiradi.",
  );
}

/** region_code FK uchun viloyat qatorlari mavjudligini kafolatlaydi. */
async function ensureRegions(db) {
  const { rowCount } = await db.query(
    `INSERT INTO regions (code, name_uz, name_ru)
     SELECT * FROM unnest($1::text[], $2::text[], $3::text[])
     ON CONFLICT (code) DO NOTHING`,
    [
      REGIONS.map((r) => r.code),
      REGIONS.map((r) => r.name_uz),
      REGIONS.map((r) => r.name_ru),
    ],
  );
  if (rowCount) log.info(`viloyat qatori qo'shildi: ${rowCount} (geometriyasiz)`);
}

async function writeCameras(db, cameras) {
  let inserted = 0;
  let updated = 0;
  let skipped = 0;

  for (const c of cameras) {
    const { rows } = await db.query(
      `INSERT INTO cameras (
         geom, type, status, source, external_id, region_code, name, note
       ) VALUES (
         ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
         $3, 'verified', 'official', $4, $5, $6, $7
       )
       ON CONFLICT (source, external_id) WHERE external_id IS NOT NULL
       DO UPDATE SET
         geom        = EXCLUDED.geom,
         type        = EXCLUDED.type,
         status      = EXCLUDED.status,
         region_code = EXCLUDED.region_code,
         name        = EXCLUDED.name,
         note        = EXCLUDED.note,
         deleted_at  = NULL
       RETURNING (xmax = 0) AS inserted`,
      [c.lon, c.lat, c.type, c.externalId, c.regionCode, c.name, c.note],
    );

    if (rows.length === 0) skipped++;
    else if (rows[0].inserted) inserted++;
    else updated++;
  }

  log.ok(
    `rasmiy kameralar — qo'shildi: ${inserted}, yangilandi: ${updated}` +
      (skipped ? `, tegilmadi: ${skipped}` : ''),
  );
}

/**
 * Manbadan chiqib ketgan nuqtalarni belgilaydi.
 * O'chirmaymiz: mobil ilova delta-sync qiladi, yozuv `deleted_at` bilan qolishi kerak.
 */
async function markRemoved(db, cameras) {
  // Bo'sh ro'yxat bilan chaqirilsa hamma yozuv o'chirilgan deb belgilanardi.
  if (cameras.length === 0) return;

  const { rowCount } = await db.query(
    `UPDATE cameras
        SET deleted_at = now()
      WHERE source = 'official'
        AND deleted_at IS NULL
        AND external_id <> ALL($1::text[])`,
    [cameras.map((c) => c.externalId)],
  );
  if (rowCount) log.info(`manbadan chiqib ketgan, belgilandi: ${rowCount}`);
}

async function main() {
  log.step('Rasmiy (IIV) ro\'yxati yig\'ilmoqda');
  const geojson = await fetchOfficialGeoJson({ fresh });
  const { cameras, stats } = buildCameras(geojson);
  reportQuality(cameras, stats);

  if (dryRun) {
    log.warn(
      '\n--dry-run: bazaga hech nima yozilmadi.\n' +
        '   Haqiqiy import uchun:  npm run infra:up && npm run db:migrate && npm run import:official',
    );
    return;
  }

  const pool = createPool();

  log.step('Bazaga yozilmoqda');
  await withTransaction(pool, async (db) => {
    await ensureRegions(db);
    await writeCameras(db, cameras);
    await markRemoved(db, cameras);
  });

  log.step('Bazadagi yakuniy holat');
  const { rows } = await pool.query(
    `SELECT source, type, count(*)::int AS n
       FROM cameras WHERE deleted_at IS NULL
      GROUP BY source, type ORDER BY source, n DESC`,
  );
  for (const r of rows) log.info(`${r.source} / ${r.type}: ${r.n}`);

  await pool.end();
}

// Faqat to'g'ridan-to'g'ri ishga tushirilganda bajariladi.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((err) => {
    log.err(err.stack ?? err.message);
    process.exit(1);
  });
}
