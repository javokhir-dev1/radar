import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { angleDiffDeg, destinationPoint, kmhToMps } from '../src/geo.ts';
import { HeadingFilter } from '../src/heading.ts';

const START = { lat: 41.3, lon: 69.25 };
const DRIVING = kmhToMps(90);

describe('HeadingFilter', () => {
  test("to'xtaganda yo'nalish yo'q", () => {
    const f = new HeadingFilter();
    assert.equal(f.push(START, 0, 123), null);
    assert.equal(f.push(START, kmhToMps(3), 123), null);
  });

  test("trek bo'yicha yo'nalishni aniqlaydi", () => {
    const f = new HeadingFilter();
    let p = START;
    f.push(p, DRIVING);

    // Sharqqa 25 m qadamlar bilan yuramiz.
    let heading: number | null = null;
    for (let i = 0; i < 5; i++) {
      p = destinationPoint(p, 90, 25);
      heading = f.push(p, DRIVING);
    }

    assert.ok(heading !== null);
    assert.ok(angleDiffDeg(heading, 90) < 2, `yo'nalish: ${heading}`);
  });

  test("GPS kompasidan ustun turadi", () => {
    // Telefon cho'ntakda — kompas 200° ko'rsatyapti, mashina esa sharqqa ketyapti.
    const f = new HeadingFilter();
    let p = START;
    f.push(p, DRIVING, 200);

    let heading: number | null = null;
    for (let i = 0; i < 5; i++) {
      p = destinationPoint(p, 90, 25);
      heading = f.push(p, DRIVING, 200);
    }

    assert.ok(heading !== null);
    assert.ok(angleDiffDeg(heading, 90) < 2, `kompas qiymati ishlatildi: ${heading}`);
  });

  test("trek hali yo'q bo'lsa GPS qiymatidan foydalanadi", () => {
    const f = new HeadingFilter();
    assert.equal(f.push(START, DRIVING, 45), 45);
  });

  test("Android'ning -1 qiymati yo'nalish emas", () => {
    // Android joylashuv API'si yo'nalish yo'qligini -1 bilan bildiradi;
    // uni azimut deb qabul qilsak, radar filtri butunlay buziladi.
    const f = new HeadingFilter();
    assert.equal(f.push(START, DRIVING, -1), null);
  });

  test("kichik siljishda yo'nalish o'zgarmaydi (GPS shovqini)", () => {
    const f = new HeadingFilter();
    let p = START;
    f.push(p, DRIVING);
    for (let i = 0; i < 4; i++) {
      p = destinationPoint(p, 90, 25);
      f.push(p, DRIVING);
    }
    const stable = f.push(p, DRIVING);

    // Turgan joyda 3 m "sakrash" — yo'nalish sakramasligi kerak.
    const jittered = destinationPoint(p, 250, 3);
    assert.equal(f.push(jittered, DRIVING), stable);
  });

  test("burilishdan keyin yangi yo'nalishga o'tadi", () => {
    const f = new HeadingFilter();
    let p = START;
    f.push(p, DRIVING);
    for (let i = 0; i < 4; i++) {
      p = destinationPoint(p, 90, 25);
      f.push(p, DRIVING);
    }

    // Shimolga burildik.
    let heading: number | null = null;
    for (let i = 0; i < 5; i++) {
      p = destinationPoint(p, 0, 25);
      heading = f.push(p, DRIVING);
    }
    assert.ok(heading !== null);
    assert.ok(angleDiffDeg(heading, 0) < 3, `yo'nalish: ${heading}`);
  });

  test("to'xtagandan keyin qayta yurishda tiklanadi", () => {
    const f = new HeadingFilter();
    let p = START;
    f.push(p, DRIVING);
    for (let i = 0; i < 4; i++) {
      p = destinationPoint(p, 90, 25);
      f.push(p, DRIVING);
    }

    assert.equal(f.push(p, 0), null, "to'xtaganda null bo'lishi kerak");

    let heading: number | null = null;
    for (let i = 0; i < 5; i++) {
      p = destinationPoint(p, 180, 25);
      heading = f.push(p, DRIVING);
    }
    assert.ok(heading !== null && angleDiffDeg(heading, 180) < 3);
  });

  test('reset holatni tozalaydi', () => {
    const f = new HeadingFilter();
    let p = START;
    f.push(p, DRIVING);
    for (let i = 0; i < 4; i++) {
      p = destinationPoint(p, 90, 25);
      f.push(p, DRIVING);
    }
    f.reset();
    assert.equal(f.push(p, DRIVING), null);
  });
});
