import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

import { ROOT, log } from './env.mjs';

const CACHE_DIR = path.join(ROOT, 'data', 'overpass-cache');

/**
 * Overpass API so'rovi.
 *
 * Overpass — bepul jamoat resursi: so'rovlar og'ir va limitlanadi. Shuning uchun
 * natija diskda keshlanadi (`data/overpass-cache/`), qayta ishga tushirishda
 * tarmoqqa chiqilmaydi. Yangi ma'lumot kerak bo'lsa: --fresh bayrog'i.
 */
export async function overpass(query, { fresh = false, label = 'query' } = {}) {
  const url = process.env.OVERPASS_URL ?? 'https://overpass-api.de/api/interpreter';
  const ua = process.env.OVERPASS_USER_AGENT ?? 'RadarUZ/0.1';

  const key = createHash('sha256').update(url + query).digest('hex').slice(0, 16);
  const cacheFile = path.join(CACHE_DIR, `${label}-${key}.json`);

  if (!fresh) {
    try {
      const cached = JSON.parse(await readFile(cacheFile, 'utf8'));
      log.info(`kesh ishlatildi: ${path.relative(ROOT, cacheFile)}`);
      return cached;
    } catch {
      /* keshda yo'q — yuklab olamiz */
    }
  }

  const maxAttempts = 4;
  let lastErr;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      log.info(`Overpass so'rovi (${label}), urinish ${attempt}/${maxAttempts}...`);
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          // User-Agent siz Overpass 406 qaytaradi.
          'User-Agent': ua,
        },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(240_000),
      });

      if (res.status === 429 || res.status === 504) {
        throw new Error(`Overpass band (HTTP ${res.status})`);
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
      }

      const json = await res.json();
      await mkdir(CACHE_DIR, { recursive: true });
      await writeFile(cacheFile, JSON.stringify(json), 'utf8');
      log.info(`olindi: ${json.elements?.length ?? 0} ta element`);
      return json;
    } catch (err) {
      lastErr = err;
      log.warn(`urinish ${attempt} muvaffaqiyatsiz: ${err.message}`);
      if (attempt < maxAttempts) {
        const waitMs = 5000 * 2 ** (attempt - 1);
        log.info(`${waitMs / 1000} s kutilmoqda...`);
        await new Promise((r) => setTimeout(r, waitMs));
      }
    }
  }

  throw new Error(`Overpass so'rovi muvaffaqiyatsiz (${label}): ${lastErr?.message}`);
}

/** O'zbekiston hududi uchun standart Overpass prefiksi. */
export const UZ_AREA = 'area["ISO3166-1"="UZ"][admin_level=2]->.uz;';
