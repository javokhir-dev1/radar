# RadarUZ

O'zbekiston yo'l nazorat kameralari (radar) haqida oldindan ogohlantiruvchi ilova:
xarita, yaqinlashuv ogohlantirishi, tezlik cheklovi, foydalanuvchi hisobotlari va
viloyat/trassa kesimidagi haydovchilar chati.

📄 To'liq texnik tahlil: **[docs/01-ANALIZ.md](docs/01-ANALIZ.md)**

---

## Hozirgi holat

| Komponent | Holat |
|---|---|
| Ogohlantirish algoritmi (`packages/core`) | ✅ 65 ta test |
| OSM import quvuri (`tools/osm`) | ✅ 25 ta test |
| Haydash simulyatori (haqiqiy ma'lumotda) | ✅ 250/250 to'g'ri, 0 yolg'on signal |
| Mobil ilova — xarita, GPS, ogohlantirish, tezlik | ✅ kod tayyor, qurilmada sinalmagan |
| PostGIS sxemasi (`db/migrations`) | ✅ tayyor, jonli bazada sinalmagan |
| Chat — xonalar ro'yxati (14 viloyat + 14 trassa) | ✅ ilovada ko'rinadi |
| Chat — xabar almashish | ⬜ backend kerak |
| Radar qo'shish (foydalanuvchi hisoboti) | ⬜ backend kerak |
| Backend API (`services/api`) | ⬜ keyingi bosqich |

Ilova **serversiz ishlaydi**: 912 ta radar APK ichiga yuklangan, ogohlantirish
uchun internet kerak emas. ⚠️ Xarita foni esa Yandex MapKit'dan yuklanadi —
internetsiz radar ogohlantirishi ishlaydi, xarita bo'sh qoladi.

---

## Talablar

- **Node.js ≥ 22** (24 tavsiya etiladi — TypeScript'ni build'siz o'qiydi)
- **Docker Desktop** — faqat backend/PostGIS uchun. Mobil ilovaga kerak emas.
  https://www.docker.com/products/docker-desktop/

---

## Android ilovasini olish

⚠️ **Expo Go ishlamaydi.** Yandex MapKit — native modul, u Expo Go ichida yo'q.
Shuning uchun haqiqiy build kerak.

### Avval: Yandex MapKit kaliti

Xarita kalitsiz bo'sh (kulrang) chiqadi — radar ogohlantirishi baribir ishlaydi,
lekin fon rasmi bo'lmaydi. Kalit
[developer.tech.yandex.ru](https://developer.tech.yandex.ru/services/) da
"MapKit Mobile SDK" xizmati uchun olinadi.

Lokal build uchun ildizdagi `.env` fayliga qo'shing:

```bash
echo "YANDEX_MAPKIT_API_KEY=sizning-kalitingiz" >> .env
```

Bulutli build uchun EAS maxfiy o'zgaruvchisi sifatida (kalit repoga tushmaydi):

```bash
cd apps/mobile && eas env:create --name YANDEX_MAPKIT_API_KEY --scope project
```

### Avval: buildan oldin tekshirish

Bulutli build ~15 daqiqa ketadi, shuning uchun avval lokal tekshiruvlarni
o'tkazing — ular xatolarni bir necha daqiqada topadi:

```bash
npm run mobile:check
```

Bu uchta narsani bajaradi: tiplarni tekshiradi, `expo-doctor` (20 ta tekshiruv)
va JS bundle'ni haqiqatan yig'ib ko'radi. Uchalasi ham o'tsa, build muvaffaqiyatli
bo'lish ehtimoli yuqori.

### Variant A — EAS Build (tavsiya etiladi)

Android Studio ham, Java ham o'rnatish shart emas: build bulutda bajariladi va
tayyor APK linkini beradi. Bepul akkaunt yetarli.

```bash
npm install -g eas-cli
```

```bash
eas login
```

```bash
cd apps/mobile && eas init
```

```bash
npm run build:prod --workspace mobile
```

`build:prod` — production APK (`production-apk` profili): minifikatsiya yoqilgan,
versiya avtomatik oshadi. Sinov uchun tezroq variant — `build:apk` (preview).

Build ~10–20 daqiqa. Tugagach APK yuklab olish havolasi chiqadi — uni telefonga
o'rnatasiz ("Noma'lum manbadan o'rnatish" ruxsatini yoqish kerak).

Kod ustida ishlashni davom ettirish uchun bir marta **development build** yig'ib
oling — keyin har o'zgarishda qayta yig'ish shart emas, telefon Metro'ga ulanadi:

```bash
npm run build:dev --workspace mobile
```

```bash
npm run mobile
```

### Variant B — lokal build

Android Studio + JDK 17 kerak (~10 GB). O'rnatgach:

```bash
npm run mobile:android
```

---

## Ishga tushirish

```bash
npm install
```

```bash
copy .env.example .env
```

```bash
npm run infra:up
```

```bash
npm run bootstrap
```

`bootstrap` ketma-ket bajaradi: migratsiyalar → chat xonalari → viloyat chegaralari
→ radar bazasi.

### Docker hali yo'q bo'lsa

Ma'lumot quvurini bazasiz ham tekshirish mumkin — Overpass so'rovlari ishlaydi va
ma'lumot sifati ko'rsatiladi:

```bash
node tools/official/import-cameras.mjs --dry-run
node tools/osm/import-cameras.mjs --dry-run
```

---

## Buyruqlar

| Buyruq | Vazifasi |
|---|---|
| `npm test` | Barcha testlar (yadro algoritmi + OSM parserlari) |
| `npm run infra:up` / `infra:down` | PostGIS va Redis konteynerlari |
| `npm run db:migrate` | Kutilayotgan migratsiyalarni qo'llash |
| `npm run db:migrate -- --status` | Migratsiyalar holati |
| `npm run db:reset` | ⚠️ Bazani butunlay tozalash (faqat lokal, tasdiq so'raydi) |
| `npm run seed:rooms` | Viloyatlar va chat xonalari |
| `npm run import:regions` | OSM'dan viloyat chegaralari |
| `npm run import:official` | IIV rasmiy fotoradar ro'yxati (asosiy manba) |
| `npm run import:cameras` | OSM'dan radar bazasi (rasmiy ro'yxatni to'ldiradi) |
| `npm run merge:sources` | Manbalar orasidagi dublikatlarni birlashtirish |
| `npm run bootstrap` | Yuqoridagilarning hammasi, to'g'ri tartibda |
| `npm run export:all` | Ilova assetlarini qayta generatsiya qilish (radar + xonalar) |
| `npm run simulate` | Haydash simulyatsiyasi — algoritmni haqiqiy ma'lumotda tekshiradi |
| `npm run mobile` | Metro (development build ulangan telefon uchun) |
| `npm run mobile:typecheck` | Ilova tiplarini tekshirish |

Import skriptlari Overpass javobini `data/overpass-cache/` ga saqlaydi. Yangi
ma'lumot kerak bo'lsa `--fresh` bayrog'ini qo'shing.

---

## Loyiha tuzilishi

```
packages/core/          Geo hisob-kitob va ogohlantirish algoritmi (TypeScript)
    src/geo.ts          haversine, azimut, bounding box
    src/alert.ts        radar yaqinlashuv mantiqi — ilovaning yuragi
    src/heading.ts      GPS trekidan yo'nalish (kompas ishonchsiz)
    src/tracker.ts      e'lonlarni takrorlamaslik holati
    src/spatial-index.ts  tarmoqli fazoviy indeks
    src/avgspeed.ts     o'rtacha tezlik zonasi kuzatuvi
    test/               65 ta test

apps/mobile/            Expo + React Native ilova
    src/hooks/          GPS kuzatuvi va ogohlantirish tsikli
    src/components/     xarita, ogohlantirish banneri, tezlik paneli
    src/screens/        Yo'l va Chat ekranlari
    assets/data/        radar bazasi (912) va chat xonalari — bazadan generatsiya

tools/                  Migratsiya, seed, import, eksport, simulyatsiya
    osm/dataset.mjs     OSM to'plamini yig'ish (umumiy mantiq)
    export/             mobil ilova assetlari
    simulate/drive.mjs  haydash simulyatsiyasi
    test/               25 ta test

db/migrations/          SQL sxema
services/api/           Backend (keyingi bosqich)
docs/                   Tahlil va hujjatlar
```

---

## Nima uchun shunday qilingan

**Ogohlantirish algoritmi mobil ilovadan oldin yozildi.** Bu — mahsulotning eng
qiyin va eng xavfli qismi. Yolg'on ogohlantirish ilovaning o'chirilishiga olib
keladi, shuning uchun mantiq telefon kerak bo'lmaydigan holda, testlar bilan
qurildi. Uch bosqichli filtr: radar oldimdami → men tomonga qaraganmi → tezligimga
mos masofadami.

**Ma'lumot ikki manbadan yig'iladi.** Asosiysi — IIV ning rasmiy fotoradar
ro'yxati (2021-yil 16-iyun PQ asosida ochiq e'lon qilingan): 710 yozuv, koordinata
bo'yicha 496 ta ogohlantirish nuqtasiga birlashtirilgan. Ustiga OSM qo'shiladi
(471 ta, ODbL) — ularning ko'pi rasmiy ro'yxatda yo'q. 50 metr radiusdagi
takrorlar birlashtiriladi: jami **912 ta** nuqta.

**Yo'nalish ma'lumoti kengaytirildi.** `direction` tegi kameralarning atigi 44%
ida bor edi. Enforcement relationlaridagi `from → device` vektoridan yana 42 ta
kameraning yo'nalishi hisoblandi — qamrov **53%** ga chiqdi.

**Algoritm haqiqiy ma'lumotda tekshiriladi.** `npm run simulate` yo'nalishi
ma'lum bo'lgan 250 ta radarning har biriga ikki tomondan virtual yaqinlashadi:

```
To'g'ri tomondan:      250/250 ogohlantirildi (o'rtacha 351 m)
Qarama-qarshi tomondan: 250/250 jim turdi (0 ta yolg'on signal)
```

---

## Nima sinalmagan

Halol bo'lish uchun: quyidagilar yozilgan, lekin haqiqiy qurilmada ishga
tushirilmagan (bu muhitda Android SDK ham, Docker ham yo'q edi):

- Ilovaning o'zi telefonda — tiplar toza o'tadi, xarita proplari o'rnatilgan
  paketning tip ta'riflariga qarab yozilgan, lekin birinchi ishga tushirishda
  kichik tuzatishlar kerak bo'lishi mumkin.
- SQL sxema jonli PostGIS'da.
- Ovozli ogohlantirish: Android'da o'zbek TTS odatda yo'q, shuning uchun hozir
  **tebranish birlamchi**, ovoz esa tizimda mavjud tilga tushadi. Yakuniy yechim —
  oldindan yozilgan MP3 kliplar (`docs/01-ANALIZ.md`, 7-bo'lim).

---

## Litsenziya va atribut

Radar va yo'l ma'lumotlari **OpenStreetMap** dan olingan, **ODbL** litsenziyasi
ostida. Ilovada atribut ko'rsatilishi va hosila ma'lumotni ochiq qilish talablari
bajarilishi shart — batafsil: [docs/01-ANALIZ.md](docs/01-ANALIZ.md), 8-bo'lim.
