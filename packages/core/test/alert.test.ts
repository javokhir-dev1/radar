import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { destinationPoint, kmhToMps } from '../src/geo.ts';
import {
  DEFAULT_ALERT_OPTIONS,
  alertDistanceM,
  checkSpeed,
  computeAlerts,
  evaluateCamera,
  type Camera,
  type DriverState,
} from '../src/alert.ts';

const ME = { lat: 41.3, lon: 69.25 };

/** Sharqqa 100 km/h da ketayotgan haydovchi. */
function driver(overrides: Partial<DriverState> = {}): DriverState {
  return {
    ...ME,
    headingDeg: 90,
    speedMps: kmhToMps(100),
    ...overrides,
  };
}

/** `bearing` yo'nalishida `distM` metr uzoqlikda kamera yaratadi. */
function cameraAt(
  bearing: number,
  distM: number,
  overrides: Partial<Camera> = {},
): Camera {
  const p = destinationPoint(ME, bearing, distM);
  return { id: `cam-${bearing}-${distM}`, type: 'fixed', ...p, ...overrides };
}

describe('alertDistanceM', () => {
  test('tezlikka mutanosib', () => {
    // 100 km/h = 27.78 m/s → 27.78 * 15 = 416.7 m
    const d = alertDistanceM(kmhToMps(100));
    assert.ok(Math.abs(d - 416.7) < 1, `kutilgan ~417, olindi ${d}`);
  });

  test('pastdan cheklanadi — sekin harakatda ham yetarli masofa', () => {
    assert.equal(alertDistanceM(kmhToMps(40)), DEFAULT_ALERT_OPTIONS.minDistanceM);
  });

  test('yuqoridan cheklanadi — juda erta ogohlantirish unutiladi', () => {
    assert.equal(alertDistanceM(kmhToMps(400)), DEFAULT_ALERT_OPTIONS.maxDistanceM);
  });
});

describe('evaluateCamera — asosiy holatlar', () => {
  test("oldinda, bir xil yo'nalishda, masofada → ogohlantiradi", () => {
    const ev = evaluateCamera(driver(), cameraAt(90, 300, { direction: 90 }));
    assert.equal(ev.alert, true);
    assert.equal(ev.level, 'notice');
    assert.equal(ev.directionConfirmed, true);
    assert.ok(Math.abs(ev.distanceM - 300) < 1);
  });

  test('juda yaqin → imminent daraja', () => {
    // imminent chegara = max(120, 27.78*6) = 166.7 m
    const ev = evaluateCamera(driver(), cameraAt(90, 100, { direction: 90 }));
    assert.equal(ev.alert, true);
    assert.equal(ev.level, 'imminent');
  });

  test('orqada qolgan radar → jim', () => {
    const ev = evaluateCamera(driver(), cameraAt(270, 200, { direction: 90 }));
    assert.equal(ev.alert, false);
    assert.equal(ev.skipReason, 'behind');
  });

  test("qarama-qarshi yo'nalishga qaragan radar → jim", () => {
    // Eng muhim test: qarama-qarshi yo'lakda turgan radar uchun signal berilmasin.
    const ev = evaluateCamera(driver(), cameraAt(90, 300, { direction: 270 }));
    assert.equal(ev.alert, false);
    assert.equal(ev.skipReason, 'wrong_direction');
  });

  test('ogohlantirish masofasidan uzoq → hali jim', () => {
    const ev = evaluateCamera(driver(), cameraAt(90, 900, { direction: 90 }));
    assert.equal(ev.alert, false);
    assert.equal(ev.skipReason, 'too_far');
    // Lekin yo'nalish tekshiruvidan o'tgani belgilanadi.
    assert.equal(ev.directionConfirmed, true);
  });

  test("to'xtagan holatda → jim (tezlik jarimasi yo'q)", () => {
    const ev = evaluateCamera(
      driver({ speedMps: 0 }),
      cameraAt(90, 100, { direction: 90 }),
    );
    assert.equal(ev.alert, false);
    assert.equal(ev.skipReason, 'too_slow');
  });

  test("GPS yo'nalish bermasa → jim (filtrlashning iloji yo'q)", () => {
    const ev = evaluateCamera(
      driver({ headingDeg: null }),
      cameraAt(90, 300, { direction: 90 }),
    );
    assert.equal(ev.alert, false);
    assert.equal(ev.skipReason, 'no_heading');
  });
});

describe("evaluateCamera — yo'nalish noma'lum (OSM'da 55% shunday)", () => {
  const noDirection = () => cameraAt(90, 300, { direction: null });

  test('default: ogohlantiradi, lekin tasdiqlanmagan deb belgilaydi', () => {
    const ev = evaluateCamera(driver(), noDirection());
    assert.equal(ev.alert, true);
    assert.equal(ev.directionConfirmed, false);
  });

  test('qat\'iy rejimda: umuman ogohlantirmaydi', () => {
    const ev = evaluateCamera(driver(), noDirection(), {
      ...DEFAULT_ALERT_OPTIONS,
      warnOnUnknownDirection: false,
    });
    assert.equal(ev.alert, false);
    assert.equal(ev.skipReason, 'unknown_direction_suppressed');
  });
});

describe('evaluateCamera — ikki tomonlama kamera', () => {
  test("qarama-qarshi yo'nalishda ham ogohlantiradi", () => {
    const ev = evaluateCamera(
      driver(),
      cameraAt(90, 300, { direction: 270, bidirectional: true }),
    );
    assert.equal(ev.alert, true);
    assert.equal(ev.directionConfirmed, true);
  });
});

describe('evaluateCamera — burchak chegaralari', () => {
  test('konus ichidagi biroz yon radar → ogohlantiradi', () => {
    // 90° dan 20° chetda — hali ham "oldimda" (konus 35°).
    const ev = evaluateCamera(driver(), cameraAt(110, 300, { direction: 90 }));
    assert.equal(ev.alert, true);
  });

  test("konusdan tashqaridagi yon ko'cha → jim", () => {
    // 90° dan 50° chetda — parallel/yon ko'cha, bizniki emas.
    const ev = evaluateCamera(driver(), cameraAt(140, 300, { direction: 90 }));
    assert.equal(ev.alert, false);
    assert.equal(ev.skipReason, 'behind');
  });

  test("yo'nalish tolerantligi chegarasida (45°) → ogohlantiradi", () => {
    const ev = evaluateCamera(driver(), cameraAt(90, 300, { direction: 130 }));
    assert.equal(ev.alert, true);
  });

  test('0/360 chegarasida ham to\'g\'ri ishlaydi', () => {
    // Shimolga ketyapmiz (heading 0), radar 355° ga qaragan — bu bir xil yo'nalish.
    const north = { ...ME, headingDeg: 0, speedMps: kmhToMps(100) };
    const cam = destinationPoint(ME, 5, 300);
    const ev = evaluateCamera(north, {
      id: 'n', type: 'fixed', ...cam, direction: 355,
    });
    assert.equal(ev.alert, true);
    assert.equal(ev.directionConfirmed, true);
  });
});

describe('computeAlerts', () => {
  test('faqat kerakli radarlarni, eng yaqinidan boshlab qaytaradi', () => {
    const cameras: Camera[] = [
      cameraAt(90, 400, { id: 'uzoq', direction: 90 }),
      cameraAt(90, 150, { id: 'yaqin', direction: 90 }),
      cameraAt(270, 100, { id: 'orqada', direction: 270 }),
      cameraAt(90, 300, { id: 'teskari', direction: 270 }),
      cameraAt(90, 5000, { id: 'juda-uzoq', direction: 90 }),
    ];

    const alerts = computeAlerts(driver(), cameras);
    assert.deepEqual(alerts.map((a) => a.camera.id), ['yaqin', 'uzoq']);
  });

  test("bo'sh ro'yxat — bo'sh natija", () => {
    assert.deepEqual(computeAlerts(driver(), []), []);
  });
});

describe('checkSpeed', () => {
  test("cheklov noma'lum", () => {
    assert.equal(checkSpeed(kmhToMps(90), null).status, 'unknown');
  });

  test('cheklov ichida', () => {
    const r = checkSpeed(kmhToMps(60), 70);
    assert.equal(r.status, 'ok');
    assert.ok(r.overByKmh < 0);
  });

  test('chegaraga yaqin → ogohlantirish', () => {
    assert.equal(checkSpeed(kmhToMps(67), 70).status, 'warn');
  });

  test('oshirgan', () => {
    const r = checkSpeed(kmhToMps(85), 70);
    assert.equal(r.status, 'over');
    assert.ok(Math.abs(r.overByKmh - 15) < 0.01);
  });

  test('tolerantlik hisobga olinadi', () => {
    // 70 cheklov + 20 tolerantlik → 85 hali "over" emas.
    assert.notEqual(checkSpeed(kmhToMps(85), 70, 20).status, 'over');
    assert.equal(checkSpeed(kmhToMps(95), 70, 20).status, 'over');
  });
});
