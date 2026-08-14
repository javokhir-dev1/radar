import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  cameraType,
  directionFromEnforcement,
  parseDirection,
  parseMaxspeed,
  stitchWays,
} from '../osm/dataset.mjs';

describe('parseMaxspeed', () => {
  test('oddiy son', () => {
    assert.equal(parseMaxspeed('70'), 70);
  });

  test("birlik bilan", () => {
    assert.equal(parseMaxspeed('70 km/h'), 70);
    assert.equal(parseMaxspeed('100 kmh'), 100);
  });

  test('mph → km/h', () => {
    assert.equal(parseMaxspeed('50 mph'), 80);
  });

  test("bo'sh yoki noto'g'ri qiymat → null", () => {
    for (const v of [null, undefined, '', 'none', 'signals', 'walk']) {
      assert.equal(parseMaxspeed(v), null, `qiymat: ${v}`);
    }
  });

  test("aql bovar qilmaydigan qiymat → null", () => {
    assert.equal(parseMaxspeed('999'), null);
    assert.equal(parseMaxspeed('0'), null);
  });
});

describe('parseDirection', () => {
  test('gradus', () => {
    const r = parseDirection('270');
    assert.equal(r.direction, 270);
    assert.equal(r.source, 'osm_degrees');
    assert.equal(r.bidirectional, false);
  });

  test('gradus normallashadi', () => {
    assert.equal(parseDirection('370').direction, 10);
    assert.equal(parseDirection('-90').direction, 270);
    assert.equal(parseDirection('360').direction, 0);
  });

  test("kompas nomlari", () => {
    assert.equal(parseDirection('north').direction, 0);
    assert.equal(parseDirection('SE').direction, 135);
    assert.equal(parseDirection('w').direction, 270);
  });

  test("'both' → ikki tomonlama", () => {
    const r = parseDirection('both');
    assert.equal(r.bidirectional, true);
    assert.equal(r.direction, null);
  });

  test("forward/backward — yo'lga nisbatan, hozircha aniqlanmaydi", () => {
    // Azimutga aylantirish uchun yo'l geometriyasi kerak (map-matching bosqichi).
    const r = parseDirection('forward');
    assert.equal(r.direction, null);
    assert.equal(r.source, 'osm_way_relative');
  });

  test("teg yo'q → hammasi null", () => {
    const r = parseDirection(undefined);
    assert.equal(r.direction, null);
    assert.equal(r.source, null);
    assert.equal(r.bidirectional, false);
  });
});

describe('cameraType', () => {
  test('standart — statsionar', () => {
    assert.equal(cameraType({ highway: 'speed_camera' }), 'fixed');
  });

  test('svetofor nazorati', () => {
    assert.equal(cameraType({ enforcement: 'traffic_signals' }), 'red_light');
  });

  test('gabarit/og\'irlik → boshqa', () => {
    assert.equal(cameraType({ enforcement: 'maxheight' }), 'other');
    assert.equal(cameraType({ enforcement: 'maxweight' }), 'other');
  });
});

describe('directionFromEnforcement', () => {
  // O'zbekiston OSM ma'lumotidagi haqiqiy tuzilma: way a'zolari yo'q,
  // faqat from/device (ba'zan to) tugunlari.
  const rel = (members) => ({ members });

  test('from → device azimuti', () => {
    // from g'arbda, device sharqda → harakat sharqqa (90°).
    const r = directionFromEnforcement(
      rel([
        { type: 'node', role: 'from', ref: 1, lat: 41.3, lon: 69.24 },
        { type: 'node', role: 'device', ref: 2, lat: 41.3, lon: 69.25 },
      ]),
    );
    assert.equal(r.deviceId, 2);
    assert.ok(Math.abs(r.direction - 90) <= 1, `azimut: ${r.direction}`);
  });

  test("'to' bo'lsa u ishlatiladi (aniqroq vektor)", () => {
    const r = directionFromEnforcement(
      rel([
        { type: 'node', role: 'from', ref: 1, lat: 41.3, lon: 69.24 },
        { type: 'node', role: 'device', ref: 2, lat: 41.3001, lon: 69.245 },
        { type: 'node', role: 'to', ref: 3, lat: 41.3, lon: 69.26 },
      ]),
    );
    assert.equal(r.deviceId, 2);
    assert.ok(Math.abs(r.direction - 90) <= 1, `azimut: ${r.direction}`);
  });

  test("teskari yo'nalish", () => {
    const r = directionFromEnforcement(
      rel([
        { type: 'node', role: 'from', ref: 1, lat: 41.3, lon: 69.26 },
        { type: 'node', role: 'device', ref: 2, lat: 41.3, lon: 69.25 },
      ]),
    );
    assert.ok(Math.abs(r.direction - 270) <= 1, `azimut: ${r.direction}`);
  });

  test("'from' yo'q → null (5 ta relationda shunday)", () => {
    assert.equal(
      directionFromEnforcement(
        rel([{ type: 'node', role: 'device', ref: 2, lat: 41.3, lon: 69.25 }]),
      ),
      null,
    );
  });

  test("device yo'q → null", () => {
    assert.equal(
      directionFromEnforcement(
        rel([{ type: 'node', role: 'from', ref: 1, lat: 41.3, lon: 69.24 }]),
      ),
      null,
    );
  });

  test("koordinatasiz a'zolar e'tiborga olinmaydi", () => {
    assert.equal(
      directionFromEnforcement(
        rel([
          { type: 'node', role: 'from', ref: 1 },
          { type: 'node', role: 'device', ref: 2, lat: 41.3, lon: 69.25 },
        ]),
      ),
      null,
    );
  });
});

describe('stitchWays', () => {
  const way = (coords) => ({
    type: 'way',
    geometry: coords.map(([lon, lat]) => ({ lon, lat })),
  });

  test("way a'zolari yo'q → null", () => {
    assert.equal(stitchWays([{ type: 'node', ref: 1 }]), null);
    assert.equal(stitchWays([]), null);
    assert.equal(stitchWays(undefined), null);
  });

  test("bitta bo'lak", () => {
    const r = stitchWays([way([[69.0, 41.0], [69.1, 41.0]])]);
    assert.deepEqual(r, [[69.0, 41.0], [69.1, 41.0]]);
  });

  test("ketma-ket bo'laklar ulanadi, tugun takrorlanmaydi", () => {
    const r = stitchWays([
      way([[69.0, 41.0], [69.1, 41.0]]),
      way([[69.1, 41.0], [69.2, 41.0]]),
    ]);
    assert.deepEqual(r, [[69.0, 41.0], [69.1, 41.0], [69.2, 41.0]]);
  });

  test("teskari yozilgan bo'lak to'g'rilanadi", () => {
    // OSM'da bo'laklar ixtiyoriy yo'nalishda saqlanadi — zigzag chiqmasligi kerak.
    const r = stitchWays([
      way([[69.0, 41.0], [69.1, 41.0]]),
      way([[69.2, 41.0], [69.1, 41.0]]), // teskari
    ]);
    assert.deepEqual(r, [[69.0, 41.0], [69.1, 41.0], [69.2, 41.0]]);
  });

  test("tartibsiz bo'laklar to'g'ri tartibda ulanadi", () => {
    const r = stitchWays([
      way([[69.0, 41.0], [69.1, 41.0]]),
      way([[69.2, 41.0], [69.3, 41.0]]),
      way([[69.1, 41.0], [69.2, 41.0]]),
    ]);
    assert.deepEqual(r, [
      [69.0, 41.0], [69.1, 41.0], [69.2, 41.0], [69.3, 41.0],
    ]);
  });
});
