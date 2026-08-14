/**
 * O'rtacha tezlik nazorati (section control) — zonaga kirishdan chiqishgacha
 * o'rtacha tezlikni kuzatib boradi.
 *
 * OSM'da O'zbekiston bo'yicha 67 ta `enforcement=maxspeed` relation topilgan,
 * ya'ni bu real mavjud nazorat turi. Oddiy "nuqtaviy" radar mantiqidan farqi:
 * bitta joyda tezlikni pasaytirish yordam bermaydi — butun uchastka bo'yicha
 * o'rtacha hisoblanadi.
 *
 * Eng foydali chiqish qiymati — `maxRemainingKmh`: "cheklovda qolish uchun
 * qolgan masofani ko'pi bilan shuncha tezlikda bosib o'tish mumkin".
 */

import { haversineMeters, mpsToKmh, type LatLon } from './geo.ts';

export interface AvgZone {
  id: string | number;
  maxspeedKmh: number;
  lengthM: number;
  name?: string | null;
  roadRef?: string | null;
}

export interface AvgZoneSession {
  zone: AvgZone;
  startedAtMs: number;
  lastAtMs: number;
  lastPoint: LatLon;
  /** Zona ichida haqiqatda bosib o'tilgan masofa (GPS treki bo'yicha). */
  travelledM: number;
  /**
   * Chiqish darvozasidan o'tilgan vaqt. NULL — hali zona ichidamiz.
   * Tugagach sessiya muzlaydi: keyingi GPS nuqtalari natijaga ta'sir qilmaydi,
   * aks holda zonadan chiqib sekin yurish "o'rtachani tuzatib" yuborardi.
   */
  completedAtMs: number | null;
}

export interface AvgZoneStatus {
  zone: AvgZone;
  elapsedSeconds: number;
  travelledM: number;
  remainingM: number;
  /** Hozirgacha bo'lgan o'rtacha tezlik, km/h. */
  averageKmh: number;
  /**
   * Zona oxirigacha cheklovni buzmaslik uchun ruxsat etilgan maksimal o'rtacha
   * tezlik. Agar allaqachon buzilgan bo'lsa — 0.
   * lengthM noma'lum yoki zona tugagan bo'lsa — null.
   */
  maxRemainingKmh: number | null;
  /**
   * ok   — cheklov tezligida davom etsa ham yetadi;
   * warn — cheklovdan sekinroq yurish kerak (zapas yeyilgan);
   * over — buzilishning oldini olib bo'lmaydi (yoki zona buzilish bilan tugadi).
   */
  status: 'ok' | 'warn' | 'over';
}

export function startSession(
  zone: AvgZone,
  point: LatLon,
  atMs: number,
): AvgZoneSession {
  return {
    zone,
    startedAtMs: atMs,
    lastAtMs: atMs,
    lastPoint: { lat: point.lat, lon: point.lon },
    travelledM: 0,
    completedAtMs: null,
  };
}

/**
 * Yangi GPS nuqtasi bilan sessiyani yangilaydi (o'zgarmas — yangi obyekt qaytaradi).
 *
 * `minStepM` — GPS shovqinini filtrlaydi: turgan joyda ham koordinata 2-5 m
 * "sakraydi", uni masofaga qo'shsak o'rtacha tezlik noto'g'ri chiqadi.
 */
export function updateSession(
  session: AvgZoneSession,
  point: LatLon,
  atMs: number,
  minStepM = 5,
): AvgZoneSession {
  // Zona tugagan — natija o'zgarmaydi.
  if (session.completedAtMs !== null) return session;

  const step = haversineMeters(session.lastPoint, point);
  if (step < minStepM) {
    // Nuqtani yangilamaymiz ham — aks holda shovqin asta-sekin yig'ilib boradi.
    return { ...session, lastAtMs: atMs };
  }

  const travelledM = session.travelledM + step;
  const completed = session.zone.lengthM > 0 && travelledM >= session.zone.lengthM;

  return {
    ...session,
    lastAtMs: atMs,
    lastPoint: { lat: point.lat, lon: point.lon },
    travelledM,
    completedAtMs: completed ? atMs : null,
  };
}

export function sessionStatus(
  session: AvgZoneSession,
  nowMs: number,
  warnMarginKmh = 5,
): AvgZoneStatus {
  // Zona tugagan bo'lsa vaqt ham chiqish darvozasida to'xtaydi.
  const effectiveNowMs = session.completedAtMs ?? nowMs;
  const elapsedSeconds = Math.max(0, (effectiveNowMs - session.startedAtMs) / 1000);
  const { zone, travelledM } = session;

  const averageKmh =
    elapsedSeconds > 0 ? mpsToKmh(travelledM / elapsedSeconds) : 0;

  const remainingM = Math.max(0, zone.lengthM - travelledM);

  let maxRemainingKmh: number | null = null;
  if (Number.isFinite(zone.lengthM) && zone.lengthM > 0 && remainingM > 0) {
    // Butun zonani cheklov bilan bosib o'tish uchun ruxsat etilgan umumiy vaqt.
    //   soat = (lengthM / 1000) / maxspeedKmh   →   soniya = lengthM * 3.6 / maxspeedKmh
    const allowedTotalSeconds = (zone.lengthM * 3.6) / zone.maxspeedKmh;
    const remainingSeconds = allowedTotalSeconds - elapsedSeconds;
    maxRemainingKmh =
      remainingSeconds > 0 ? mpsToKmh(remainingM / remainingSeconds) : 0;
  }

  // Status joriy tezlik bo'yicha emas, ZONA OXIRIDAGI natija bo'yicha aniqlanadi —
  // nazorat aynan shu tarzda ishlaydi. Bir muddat tez yurish hali buzilish emas,
  // agar keyin qoplab ketilsa.
  let status: AvgZoneStatus['status'];
  if (remainingM <= 0) {
    // Zona tugadi — yakuniy hukm.
    status = averageKmh > zone.maxspeedKmh ? 'over' : 'ok';
  } else if (maxRemainingKmh !== null && maxRemainingKmh <= 0) {
    // Zapas butunlay tugadi: endi qanchalik sekin yurilmasin, cheklov buziladi.
    status = 'over';
  } else if (
    maxRemainingKmh !== null &&
    maxRemainingKmh < zone.maxspeedKmh - warnMarginKmh
  ) {
    // Cheklovdan pastroq tezlikda yurish talab qilinadi — zapas yeyilgan.
    status = 'warn';
  } else {
    status = 'ok';
  }

  return {
    zone,
    elapsedSeconds,
    travelledM,
    remainingM,
    averageKmh,
    maxRemainingKmh,
    status,
  };
}
