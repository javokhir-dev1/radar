import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { destinationPoint, kmhToMps } from '../src/geo.ts';
import { computeAlerts, type Camera, type DriverState } from '../src/alert.ts';
import { AlertTracker } from '../src/tracker.ts';
import { CameraGridIndex } from '../src/spatial-index.ts';

const ME = { lat: 41.3, lon: 69.25 };

function at(bearing: number, distM: number, extra: Partial<Camera> = {}): Camera {
  return {
    id: extra.id ?? `c${bearing}-${distM}`,
    type: 'fixed',
    ...destinationPoint(ME, bearing, distM),
    ...extra,
  };
}

function driverAt(point: { lat: number; lon: number }, speedKmh = 100): DriverState {
  return { ...point, headingDeg: 90, speedMps: kmhToMps(speedKmh) };
}

describe('AlertTracker', () => {
  test('birinchi yaqinlashuvda e\'lon qiladi', () => {
    const tracker = new AlertTracker();
    const cam = at(90, 400, { id: 'a', direction: 90 });
    const alerts = computeAlerts(driverAt(ME), [cam]);

    const fresh = tracker.update(alerts);
    assert.equal(fresh.length, 1);
    assert.equal(fresh[0].camera.id, 'a');
    assert.equal(fresh[0].level, 'notice');
    assert.equal(fresh[0].uncertain, false);
  });

  test("bir xil darajani takrorlamaydi — asosiy vazifasi", () => {
    const tracker = new AlertTracker();
    const cam = at(90, 400, { id: 'a', direction: 90 });

    // 1 Hz da 10 ta yangilanish, radar hali ham "notice" masofasida.
    let announcements = 0;
    for (let i = 0; i < 10; i++) {
      announcements += tracker.update(computeAlerts(driverAt(ME), [cam])).length;
    }
    assert.equal(announcements, 1, 'radar bir necha marta e\'lon qilindi');
  });

  test("yaqinlashganda 'imminent' alohida e'lon qilinadi", () => {
    const tracker = new AlertTracker();
    const cam = at(90, 400, { id: 'a', direction: 90 });

    const first = tracker.update(computeAlerts(driverAt(ME), [cam]));
    assert.equal(first[0].level, 'notice');

    // Radarga 100 m qolguncha yaqinlashamiz.
    const closer = destinationPoint(ME, 90, 300);
    const second = tracker.update(computeAlerts(driverAt(closer), [cam]));
    assert.equal(second.length, 1);
    assert.equal(second[0].level, 'imminent');

    // Yana yaqinlashsak — yangi e'lon yo'q.
    const closer2 = destinationPoint(ME, 90, 350);
    assert.equal(tracker.update(computeAlerts(driverAt(closer2), [cam])).length, 0);
  });

  test("radar ortda qolgach unutiladi va qayta kelinsa yana aytiladi", () => {
    const tracker = new AlertTracker({ forgetAfterMisses: 3 });
    const cam = at(90, 400, { id: 'a', direction: 90 });

    assert.equal(tracker.update(computeAlerts(driverAt(ME), [cam])).length, 1);

    // Radardan o'tib ketdik — endi ogohlantirish ro'yxatida yo'q.
    for (let i = 0; i < 3; i++) tracker.update([]);
    assert.equal(tracker.trackedCount, 0, 'xotira tozalanmadi');

    // Orqaga qaytib qayta yaqinlashdik.
    const again = tracker.update(computeAlerts(driverAt(ME), [cam]));
    assert.equal(again.length, 1);
  });

  test("qisqa GPS uzilishi xotirani o'chirmaydi", () => {
    const tracker = new AlertTracker({ forgetAfterMisses: 5 });
    const cam = at(90, 400, { id: 'a', direction: 90 });

    tracker.update(computeAlerts(driverAt(ME), [cam]));
    tracker.update([]); // 1 ta uzilish
    tracker.update([]); // 2 ta

    // Qayta paydo bo'ldi — takroran e'lon qilinmasligi kerak.
    assert.equal(tracker.update(computeAlerts(driverAt(ME), [cam])).length, 0);
  });

  test("yo'nalishi tasdiqlanmagan radar belgilanadi", () => {
    const tracker = new AlertTracker();
    const cam = at(90, 400, { id: 'a', direction: null });
    const fresh = tracker.update(computeAlerts(driverAt(ME), [cam]));
    assert.equal(fresh[0].uncertain, true);
  });

  test("bir nechta radar — eng yaqini birinchi", () => {
    const tracker = new AlertTracker();
    const cameras = [
      at(90, 400, { id: 'uzoq', direction: 90 }),
      at(90, 150, { id: 'yaqin', direction: 90 }),
    ];
    const fresh = tracker.update(computeAlerts(driverAt(ME), cameras));
    assert.deepEqual(fresh.map((f) => f.camera.id), ['yaqin', 'uzoq']);
  });

  test('reset hammasini tozalaydi', () => {
    const tracker = new AlertTracker();
    const cam = at(90, 400, { id: 'a', direction: 90 });
    tracker.update(computeAlerts(driverAt(ME), [cam]));
    tracker.reset();
    assert.equal(tracker.trackedCount, 0);
    assert.equal(tracker.update(computeAlerts(driverAt(ME), [cam])).length, 1);
  });
});

describe('CameraGridIndex', () => {
  /** Toshkent atrofida tarqoq 2000 ta kamera. */
  const cameras: Camera[] = Array.from({ length: 2000 }, (_, i) => ({
    id: i,
    type: 'fixed' as const,
    lat: 41.0 + (i % 50) * 0.02,
    lon: 69.0 + Math.floor(i / 50) * 0.02,
  }));

  test('hammasi indekslanadi', () => {
    assert.equal(new CameraGridIndex(cameras).size, 2000);
  });

  test("chiziqli qidiruv bilan bir xil natija beradi", () => {
    // Indeks tezlik uchun, natija esa aynan bir xil bo'lishi shart.
    const index = new CameraGridIndex(cameras);
    const center = { lat: 41.3, lon: 69.4 };

    for (const radius of [500, 3000, 10_000]) {
      const fromIndex = new Set(index.query(center, radius).map((c) => c.id));
      const brute = new Set(
        cameras
          .filter((c) => {
            const dLat = (c.lat - center.lat) * 111_320;
            const dLon =
              (c.lon - center.lon) * 111_320 * Math.cos((center.lat * Math.PI) / 180);
            return Math.sqrt(dLat ** 2 + dLon ** 2) <= radius;
          })
          .map((c) => c.id),
      );
      // Taxminiy tekis geometriya bilan taqqoslash — chetdagi bir-ikki nuqta
      // farq qilishi mumkin, shuning uchun juda katta farq bo'lmasligini tekshiramiz.
      const diff = [...brute].filter((id) => !fromIndex.has(id)).length;
      assert.ok(diff <= 2, `radius ${radius}: ${diff} ta nuqta tushib qoldi`);
    }
  });

  test("radiusdan tashqaridagilarni qaytarmaydi", () => {
    const index = new CameraGridIndex(cameras);
    const center = { lat: 41.3, lon: 69.4 };
    const found = index.query(center, 1000);
    for (const cam of found) {
      const dLat = (cam.lat - center.lat) * 111_320;
      const dLon =
        (cam.lon - center.lon) * 111_320 * Math.cos((center.lat * Math.PI) / 180);
      assert.ok(Math.sqrt(dLat ** 2 + dLon ** 2) <= 1100, 'radiusdan tashqarida');
    }
  });

  test("bo'sh hududda bo'sh natija", () => {
    const index = new CameraGridIndex(cameras);
    assert.deepEqual(index.query({ lat: 10, lon: 10 }, 5000), []);
  });

  test("bo'sh indeks", () => {
    assert.deepEqual(new CameraGridIndex([]).query({ lat: 41, lon: 69 }, 5000), []);
  });
});
