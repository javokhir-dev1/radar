/**
 * OSM'dan radar to'plamini yig'ish — sof mantiq, bazadan mustaqil.
 *
 * Ikki iste'molchisi bor:
 *   tools/osm/import-cameras.mjs   → PostGIS ga yozadi
 *   tools/export/cameras-json.mjs  → mobil ilova asseti sifatida JSON yozadi
 *
 * Mantiq shu yerda bitta joyda turadi, aks holda ikkisi vaqt o'tib bir-biridan
 * uzoqlashib ketadi.
 */

import { UZ_AREA, overpass } from '../lib/overpass.mjs';
import { bearingDeg } from '../../packages/core/src/geo.ts';

export const NODES_QUERY = `
[out:json][timeout:300];
${UZ_AREA}
node["highway"="speed_camera"](area.uz);
out body;
`;

export const RELATIONS_QUERY = `
[out:json][timeout:600];
${UZ_AREA}
relation["type"="enforcement"](area.uz);
// Diqqat: "out tags geom" ISHLAMAYDI — "tags" rejimi a'zolar ro'yxatini
// tushirib qoldiradi, natijada geometriya ham, device a'zolari ham kelmaydi.
out geom;
`;

// ------------------------------------------------------------------ parserlar

const COMPASS = {
  n: 0, north: 0,
  ne: 45, northeast: 45,
  e: 90, east: 90,
  se: 135, southeast: 135,
  s: 180, south: 180,
  sw: 225, southwest: 225,
  w: 270, west: 270,
  nw: 315, northwest: 315,
};

/**
 * OSM `direction` tegini azimutga aylantiradi.
 *
 * Tekshiruv natijasi: 471 ta kameradan atigi 208 tasida (44%) o'qib bo'ladigan
 * qiymat bor. Qolganlari uchun yo'nalish noma'lum bo'lib qoladi — ilova ularni
 * "tasdiqlanmagan yo'nalish" sifatida yumshoqroq ogohlantiradi
 * (qarang: packages/core/src/alert.ts).
 *
 * `forward`/`backward` — yo'lning o'z yo'nalishiga nisbatan; azimutga aylantirish
 * uchun yo'l geometriyasi kerak, shuning uchun hozircha NULL bo'lib qoladi va
 * keyingi map-matching bosqichida hisoblanadi.
 */
export function parseDirection(raw) {
  if (raw === undefined || raw === null || raw === '') {
    return { direction: null, source: null, bidirectional: false };
  }
  const v = String(raw).trim().toLowerCase();

  if (v === 'both' || v === 'both_ways' || v === 'all') {
    return { direction: null, source: 'osm_both', bidirectional: true };
  }
  if (v in COMPASS) {
    return { direction: COMPASS[v], source: 'osm_compass', bidirectional: false };
  }
  if (v === 'forward' || v === 'backward') {
    return { direction: null, source: 'osm_way_relative', bidirectional: false };
  }

  const num = Number(v);
  if (Number.isFinite(num)) {
    return {
      direction: ((Math.round(num) % 360) + 360) % 360,
      source: 'osm_degrees',
      bidirectional: false,
    };
  }
  return { direction: null, source: null, bidirectional: false };
}

/** OSM `maxspeed` tegini km/h ga aylantiradi. */
export function parseMaxspeed(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  const s = String(raw).trim().toLowerCase();
  const m = s.match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;

  let n = Number(m[1]);
  if (s.includes('mph')) n *= 1.60934;
  n = Math.round(n);

  // Aql bovar qilmaydigan qiymatlarni tashlab yuboramiz.
  return n > 0 && n <= 200 ? n : null;
}

/** Teglardan kamera turini aniqlaydi. */
export function cameraType(tags) {
  const enf = tags.enforcement ?? tags['camera:type'];
  if (enf === 'traffic_signals') return 'red_light';
  if (enf === 'maxheight' || enf === 'maxweight' || enf === 'mindistance') return 'other';
  return 'fixed';
}

/**
 * `from` → `device` (yoki `from` → `to`) vektoridan kamera kuzatadigan harakat
 * yo'nalishini hisoblaydi.
 *
 * Bu — eng qimmatli topilma. O'zbekiston OSM ma'lumotida enforcement relationlari
 * KESMA (o'rtacha tezlik) zonalari emas, balki bitta kameraga tegishli:
 *   device — kameraning o'zi,
 *   from   — unga yaqinlashish tomonidagi tugun,
 *   to     — undan keyingi tugun (har doim ham bo'lavermaydi).
 * Ya'ni from→device azimuti = nazorat qilinadigan harakat yo'nalishi.
 */
export function directionFromEnforcement(rel) {
  const nodeWithRole = (role) =>
    (rel.members ?? []).find(
      (m) =>
        m.type === 'node' &&
        m.role === role &&
        Number.isFinite(m.lat) &&
        Number.isFinite(m.lon),
    );

  const from = nodeWithRole('from');
  if (!from) return null;

  // `to` bo'lsa aniqroq: from→to vektori kamera nuqtasidan o'tadi.
  const target = nodeWithRole('to') ?? nodeWithRole('device');
  if (!target) return null;

  const device = nodeWithRole('device');
  if (!device) return null;

  const bearing = bearingDeg(
    { lat: from.lat, lon: from.lon },
    { lat: target.lat, lon: target.lon },
  );

  return { deviceId: device.ref, direction: Math.round(bearing) % 360 };
}

/**
 * Relation a'zolaridagi way bo'laklarini bitta uzluksiz chiziqqa ulaydi.
 * OSM'da bo'laklar tartibsiz va teskari yo'nalishda bo'lishi mumkin, shuning
 * uchun har safar uchlari bo'yicha eng mos ulanish tanlanadi.
 */
export function stitchWays(members) {
  const segments = (members ?? [])
    .filter((m) => m.type === 'way' && Array.isArray(m.geometry) && m.geometry.length >= 2)
    .map((m) => m.geometry.map((p) => [p.lon, p.lat]));

  if (segments.length === 0) return null;

  const sqDist = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

  let chain = segments.shift();
  while (segments.length) {
    const end = chain[chain.length - 1];

    let bestIdx = 0;
    let bestDist = Infinity;
    let bestReversed = false;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const dStart = sqDist(end, seg[0]);
      const dEnd = sqDist(end, seg[seg.length - 1]);
      if (dStart < bestDist) {
        bestDist = dStart;
        bestIdx = i;
        bestReversed = false;
      }
      if (dEnd < bestDist) {
        bestDist = dEnd;
        bestIdx = i;
        bestReversed = true;
      }
    }

    const next = segments.splice(bestIdx, 1)[0];
    const ordered = bestReversed ? [...next].reverse() : next;
    // Ulanish nuqtasi takrorlanmasin.
    chain = chain.concat(bestDist === 0 ? ordered.slice(1) : ordered);
  }

  return chain.length >= 2 ? chain : null;
}

export const toLineWkt = (coords) =>
  `LINESTRING(${coords.map(([lon, lat]) => `${lon} ${lat}`).join(', ')})`;

// ------------------------------------------------------------------ yig'ish

/**
 * To'liq to'plamni yig'adi: kameralar, kesma zonalari va sifat statistikasi.
 * Overpass javobi keshlanadi, shuning uchun qayta chaqirish arzon.
 */
export async function fetchCameraDataset({ fresh = false } = {}) {
  const nodesData = await overpass(NODES_QUERY, { fresh, label: 'uz-speed-cameras' });
  const relData = await overpass(RELATIONS_QUERY, { fresh, label: 'uz-enforcement' });

  const nodes = (nodesData.elements ?? []).filter(
    (e) => e.type === 'node' && Number.isFinite(e.lat) && Number.isFinite(e.lon),
  );

  const cameras = nodes.map((n) => {
    const tags = n.tags ?? {};
    const dir = parseDirection(tags.direction);
    return {
      osmId: n.id,
      lat: n.lat,
      lon: n.lon,
      type: cameraType(tags),
      maxspeed: parseMaxspeed(tags.maxspeed),
      direction: dir.direction,
      directionRaw: tags.direction ?? null,
      directionSource: dir.source,
      bidirectional: dir.bidirectional,
      name: tags.name ?? tags['name:uz'] ?? null,
      note: tags.description ?? tags.note ?? null,
    };
  });

  const byOsmId = new Map(cameras.map((c) => [c.osmId, c]));

  const relations = (relData.elements ?? []).filter((e) => e.type === 'relation');
  const zones = [];
  const stats = {
    total: cameras.length,
    directionFromTag: cameras.filter((c) => c.direction !== null || c.bidirectional).length,
    directionFromRelation: 0,
    redLight: 0,
    relationsWithoutDirection: 0,
  };

  for (const rel of relations) {
    const tags = rel.tags ?? {};
    const kind = tags.enforcement;

    if (kind === 'traffic_signals') {
      for (const m of rel.members ?? []) {
        if (m.type !== 'node' || m.role !== 'device') continue;
        const cam = byOsmId.get(m.ref);
        if (cam && cam.type !== 'red_light') {
          cam.type = 'red_light';
          stats.redLight++;
        }
      }
      continue;
    }

    if (kind !== 'maxspeed') continue;

    // Way a'zolari bo'lsa — haqiqiy kesma (o'rtacha tezlik) zonasi.
    // O'zbekiston ma'lumotida hozircha bunday relationlar yo'q.
    const coords = stitchWays(rel.members);
    if (coords) {
      zones.push({
        osmId: rel.id,
        coords,
        maxspeed: parseMaxspeed(tags.maxspeed),
        name: tags.name ?? null,
        roadRef: tags.ref ?? null,
      });
      continue;
    }

    // Way yo'q → nuqtaviy nazorat: yo'nalishni chiqarib olamiz.
    const derived = directionFromEnforcement(rel);
    if (!derived) {
      stats.relationsWithoutDirection++;
      continue;
    }

    const cam = byOsmId.get(derived.deviceId);
    if (!cam) continue;

    // `direction` tegi relationdan chiqarilgan azimutdan ishonchliroq —
    // faqat noma'lum bo'lganda to'ldiramiz.
    if (cam.direction === null && !cam.bidirectional) {
      cam.direction = derived.direction;
      cam.directionSource = 'osm_enforcement_relation';
      stats.directionFromRelation++;
    }
    if (cam.maxspeed === null) {
      cam.maxspeed = parseMaxspeed(tags.maxspeed);
    }
  }

  stats.directionKnown = stats.directionFromTag + stats.directionFromRelation;
  stats.zones = zones.length;

  return { cameras, zones, stats };
}
