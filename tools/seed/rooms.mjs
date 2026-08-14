/**
 * Hududlar va chat xonalarini yaratadi (idempotent — qayta ishga tushirish xavfsiz).
 *
 *   node tools/seed/rooms.mjs
 */

import { createPool, withTransaction } from '../lib/db.mjs';
import { log } from '../lib/env.mjs';
import { REGIONS } from '../data/regions.mjs';
import { CITIES, ROUTES } from '../data/routes.mjs';

/** Waypointlardan taxminiy koridor chizig'i (WKT). */
function routeLineWkt(waypoints) {
  const pts = waypoints
    .map((key) => {
      const c = CITIES[key];
      if (!c) throw new Error(`Noma'lum shahar: ${key}`);
      return `${c.lon} ${c.lat}`;
    })
    .join(', ');
  return `LINESTRING(${pts})`;
}

async function main() {
  const pool = createPool();

  await withTransaction(pool, async (db) => {
    // ---------------------------------------------------------- hududlar
    log.step('Hududlar');
    for (const r of REGIONS) {
      await db.query(
        `INSERT INTO regions (code, name_uz, name_ru)
         VALUES ($1, $2, $3)
         ON CONFLICT (code) DO UPDATE
            SET name_uz = EXCLUDED.name_uz,
                name_ru = EXCLUDED.name_ru`,
        [r.code, r.name_uz, r.name_ru],
      );
    }
    log.ok(`${REGIONS.length} ta hudud`);

    // ------------------------------------------------- viloyat chat xonalari
    log.step('Viloyat chat xonalari');
    for (const [i, r] of REGIONS.entries()) {
      await db.query(
        `INSERT INTO chat_rooms (kind, slug, title_uz, title_ru, region_code, sort_order)
         VALUES ('region', $1, $2, $3, $1, $4)
         ON CONFLICT (slug) DO UPDATE
            SET title_uz    = EXCLUDED.title_uz,
                title_ru    = EXCLUDED.title_ru,
                region_code = EXCLUDED.region_code,
                sort_order  = EXCLUDED.sort_order`,
        [r.code, r.name_uz, r.name_ru, 100 + i],
      );
    }
    log.ok(`${REGIONS.length} ta viloyat xonasi`);

    // -------------------------------------------------- trassa chat xonalari
    log.step('Trassa chat xonalari');
    for (const route of ROUTES) {
      await db.query(
        `INSERT INTO chat_rooms (kind, slug, title_uz, title_ru, geom, buffer_m, sort_order)
         VALUES ('route', $1, $2, $3, ST_GeogFromText($4), $5, $6)
         ON CONFLICT (slug) DO UPDATE
            SET title_uz   = EXCLUDED.title_uz,
                title_ru   = EXCLUDED.title_ru,
                geom       = EXCLUDED.geom,
                buffer_m   = EXCLUDED.buffer_m,
                sort_order = EXCLUDED.sort_order`,
        [
          route.slug,
          route.title_uz,
          route.title_ru,
          `SRID=4326;${routeLineWkt(route.waypoints)}`,
          8000,
          route.sort_order,
        ],
      );
    }
    log.ok(`${ROUTES.length} ta trassa xonasi`);
  });

  const { rows } = await pool.query(
    `SELECT kind, count(*)::int AS n FROM chat_rooms GROUP BY kind ORDER BY kind`,
  );
  log.step('Natija');
  for (const r of rows) log.info(`${r.kind}: ${r.n} ta xona`);

  log.warn(
    "\nTrassa geometriyasi hozircha shaharlar orasidagi TO'G'RI CHIZIQ (8 km bufer).\n" +
      '   Bu vaqtinchalik yechim: avtomatik qo\'shilish taxminan ishlaydi, lekin\n' +
      "   haqiqiy yo'l chizig'i emas. Keyingi bosqichda OSM route relationlaridan\n" +
      '   yoki OSRM orqali almashtiriladi.',
  );

  await pool.end();
}

main().catch((err) => {
  log.err(err.stack ?? err.message);
  process.exit(1);
});
