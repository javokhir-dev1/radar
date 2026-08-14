/**
 * IIV rasmiy fotoradar ro'yxatini yig'ish va normallashtirish.
 *
 * Manba — 2021-yil 16-iyundagi PQ asosida e'lon qilingan ochiq ma'lumot:
 * "Fotoradarlar va sun'iy intellektga asoslangan rejimda ishlovchi kameralar
 * joylashuvi interaktiv xaritasi" (ArcGIS FeatureServer).
 *
 * Bazaga yozish `import-cameras.mjs` da — bu fayl faqat ma'lumot bilan ishlaydi.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { ROOT, log } from '../lib/env.mjs';
import { buildAliasIndex, normalizeName } from '../data/regions.mjs';

const SERVICE_URL =
  'https://services-ap1.arcgis.com/SarAB44oRF1yeedk/arcgis/rest/services/point_org2/FeatureServer/0';

const CACHE_FILE = path.join(ROOT, 'data', 'official', 'uz_cameras_ivo.geojson');

/**
 * Manbadagi viloyat nomlari qo'lda kiritilgan va bir necha joyda xato:
 *   "Toshkent viloyat"   — oxirgi "i" tushib qolgan
 *   "Samargand viloyati" — "q" o'rniga "g"
 * regions.mjs dagi rasmiy aliaslarni ifloslantirmaslik uchun shu yerda tuzatamiz.
 */
const SOURCE_TYPOS = new Map([
  ['toshkent viloyat', 'toshkent-viloyati'],
  ['samargand viloyati', 'samarqand'],
]);

/** ArcGIS'dan GeoJSON olib keladi (yoki keshdan o'qiydi). */
export async function fetchOfficialGeoJson({ fresh = false } = {}) {
  if (!fresh) {
    try {
      const cached = JSON.parse(await readFile(CACHE_FILE, 'utf8'));
      log.info(`kesh ishlatildi: ${path.relative(ROOT, CACHE_FILE)}`);
      return cached;
    } catch {
      /* keshda yo'q — yuklab olamiz */
    }
  }

  // resultRecordCount servisning maxRecordCount (2000) idan oshmasin.
  const url =
    `${SERVICE_URL}/query?where=1%3D1&outFields=*&outSR=4326` +
    '&f=geojson&resultRecordCount=2000';

  log.info('ArcGIS servisidan yuklanmoqda...');
  const res = await fetch(url, {
    headers: { 'User-Agent': process.env.OVERPASS_USER_AGENT ?? 'RadarUZ/0.1' },
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) {
    throw new Error(`ArcGIS HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }

  const json = await res.json();
  const count = json.features?.length ?? 0;
  if (count === 0) throw new Error("Servis bo'sh javob qaytardi");

  await mkdir(path.dirname(CACHE_FILE), { recursive: true });
  await writeFile(CACHE_FILE, JSON.stringify(json), 'utf8');
  log.info(`olindi: ${count} ta nuqta → ${path.relative(ROOT, CACHE_FILE)}`);
  return json;
}

/**
 * "turi / tip" matnini sxemadagi `type` qiymatiga o'giradi.
 *
 * Manbadagi qiymatlar: "pdd kamera, stasionar radar" (686), "pdd kamera" (20),
 * "yhq kamera" (3), "stasionar radar" (1). Radar so'zi bor bo'lsa — tezlik
 * nazorati, aks holda qoidabuzarlik kamerasi (tezlik o'lchamaydi).
 */
export function cameraType(raw) {
  return /radar/i.test(String(raw ?? '')) ? 'fixed' : 'other';
}

/** Viloyat matnini region kodiga bog'laydi (topilmasa — null). */
function regionCode(raw, aliasIndex) {
  const key = normalizeName(raw);
  return SOURCE_TYPOS.get(key) ?? aliasIndex.get(key) ?? null;
}

/**
 * Nuqtalarni koordinata bo'yicha birlashtiradi.
 *
 * Manbada bitta chorrahaning har bir kamerasi alohida qator: 710 yozuv, ammo
 * atigi 496 ta unikal koordinata (bir nuqtada 13 tagacha yozuv uchraydi).
 * Haydovchiga ogohlantirish nuqtasi bitta kerak, shuning uchun bir koordinatadagi
 * yozuvlar bitta kameraga yig'iladi.
 */
export function buildCameras(geojson) {
  const aliasIndex = buildAliasIndex();
  const byCoord = new Map();

  const stats = {
    features: geojson.features?.length ?? 0,
    skippedNoGeom: 0,
    unmatchedRegions: new Map(),
  };

  for (const f of geojson.features ?? []) {
    const c = f.geometry?.coordinates;
    if (!Array.isArray(c) || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) {
      stats.skippedNoGeom++;
      continue;
    }

    // 6 xona ≈ 11 sm — manbadagi aniqlikdan ortiq, guruhlash uchun yetarli.
    const lon = Number(c[0].toFixed(6));
    const lat = Number(c[1].toFixed(6));
    const key = `${lat},${lon}`;

    const p = f.properties ?? {};
    const region = regionCode(p.Viloyat, aliasIndex);
    if (!region) {
      const raw = String(p.Viloyat ?? '').trim();
      stats.unmatchedRegions.set(raw, (stats.unmatchedRegions.get(raw) ?? 0) + 1);
    }

    let cam = byCoord.get(key);
    if (!cam) {
      cam = {
        externalId: `uz-ivo:${key}`,
        lat,
        lon,
        type: 'other',
        regionCode: region,
        district: String(p.Tuman ?? '').trim() || null,
        places: new Set(),
        rawTypes: new Set(),
        count: 0,
      };
      byCoord.set(key, cam);
    }

    cam.count++;
    const place = String(p.joylashgan_joyi___mesto_raspolo ?? '').trim();
    if (place) cam.places.add(place);
    const rawType = String(p.turi___tip ?? '').trim();
    if (rawType) cam.rawTypes.add(rawType);

    // Bir nuqtada aralash tur bo'lsa — tezlik nazorati ustun turadi.
    if (cameraType(rawType) === 'fixed') cam.type = 'fixed';
    cam.regionCode ??= region;
  }

  const cameras = [...byCoord.values()].map((cam) => ({
    externalId: cam.externalId,
    lat: cam.lat,
    lon: cam.lon,
    type: cam.type,
    regionCode: cam.regionCode,
    name: [...cam.places][0] ?? null,
    note: buildNote(cam),
  }));

  stats.cameras = cameras.length;
  stats.merged = stats.features - stats.skippedNoGeom - cameras.length;
  return { cameras, stats };
}

function buildNote(cam) {
  const parts = [];
  if (cam.district) parts.push(cam.district);
  if (cam.count > 1) parts.push(`${cam.count} ta kamera`);
  const places = [...cam.places];
  if (places.length > 1) parts.push(places.slice(1).join('; '));
  parts.push([...cam.rawTypes].join(' / '));
  return parts.filter(Boolean).join(' — ') || null;
}
