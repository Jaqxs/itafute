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

const PRODUCT_BUY_MODIFIERS = /\b(buy|price of|bei ya|kit|bottle|serum|lotion|cream|lipstick|palette|perfume|machine|equipment|spare|parts|mashine|vifaa)\b/i;

const SERVICE_PHRASE_MAP: [RegExp, string][] = [
  [/\b(makeup artist|bridal makeup|makeup studio|makeup saloon|makeup salon|hair stylist|hair braid\w*|braids|braiding|nail tech|nails salon|beauty salon|beauty saloon|hair salon|barber\w*|saluni|kusuka|kinyozi|massage|spa|pedicure|manicure|waxing|facial|wig install\w*|lashes)\b/i, 'beauty_salon'],
  [/\b(fundi cherehani|cherehani|kushona|ushonaji|tailor\w*|seamstress|alteration|suit maker|dressmaker)\b/i, 'tailoring'],
  [/\b(catering|caterer\w*|pilau|mapishi|mpishi|cake baker|wedding cake|event food|buffet|chakula cha sherehe)\b/i, 'catering'],
  [/\b(wedding decor\w*|event planner|wedding planner|event decor\w*|decorator|mapambo|mpambaji|send-?off|harusi|sherehe|mc wa|dj wa|tent hire|mahema|sound system hire|pa system)\b/i, 'events'],
  [/\b(photo ?shoot|video ?shoot|photographer\w*|photography|videographer\w*|videography|photo studio|mpiga picha|kupiga picha|camera ?man|drone video|drone shoot)\b/i, 'photography'],
  [/\b(repair\w*|fix(?:ed|ing)?|broken|cracked screen|screen replacement|car wash|auto mechanic|mechanic\w*|gereji|garage|plumber\w*|plumbing|bomba|electrician\w*|umeme|carpenter\w*|seremala|painter|kupaka rangi|welder\w*|uchomeleaji|fundi|kutengeneza|matengenezo|service my|ac service|aircon|cctv install\w*|solar install\w*|dstv)\b/i, 'repairs'],
  [/\b(house cleaning|home cleaning|deep cleaning|office cleaning|carpet cleaning|sofa cleaning|cleaning service\w*|cleaner\w*|dry clean\w*|laundry|dobi|usafi|kufua|fumigation|pest control)\b/i, 'cleaning'],
  [/\b(moving truck|house moving|movers|relocation|kuhama|usafirishaji|delivery service|courier|clearing and forwarding|car rental|car hire|kukodisha gari|truck hire|shuttle)\b/i, 'logistics'],
  [/\b(home tutor|private tutor|tutor\w*|tuition|mwalimu|masomo|mafunzo|driving school|language class|music lessons|training course|coaching)\b/i, 'tutoring'],
  [/\b(web design\w*|website developer|website design\w*|logo design\w*|graphic design\w*|app developer|software developer|printing|print shop|branding|signage|mabango|it support|social media manager|digital marketing|ubunifu)\b/i, 'design_tech'],
];

/**
 * Detects whether a user query is asking for a SERVICE (rather than buying a physical product)
 * and returns the matched Tanzania service category if detected.
 */
export function detectServiceIntent(rawQuery: string): { isService: boolean; category?: string } {
  const lower = rawQuery.toLowerCase().trim();
  if (!lower) return { isService: false };

  for (const [pattern, cat] of SERVICE_PHRASE_MAP) {
    if (pattern.test(lower)) {
      return { isService: true, category: cat };
    }
  }

  // Standalone "makeup" or "decor" without explicit product-buying words defaults to service when phrased as booking/artist/dar
  if (/\bmakeup\b/i.test(lower) && !PRODUCT_BUY_MODIFIERS.test(lower) && /\b(in|near|dar|arusha|mwanza|kinondoni|sinza|mikocheni|book|hire|good|best)\b/i.test(lower)) {
    return { isService: true, category: 'beauty_salon' };
  }
  if (/\bdecor\b/i.test(lower) && !PRODUCT_BUY_MODIFIERS.test(lower) && /\b(event|party|wedding|birthday|hall|sherehe|ukumbi|hire|book)\b/i.test(lower)) {
    return { isService: true, category: 'events' };
  }

  const tokens = lower.replace(/[,!?]/g, ' ').split(/\s+/).filter(Boolean);
  for (const token of tokens) {
    const mapped = CATEGORY_MAP[token];
    if (mapped && SERVICE_CATEGORY_IDS.has(mapped)) {
      return { isService: true, category: mapped };
    }
  }
  if (/\b(service|services|huduma|hire a|book a|need someone to|how to get .* service|where can i get .* done|dalali)\b/i.test(lower)) {
    return { isService: true };
  }
  return { isService: false };
}

const MATERIAL_KEYWORDS = ['leather', 'ngozi', 'canvas', 'cotton', 'denim', 'suede'];
const DISTRICTS = ['kinondoni', 'ilala', 'temeke', 'ubungo', 'kigamboni', 'sinza', 'kariakoo', 'masaki'];

/**
 * Parses natural-language English or Swahili ITAFUTE HII shopping & service queries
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

  const serviceCheck = detectServiceIntent(rawQuery);
  let color: string | undefined;
  let category: string | undefined = serviceCheck.category;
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
