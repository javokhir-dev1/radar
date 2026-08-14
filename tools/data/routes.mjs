/**
 * Trassa (yo'nalish) chat xonalari.
 *
 * Foydalanuvchi so'ragan format:  "Toshkent — Samarqand", "Toshkent — Farg'ona".
 * Bular viloyat emas, yo'l koridorlari: bitta trassada ketayotgan haydovchilar
 * bir-biriga yo'l holati, radar, tirbandlik haqida xabar berishadi.
 *
 * `waypoints` — koridorning tayanch shaharlari (taxminiy markaz koordinatalari).
 * Ular kelajakda koridor geometriyasini qurish uchun ishlatiladi: OSRM/Valhalla
 * orqali yo'l chizig'i hisoblanadi, so'ng `chat_rooms.geom` ga yoziladi va
 * avtomatik qo'shilish shu chiziqning buferi bo'yicha ishlaydi.
 *
 * `roadRefs` ataylab bo'sh qoldirilgan: O'zbekiston yo'l raqamlari (M-39, A-373,
 * 4P-...) bo'yicha OSM'dagi haqiqiy `ref` qiymatlarini tekshirmasdan yozish
 * noto'g'ri ma'lumot berish bo'lardi. Ularni `import:routes` bosqichida OSM
 * route relationlaridan olish rejalashtirilgan.
 */

export const CITIES = {
  toshkent: { lat: 41.2995, lon: 69.2401 },
  samarqand: { lat: 39.627, lon: 66.975 },
  buxoro: { lat: 39.7747, lon: 64.4286 },
  fargona: { lat: 40.3842, lon: 71.7843 },
  andijon: { lat: 40.7821, lon: 72.3442 },
  namangan: { lat: 40.9983, lon: 71.6726 },
  qarshi: { lat: 38.8606, lon: 65.7847 },
  termiz: { lat: 37.2242, lon: 67.2783 },
  nukus: { lat: 42.46, lon: 59.61 },
  urganch: { lat: 41.55, lon: 60.6333 },
  xiva: { lat: 41.3783, lon: 60.3639 },
  guliston: { lat: 40.4897, lon: 68.7842 },
  jizzax: { lat: 40.1158, lon: 67.8422 },
  navoiy: { lat: 40.0844, lon: 65.3792 },
};

export const ROUTES = [
  {
    slug: 'toshkent-samarqand',
    title_uz: 'Toshkent — Samarqand',
    title_ru: 'Ташкент — Самарканд',
    waypoints: ['toshkent', 'guliston', 'jizzax', 'samarqand'],
    sort_order: 10,
  },
  {
    slug: 'toshkent-fargona',
    title_uz: "Toshkent — Farg'ona (Qamchiq)",
    title_ru: 'Ташкент — Фергана (Камчик)',
    waypoints: ['toshkent', 'fargona'],
    sort_order: 11,
  },
  {
    slug: 'toshkent-andijon',
    title_uz: 'Toshkent — Andijon',
    title_ru: 'Ташкент — Андижан',
    waypoints: ['toshkent', 'andijon'],
    sort_order: 12,
  },
  {
    slug: 'toshkent-namangan',
    title_uz: 'Toshkent — Namangan',
    title_ru: 'Ташкент — Наманган',
    waypoints: ['toshkent', 'namangan'],
    sort_order: 13,
  },
  {
    slug: 'toshkent-buxoro',
    title_uz: 'Toshkent — Buxoro',
    title_ru: 'Ташкент — Бухара',
    waypoints: ['toshkent', 'jizzax', 'samarqand', 'navoiy', 'buxoro'],
    sort_order: 14,
  },
  {
    slug: 'toshkent-qarshi',
    title_uz: 'Toshkent — Qarshi',
    title_ru: 'Ташкент — Карши',
    waypoints: ['toshkent', 'samarqand', 'qarshi'],
    sort_order: 15,
  },
  {
    slug: 'toshkent-termiz',
    title_uz: 'Toshkent — Termiz',
    title_ru: 'Ташкент — Термез',
    waypoints: ['toshkent', 'samarqand', 'qarshi', 'termiz'],
    sort_order: 16,
  },
  {
    slug: 'toshkent-nukus',
    title_uz: 'Toshkent — Nukus',
    title_ru: 'Ташкент — Нукус',
    waypoints: ['toshkent', 'samarqand', 'buxoro', 'urganch', 'nukus'],
    sort_order: 17,
  },
  {
    slug: 'toshkent-guliston',
    title_uz: 'Toshkent — Guliston',
    title_ru: 'Ташкент — Гулистан',
    waypoints: ['toshkent', 'guliston'],
    sort_order: 18,
  },
  {
    slug: 'samarqand-buxoro',
    title_uz: 'Samarqand — Buxoro',
    title_ru: 'Самарканд — Бухара',
    waypoints: ['samarqand', 'navoiy', 'buxoro'],
    sort_order: 20,
  },
  {
    slug: 'samarqand-qarshi',
    title_uz: 'Samarqand — Qarshi',
    title_ru: 'Самарканд — Карши',
    waypoints: ['samarqand', 'qarshi'],
    sort_order: 21,
  },
  {
    slug: 'buxoro-urganch',
    title_uz: 'Buxoro — Urganch / Xiva',
    title_ru: 'Бухара — Ургенч / Хива',
    waypoints: ['buxoro', 'urganch', 'xiva'],
    sort_order: 22,
  },
  {
    slug: 'urganch-nukus',
    title_uz: 'Urganch — Nukus',
    title_ru: 'Ургенч — Нукус',
    waypoints: ['urganch', 'nukus'],
    sort_order: 23,
  },
  {
    slug: 'qarshi-termiz',
    title_uz: 'Qarshi — Termiz',
    title_ru: 'Карши — Термез',
    waypoints: ['qarshi', 'termiz'],
    sort_order: 24,
  },
];
