/**
 * Haydash simulyatsiyasi — algoritmni HAQIQIY O'zbekiston ma'lumotida tekshiradi.
 *
 * Birlik testlari o'ylab topilgan holatlarni tekshiradi. Bu skript esa OSM'dan
 * olingan 471 ta haqiqiy radarning har biriga virtual mashinada yaqinlashib
 * ko'radi va ikki savolga javob beradi:
 *
 *   1. To'g'ri tomondan kelganda ogohlantirdimi?   (o'tkazib yuborish bo'lmasin)
 *   2. Qarama-qarshi tomondan kelganda jim turdimi? (yolg'on signal bo'lmasin)
 *
 * Telefon ham, server ham kerak emas.
 *
 *   node tools/simulate/drive.mjs [--speed 90] [--limit 0]
 */

import { log } from '../lib/env.mjs';
import { fetchCameraDataset } from '../osm/dataset.mjs';
import { destinationPoint, kmhToMps } from '../../packages/core/src/geo.ts';
import { computeAlerts } from '../../packages/core/src/alert.ts';
import { AlertTracker } from '../../packages/core/src/tracker.ts';
import { CameraGridIndex } from '../../packages/core/src/spatial-index.ts';
import { HeadingFilter } from '../../packages/core/src/heading.ts';

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? Number(process.argv[i + 1]) : fallback;
}

const SPEED_KMH = arg('speed', 90);
const LIMIT = arg('limit', 0); // 0 = hammasi
const START_DISTANCE_M = 1500;
const PASS_DISTANCE_M = 300;

/**
 * Radarga berilgan azimut bo'yicha yaqinlashib o'tib ketadi.
 * Qaytaradi: shu radar uchun birinchi ogohlantirish masofasi (yoki null).
 */
function approach(index, camera, headingDeg, speedMps) {
  const tracker = new AlertTracker();
  const heading = new HeadingFilter();

  // Radardan `headingDeg` ga TESKARI tomonda boshlanadi, so'ng unga qarab yuradi.
  let point = destinationPoint(camera, (headingDeg + 180) % 360, START_DISTANCE_M);

  const stepM = speedMps; // 1 Hz
  const steps = Math.ceil((START_DISTANCE_M + PASS_DISTANCE_M) / stepM);

  let firstAlertM = null;
  let alertedOther = 0;

  for (let i = 0; i < steps; i++) {
    const smoothed = heading.push(point, speedMps, null);
    const driver = { ...point, speedMps, headingDeg: smoothed };

    const nearby = index.query(point, 3000);
    const alerts = computeAlerts(driver, nearby);

    for (const a of tracker.update(alerts)) {
      if (a.camera.id === camera.id) {
        if (firstAlertM === null) firstAlertM = a.distanceM;
      } else {
        alertedOther++;
      }
    }

    point = destinationPoint(point, headingDeg, stepM);
  }

  return { firstAlertM, alertedOther };
}

async function main() {
  log.step("OSM ma'lumoti yuklanmoqda");
  const { cameras: raw } = await fetchCameraDataset();

  const cameras = raw.map((c) => ({
    id: c.osmId,
    lat: c.lat,
    lon: c.lon,
    type: c.type,
    maxspeed: c.maxspeed,
    direction: c.direction,
    bidirectional: c.bidirectional,
  }));

  const index = new CameraGridIndex(cameras);
  const speedMps = kmhToMps(SPEED_KMH);

  // Faqat yo'nalishi ma'lum va bir tomonlama radarlar tekshiriladi —
  // ikki tomonlama radar uchun "teskari tomon" tushunchasi yo'q.
  let targets = cameras.filter((c) => c.direction !== null && !c.bidirectional);
  if (LIMIT > 0) targets = targets.slice(0, LIMIT);

  log.info(`jami radar: ${cameras.length}`);
  log.info(`tekshiriladi (yo'nalishi ma'lum): ${targets.length}`);
  log.info(`tezlik: ${SPEED_KMH} km/soat`);

  const correct = { hit: 0, miss: 0, distances: [] };
  const reverse = { silent: 0, falseAlarm: 0 };
  const misses = [];
  const falseAlarms = [];

  log.step('Simulyatsiya');
  for (const cam of targets) {
    // 1. To'g'ri tomondan yaqinlashish — ogohlantirish SHART.
    const fwd = approach(index, cam, cam.direction, speedMps);
    if (fwd.firstAlertM !== null) {
      correct.hit++;
      correct.distances.push(fwd.firstAlertM);
    } else {
      correct.miss++;
      misses.push(cam);
    }

    // 2. Qarama-qarshi tomondan — bu radar uchun JIM turishi shart.
    const rev = approach(index, cam, (cam.direction + 180) % 360, speedMps);
    if (rev.firstAlertM === null) reverse.silent++;
    else {
      reverse.falseAlarm++;
      falseAlarms.push({ cam, at: rev.firstAlertM });
    }
  }

  // ------------------------------------------------------------------ natija
  const pct = (n, total) => (total ? ((n / total) * 100).toFixed(1) : '0.0');
  const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

  log.step("To'g'ri tomondan yaqinlashish");
  log.ok(`ogohlantirildi:      ${correct.hit} / ${targets.length} (${pct(correct.hit, targets.length)}%)`);
  if (correct.miss) {
    log.err(`O'TKAZIB YUBORILDI:  ${correct.miss}`);
  }
  if (correct.distances.length) {
    const sorted = [...correct.distances].sort((a, b) => a - b);
    log.info(`ogohlantirish masofasi — o'rtacha ${avg(correct.distances).toFixed(0)} m, ` +
      `eng yaqin ${sorted[0].toFixed(0)} m, eng uzoq ${sorted[sorted.length - 1].toFixed(0)} m`);
  }

  log.step('Qarama-qarshi tomondan');
  log.ok(`jim turdi:           ${reverse.silent} / ${targets.length} (${pct(reverse.silent, targets.length)}%)`);
  if (reverse.falseAlarm) {
    log.err(`YOLG'ON SIGNAL:      ${reverse.falseAlarm}`);
    for (const f of falseAlarms.slice(0, 5)) {
      log.info(`  · osm/${f.cam.id} — ${f.at.toFixed(0)} m masofada`);
    }
  }

  if (misses.length) {
    log.step("O'tkazib yuborilganlar (birinchi 5 ta)");
    for (const m of misses.slice(0, 5)) {
      log.info(`  · osm/${m.id} @ ${m.lat.toFixed(5)}, ${m.lon.toFixed(5)} — direction ${m.direction}`);
    }
  }

  const ok = correct.miss === 0 && reverse.falseAlarm === 0;
  log.step(ok ? '✅ Simulyatsiya toza o\'tdi' : '⚠️ Muammolar topildi');
  if (!ok) process.exitCode = 1;
}

main().catch((err) => {
  log.err(err.stack ?? err.message);
  process.exit(1);
});
