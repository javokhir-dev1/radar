/**
 * O'zbekiston ma'muriy birliklari: 12 viloyat + Qoraqalpog'iston Respublikasi
 * + Toshkent shahri = 14 ta.
 *
 * `aliases` — OSM'dagi `name`, `name:uz`, `name:ru`, `name:en` qiymatlarining
 * mumkin bo'lgan variantlari. Nomlar bo'yicha moslashtirish mo'rt, shuning uchun
 * bir nechta variant beriladi va moslashuv normallashtirilgan holda tekshiriladi.
 *
 * Diqqat: "Toshkent" (shahar) va "Toshkent viloyati" — ikki alohida birlik.
 * Shuning uchun moslashtirishda "viloyati" so'zi OLIB TASHLANMAYDI.
 */

export const REGIONS = [
  {
    code: 'qoraqalpogiston',
    name_uz: "Qoraqalpog'iston Respublikasi",
    name_ru: 'Республика Каракалпакстан',
    aliases: [
      "Qoraqalpog'iston Respublikasi",
      'Qoraqalpogʻiston Respublikasi',
      'Республика Каракалпакстан',
      'Каракалпакстан',
      'Republic of Karakalpakstan',
      'Karakalpakstan',
      'Qaraqalpaqstan Respublikası',
    ],
  },
  {
    code: 'andijon',
    name_uz: 'Andijon viloyati',
    name_ru: 'Андижанская область',
    aliases: ['Andijon viloyati', 'Андижанская область', 'Andijan Region'],
  },
  {
    code: 'buxoro',
    name_uz: 'Buxoro viloyati',
    name_ru: 'Бухарская область',
    aliases: ['Buxoro viloyati', 'Бухарская область', 'Bukhara Region'],
  },
  {
    code: 'fargona',
    name_uz: "Farg'ona viloyati",
    name_ru: 'Ферганская область',
    aliases: [
      "Farg'ona viloyati",
      'Fargʻona viloyati',
      'Ферганская область',
      'Fergana Region',
    ],
  },
  {
    code: 'jizzax',
    name_uz: 'Jizzax viloyati',
    name_ru: 'Джизакская область',
    aliases: ['Jizzax viloyati', 'Джизакская область', 'Jizzakh Region'],
  },
  {
    code: 'xorazm',
    name_uz: 'Xorazm viloyati',
    name_ru: 'Хорезмская область',
    aliases: ['Xorazm viloyati', 'Хорезмская область', 'Khorezm Region'],
  },
  {
    code: 'namangan',
    name_uz: 'Namangan viloyati',
    name_ru: 'Наманганская область',
    aliases: ['Namangan viloyati', 'Наманганская область', 'Namangan Region'],
  },
  {
    code: 'navoiy',
    name_uz: 'Navoiy viloyati',
    name_ru: 'Навоийская область',
    aliases: ['Navoiy viloyati', 'Навоийская область', 'Navoiy Region'],
  },
  {
    code: 'qashqadaryo',
    name_uz: 'Qashqadaryo viloyati',
    name_ru: 'Кашкадарьинская область',
    aliases: [
      'Qashqadaryo viloyati',
      'Кашкадарьинская область',
      'Qashqadaryo Region',
      'Kashkadarya Region',
    ],
  },
  {
    code: 'samarqand',
    name_uz: 'Samarqand viloyati',
    name_ru: 'Самаркандская область',
    aliases: ['Samarqand viloyati', 'Самаркандская область', 'Samarqand Region'],
  },
  {
    code: 'sirdaryo',
    name_uz: 'Sirdaryo viloyati',
    name_ru: 'Сырдарьинская область',
    aliases: [
      'Sirdaryo viloyati',
      'Сырдарьинская область',
      'Syrdarya Region',
      'Sirdaryo Region',
    ],
  },
  {
    code: 'surxondaryo',
    name_uz: 'Surxondaryo viloyati',
    name_ru: 'Сурхандарьинская область',
    aliases: [
      'Surxondaryo viloyati',
      'Сурхандарьинская область',
      'Surkhandarya Region',
      'Surxondaryo Region',
    ],
  },
  {
    code: 'toshkent-viloyati',
    name_uz: 'Toshkent viloyati',
    name_ru: 'Ташкентская область',
    aliases: ['Toshkent viloyati', 'Ташкентская область', 'Tashkent Region'],
  },
  {
    code: 'toshkent-shahri',
    name_uz: 'Toshkent shahri',
    name_ru: 'город Ташкент',
    aliases: [
      'Toshkent',
      'Toshkent shahri',
      'Ташкент',
      'город Ташкент',
      'Tashkent',
    ],
  },
];

/**
 * Nomlarni taqqoslash uchun normallashtirish.
 * O'zbek apostrofi bir necha xil belgida yoziladi (' ʻ ʼ ‘ ’ `) — hammasini
 * olib tashlaymiz. So'zlar ("viloyati", "Region") saqlanadi, aks holda
 * Toshkent shahri va Toshkent viloyati bir-biriga qo'shilib ketadi.
 */
export function normalizeName(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[ʻʼ‘’'`´]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Alias → region code xaritasi. */
export function buildAliasIndex() {
  const index = new Map();
  for (const region of REGIONS) {
    for (const alias of [region.name_uz, region.name_ru, ...region.aliases]) {
      index.set(normalizeName(alias), region.code);
    }
  }
  return index;
}
