/**
 * Kameralar uchun tarmoqli (grid) fazoviy indeks.
 *
 * Har GPS yangilanishida (1 Hz) butun bazani ko'rib chiqish mumkin emas: 471 ta
 * kamerada bu sezilmaydi, 50 000 tada esa telefon qiziy boshlaydi. Indeks
 * so'rovni faqat qo'shni kataklar bilan cheklaydi.
 *
 * Nega SQLite R*Tree emas: u serverdan sinxronlanadigan katta baza uchun
 * kerak bo'ladi. Hozirgi bosqichda baza ilovaga birga yuklanadi va xotiraga
 * sig'adi — native modul qo'shishning hojati yo'q.
 */

import { boundingBox, haversineMeters, type LatLon } from './geo.ts';
import type { Camera } from './alert.ts';

/** Katak o'lchami gradusda. 0.05° ≈ 5.5 km — 3 km radiusli so'rov uchun mos. */
const DEFAULT_CELL_DEG = 0.05;

export class CameraGridIndex {
  readonly #cells = new Map<string, Camera[]>();
  readonly #cellDeg: number;
  readonly #all: readonly Camera[];

  constructor(cameras: readonly Camera[], cellDeg: number = DEFAULT_CELL_DEG) {
    this.#cellDeg = cellDeg;
    this.#all = cameras;
    for (const cam of cameras) {
      const key = this.#key(cam.lat, cam.lon);
      const bucket = this.#cells.get(key);
      if (bucket) bucket.push(cam);
      else this.#cells.set(key, [cam]);
    }
  }

  get size(): number {
    return this.#all.length;
  }

  #key(lat: number, lon: number): string {
    return `${Math.floor(lat / this.#cellDeg)}:${Math.floor(lon / this.#cellDeg)}`;
  }

  /** Markazdan `radiusM` metr ichidagi kameralar (tartibsiz). */
  query(center: LatLon, radiusM: number): Camera[] {
    const bb = boundingBox(center, radiusM);

    const latMin = Math.floor(bb.minLat / this.#cellDeg);
    const latMax = Math.floor(bb.maxLat / this.#cellDeg);
    const lonMin = Math.floor(bb.minLon / this.#cellDeg);
    const lonMax = Math.floor(bb.maxLon / this.#cellDeg);

    const out: Camera[] = [];
    for (let y = latMin; y <= latMax; y++) {
      for (let x = lonMin; x <= lonMax; x++) {
        const bucket = this.#cells.get(`${y}:${x}`);
        if (!bucket) continue;
        // Katak to'rtburchak, so'rov doira — chetlarini aniq masofa bilan kesamiz.
        for (const cam of bucket) {
          if (haversineMeters(center, cam) <= radiusM) out.push(cam);
        }
      }
    }
    return out;
  }
}
