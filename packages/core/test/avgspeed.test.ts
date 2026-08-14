import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { destinationPoint } from '../src/geo.ts';
import {
  sessionStatus,
  startSession,
  updateSession,
  type AvgZone,
} from '../src/avgspeed.ts';

const START = { lat: 40.5, lon: 67.5 };

/** 12 km uzunlikdagi, 100 km/h cheklovli zona (trassa uchastkasi). */
const ZONE: AvgZone = {
  id: 1,
  maxspeedKmh: 100,
  lengthM: 12_000,
  roadRef: '4P-1',
};

const T0 = 1_700_000_000_000;

/**
 * Zona bo'ylab `speedKmh` tezlikda `seconds` soniya harakatni simulyatsiya qiladi
 * (sharqqa to'g'ri chiziq bo'yicha, 1 Hz GPS).
 */
function drive(
  session: ReturnType<typeof startSession>,
  speedKmh: number,
  seconds: number,
) {
  const stepM = (speedKmh * 1000) / 3600;
  const baseMs = session.lastAtMs;
  let s = session;
  let point = s.lastPoint;
  for (let i = 1; i <= seconds; i++) {
    point = destinationPoint(point, 90, stepM);
    s = updateSession(s, point, baseMs + i * 1000);
  }
  return s;
}

describe('avg speed zone', () => {
  test('yangi sessiya — nol masofa', () => {
    const s = startSession(ZONE, START, T0);
    const st = sessionStatus(s, T0);
    assert.equal(st.travelledM, 0);
    assert.equal(st.averageKmh, 0);
    assert.equal(st.remainingM, 12_000);
  });

  test("cheklov ichida yurish → o'rtacha to'g'ri hisoblanadi", () => {
    let s = startSession(ZONE, START, T0);
    s = drive(s, 90, 120); // 90 km/h da 2 daqiqa = 3 km
    const st = sessionStatus(s, T0 + 120_000);

    assert.ok(Math.abs(st.travelledM - 3000) < 50, `masofa: ${st.travelledM}`);
    assert.ok(Math.abs(st.averageKmh - 90) < 1.5, `o'rtacha: ${st.averageKmh}`);
    assert.equal(st.status, 'ok');
    // Zapas bor: qolgan 9 km ni 100 dan tezroq bosib o'tish mumkin.
    assert.ok(st.maxRemainingKmh !== null && st.maxRemainingKmh > 100);
  });

  test('tez yurish zapasni yeydi → sekinlashish talab qilinadi', () => {
    let s = startSession(ZONE, START, T0);
    s = drive(s, 130, 120); // 2 daqiqa 130 km/h

    const st = sessionStatus(s, T0 + 120_000);
    assert.ok(st.averageKmh > 100, `o'rtacha: ${st.averageKmh}`);
    assert.equal(st.status, 'warn');

    // Muhim: hali tuzatish mumkin — qolgan masofani ~88 km/h da bosib o'tsa,
    // zona oxiridagi o'rtacha cheklovdan oshmaydi. Aynan shu qiymat haydovchiga
    // ko'rsatiladi, "tezlikni pasaytiring" degan mavhum gap emas.
    assert.ok(
      st.maxRemainingKmh !== null &&
        st.maxRemainingKmh > 80 &&
        st.maxRemainingKmh < 100,
      `maxRemaining: ${st.maxRemainingKmh}`,
    );
  });

  test('zapas butunlay tugaganda → over', () => {
    // 11 km ni 90 km/h da bosdik (440 s). Zonani 100 km/h o'rtacha bilan tugatish
    // uchun jami 432 s bor edi — endi qanchalik sekin yurilmasin, buzilish aniq.
    let s = startSession(ZONE, START, T0);
    s = drive(s, 90, 440);

    const st = sessionStatus(s, T0 + 440_000);
    assert.ok(st.remainingM > 0, 'zona hali tugamagan bo\'lishi kerak');
    assert.ok(st.averageKmh < 100, `o'rtacha hali cheklovdan past: ${st.averageKmh}`);
    assert.equal(st.maxRemainingKmh, 0);
    assert.equal(st.status, 'over');
  });

  test("sekin boshlab, keyin tezlashish mumkinligini ko'rsatadi", () => {
    let s = startSession(ZONE, START, T0);
    s = drive(s, 70, 180); // 3 daqiqa 70 km/h = 3.5 km
    const st = sessionStatus(s, T0 + 180_000);

    assert.equal(st.status, 'ok');
    // 3.5 km ni 3 daqiqada bosdik; 12 km ni 100 km/h da 7.2 daqiqada bosish kerak.
    // Qolgan 8.5 km ga 4.2 daqiqa bor → ~120 km/h ruxsat.
    assert.ok(
      st.maxRemainingKmh !== null && st.maxRemainingKmh > 110,
      `maxRemaining: ${st.maxRemainingKmh}`,
    );
  });

  test('GPS shovqini masofaga qo\'shilmaydi', () => {
    // Turgan mashina: koordinata 2 m atrofida "sakraydi".
    let s = startSession(ZONE, START, T0);
    let p = START;
    for (let i = 1; i <= 300; i++) {
      p = destinationPoint(START, (i * 37) % 360, 2);
      s = updateSession(s, p, T0 + i * 1000);
    }
    const st = sessionStatus(s, T0 + 300_000);
    assert.equal(st.travelledM, 0, 'shovqin masofa sifatida yozildi');
    assert.equal(st.averageKmh, 0);
  });

  test('zona oxiriga yetganda yakuniy hukm chiqadi', () => {
    let s = startSession(ZONE, START, T0);
    s = drive(s, 95, 500); // 12 km dan o'tib ketguncha

    assert.notEqual(s.completedAtMs, null, 'sessiya yopilishi kerak edi');

    const st = sessionStatus(s, T0 + 500_000);
    assert.equal(st.remainingM, 0);
    assert.equal(st.maxRemainingKmh, null);
    assert.equal(st.status, 'ok');
    assert.ok(Math.abs(st.averageKmh - 95) < 2, `o'rtacha: ${st.averageKmh}`);
  });

  test("zonadan chiqqach sekin yurish natijani o'zgartirmaydi", () => {
    // Aks holda haydovchi chiqish darvozasidan keyin to'xtab, o'rtachani
    // "yuvib" tashlashi mumkin bo'lardi — real nazorat bunday ishlamaydi.
    let s = startSession(ZONE, START, T0);
    s = drive(s, 120, 400); // zonani buzib o'tdi

    const verdictAtExit = sessionStatus(s, s.completedAtMs as number);
    s = drive(s, 20, 600); // keyin 10 daqiqa sudralib yurdi
    const verdictLater = sessionStatus(s, T0 + 3_000_000);

    assert.equal(verdictLater.averageKmh, verdictAtExit.averageKmh);
    assert.equal(verdictLater.status, verdictAtExit.status);
    assert.ok(verdictAtExit.averageKmh > 100, `o'rtacha: ${verdictAtExit.averageKmh}`);
  });
});
