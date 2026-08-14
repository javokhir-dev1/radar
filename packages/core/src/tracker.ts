/**
 * Ogohlantirishlarni e'lon qilish holati.
 *
 * `computeAlerts` har GPS yangilanishida (sekundiga bir marta) bir xil radarni
 * qayta-qayta qaytaradi. To'g'ridan-to'g'ri ovoz chiqarsak, haydovchi 15 soniya
 * davomida 15 marta "radar" eshitadi va ilovani o'chiradi.
 *
 * Bu klass har bir radar uchun qaysi daraja allaqachon aytilganini eslab qoladi
 * va faqat YANGI e'lonlarni qaytaradi. Radar ortda qolgach unutiladi — shuning
 * uchun orqaga qaytib kelinsa, qaytadan ogohlantiriladi.
 *
 * Toza funksiya emas, lekin UI'dan mustaqil — shuning uchun telefonsiz testlanadi.
 */

import type { AlertLevel, Camera, CameraEvaluation } from './alert.ts';

export interface Announcement {
  camera: Camera;
  level: AlertLevel;
  distanceM: number;
  /** Yo'nalish tegi bo'yicha tasdiqlanmagan — yumshoqroq signal berish kerak. */
  uncertain: boolean;
}

export interface AlertTrackerOptions {
  /**
   * Radar shuncha marta ketma-ket ogohlantirish ro'yxatidan tushib qolsa,
   * u haqidagi xotira tozalanadi. GPS bir-ikki sekund "sakrab" ketishi mumkin,
   * shuning uchun darhol unutilmaydi.
   */
  forgetAfterMisses: number;
}

export const DEFAULT_TRACKER_OPTIONS: AlertTrackerOptions = {
  forgetAfterMisses: 5,
};

interface TrackedState {
  announced: Set<AlertLevel>;
  misses: number;
}

export class AlertTracker {
  readonly #state = new Map<string, TrackedState>();
  readonly #opts: AlertTrackerOptions;

  constructor(opts: AlertTrackerOptions = DEFAULT_TRACKER_OPTIONS) {
    this.#opts = opts;
  }

  /** Hozir kuzatilayotgan radarlar soni — asosan diagnostika uchun. */
  get trackedCount(): number {
    return this.#state.size;
  }

  reset(): void {
    this.#state.clear();
  }

  /**
   * Joriy ogohlantirishlar ro'yxatini qabul qiladi va faqat AYTILISHI KERAK
   * bo'lgan yangilarini qaytaradi (eng yaqinidan boshlab).
   */
  update(alerts: readonly CameraEvaluation[]): Announcement[] {
    const seen = new Set<string>();
    const fresh: Announcement[] = [];

    for (const ev of alerts) {
      if (!ev.alert || ev.level === null) continue;

      const id = String(ev.camera.id);
      seen.add(id);

      let st = this.#state.get(id);
      if (!st) {
        st = { announced: new Set(), misses: 0 };
        this.#state.set(id, st);
      }
      st.misses = 0;

      if (st.announced.has(ev.level)) continue;

      st.announced.add(ev.level);
      fresh.push({
        camera: ev.camera,
        level: ev.level,
        distanceM: ev.distanceM,
        uncertain: !ev.directionConfirmed,
      });
    }

    // Ro'yxatdan tushganlarni asta-sekin unutamiz.
    for (const [id, st] of this.#state) {
      if (seen.has(id)) continue;
      st.misses++;
      if (st.misses >= this.#opts.forgetAfterMisses) this.#state.delete(id);
    }

    return fresh.sort((a, b) => a.distanceM - b.distanceM);
  }
}
