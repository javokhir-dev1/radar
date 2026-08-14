/**
 * Sferik geometriya — GPS nuqtalari bilan ishlash.
 *
 * Barcha masofalar metrda, burchaklar gradusda (0..360, shimoldan soat yo'nalishi bo'yicha).
 * Yerni shar deb hisoblaymiz: bir necha kilometrlik masofalarda xatolik < 0.5%,
 * radar ogohlantirish uchun bu mutlaqo yetarli.
 */

export interface LatLon {
  lat: number;
  lon: number;
}

/** O'rtacha Yer radiusi (IUGG), metr. */
export const EARTH_RADIUS_M = 6371008.8;

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

export function toRadians(deg: number): number {
  return deg * D2R;
}

export function toDegrees(rad: number): number {
  return rad * R2D;
}

/** Burchakni [0, 360) oralig'iga keltiradi. */
export function normalizeDeg(deg: number): number {
  const d = deg % 360;
  return d < 0 ? d + 360 : d;
}

/**
 * Ikki burchak orasidagi eng kichik farq: [0, 180].
 * 350° va 10° orasidagi farq — 20°, 340° emas.
 */
export function angleDiffDeg(a: number, b: number): number {
  const diff = Math.abs(normalizeDeg(a) - normalizeDeg(b));
  return diff > 180 ? 360 - diff : diff;
}

/** Ikki nuqta orasidagi masofa (haversine), metr. */
export function haversineMeters(a: LatLon, b: LatLon): number {
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const dLat = toRadians(b.lat - a.lat);
  const dLon = toRadians(b.lon - a.lon);

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;

  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * `from` nuqtadan `to` nuqtaga qarab azimut (boshlang'ich bearing), [0, 360).
 * 0 = shimol, 90 = sharq, 180 = janub, 270 = g'arb.
 */
export function bearingDeg(from: LatLon, to: LatLon): number {
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);
  const dLon = toRadians(to.lon - from.lon);

  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);

  return normalizeDeg(toDegrees(Math.atan2(y, x)));
}

/**
 * `from` nuqtadan berilgan azimut bo'yicha `distanceM` metr uzoqlikdagi nuqta.
 * Asosan testlar va simulyatsiya uchun.
 */
export function destinationPoint(
  from: LatLon,
  bearing: number,
  distanceM: number,
): LatLon {
  const delta = distanceM / EARTH_RADIUS_M;
  const theta = toRadians(bearing);
  const lat1 = toRadians(from.lat);
  const lon1 = toRadians(from.lon);

  const sinLat2 =
    Math.sin(lat1) * Math.cos(delta) +
    Math.cos(lat1) * Math.sin(delta) * Math.cos(theta);
  const lat2 = Math.asin(Math.min(1, Math.max(-1, sinLat2)));

  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(theta) * Math.sin(delta) * Math.cos(lat1),
      Math.cos(delta) - Math.sin(lat1) * sinLat2,
    );

  return {
    lat: toDegrees(lat2),
    lon: normalizeDeg(toDegrees(lon2) + 180) - 180,
  };
}

/**
 * Nuqta atrofidagi taxminiy bounding box — lokal SQLite R*Tree so'rovi uchun.
 * R*Tree faqat to'rtburchak bo'yicha filtrlaydi, aniq masofa keyin hisoblanadi.
 */
export function boundingBox(
  center: LatLon,
  radiusM: number,
): { minLat: number; maxLat: number; minLon: number; maxLon: number } {
  const dLat = toDegrees(radiusM / EARTH_RADIUS_M);
  // Qutblarga yaqinlashganda meridianlar yaqinlashadi — cos bilan kengaytiramiz.
  const cosLat = Math.max(0.01, Math.cos(toRadians(center.lat)));
  const dLon = toDegrees(radiusM / (EARTH_RADIUS_M * cosLat));

  return {
    minLat: center.lat - dLat,
    maxLat: center.lat + dLat,
    minLon: center.lon - dLon,
    maxLon: center.lon + dLon,
  };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export const kmhToMps = (kmh: number): number => (kmh * 1000) / 3600;
export const mpsToKmh = (mps: number): number => (mps * 3600) / 1000;
