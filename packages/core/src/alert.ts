/**
 * Radar yaqinlashuv algoritmi — ilovaning yuragi.
 *
 * Nega sodda "radius ichida bo'lsa signal ber" ishlamaydi:
 *   - qarama-qarshi yo'nalishda ketayotgan haydovchi bezovta qilinadi;
 *   - parallel ko'chada / ko'prik ostida yolg'on signal chiqadi;
 *   - 100 km/h da 300 m — 11 soniya, 60 km/h da esa 18 soniya: bir xil masofa noto'g'ri.
 *
 * Yolg'on ogohlantirish — bu mahsulotning eng katta o'lim sababi. Uch bosqichli filtr:
 *   1) radar oldimdami?          (azimut konusi)
 *   2) radar men tomonga qaraganmi? (direction tegi)
 *   3) tezligimga mos masofadami?  (vaqt asosida)
 */

import {
  angleDiffDeg,
  bearingDeg,
  clamp,
  haversineMeters,
  mpsToKmh,
  type LatLon,
} from './geo.ts';

export type CameraType =
  | 'fixed'
  | 'mobile'
  | 'red_light'
  | 'avg_start'
  | 'avg_end'
  | 'other';

export interface Camera extends LatLon {
  id: string | number;
  type: CameraType;
  /** km/h. NULL/undefined — cheklov noma'lum. */
  maxspeed?: number | null;
  /** Kamera kuzatadigan harakat yo'nalishi, 0..359. NULL — noma'lum. */
  direction?: number | null;
  /** Ikki tomonni ham kuzatadi (direction e'tiborga olinmaydi). */
  bidirectional?: boolean;
}

export interface DriverState extends LatLon {
  /** Harakat yo'nalishi, 0..359. NULL — GPS bermadi yoki ishonchsiz. */
  headingDeg: number | null;
  /** Tezlik, m/s. */
  speedMps: number;
}

export interface AlertOptions {
  /** Radargacha necha soniya qolganda ogohlantirish. */
  leadSeconds: number;
  /** Ogohlantirish masofasining quyi chegarasi (sekin harakatda ham yetarli vaqt). */
  minDistanceM: number;
  /** Yuqori chegara — juda erta ogohlantirish unutiladi. */
  maxDistanceM: number;
  /** Shu soniyadan kam qolganda "imminent" darajaga o'tadi. */
  imminentSeconds: number;
  /** "imminent" uchun minimal masofa. */
  imminentMinM: number;
  /** Radar "oldimda" hisoblanishi uchun azimut konusining yarim burchagi. */
  aheadConeDeg: number;
  /** Kamera yo'nalishi bilan mening yo'nalishim orasidagi ruxsat etilgan farq. */
  directionToleranceDeg: number;
  /** Shundan sekin harakatda umuman ogohlantirilmaydi (tezlik jarimasi baribir yo'q). */
  minSpeedMps: number;
  /** direction noma'lum bo'lsa ham ogohlantirilsinmi. */
  warnOnUnknownDirection: boolean;
}

export const DEFAULT_ALERT_OPTIONS: AlertOptions = {
  leadSeconds: 15,
  minDistanceM: 300,
  maxDistanceM: 1200,
  imminentSeconds: 6,
  imminentMinM: 120,
  aheadConeDeg: 35,
  directionToleranceDeg: 45,
  minSpeedMps: 2.8, // ~10 km/h
  warnOnUnknownDirection: true,
};

export type SkipReason =
  | 'too_slow'
  | 'no_heading'
  | 'behind'
  | 'wrong_direction'
  | 'unknown_direction_suppressed'
  | 'too_far';

export type AlertLevel = 'notice' | 'imminent';

export interface CameraEvaluation {
  camera: Camera;
  distanceM: number;
  bearingToCameraDeg: number;
  /** Joriy tezlikda radargacha qolgan vaqt (soniya). Tezlik 0 bo'lsa — Infinity. */
  etaSeconds: number;
  alert: boolean;
  level: AlertLevel | null;
  /** Yo'nalish tegi bo'yicha tasdiqlanganmi. false — "ehtimoliy" signal. */
  directionConfirmed: boolean;
  skipReason: SkipReason | null;
}

/**
 * Joriy tezlik uchun ogohlantirish masofasi.
 *
 *   60 km/h  →  300 m (minimum)
 *   90 km/h  →  375 m
 *  110 km/h  →  458 m
 *  140 km/h  →  583 m
 */
export function alertDistanceM(
  speedMps: number,
  opts: AlertOptions = DEFAULT_ALERT_OPTIONS,
): number {
  return clamp(speedMps * opts.leadSeconds, opts.minDistanceM, opts.maxDistanceM);
}

/** Bitta kamerani baholaydi — nega ogohlantirilgani/ogohlantirilmagani bilan birga. */
export function evaluateCamera(
  driver: DriverState,
  camera: Camera,
  opts: AlertOptions = DEFAULT_ALERT_OPTIONS,
): CameraEvaluation {
  const distanceM = haversineMeters(driver, camera);
  const bearingToCameraDeg = bearingDeg(driver, camera);
  const etaSeconds = driver.speedMps > 0 ? distanceM / driver.speedMps : Infinity;

  const base = {
    camera,
    distanceM,
    bearingToCameraDeg,
    etaSeconds,
    alert: false,
    level: null,
    directionConfirmed: false,
    skipReason: null,
  } satisfies CameraEvaluation;

  // --- 0. Juda sekin ketyapmiz: tirbandlik, svetofor, to'xtash ---------------
  if (driver.speedMps < opts.minSpeedMps) {
    return { ...base, skipReason: 'too_slow' };
  }

  // --- 0b. Yo'nalish noma'lum: filtrlashning iloji yo'q -----------------------
  // Bunday holatda ogohlantirish yolg'on bo'lish ehtimoli 50% — jim turamiz.
  if (driver.headingDeg === null || !Number.isFinite(driver.headingDeg)) {
    return { ...base, skipReason: 'no_heading' };
  }

  // --- 1. Radar oldimdami? ---------------------------------------------------
  // Orqada qolgan radar haqida ogohlantirish — foydasiz shovqin.
  if (angleDiffDeg(bearingToCameraDeg, driver.headingDeg) > opts.aheadConeDeg) {
    return { ...base, skipReason: 'behind' };
  }

  // --- 2. Radar mening yo'nalishimni kuzatadimi? -----------------------------
  const hasDirection =
    camera.direction !== null &&
    camera.direction !== undefined &&
    Number.isFinite(camera.direction);

  let directionConfirmed = false;

  if (camera.bidirectional) {
    // Ikki tomonlama kamera — yo'nalish muhim emas, lekin tasdiqlangan hisoblanadi.
    directionConfirmed = true;
  } else if (hasDirection) {
    if (
      angleDiffDeg(camera.direction as number, driver.headingDeg) >
      opts.directionToleranceDeg
    ) {
      return { ...base, skipReason: 'wrong_direction' };
    }
    directionConfirmed = true;
  } else if (!opts.warnOnUnknownDirection) {
    return { ...base, skipReason: 'unknown_direction_suppressed' };
  }
  // hasDirection=false va warnOnUnknownDirection=true → ogohlantiramiz,
  // lekin directionConfirmed=false qoladi: ilova buni yumshoqroq signal bilan beradi.

  // --- 3. Masofa ------------------------------------------------------------
  const threshold = alertDistanceM(driver.speedMps, opts);
  if (distanceM > threshold) {
    return { ...base, directionConfirmed, skipReason: 'too_far' };
  }

  const imminentThreshold = Math.max(
    opts.imminentMinM,
    driver.speedMps * opts.imminentSeconds,
  );

  return {
    ...base,
    alert: true,
    level: distanceM <= imminentThreshold ? 'imminent' : 'notice',
    directionConfirmed,
    skipReason: null,
  };
}

/**
 * Yaqin atrofdagi kameralarni baholab, faqat ogohlantirish kerak bo'lganlarini
 * masofa bo'yicha o'sish tartibida qaytaradi (eng yaqini birinchi).
 *
 * `cameras` — lokal SQLite R*Tree'dan olingan ~3 km atrofdagi ro'yxat.
 */
export function computeAlerts(
  driver: DriverState,
  cameras: readonly Camera[],
  opts: AlertOptions = DEFAULT_ALERT_OPTIONS,
): CameraEvaluation[] {
  const out: CameraEvaluation[] = [];
  for (const camera of cameras) {
    const ev = evaluateCamera(driver, camera, opts);
    if (ev.alert) out.push(ev);
  }
  return out.sort((a, b) => a.distanceM - b.distanceM);
}

// --------------------------------------------------------------- tezlik nazorati

export type SpeedStatus = 'unknown' | 'ok' | 'warn' | 'over';

export interface SpeedCheck {
  speedKmh: number;
  limitKmh: number | null;
  overByKmh: number;
  status: SpeedStatus;
}

/**
 * Tezlik cheklovini tekshiradi.
 *
 * `toleranceKmh` — jarima boshlanadigan chegara. O'zbekistonda amaldagi qiymatni
 * rasmiy manbadan tasdiqlash kerak, shuning uchun u qat'iy emas — sozlanadigan.
 * `warnMarginKmh` — chegaraga yaqinlashganda oldindan ogohlantirish.
 */
export function checkSpeed(
  speedMps: number,
  limitKmh: number | null | undefined,
  toleranceKmh = 0,
  warnMarginKmh = 5,
): SpeedCheck {
  const speedKmh = mpsToKmh(speedMps);

  if (limitKmh === null || limitKmh === undefined || !Number.isFinite(limitKmh)) {
    return { speedKmh, limitKmh: null, overByKmh: 0, status: 'unknown' };
  }

  const overByKmh = speedKmh - limitKmh;
  const hardLimit = limitKmh + toleranceKmh;

  let status: SpeedStatus = 'ok';
  if (speedKmh > hardLimit) status = 'over';
  else if (speedKmh > hardLimit - warnMarginKmh) status = 'warn';

  return { speedKmh, limitKmh, overByKmh, status };
}
