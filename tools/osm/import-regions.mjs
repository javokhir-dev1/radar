/**
 * OSM'dan viloyat chegaralarini import qiladi (admin_level=4).
 *
 * Chegara relationi — bu ko'plab "way" bo'laklaridan iborat. Ulardan yopiq
 * poligon qurish PostGIS'ning ST_BuildArea funksiyasiga topshiriladi: JS'da
 * halqalarni qo'lda ulash mo'rt va xatoga moyil.
 *
 *   node tools/osm/import-regions.mjs [--fresh]
 */

import { createPool } from '../lib/db.mjs';
import { log } from '../lib/env.mjs';
import { UZ_AREA, overpass } from '../lib/overpass.mjs';
import { buildAliasIndex, normalizeName } from '../data/regions.mjs';

const fresh = process.argv.includes('--fresh');

// admin_level=4 — viloyatlar. Qoraqalpog'iston avtonom respublika bo'lgani uchun
// OSM'da admin_level=3 bilan yozilgan (relation 196241), shuning uchun ikkalasi
// ham so'raladi. O'zbekistonda 3-daraja faqat shu bitta birlik uchun ishlatiladi.
const QUERY = `
[out:json][timeout:600];
${UZ_AREA}
relation["boundary"="administrative"]["admin_level"~"^[34]$"](area.uz);
// "out tags geom" emas: "tags" rejimi a'zolarni tushirib qoldiradi.
out geom;
`;

/** Relation a'zolaridagi barcha chiziqlarni MULTILINESTRING WKT ga aylantiradi. */
function membersToMultiLineWkt(members) {
  const lines = [];
  for (const m of members ?? []) {
    if (m.type !== 'way' || !Array.isArray(m.geometry)) continue;
    const pts = m.geometry
      .filter((p) => p && Number.isFinite(p.lon) && Number.isFinite(p.lat))
      .map((p) => `${p.lon} ${p.lat}`);
    if (pts.length >= 2) lines.push(`(${pts.join(', ')})`);
  }
  return lines.length ? `MULTILINESTRING(${lines.join(', ')})` : null;
}

async function main() {
  const pool = createPool();
  const aliasIndex = buildAliasIndex();

  log.step('OSM chegaralari yuklanmoqda');
  const data = await overpass(QUERY, { fresh, label: 'uz-regions' });
  const relations = data.elements ?? [];
  log.info(`${relations.length} ta admin_level=4 relation`);

  let matched = 0;
  let built = 0;
  const unmatched = [];

  for (const rel of relations) {
    const tags = rel.tags ?? {};
    const candidates = [
      tags.name,
      tags['name:uz'],
      tags['name:ru'],
      tags['name:en'],
      tags.int_name,
      tags['official_name'],
    ].filter(Boolean);

    let code = null;
    for (const c of candidates) {
      const hit = aliasIndex.get(normalizeName(c));
      if (hit) {
        code = hit;
        break;
      }
    }

    if (!code) {
      unmatched.push(tags.name ?? `relation/${rel.id}`);
      continue;
    }
    matched++;

    const wkt = membersToMultiLineWkt(rel.members);
    if (!wkt) {
      log.warn(`${code}: geometriya yo'q, o'tkazib yuborildi`);
      continue;
    }

    // ST_UnaryUnion — bo'laklarni tugunlarda ulaydi, ST_BuildArea — yopiq
    // halqalardan poligon quradi (ichki halqalar teshik bo'lib qoladi).
    // ST_SimplifyPreserveTopology ~100 m: "qaysi viloyatdaman" savoli uchun
    // bundan aniqroq geometriya kerak emas, lekin indeks bir necha barobar yengil.
    const { rows } = await pool.query(
      `WITH raw AS (
         SELECT ST_BuildArea(ST_UnaryUnion(ST_GeomFromText($1, 4326))) AS g
       ),
       poly AS (
         SELECT ST_CollectionExtract(g, 3) AS g FROM raw
       )
       SELECT
         ST_Multi(ST_SimplifyPreserveTopology(g, 0.001)) AS geom,
         ST_Envelope(ST_GeomFromText($1, 4326))          AS bbox,
         (g IS NULL OR ST_IsEmpty(g))                    AS failed
       FROM poly`,
      [wkt],
    );

    const row = rows[0];

    if (row.failed) {
      // Chegara halqalari yopilmagan — bunday holda hech bo'lmasa bbox saqlaymiz,
      // shunda "qaysi viloyat" logikasi taxminan ishlaydi.
      await pool.query(
        `UPDATE regions SET osm_id = $2, bbox = $3::geometry::geography WHERE code = $1`,
        [code, rel.id, row.bbox],
      );
      log.warn(`${code}: poligon qurilmadi, faqat bbox saqlandi`);
      continue;
    }

    await pool.query(
      `UPDATE regions
          SET osm_id = $2,
              geom   = $3::geometry::geography,
              bbox   = $4::geometry::geography
        WHERE code = $1`,
      [code, rel.id, row.geom, row.bbox],
    );
    built++;
    log.info(`✔ ${code}`);
  }

  // -------------------------------------------- viloyat chat xonalari geometriyasi
  const { rowCount: roomsUpdated } = await pool.query(
    `UPDATE chat_rooms r
        SET geom = reg.geom
       FROM regions reg
      WHERE r.kind = 'region'
        AND r.region_code = reg.code
        AND reg.geom IS NOT NULL`,
  );

  // -------------------------------------------- kameralarga viloyat biriktirish
  const { rowCount: camerasTagged } = await pool.query(
    `UPDATE cameras c
        SET region_code = reg.code
       FROM regions reg
      WHERE c.region_code IS DISTINCT FROM reg.code
        AND reg.geom IS NOT NULL
        AND ST_Intersects(c.geom::geometry, reg.geom::geometry)`,
  );

  log.step('Natija');
  log.info(`moslashtirildi: ${matched} / ${relations.length}`);
  log.info(`poligon qurildi: ${built}`);
  log.info(`chat xonasi geometriyasi yangilandi: ${roomsUpdated}`);
  log.info(`viloyat biriktirilgan kamera: ${camerasTagged}`);

  if (unmatched.length) {
    log.warn(`moslashmagan relationlar (${unmatched.length}):`);
    for (const n of unmatched.slice(0, 20)) log.info(`  · ${n}`);
    log.info("  → tools/data/regions.mjs dagi aliases ro'yxatini to'ldiring");
  }

  const { rows: missing } = await pool.query(
    `SELECT code FROM regions WHERE geom IS NULL ORDER BY code`,
  );
  if (missing.length) {
    log.warn(`geometriyasiz hududlar: ${missing.map((m) => m.code).join(', ')}`);
  }

  await pool.end();
}

main().catch((err) => {
  log.err(err.stack ?? err.message);
  process.exit(1);
});
