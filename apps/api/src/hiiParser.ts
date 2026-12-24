import type { HiiParsedQuery } from '../../../packages/shared/src/types.ts';

const COLOR_MAP: Record<string, string> = {
  brown: 'brown',
  kahawia: 'brown',
  black: 'black',
  nyeusi: 'black',
  white: 'white',
  nyeupe: 'white',
  red: 'red',
  nyekundu: 'red',
  tan: 'brown',
};

const CATEGORY_MAP: Record<string, string> = {
  // Bags
  handbag: 'bags',
  handbags: 'bags',
  bag: 'bags',
  bags: 'bags',
  pochi: 'bags',
  mkoba: 'bags',
  mikoba: 'bags',
  tote: 'bags',
  crossbody: 'bags',
  backpack: 'bags',
  clutch: 'bags',
  purse: 'bags',
  // Shoes
  shoe: 'shoes',
  shoes: 'shoes',
  sneaker: 'shoes',
  sneakers: 'shoes',
  kiatu: 'shoes',
  viatu: 'shoes',
  heel: 'shoes',
  heels: 'shoes',
  sandal: 'shoes',
  sandals: 'shoes',
  boot: 'shoes',
  boots: 'shoes',
  loafer: 'shoes',
  loafers: 'shoes',
  // Fashion
  fashion: 'fashion',
  mitindo: 'fashion',
  dress: 'fashion',
  dresses: 'fashion',
  gauni: 'fashion',
  abaya: 'fashion',
  shirt: 'fashion',
  jacket: 'fashion',
  jeans: 'fashion',
  suit: 'fashion',
  // Beauty
  beauty: 'beauty',
  urembo: 'beauty',
  skincare: 'beauty',
  serum: 'beauty',
  makeup: 'beauty',
  perfume: 'beauty',
  cosmetics: 'beauty',
  // Electronics
  electronics: 'electronics',
  laptop: 'electronics',
  laptops: 'electronics',
  macbook: 'electronics',
  computer: 'electronics',
  phone: 'electronics',
  phones: 'electronics',
  smartphone: 'electronics',
  iphone: 'electronics',
  simu: 'electronics',
  tablet: 'electronics',
  ipad: 'electronics',
  headphones: 'electronics',
  earbuds: 'electronics',
  airpods: 'electronics',
  tv: 'electronics',
  camera: 'electronics',
  watch: 'electronics',
  smartwatch: 'electronics',
  // Home
  home: 'home',
  nyumbani: 'home',
  lamp: 'home',
  decor: 'home',
  furniture: 'home',
  sofa: 'home',
  chair: 'home',
  kitchen: 'home',
  blender: 'home',
  // Services (Tanzania EN + SW)
  salon: 'beauty_salon',
  saluni: 'beauty_salon',
  braiding: 'beauty_salon',
  kusuka: 'beauty_salon',
  haircut: 'beauty_salon',
  barber: 'beauty_salon',
  kinyozi: 'beauty_salon',
  spa: 'beauty_salon',
  manicure: 'beauty_salon',
  pedicure: 'beauty_salon',
  bridal: 'beauty_salon',
  tailor: 'tailoring',
  tailoring: 'tailoring',
  cherehani: 'tailoring',
  kushona: 'tailoring',
  ushonaji: 'tailoring',
  sherehe: 'events',
  harusi: 'events',
  wedding: 'events',
  sendoff: 'events',
  mapambo: 'events',
  event: 'events',
  events: 'events',
  mc: 'events',
  photographer: 'photography',
  photography: 'photography',
  videographer: 'photography',
  videography: 'photography',
  picha: 'photography',
  mpiga: 'photography',
  fundi: 'repairs',
  repair: 'repairs',
  repairs: 'repairs',
  matengenezo: 'repairs',
  kutengeneza: 'repairs',
  mechanic: 'repairs',
  gereji: 'repairs',
  plumber: 'repairs',
  electrician: 'repairs',
  umeme: 'repairs',
  ac: 'repairs',
  fridge: 'repairs',
  cleaning: 'cleaning',
  cleaner: 'cleaning',
  usafi: 'cleaning',
  dobi: 'cleaning',
  laundry: 'cleaning',
  fumigation: 'cleaning',
  catering: 'catering',
  mapishi: 'catering',
  pilau: 'catering',
  chef: 'catering',
  mpishi: 'catering',
  moving: 'logistics',
  movers: 'logistics',
  kuhama: 'logistics',
  usafirishaji: 'logistics',
  mizigo: 'logistics',
  tutor: 'tutoring',
  tutoring: 'tutoring',
  tuition: 'tutoring',
  mwalimu: 'tutoring',
  masomo: 'tutoring',
  mafunzo: 'tutoring',
  designer: 'design_tech',
  graphic: 'design_tech',
  logo: 'design_tech',
  website: 'design_tech',
  developer: 'design_tech',
  ubunifu: 'design_tech',
};

export const SERVICE_CATEGORY_IDS = new Set([
  'beauty_salon',
  'tailoring',
  'events',
  'photography',
  'repairs',
  'cleaning',
  'catering',
  'logistics',
  'tutoring',
  'design_tech',
]);

export function isServiceCategory(category?: string): boolean {
  return Boolean(category && SERVICE_CATEGORY_IDS.has(category.toLowerCase()));
}

const MATERIAL_KEYWORDS = ['leather', 'ngozi', 'canvas', 'cotton', 'denim', 'suede'];
const DISTRICTS = ['kinondoni', 'ilala', 'temeke', 'ubungo', 'kigamboni', 'sinza', 'kariakoo', 'masaki'];

/**
 * Parses natural-language English or Swahili ITAFUTE HII shopping queries
 * into structured filters for hybrid search.
 */
export function parseHiiQuery(rawQuery: string): HiiParsedQuery {
  const lower = rawQuery.toLowerCase();
  const tokens = lower.replace(/[,!?]/g, ' ').split(/\s+/).filter(Boolean);

  let maxPriceTzs: number | undefined;
  const priceMatch = lower.match(/(?:below|under|chini ya|<=|<|max)\s*(?:tzs|tsh)?\s*([\d,]+)/i);
  if (priceMatch?.[1]) {
    maxPriceTzs = Number(priceMatch[1].replace(/,/g, ''));
  }

  let color: string | undefined;
  let category: string | undefined;
  let material: string | undefined;
  let district: string | undefined;

  for (const token of tokens) {
    if (!color && COLOR_MAP[token]) color = COLOR_MAP[token];
    if (!category && CATEGORY_MAP[token]) category = CATEGORY_MAP[token];
    if (!material && MATERIAL_KEYWORDS.includes(token)) material = token === 'ngozi' ? 'leather' : token;
    if (!district && DISTRICTS.includes(token)) district = token;
  }

  return {
    rawQuery,
    category,
    keywords: tokens.filter((t) => !['tzs', 'tsh', 'below', 'under', 'chini', 'ya', 'looking', 'for', 'natafuta'].includes(t)),
    color,
    material,
    maxPriceTzs,
    district,
  };
}
