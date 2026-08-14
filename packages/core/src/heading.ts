/**
 * Harakat yo'nalishini GPS trekidan aniqlash.
 *
 * Muammo: Android'da `coords.heading` ko'pincha magnit kompasdan keladi va
 * mashinada ishonchsiz — telefon cho'ntakda yotgan bo'lsa, ko'rsatkich mashina
 * yo'nalishi bilan hech qanday aloqasi bo'lmaydi. To'xtaganda esa u umuman
 * shovqin.
 *
 * Yechim: yo'nalishni ketma-ket GPS nuqtalaridan hisoblaymiz. Bu sekinroq
 * javob beradi, lekin mashinada beqiyos aniqroq. GPS `heading` faqat zaxira
 * sifatida ishlatiladi.
 *
 * Nega bu muhim: yo'nalish noto'g'ri bo'lsa, `evaluateCamera` oldindagi radarni
 * "orqada" deb hisoblab, ogohlantirmay qo'yadi.
 */

import { haversineMeters, bearingDeg, type LatLon } from './geo.ts';

export interface HeadingFilterOptions {
  /** Shundan sekin harakatda yo'nalish aniqlanmaydi (m/s). */
  minSpeedMps: number;
  /** Yangi azimut hisoblash uchun kerakli minimal siljish (m). */
  minStepM: number;
}

export const DEFAULT_HEADING_OPTIONS: HeadingFilterOptions = {
  minSpeedMps: 2.8, // ~10 km/h
  minStepM: 15,
};

export class HeadingFilter {
  #anchor: LatLon | null = null;
  #heading: number | null = null;
  readonly #opts: HeadingFilterOptions;

  constructor(opts: HeadingFilterOptions = DEFAULT_HEADING_OPTIONS) {
    this.#opts = opts;
  }

  reset(): void {
    this.#anchor = null;
    this.#heading = null;
  }

  /**
   * Yangi GPS nuqtasini qabul qiladi va joriy yo'nalishni qaytaradi.
   * `null` — yo'nalish hali ishonchli aniqlanmagan (ogohlantirilmaydi).
   */
  push(
    point: LatLon,
    speedMps: number,
    gpsHeading: number | null = null,
  ): number | null {
    // Sekin harakatda yoki to'xtaganda — treкdan ham, kompasdan ham foyda yo'q.
    if (speedMps < this.#opts.minSpeedMps) {
      this.#anchor = { lat: point.lat, lon: point.lon };
      this.#heading = null;
      return null;
    }

    if (this.#anchor === null) {
      this.#anchor = { lat: point.lat, lon: point.lon };
      // Hali trek yo'q — bor bo'lsa GPS qiymatidan foydalanamiz.
      return this.#heading ?? normalizeOrNull(gpsHeading);
    }

    const step = haversineMeters(this.#anchor, point);
    if (step >= this.#opts.minStepM) {
      this.#heading = bearingDeg(this.#anchor, point);
      this.#anchor = { lat: point.lat, lon: point.lon };
    }

    return this.#heading ?? normalizeOrNull(gpsHeading);
  }
}

function normalizeOrNull(v: number | null | undefined): number | null {
  // Android joylashuv API'si yo'nalish yo'qligini -1 bilan bildiradi.
  if (v === null || v === undefined || !Number.isFinite(v) || v < 0) return null;
  return v % 360;
}
