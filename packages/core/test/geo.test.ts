import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  angleDiffDeg,
  bearingDeg,
  boundingBox,
  destinationPoint,
  haversineMeters,
  normalizeDeg,
} from '../src/geo.ts';

const TOSHKENT = { lat: 41.2995, lon: 69.2401 };
const SAMARQAND = { lat: 39.627, lon: 66.975 };

describe('haversineMeters', () => {
  test('bir xil nuqta — 0', () => {
    assert.equal(haversineMeters(TOSHKENT, TOSHKENT), 0);
  });

  test("Toshkent–Samarqand to'g'ri chiziq ~270 km", () => {
    const d = haversineMeters(TOSHKENT, SAMARQAND);
    assert.ok(d > 265_000 && d < 285_000, `kutilmagan masofa: ${d} m`);
  });

  test('simmetrik', () => {
    const ab = haversineMeters(TOSHKENT, SAMARQAND);
    const ba = haversineMeters(SAMARQAND, TOSHKENT);
    assert.ok(Math.abs(ab - ba) < 1e-6);
  });

  test('destinationPoint bilan mos keladi', () => {
    const p = destinationPoint(TOSHKENT, 90, 1000);
    assert.ok(Math.abs(haversineMeters(TOSHKENT, p) - 1000) < 0.5);
  });
});

describe('bearingDeg', () => {
  test('shimol = 0', () => {
    const north = destinationPoint(TOSHKENT, 0, 500);
    assert.ok(angleDiffDeg(bearingDeg(TOSHKENT, north), 0) < 0.5);
  });

  test('sharq = 90', () => {
    const east = destinationPoint(TOSHKENT, 90, 500);
    assert.ok(angleDiffDeg(bearingDeg(TOSHKENT, east), 90) < 0.5);
  });

  test("g'arb = 270", () => {
    const west = destinationPoint(TOSHKENT, 270, 500);
    assert.ok(angleDiffDeg(bearingDeg(TOSHKENT, west), 270) < 0.5);
  });
});

describe('normalizeDeg / angleDiffDeg', () => {
  test('manfiy burchak normallashadi', () => {
    assert.equal(normalizeDeg(-90), 270);
    assert.equal(normalizeDeg(450), 90);
  });

  test('0/360 chegarasidan oshib o\'tadi', () => {
    // Eng ko'p uchraydigan xato: 350 va 10 orasidagi farqni 340 deb hisoblash.
    assert.equal(angleDiffDeg(350, 10), 20);
    assert.equal(angleDiffDeg(10, 350), 20);
  });

  test('maksimal farq 180', () => {
    assert.equal(angleDiffDeg(0, 180), 180);
    assert.equal(angleDiffDeg(0, 181), 179);
  });
});

describe('boundingBox', () => {
  test('markazni o\'z ichiga oladi va radiusdan kichik emas', () => {
    const bb = boundingBox(TOSHKENT, 3000);
    assert.ok(bb.minLat < TOSHKENT.lat && bb.maxLat > TOSHKENT.lat);
    assert.ok(bb.minLon < TOSHKENT.lon && bb.maxLon > TOSHKENT.lon);

    // Radius chetidagi nuqtalar quti ichida qolishi shart — aks holda
    // R*Tree filtri haqiqiy radarni o'tkazib yuboradi.
    for (const brg of [0, 45, 90, 135, 180, 225, 270, 315]) {
      const p = destinationPoint(TOSHKENT, brg, 3000);
      assert.ok(
        p.lat >= bb.minLat && p.lat <= bb.maxLat &&
        p.lon >= bb.minLon && p.lon <= bb.maxLon,
        `${brg}° dagi nuqta quti tashqarisida qoldi`,
      );
    }
  });
});
