# RadarUZ — Texnik tahlil va arxitektura

> Holat: tahlil bosqichi (kod yozilmagan)
> Sana: 2026-08-12

---

## 1. Mahsulot ta'rifi

Haydovchilar uchun mobil ilova: O'zbekiston xaritasida yo'l harakati nazorat kameralarini
(radar) ko'rsatadi, ularga **yaqinlashganda oldindan ogohlantiradi**, joriy yo'l uchun
**tezlik cheklovini** bildiradi, foydalanuvchilarga **xaritada yo'q radarni qo'shish**
imkonini beradi va **viloyat/trassa kesimida chat** taqdim etadi.

Analoglar: Waze, Yandex Navigator (kamera ogohlantirishi), Contracam, Radarbot.
Farqi: O'zbekistonga maxsus — mahalliy ma'lumot bazasi, o'zbek tilida ovozli
ogohlantirish, mahalliy trassa hamjamiyati.

---

## 2. Eng katta risk — ma'lumot, kod emas

Bunday ilovaning muvaffaqiyati 80% **radar bazasining to'liqligi va aniqligiga** bog'liq.
Kod — 20%. Shu sababli tahlilni ma'lumotdan boshladik.

### 2.1 OpenStreetMap — tekshirilgan real holat

Overpass API orqali O'zbekiston bo'yicha so'rov yuborildi (2026-08-12):

| Ko'rsatkich | Qiymat |
|---|---|
| `highway=speed_camera` nuqtalari | **471** |
| `type=enforcement` relationlari | **107** (67 ta `maxspeed`, 38 ta `traffic_signals`, 1 ta `maxheight`) |
| `maxspeed` tegi mavjud | 442 / 471 (**94%**) |
| `direction` tegi mavjud | 214 / 471 (45%) — shundan **208 tasi o'qib bo'ladigan** (44%) |
| Nomi bor | 45 / 471 (10%) |

Tezlik cheklovlari taqsimoti: 60 km/h — 196 ta, 70 km/h — 158 ta, 100 km/h — 52 ta,
50 km/h — 25 ta, 110 km/h — 6 ta, 30/80/55 — 5 ta.

**Xulosalar:**
- Baza **bepul, ochiq (ODbL) va ishlatishga yaroqli** — MVP uchun yaxshi start (seed).
- Lekin **to'liq emas**. O'zbekistonda amalda kameralar soni bundan bir necha barobar
  ko'p (aniq raqamni YHXB rasmiy manbasidan tekshirish kerak). Ya'ni OSM ~ boshlang'ich
  10–25%.
- **Yo'nalish 44% da bor** — bu jiddiy muammo. Yo'nalishsiz radar qarama-qarshi
  yo'nalishda ketayotgan haydovchini ham "yolg'on ogohlantirish" bilan bezovta qiladi.

### 2.1.1 Enforcement relationlari — dastlabki xulosa noto'g'ri chiqdi

Boshida 107 ta `enforcement` relationi **o'rtacha tezlik nazorati (section control)**
degan xulosa qilingan edi. Relation a'zolari tekshirilgach, bu **noto'g'ri** ekani
aniqlandi:

```
67 ta enforcement=maxspeed relationining a'zolari:
    node/device — 66      node/from — 63      node/to — 40
    way a'zosi  —  0   ← kesma zonasi bo'lganda shu yerda yo'l bo'lardi
```

Ya'ni bular kesma emas, **nuqtaviy nazorat**: `device` — kameraning o'zi, `from` —
unga yaqinlashish tomonidagi tugun, `to` — undan keyingi tugun.

**Bu kutilmagan yutuq berdi.** `from → device` vektori aynan kamera nazorat qiladigan
harakat yo'nalishini beradi. Bu 62 ta relationdan hisoblanadi va ulardan **42 tasi
`direction` tegi umuman yo'q bo'lgan kameralarga tegishli**:

| | Yo'nalishi ma'lum |
|---|---|
| Faqat `direction` tegi bo'yicha | 208 / 471 (**44%**) |
| + enforcement relationlaridan hisoblangan | **250 / 471 (53%)** |

Import skripti buni avtomatik bajaradi (`tools/osm/import-cameras.mjs`).

**Salbiy tomoni:** OSM'da O'zbekiston uchun **kesma (o'rtacha tezlik) zonalari
umuman yo'q**. Bu funksiya uchun ma'lumot boshqa manbadan — rasmiy reyestr yoki
crowdsourcing orqali — olinishi kerak (4.4-bo'lim).

### 2.2 Boshqa manbalar

| Manba | Baho |
|---|---|
| **OSM / Overpass** | ✅ Asosiy seed. Bepul, ODbL. Haftalik sinxronizatsiya. |
| **Geofabrik `uzbekistan-latest.osm.pbf`** | ✅ Mavjud, 117 MB, kunlik yangilanadi. Yo'l tarmog'i + `maxspeed` uchun. |
| **Geofabrik `uzbekistan-shortbread-1.0.mbtiles`** | ✅ Tayyor vector-tile — offline xarita uchun katta yutuq. |
| **Foydalanuvchi hisobotlari (crowdsource)** | ✅ **Asosiy uzoq muddatli manba.** Waze modeli. |
| **YHXB / e-jarima rasmiy ochiq ma'lumotlari** | ⚠️ Tekshirish kerak. Agar API/ochiq reyestr bo'lsa — eng ishonchli. Rasmiy so'rov yuborish arziydi. |
| **Boshqa ilovalar bazasini ko'chirish** | ❌ Huquqiy risk. Qilinmasin. |

### 2.3 Ma'lumot strategiyasi (tavsiya)

```
1-bosqich:  OSM seed (471 nuqta) → ishga tushirish, "bo'sh ilova" muammosi yo'q
2-bosqich:  Crowdsource → 3+ tasdiq bilan avtomatik "verified" statusi
3-bosqich:  Moderator jamoasi + trassa bo'yicha maqsadli "survey" aksiyalari
4-bosqich:  Rasmiy manba bilan integratsiya (agar erishilsa)
Doimiy:     OSM'ga qaytadan hissa qo'shish (ODbL talabi + hamjamiyat foydasi)
```

---

## 3. Funksional talablar

### 3.1 MVP (majburiy)

| ID | Talab |
|---|---|
| F-01 | O'zbekiston to'liq xaritasi, joriy joylashuv, GPS kuzatuv |
| F-02 | Xaritada barcha radarlar turi bo'yicha ikonka bilan |
| F-03 | Radarga yaqinlashganda ovozli + vizual ogohlantirish (masofa hisobga olingan) |
| F-04 | Joriy yo'l uchun tezlik cheklovi ko'rsatkichi |
| F-05 | Tezlikni oshirganda ogohlantirish (chegara sozlanadigan) |
| F-06 | Foydalanuvchi yangi radar qo'shishi (1 tegish, haydash rejimida xavfsiz) |
| F-07 | Radarni tasdiqlash / "yo'q" deb belgilash |
| F-08 | Viloyat chatlari (14 ta) |
| F-09 | Trassa chatlari (Toshkent–Samarqand, Toshkent–Farg'ona, ...) |
| F-10 | Telefon raqam + SMS OTP orqali ro'yxatdan o'tish |
| F-11 | Offline ishlash: radar bazasi + xarita tayllari qurilmada |
| F-12 | Til: o'zbek (lotin) + rus. Ovoz: o'zbek. |

### 3.2 MVP+1

- Mobil (patrul) radarlar — vaqtinchalik, 2–4 soatda avtomatik o'chadi
- O'rtacha tezlik nazorati zonasi — jonli "sizning o'rtacha tezligingiz"
- Yo'l hodisalari: avariya, yo'l ta'miri, chuqur, DAN posti, tirbandlik
- Reyting / karma tizimi
- Yo'nalish qurish (routing) — OSRM/Valhalla
- Android Auto / CarPlay

### 3.3 Ataylab MVPdan tashqarida

- To'liq navigatsiya (Yandex bilan raqobat — noto'g'ri jang)
- Ijtimoiy tarmoq funksiyalari (do'stlar, obuna)
- Monetizatsiya

---

## 4. Texnik yadro

### 4.1 Yaqinlashuv aniqlash algoritmi

Sodda "radius ichida bo'lsa signal ber" **ishlamaydi** — parallel ko'chalarda, ko'prik
ostida, qarama-qarshi yo'nalishda yolg'on signal beradi. To'g'ri mantiq:

```
Har GPS yangilanishida (1 Hz):
  1. Lokal SQLite R*Tree'dan ~3 km bounding box ichidagi radarlarni ol   (~1 ms)
  2. Har biri uchun:
     a) d = haversine(men, radar)
     b) bearing_to_radar = azimut(men → radar)
     c) FILTR 1 — radar oldimdami:
          |bearing_to_radar − mening_yo'nalishim| < 35°
     d) FILTR 2 — radar mening yo'nalishimga qaraganmi (direction tegi bor bo'lsa):
          |radar.direction − mening_yo'nalishim| < 45°
     e) FILTR 3 — ogohlantirish masofasi:
          d_alert = clamp(tezlik_m/s × 15 s, 300 m, 1200 m)
          d < d_alert  →  OGOHLANTIR
  3. Debounce: bir radar uchun bir marta (2 bosqich: "e'tibor" + "yaqin")
```

**Ogohlantirish masofasi jadvali** (15 soniyalik ogohlantirish):

| Tezlik | Masofa |
|---|---|
| 60 km/h | 300 m (minimum) |
| 90 km/h | 375 m |
| 110 km/h | 458 m |
| 140 km/h | 583 m |

**Nima uchun 15 soniya:** haydovchi signalni eshitib, tormozlab, tezlikni 30 km/h ga
pasaytirishi uchun yetarli vaqt. 5 soniya — kech, 40 soniya — foydalanuvchi unutadi.

### 4.2 Yo'nalish (bearing) muammosi

GPS'ning `heading` maydoni **past tezlikda ishonchsiz** (< 5 km/h da shovqin).
Yechim: oxirgi 5 ta nuqtadan yo'nalishni hisoblash + `Kalman` filtr, tezlik < 10 km/h
bo'lganda ogohlantirishni butunlay o'chirish (baribir tezlik jarimasi yo'q).

### 4.3 Yo'nalish 47% da noma'lum — yechim

Bosqichma-bosqich, arzonidan qimmatiga:

1. ✅ **Enforcement relationlari** — `from → device` azimuti. **Bajarildi**: qamrov
   44% → 53% (+42 kamera). Kod: `tools/osm/import-cameras.mjs`.
2. **Map-matching**: radarni eng yaqin OSM yo'liga bog'lash. Agar yo'l bir tomonlama
   (`oneway=yes`) bo'lsa — yo'nalish yo'l geometriyasidan kelib chiqadi. Bu
   `direction=forward|backward` qiymatlarini ham azimutga aylantiradi.
3. **Crowdsource**: foydalanuvchi ogohlantirishni olgach "to'g'ri / noto'g'ri yo'nalish"
   deb belgilaydi → agregatsiya orqali yo'nalish aniqlanadi.
4. **Vaqtinchalik**: yo'nalish noma'lum bo'lsa — ogohlantir, lekin "yo'nalish
   tasdiqlanmagan" deb belgila (yumshoqroq signal). Algoritmda
   `directionConfirmed: false` sifatida qaytariladi; `warnOnUnknownDirection: false`
   bilan butunlay o'chirish ham mumkin.

### 4.4 O'rtacha tezlik nazorati (section control)

⚠️ **Ma'lumot manbasi hal qilinmagan.** OSM'da O'zbekiston uchun kesma zonalari yo'q
(2.1.1-bo'lim). Ya'ni bu funksiyani yoqishdan oldin zonalarning boshi/oxiri va
uzunligi qayerdandir olinishi kerak: rasmiy reyestr, yoki foydalanuvchilar
"zona boshlandi / tugadi" deb belgilashi.

Algoritm tomoni tayyor va testlangan (`packages/core/src/avgspeed.ts`), mantiq esa:

```
Zonaga kirish nuqtasidan o'tganda:
  → taymer boshlanadi, "O'RTACHA TEZLIK ZONASI, 12 km" xabari
  → ekranda jonli: o'rtacha = bosib_o'tilgan_masofa / o'tgan_vaqt
  → o'rtacha cheklovga yaqinlashsa — ogohlantirish
Chiqish nuqtasidan o'tganda:
  → "Zona tugadi. O'rtacha tezligingiz: 94 km/h (cheklov 100)"
```

Bu funksiya raqobatchilarda kam va O'zbekiston trassalarida real qiymatga ega.

### 4.5 Offline strategiya (kritik)

Trassalarda internet yo'q. Ilova **to'liq offline ishlashi shart**.

| Komponent | Yechim | Hajm |
|---|---|---|
| Radar bazasi | SQLite + R*Tree indeks, delta-sync | ~2 MB (50k radar) |
| Tezlik cheklovlari | OSM yo'l segmentlari, soddalashtirilgan | ~30 MB |
| Xarita tayllari | ⚠️ HAL QILINMAGAN — Yandex MapKit bepul rejimida offline xarita yo'q. Radar ogohlantirishi offline ishlaydi, xarita foni esa internetsiz bo'sh qoladi. | — |
| Chat | Offline navbat, ulanish tiklanganda yuboriladi | — |

Delta-sync: `GET /api/v1/cameras/delta?since=<timestamp>` → faqat o'zgarganlar.

---

## 5. Chat arxitekturasi

### 5.1 Xona (room) turlari

**A. Viloyat xonalari — 14 ta**
Qoraqalpog'iston R., Andijon, Buxoro, Farg'ona, Jizzax, Xorazm, Namangan, Navoiy,
Qashqadaryo, Samarqand, Sirdaryo, Surxondaryo, Toshkent viloyati, Toshkent shahri.

**B. Trassa (yo'nalish) xonalari** — foydalanuvchi misolidagi format:
```
Toshkent — Samarqand
Toshkent — Farg'ona (Qamchiq)
Toshkent — Buxoro
Toshkent — Nukus
Toshkent — Termiz
Samarqand — Buxoro
Buxoro — Xiva / Urganch
Samarqand — Qarshi
...
```
Jami 14 ta trassa xonasi yaratilgan (`tools/data/routes.mjs`).

⚠️ Har bir trassa xonasi yo'l koridori bilan geo-bog'lanishi kerak. Hozircha
koridor geometriyasi — **shaharlar orasidagi to'g'ri chiziq (8 km bufer)**, bu
vaqtinchalik yechim. Haqiqiy yo'l chizig'i keyingi bosqichda OSM route
relationlaridan yoki OSRM orqali olinadi. O'zbekiston yo'l raqamlari (M-39,
A-373, 4P-...) ataylab kodga qo'lda yozilmagan — tekshirilmagan `ref` qiymati
noto'g'ri xonaga ulanishga olib keladi.

### 5.2 Avtomatik qo'shilish (Waze modeli)

GPS bo'yicha foydalanuvchi qaysi viloyatda va qaysi trassada bo'lsa — o'sha xonalar
avtomatik ro'yxatning tepasiga chiqadi va faollashadi. Hududdan chiqqach — pastga
tushadi. Bu "bo'sh chat" muammosini hal qiladi.

### 5.3 Texnik yechim

- **Centrifugo** (ochiq kodli, Go, WebSocket) — o'z serverimizda, arzon, 100k+ ulanish.
  Muqobil: Socket.IO (Node) — soddaroq, lekin miqyoslash qiyinroq.
- Xabarlar PostgreSQL'da, oxirgi 200 tasi Redis'da keshlanadi.
- Push (FCM) — faqat mention va muhim hodisalar uchun (spam bo'lmasligi uchun).

### 5.4 Moderatsiya — e'tiborsiz qoldirilmasin

Anonim haydovchilar chati juda tez nazoratdan chiqadi. Kerak:
- Telefon raqam majburiy (bitta raqam — bitta akkaunt)
- Shikoyat tugmasi + avtomatik yashirish (3+ shikoyat)
- So'z filtri (o'zbek/rus haqorat lug'ati)
- Rate limit: 5 xabar / 30 soniya
- Viloyat bo'yicha ko'ngilli moderatorlar
- Haydash paytida chat yozish bloklanadi (tezlik > 10 km/h) — **xavfsizlik talabi**

---

## 6. Ishonch va moderatsiya (radar hisobotlari)

```
Foydalanuvchi radar qo'shdi
      ↓
status = "pending", faqat qo'shgan odamga va yaqin atrofdagilarga ko'rinadi
      ↓
Boshqa foydalanuvchilar o'tib ketayotganda: "Shu yerda radar bormi?" [Ha] [Yo'q]
      ↓
+3 tasdiq (turli foydalanuvchidan) → status = "verified", hammaga ko'rinadi
−3 rad etish → status = "rejected", o'chadi
      ↓
Statsionar: doimiy, 90 kun tasdiqlanmasa qayta tekshiruvga
Mobil (patrul): 4 soatdan keyin avtomatik o'chadi
```

Foydalanuvchi reytingi: to'g'ri hisobotlar → yuqori vazn (ishonchli foydalanuvchi
hisoboti 1 ta emas, 2 ta ovoz beradi). Yolg'on hisobotlar → cheklov.

**Anti-abuse:** GPS spoofing tekshiruvi (hisobot faqat real harakat trekiga mos
kelsagina qabul qilinadi), qurilma ID bog'lash.

---

## 7. Batareya, UX, xavfsizlik

| Muammo | Yechim |
|---|---|
| Doimiy GPS batareyani yeydi | Adaptiv chastota: shahar 1 Hz, trassa 1 Hz, to'xtaganda 0.1 Hz. Xarita fon rejimida render qilinmaydi. Maqsad: < 6%/soat. |
| Haydash paytida ekranga qarash — xavfli | Katta ikonkalar, minimal matn, **ovozli birinchi**. Hisobot tugmasi — bitta katta tegish. |
| O'zbek tilida TTS Android'da yo'q | **Oldindan yozilgan MP3 kliplar** ("Radar", "Ikki yuz metr", "Tezlikni pasaytiring"). TTS'ga tayanilmasin. |
| Tunda ko'z qamashishi | Avtomatik tungi rejim |
| Yolg'on ogohlantirish → ishonch yo'qoladi | Yo'nalish filtri qattiq. Yolg'on signal — eng katta mahsulot riski. |

---

## 8. Huquqiy va tartibga solish

⚠️ Quyidagilar **yuristda tasdiqlanishi kerak**, bu texnik baho:

1. **Shaxsga doir ma'lumotlar to'g'risidagi qonun** — O'zbekiston fuqarolari shaxsiy
   ma'lumotlari **O'zbekiston hududidagi serverlarda** saqlanishi talab qilinadi.
   Ya'ni AWS/Hetzner emas — mahalliy hosting (Uzcloud, Uzinfocom va h.k.).
   Bu arxitekturaga ta'sir qiladi, keyin ko'chirish qimmat.
2. **Radar ogohlantirish qonuniyligi** — Yandex Navigator O'zbekistonda kameralar
   haqida ogohlantiradi, ya'ni amaliyot mavjud. Lekin rasmiy pozitsiyani tekshirish
   kerak (ba'zi davlatlarda taqiqlangan).
3. **OSM ODbL litsenziyasi** — OSM ma'lumotini ishlatsangiz, atribut ko'rsatish va
   hosila bazani ochiq qilish talablari bor. Yuridik jihatdan aniqlashtirish kerak.
4. **App Store / Google Play qoidalari** — "radar detector" ilovalari ba'zi
   mamlakatlarda cheklangan. Ilovani "yo'l xavfsizligi" sifatida pozitsiyalash.

---

## 9. Texnologiya tanlovi

### 9.1 Tavsiya etilgan stack

**Mobil:**
```
React Native 0.7x + TypeScript  (Expo Dev Client — Expo Go emas, native modullar kerak)
expo-yandex-mapkit — xarita (Yandex MapKit, `lite` flavor)
expo-sqlite (R*Tree) — offline radar bazasi
react-native-background-geolocation yoki expo-location — fon GPS
expo-av — oldindan yozilgan ovozli ogohlantirishlar
zustand + TanStack Query — holat boshqaruvi
```

**Backend:**
```
Node 24 + Fastify + TypeScript
PostgreSQL 17 + PostGIS      — geo-so'rovlar (KNN, GiST indeks)
Redis / Valkey                — kesh, rate limit, presence
Centrifugo                    — realtime chat + jonli hisobotlar
FCM                           — push
Eskiz.uz / Play Mobile        — SMS OTP
MinIO                         — rasm saqlash
Docker Compose → mahalliy hosting
```

**Ma'lumot quvuri (data pipeline):**
```
Geofabrik PBF → osmium/planetiler → PostGIS (yo'llar + maxspeed)
                                  → PMTiles (offline xarita)
Overpass → radar seed → PostGIS
```

### 9.2 Alternativalar va nega yo'q

| Variant | Baho |
|---|---|
| **Flutter** | Yaxshi variant, xarita perfomansi biroz yaxshiroq. Lekin bu mashinada o'rnatilmagan, jamoa RN'ni bilsa — RN. |
| **Native Kotlin + Swift** | Eng yaxshi perfomans/batareya, lekin 2× ish. Faqat MVP muvaffaqiyatli bo'lsa. |
| **Google Maps SDK** | Pullik (oyiga $$$ trafik oshsa), offline vector yo'q. ❌ |
| **MapLibre + o'z tayllar** | Bepul, offline, to'liq nazorat. Ish ko'proq, lekin bir marta. ⚠️ Dastlab tanlangan edi, keyin almashtirildi. |
| **Yandex MapKit** | O'zbekistonda ma'lumoti eng yaxshi, tanish ko'rinish. Kalit va litsenziya kerak, bepul rejimda offline xarita yo'q. ✅ TANLANDI |
| **Firebase (to'liq)** | Tez, lekin ma'lumot lokalizatsiyasi talabiga zid + geo-so'rovlar zaif. ❌ |

---

## 10. Ma'lumotlar bazasi sxemasi (asosiy)

```sql
CREATE EXTENSION postgis;

CREATE TABLE cameras (
  id            BIGSERIAL PRIMARY KEY,
  geom          GEOGRAPHY(POINT, 4326) NOT NULL,
  type          TEXT NOT NULL,      -- fixed | mobile | red_light | avg_start | avg_end | weight
  maxspeed      SMALLINT,
  direction     SMALLINT,           -- 0..359, NULL = noma'lum
  bidirectional BOOLEAN DEFAULT false,
  status        TEXT DEFAULT 'pending', -- pending|verified|rejected|expired
  confidence    REAL DEFAULT 0,
  source        TEXT,               -- osm | user | official
  osm_id        BIGINT UNIQUE,
  region_code   TEXT,
  road_ref      TEXT,               -- 4P-1, M-39 ...
  expires_at    TIMESTAMPTZ,        -- mobil radarlar uchun
  created_by    BIGINT REFERENCES users(id),
  created_at    TIMESTAMPTZ DEFAULT now(),
  updated_at    TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX cameras_geom_idx ON cameras USING GIST (geom);
CREATE INDEX cameras_updated_idx ON cameras (updated_at);  -- delta-sync uchun

CREATE TABLE camera_votes (
  camera_id BIGINT REFERENCES cameras(id) ON DELETE CASCADE,
  user_id   BIGINT REFERENCES users(id),
  vote      SMALLINT,          -- +1 tasdiq, -1 rad
  at_geom   GEOGRAPHY(POINT, 4326),  -- ovoz berilgan joy (anti-abuse)
  created_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (camera_id, user_id)
);

CREATE TABLE avg_speed_zones (       -- o'rtacha tezlik nazorati
  id         BIGSERIAL PRIMARY KEY,
  geom       GEOGRAPHY(LINESTRING, 4326),
  maxspeed   SMALLINT,
  length_m   INTEGER,
  road_ref   TEXT
);

CREATE TABLE chat_rooms (
  id        BIGSERIAL PRIMARY KEY,
  kind      TEXT,              -- region | route
  slug      TEXT UNIQUE,       -- toshkent-samarqand
  title_uz  TEXT,
  title_ru  TEXT,
  geom      GEOGRAPHY,         -- avtomatik qo'shilish uchun (polygon yoki linestring)
  buffer_m  INTEGER DEFAULT 3000
);
```

Yaqin radarlarni topish (server tomonda):
```sql
SELECT id, type, maxspeed, direction,
       ST_Distance(geom, $1::geography) AS d
FROM cameras
WHERE status = 'verified'
  AND ST_DWithin(geom, $1::geography, 3000)
ORDER BY geom <-> $1::geography
LIMIT 50;
```

---

## 11. Bosqichma-bosqich reja

| Bosqich | Mazmun | Muddat* |
|---|---|---|
| ~~**0. Poydevor**~~ ✅ | Monorepo, Docker, PostGIS sxemasi, OSM import quvuri, ogohlantirish algoritmi + testlar | bajarildi |
| ~~**1. Xarita**~~ ✅ | Yandex MapKit, joylashuv, radarlar ko'rsatilishi, xarita yo'nalish bo'yicha buriladi | bajarildi |
| ~~**2. Ogohlantirish yadrosi**~~ ✅ | GPS kuzatuvi, yaqinlashuv algoritmi, tebranish + ovoz, tezlik paneli, haydash simulyatori | bajarildi |
| **2b. Qurilmada sinash** | Haqiqiy telefonda yo'lda tekshirish, xarita tuzatishlari, batareya o'lchash | 3–5 kun |
| **3. Offline va tayllar** | O'z PMTiles paketlari, delta-sync, SQLite R*Tree (baza o'sganda) | 1–2 hafta |
| **4. Hisobot** | Auth (SMS OTP), radar qo'shish, ovoz berish, moderatsiya | 2 hafta |
| **5. Chat** | Centrifugo, viloyat + trassa xonalari, avto-qo'shilish, moderatsiya | 2 hafta |
| **6. Polish** | Batareya optimizatsiyasi, tungi rejim, til, beta test | 2 hafta |
| | **MVP jami** | **~11–13 hafta** |

\* 2–3 kishilik jamoa uchun. Bitta dasturchi uchun ~2× ko'proq.

**Beta strategiyasi:** Toshkent + Toshkent–Samarqand trassasi bilan cheklab boshlash.
Butun mamlakat emas. Bitta koridorda ma'lumot sifatini 95% ga yetkazish — 14 viloyatda
30% dan yaxshiroq.

---

## 12. Asosiy risklar

| Risk | Ta'sir | Yumshatish |
|---|---|---|
| Ma'lumot bazasi to'liq emas → foydalanuvchi ishonmaydi | 🔴 Yuqori | Bitta trassadan boshlash, 100% qamrov |
| Yolg'on ogohlantirishlar | 🔴 Yuqori | Qattiq yo'nalish filtri, tasdiq mexanizmi |
| "Tovuq va tuxum": foydalanuvchi yo'q → ma'lumot yo'q | 🔴 Yuqori | OSM seed + Telegram hamjamiyatlaridan boshlang'ich ommani olib kelish |
| Batareya sarfi → ilova o'chiriladi | 🟠 O'rta | Adaptiv GPS, o'lchash va byudjet belgilash |
| Chatda nazoratsizlik | 🟠 O'rta | Telefon verifikatsiya, moderatorlar, filtr |
| Huquqiy cheklov | 🟠 O'rta | Yurist bilan oldindan tekshirish |
| Yandex Navigator allaqachon bor | 🟠 O'rta | Farqlanish: o'rtacha tezlik zonasi, o'zbek ovozi, hamjamiyat chati |

---

## 13. Qarorlar va ochiq savollar

**Qabul qilingan:**

| Savol | Qaror |
|---|---|
| Platforma | React Native + Expo Dev Client (iOS + Android) |
| Xarita | Yandex MapKit (expo-yandex-mapkit, `lite`) |
| Boshlash nuqtasi | 0-bosqich: poydevor va ma'lumot quvuri |

**Hali ochiq:**

1. Hosting: mahalliy (ma'lumot lokalizatsiyasi qonuni) / xalqaro? — arxitekturaga
   ta'sir qiladi, qanchalik erta hal qilinsa shuncha arzon.
2. Rasmiy YHXB ma'lumotlariga murojaat qilish imkoniyati bormi?
3. O'rtacha tezlik zonalari ma'lumoti qayerdan? (OSM'da yo'q — 2.1.1)
4. Jamoa hajmi va muddat?
5. Monetizatsiya modeli (reklama / premium / bepul)?
