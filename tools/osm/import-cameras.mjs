/**
 * OSM radar to'plamini PostGIS ga yozadi.
 *
 * Yig'ish mantiqi `dataset.mjs` da — bu fayl faqat bazaga yozish bilan shug'ullanadi.
 *
 *   node tools/osm/import-cameras.mjs [--fresh] [--dry-run]
 *
 *   --fresh    keshni chetlab o'tib, Overpass'dan qaytadan yuklaydi
 *   --dry-run  bazaga yozmaydi, faqat ma'lumot sifatini ko'rsatadi
 *              (Docker/PostGIS hali ko'tarilmagan bo'lsa foydali)
 */

import { pathToFileURL } from 'node:url';

import { createPool, withTransaction } from '../lib/db.mjs';
import { log } from '../lib/env.mjs';
import { fetchCameraDataset, toLineWkt } from './dataset.mjs';

const fresh = process.argv.includes('--fresh');
const dryRun = process.argv.includes('--dry-run');

function reportQuality(stats) {
  const pct = (n) => (stats.total ? Math.round((n / stats.total) * 100) : 0);

  log.step("Ma'lumot sifati");
  log.info(`kameralar: ${stats.total}`);
  log.info(`  yo'nalish  — direction tegidan:  ${stats.directionFromTag} (${pct(stats.directionFromTag)}%)`);
  log.info(`  yo'nalish  — relationlardan:    +${stats.directionFromRelation}`);
  log.ok(`  jami yo'nalishi ma'lum:           ${stats.directionKnown} (${pct(stats.directionKnown)}%)`);
  log.info(`svetofor nazorati deb belgilandi:  ${stats.redLight}`);

  if (stats.relationsWithoutDirection) {
    log.info(`yetarli a'zosi yo'q relationlar:   ${stats.relationsWithoutDirection}`);
  }

  if (stats.zones === 0) {
    log.warn(
      "OSM'da O'zbekiston uchun kesma (o'rtacha tezlik) zonalari YO'Q —\n" +
        '   enforcement relationlari nuqtaviy kameralarga tegishli.\n' +
        "   O'rtacha tezlik funksiyasi uchun ma'lumot boshqa manbadan kerak.",
    );
  } else {
    log.ok(`kesma (o'rtacha tezlik) zonalari: ${stats.zones}`);
  }
}

async function writeCameras(db, cameras) {
  let inserted = 0;
  let updated = 0;
  let skipped = 0;

  for (const c of cameras) {
    const { rows } = await db.query(
      `INSERT INTO cameras (
         geom, type, maxspeed, direction, direction_raw, direction_source,
         bidirectional, status, source, osm_id, osm_type, name, note
       ) VALUES (
         ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
         $3, $4, $5, $6, $7, $8, 'verified', 'osm', $9, 'node', $10, $11
       )
       ON CONFLICT (osm_type, osm_id) WHERE osm_id IS NOT NULL
       DO UPDATE SET
         geom             = EXCLUDED.geom,
         type             = EXCLUDED.type,
         maxspeed         = EXCLUDED.maxspeed,
         direction        = EXCLUDED.direction,
         direction_raw    = EXCLUDED.direction_raw,
         direction_source = EXCLUDED.direction_source,
         bidirectional    = EXCLUDED.bidirectional,
         name             = EXCLUDED.name,
         note             = EXCLUDED.note
       -- Foydalanuvchi tuzatgan yozuvlarni OSM qayta yozib yubormasin.
       WHERE cameras.source = 'osm'
       RETURNING (xmax = 0) AS inserted`,
      [
        c.lon,
        c.lat,
        c.type,
        c.maxspeed,
        c.direction,
        c.directionRaw,
        c.directionSource,
        c.bidirectional,
        c.osmId,
        c.name,
        c.note,
      ],
    );

    if (rows.length === 0) skipped++;
    else if (rows[0].inserted) inserted++;
    else updated++;
  }

  log.ok(`kameralar — qo'shildi: ${inserted}, yangilandi: ${updated}` +
    (skipped ? `, tegilmadi (foydalanuvchi tuzatgan): ${skipped}` : ''));
}

async function writeZones(db, zones) {
  for (const z of zones) {
    await db.query(
      `INSERT INTO avg_speed_zones (geom, maxspeed, length_m, name, osm_id, osm_type, road_ref)
       SELECT g::geography, $2, ST_Length(g::geography)::int, $3, $4, 'relation', $5
       FROM (SELECT ST_GeomFromText($1, 4326) AS g) s
       ON CONFLICT (osm_type, osm_id) WHERE osm_id IS NOT NULL
       DO UPDATE SET
         geom     = EXCLUDED.geom,
         maxspeed = EXCLUDED.maxspeed,
         length_m = EXCLUDED.length_m,
         name     = EXCLUDED.name,
         road_ref = EXCLUDED.road_ref`,
      [toLineWkt(z.coords), z.maxspeed, z.name, z.osmId, z.roadRef],
    );
  }
  if (zones.length) log.ok(`kesma zonalari yozildi: ${zones.length}`);
}

async function main() {
  log.step("OSM'dan ma'lumot yig'ilmoqda");
  const { cameras, zones, stats } = await fetchCameraDataset({ fresh });
  reportQuality(stats);

  if (dryRun) {
    log.warn(
      '\n--dry-run: bazaga hech nima yozilmadi.\n' +
        '   Haqiqiy import uchun:  npm run infra:up && npm run bootstrap',
    );
    return;
  }

  const pool = createPool();

  log.step('Bazaga yozilmoqda');
  await withTransaction(pool, async (db) => {
    await writeCameras(db, cameras);
    await writeZones(db, zones);
  });

  // Viloyat biriktirish (regions importi allaqachon bajarilgan bo'lsa).
  const { rowCount: tagged } = await pool.query(
    `UPDATE cameras c
        SET region_code = reg.code
       FROM regions reg
      WHERE c.region_code IS NULL
        AND reg.geom IS NOT NULL
        AND ST_Intersects(c.geom::geometry, reg.geom::geometry)`,
  );
  log.info(`viloyat biriktirildi: ${tagged}`);

  log.step('Bazadagi yakuniy holat');
  const { rows: byType } = await pool.query(
    `SELECT type, count(*)::int AS n FROM cameras WHERE deleted_at IS NULL
      GROUP BY type ORDER BY n DESC`,
  );
  for (const r of byType) log.info(`${r.type}: ${r.n}`);

  await pool.end();
}

// Faqat to'g'ridan-to'g'ri ishga tushirilganda bajariladi.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((err) => {
    log.err(err.stack ?? err.message);
    process.exit(1);
  });
}
