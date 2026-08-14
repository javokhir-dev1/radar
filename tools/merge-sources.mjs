/**
 * Rasmiy (IIV) va OSM qatlamlarini birlashtiradi.
 *
 * Ikkala manbada bir xil kamera bo'lishi mumkin. Ularni ikki alohida yozuv
 * sifatida qoldirsak, haydovchi bitta kamera uchun ikki marta ogohlantiriladi.
 *
 * Yondashuv — rasmiy yozuv asosiy, OSM esa uni to'ldiradi:
 *   1. Har bir rasmiy kameraga RADIUS ichidagi eng yaqin OSM yozuvi qidiriladi
 *   2. Rasmiy yozuvda yo'q bo'lgan maxspeed / direction OSM'dan ko'chiriladi
 *   3. Mos kelgan OSM yozuvi `deleted_at` bilan belgilanadi (o'chirilmaydi:
 *      mobil ilova delta-sync qiladi, yozuv tarixda qolishi kerak)
 *
 * RADIUS dan uzoqdagi OSM kameralari tegilmaydi — ular rasmiy ro'yxatda yo'q,
 * ya'ni qo'shimcha ma'lumot.
 *
 *   node tools/merge-sources.mjs [--radius=50] [--dry-run]
 */

import { pathToFileURL } from 'node:url';

import { createPool, withTransaction } from './lib/db.mjs';
import { log } from './lib/env.mjs';

const dryRun = process.argv.includes('--dry-run');
const radiusArg = process.argv.find((a) => a.startsWith('--radius='));
const RADIUS_M = radiusArg ? Number(radiusArg.split('=')[1]) : 50;

if (!Number.isFinite(RADIUS_M) || RADIUS_M <= 0 || RADIUS_M > 500) {
  log.err('--radius 1..500 metr oralig\'ida bo\'lishi kerak');
  process.exit(1);
}

/**
 * Har bir rasmiy kamera uchun radius ichidagi eng yaqin OSM yozuvi.
 * DISTINCT ON — bitta OSM yozuvi ikki rasmiy kameraga biriktirilib qolmasin
 * uchun juftliklar masofa bo'yicha saralanadi va har ikki tomondan yagona olinadi.
 */
const PAIRS_SQL = `
  WITH pairs AS (
    SELECT f.id  AS official_id,
           o.id  AS osm_id,
           ST_Distance(f.geom, o.geom) AS dist_m,
           o.maxspeed, o.direction, o.direction_raw, o.bidirectional
      FROM cameras f
      JOIN cameras o
        ON o.source = 'osm'
       AND o.deleted_at IS NULL
       AND ST_DWithin(f.geom, o.geom, $1)
     WHERE f.source = 'official'
       AND f.deleted_at IS NULL
  ),
  ranked AS (
    SELECT *, row_number() OVER (PARTITION BY osm_id      ORDER BY dist_m) AS r_osm,
              row_number() OVER (PARTITION BY official_id ORDER BY dist_m) AS r_off
      FROM pairs
  )
  SELECT official_id, osm_id, dist_m, maxspeed, direction, direction_raw, bidirectional
    FROM ranked
   WHERE r_osm = 1 AND r_off = 1
`;

async function main() {
  const pool = createPool();

  log.step(`Manbalar solishtirilmoqda (radius ${RADIUS_M} m)`);
  const { rows: pairs } = await pool.query(PAIRS_SQL, [RADIUS_M]);

  const withSpeed = pairs.filter((p) => p.maxspeed != null).length;
  const withDir = pairs.filter((p) => p.direction != null).length;
  const avg = pairs.length
    ? (pairs.reduce((s, p) => s + Number(p.dist_m), 0) / pairs.length).toFixed(1)
    : '—';

  log.info(`mos juftliklar:            ${pairs.length}`);
  log.info(`o'rtacha masofa:           ${avg} m`);
  log.info(`OSM'dan tezlik keladi:     ${withSpeed}`);
  log.info(`OSM'dan yo'nalish keladi:  ${withDir}`);

  if (pairs.length === 0) {
    log.ok('Birlashtiriladigan yozuv yo\'q.');
    await pool.end();
    return;
  }

  if (dryRun) {
    log.warn('\n--dry-run: bazaga hech nima yozilmadi.');
    await pool.end();
    return;
  }

  log.step('Birlashtirilmoqda');
  const { enriched, hidden } = await withTransaction(pool, async (db) => {
    // Rasmiy yozuvni to'ldirish — faqat bo'sh maydonlar.
    const { rowCount: enriched } = await db.query(
      `UPDATE cameras f
          SET maxspeed         = COALESCE(f.maxspeed, p.maxspeed),
              direction        = COALESCE(f.direction, p.direction),
              direction_raw    = COALESCE(f.direction_raw, p.direction_raw),
              direction_source = CASE
                                   WHEN f.direction IS NULL AND p.direction IS NOT NULL
                                     THEN 'matched'
                                   ELSE f.direction_source
                                 END,
              bidirectional    = f.bidirectional OR p.bidirectional
         FROM unnest($1::bigint[], $2::smallint[], $3::smallint[], $4::text[], $5::boolean[])
              AS p(official_id, maxspeed, direction, direction_raw, bidirectional)
        WHERE f.id = p.official_id
          AND (p.maxspeed IS NOT NULL OR p.direction IS NOT NULL OR p.bidirectional)`,
      [
        pairs.map((p) => p.official_id),
        pairs.map((p) => p.maxspeed),
        pairs.map((p) => p.direction),
        pairs.map((p) => p.direction_raw),
        pairs.map((p) => p.bidirectional),
      ],
    );

    // Takroriy OSM yozuvini ogohlantirishdan chiqarish.
    const { rowCount: hidden } = await db.query(
      `UPDATE cameras
          SET deleted_at = now(),
              note = concat_ws(' — ', note, 'rasmiy yozuv bilan birlashtirildi')
        WHERE id = ANY($1::bigint[])
          AND deleted_at IS NULL`,
      [pairs.map((p) => p.osm_id)],
    );

    return { enriched, hidden };
  });

  log.ok(`rasmiy yozuv to'ldirildi:  ${enriched}`);
  log.ok(`OSM dublikati yashirildi:  ${hidden}`);

  log.step('Bazadagi yakuniy holat');
  const { rows } = await pool.query(
    `SELECT source, count(*)::int AS n,
            count(*) FILTER (WHERE direction IS NOT NULL)::int AS yonalishli,
            count(*) FILTER (WHERE maxspeed IS NOT NULL)::int  AS tezlikli
       FROM cameras WHERE deleted_at IS NULL
      GROUP BY source ORDER BY n DESC`,
  );
  for (const r of rows) {
    log.info(`${r.source}: ${r.n} ta (yo'nalishli ${r.yonalishli}, tezlikli ${r.tezlikli})`);
  }

  await pool.end();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((err) => {
    log.err(err.stack ?? err.message);
    process.exit(1);
  });
}
