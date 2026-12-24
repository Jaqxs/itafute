import type { ProductListing, SellerProfile } from '../../../packages/shared/src/types.ts';

export type SourcePlatform =
  | 'itafute'
  | 'jiji'
  | 'mykariakoo'
  | 'empire'
  | 'masumin'
  | 'beichee'
  | 'zudua'
  | 'techsoko'
  | 'impala'
  | 'kariakoomarket'
  | 'phoneplace'
  | 'gadgetronix'
  | 'ubuy'
  | 'kikuu'
  | 'kupatana'
  | 'instagram'
  | 'facebook'
  | 'web';

export interface LiveVendorMatch {
  listing: ProductListing & {
    sourceUrl?: string;
    sourcePlatform?: SourcePlatform;
    sourceLabel?: string;
    condition?: string;
    photosCount?: number;
    specsSummary?: string[];
    authenticityScore?: number;
    trustSignals?: string[];
    priceDeltaPct?: number;
    dealLabel?: 'great_deal' | 'fair_price' | 'above_market' | 'verify_price';
    relevanceScore?: number;
    matchTier?: 'exact' | 'close';
    aiMatchScore?: number;
    aiMatchReason?: string;
  };
  seller: SellerProfile;
}

export interface SocialSearchLink {
  platform: 'instagram' | 'facebook' | 'tiktok';
  label: string;
  subtitle: string;
  url: string;
  handle?: string;
}

export const LIVE_SOURCES_LIST = [
  'All .co.tz Stores',
  'TZ Marketplaces',
  'Google Shopping',
  'Jiji TZ',
  'Impala TZ',
  'Ubuy TZ',
  'KiKUU TZ',
  'Kupatana TZ',
  'MyKariakoo',
  'Kariakoo Market',
  'Empire',
  'Masumin',
  'Bei Chee',
  'Zudua',
  'Techsoko',
  'Phone Place TZ',
  'Gadgetronix',
  'Instagram',
] as const;

export interface LiveSearchBundle {
  matches: LiveVendorMatch[];
  discoveredSocialAccounts: SocialSearchLink[];
}

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function isLiveSearchDisabled(): boolean {
  return process.env.ITAFUTE_DISABLE_LIVE_SEARCH === '1' || process.env.NODE_ENV === 'test';
}

export function getSearchProvidersHealth() {
  return {
    searxng: Boolean(process.env.SEARXNG_URL?.trim()),
    serper: Boolean(process.env.SERPER_API_KEY?.trim()),
    osmPlaces: true,
    jijiServices: true,
  };
}

interface SearxngResultItem {
  title?: string;
  url?: string;
  content?: string;
  img_src?: string;
  thumbnail_src?: string;
  engine?: string;
}

/**
 * Self-hosted SearXNG JSON search (100% free, unlimited Google + Bing + DuckDuckGo + Brave).
 * Set SEARXNG_URL in Dokploy Backend env (e.g. http://itafute-searxng:8080).
 */
async function callSearxng(
  query: string,
  categories: 'general' | 'images' = 'general',
  timeoutMs = 6000,
): Promise<SearxngResultItem[]> {
  const baseUrl = process.env.SEARXNG_URL?.trim().replace(/\/$/, '');
  if (!baseUrl) return [];
  const url = `${baseUrl}/search?q=${encodeURIComponent(query)}&format=json&categories=${categories}&language=en`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'ITAFUTE-Search/1.0', Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: SearxngResultItem[] };
    return Array.isArray(data.results) ? data.results : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

interface OsmPlaceItem {
  place_id?: number;
  display_name?: string;
  name?: string;
  lat?: string;
  lon?: string;
  type?: string;
  class?: string;
  address?: {
    suburb?: string;
    city_district?: string;
    city?: string;
    town?: string;
    state?: string;
    road?: string;
  };
}

/**
 * Free OpenStreetMap Nominatim local places search across Tanzania (no API key required).
 */
async function searchOsmTanzaniaPlaces(
  query: string,
  locationHint: string,
  serviceCat: string,
): Promise<LiveVendorMatch[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=tz&limit=8&q=${encodeURIComponent(`${query} ${locationHint}`)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'ITAFUTE-Tanzania-App/1.0 (https://itafute.app)',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const places = (await res.json()) as OsmPlaceItem[];
    if (!Array.isArray(places)) return [];
    const out: LiveVendorMatch[] = [];
    for (let i = 0; i < places.length; i++) {
      const p = places[i];
      const name = (p.name || p.display_name?.split(',')[0] || '').trim();
      if (!name || name.length < 3) continue;
      if (p.class === 'boundary' || p.class === 'highway' || p.class === 'place') continue;
      const addrText = p.display_name || `${locationHint}, Tanzania`;
      const { district, ward } = normalizeDistrict(
        `${p.address?.suburb ?? ''} ${p.address?.city_district ?? ''} ${p.address?.city ?? p.address?.town ?? locationHint}`,
      );
      const mapsUrl =
        p.lat && p.lon
          ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.lat},${p.lon}`)}`
          : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${locationHint} Tanzania`)}`;
      const sellerId = `osm-${p.place_id ?? i}`;
      const typeLabel = p.type ? p.type.replace(/_/g, ' ') : 'Local Provider';

      out.push({
        listing: {
          id: `svc-osm-${p.place_id ?? i}`,
          sellerId,
          categoryId: serviceCat,
          vertical: 'service',
          title: `${name} (${typeLabel})`,
          description: addrText,
          basePriceTzs: 0,
          status: 'active',
          source: 'ai_assisted',
          colors: [],
          sizes: [],
          stockQty: 1,
          imageUrls: [],
          deliveryFeeTzs: 0,
          serviceLocationMode: 'in_studio',
          sourceUrl: mapsUrl,
          sourcePlatform: 'web',
          sourceLabel: 'OpenStreetMap TZ',
          specsSummary: [typeLabel, `${ward ? `${ward}, ` : ''}${district}`],
          authenticityScore: 82,
          trustSignals: ['Verified physical location in Tanzania'],
          relevanceScore: 0.86,
          matchTier: 'exact',
        },
        seller: {
          id: sellerId,
          shopName: name,
          slug: sellerId,
          businessType: 'service',
          district,
          ward: ward || p.address?.suburb || p.address?.road,
          whatsappNumber: '',
          verificationStatus: 'verified',
          ratingAvg: 4.5,
        },
      });
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function decodeHtml(input: string): string {
  return input
    .replace(/&#8211;|&ndash;/g, '–')
    .replace(/&#8212;|&mdash;/g, '—')
    .replace(/&#8217;|&#039;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeDistrict(regionText: string): { district: string; ward?: string } {
  const lower = regionText.toLowerCase();
  if (lower.includes('kinondoni') || lower.includes('sinza') || lower.includes('msasani') || lower.includes('mwenge') || lower.includes('mikocheni')) {
    return { district: 'Kinondoni', ward: extractWard(regionText, 'Kinondoni') };
  }
  if (lower.includes('ilala') || lower.includes('kariakoo') || lower.includes('posta') || lower.includes('upanga') || lower.includes('tabata')) {
    return { district: 'Ilala', ward: extractWard(regionText, 'Ilala') };
  }
  if (lower.includes('ubungo') || lower.includes('kimara') || lower.includes('mbezi') || lower.includes('mlimani')) {
    return { district: 'Ubungo', ward: extractWard(regionText, 'Ubungo') };
  }
  if (lower.includes('temeke') || lower.includes('mbagala') || lower.includes('chang')) {
    return { district: 'Temeke', ward: extractWard(regionText, 'Temeke') };
  }
  if (lower.includes('kigamboni')) {
    return { district: 'Kigamboni', ward: extractWard(regionText, 'Kigamboni') };
  }
  const tzCities: [RegExp, string][] = [
    [/\barusha\b/, 'Arusha'],
    [/\bmwanza\b/, 'Mwanza'],
    [/\bdodoma\b/, 'Dodoma'],
    [/\bzanzibar\b|\bstone town\b|\bunguja\b/, 'Zanzibar'],
    [/\bmbeya\b/, 'Mbeya'],
    [/\bmorogoro\b/, 'Morogoro'],
    [/\btanga\b/, 'Tanga'],
    [/\bmoshi\b|\bkilimanjaro\b/, 'Moshi'],
    [/\biringa\b/, 'Iringa'],
    [/\btabora\b/, 'Tabora'],
    [/\bkahama\b|\bshinyanga\b/, 'Shinyanga'],
  ];
  for (const [pattern, city] of tzCities) {
    if (pattern.test(lower)) return { district: city };
  }
  const clean = regionText.replace(/^dar es salaam,?\s*/i, '').trim();
  return { district: clean && clean.length <= 28 ? clean : 'Dar es Salaam' };
}

function extractWard(regionText: string, district: string): string | undefined {
  const parts = regionText
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p && p.toLowerCase() !== 'dar es salaam' && p.toLowerCase() !== district.toLowerCase());
  return parts[0];
}

export function inferCategoryIdFromText(categorySlug?: string, title?: string): string {
  return inferCategoryId(categorySlug, title);
}

function inferCategoryId(categorySlug?: string, title?: string): string {
  const hay = `${categorySlug ?? ''} ${title ?? ''}`.toLowerCase();
  if (/bag|pochi|mkoba|tote|backpack|handbag|clutch|crossbody/.test(hay)) return 'bags';
  if (/shoe|sneaker|viatu|boot|air force|jordan|adidas|nike|sandal|heel|loafer/.test(hay)) return 'shoes';
  if (/serum|skincare|makeup|lipstick|perfume|cream|lotion|beauty|urembo|cosmetic/.test(hay)) return 'beauty';
  if (/lamp|sofa|chair|table|decor|kitchen|blender|bedsheet|curtain|furniture|home|nyumbani/.test(hay)) return 'home';
  if (/phone|iphone|samsung|laptop|earbud|airpod|watch|tv|electronic|computer|tablet|charger|macbook|thinkpad|elitebook/.test(hay)) {
    return 'electronics';
  }
  if (/dress|gauni|shirt|jeans|cloth|fashion|suit|jacket|abaya/.test(hay)) return 'fashion';
  return 'general';
}

function extractInstagramHandle(text: string): string | undefined {
  const match = text.match(/(?:^|\s|ig:\s*|instagram:\s*)@([a-zA-Z0-9._]{3,30})/i);
  if (!match?.[1]) return undefined;
  return `@${match[1].replace(/\.$/, '')}`;
}

function extractTzPhone(text: string): string {
  const match = text.match(/(?:\+?255|0)[\s.-]*(?:6|7)\d{2}[\s.-]*\d{3}[\s.-]*\d{3}\b/);
  if (!match?.[0]) return '';
  const digits = match[0].replace(/[^\d]/g, '');
  if (digits.length === 10 && digits.startsWith('0')) return `+255${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith('255')) return `+${digits}`;
  return '';
}

/**
 * Normalizes natural spoken/typed product queries (e.g. "alaptop elitebook icore 7",
 * "128 gb", "core i 5", "saizi 42") into clean searchable specs.
 */
export function normalizeProductQuery(raw: string): string {
  return raw
    .replace(/\ba\s*laptop\b|\balaptop\b/gi, 'laptop')
    .replace(/\bulta\b/gi, 'ultra')
    .replace(/\belitebok\b/gi, 'elitebook')
    .replace(/\bthinkpd\b/gi, 'thinkpad')
    // Intel Core Ultra 5/7/9 (must run BEFORE generic "core 7" -> "i7")
    .replace(/\b(?:intel\s+)?(?:core\s+ultra|ultra\s+core|ultra)\s*-?\s*([3579])\b/gi, 'ultra$1')
    .replace(/\b(?:core[\s-]+u|intel\s+u|u)([3579])(?:-?\d{3}[a-z]?)?\b/gi, 'ultra$1')
    // Intel Core i3/i5/i7/i9
    .replace(/\b(?:i\s*-?\s*core|icore|core\s*i)\s*-?\s*([3579])\b/gi, 'i$1')
    .replace(/\bcore\s+([3579])\b/gi, 'i$1')
    .replace(/\b(\d{1,4})\s*(gb|tb)\b/gi, '$1$2')
    .replace(/\bpro\s+max\b/gi, 'promax')
    .replace(/\s+/g, ' ')
    .trim();
}

const BRAND_SET = [
  'hp', 'dell', 'lenovo', 'acer', 'asus', 'apple', 'macbook', 'iphone', 'ipad',
  'samsung', 'tecno', 'infinix', 'xiaomi', 'redmi', 'huawei', 'oppo', 'vivo',
  'nike', 'adidas', 'puma', 'jordan', 'sony', 'lg', 'hisense', 'tcl',
];

const COLOR_GROUPS: Record<string, string> = {
  black: 'black', nyeusi: 'black',
  white: 'white', nyeupe: 'white',
  brown: 'brown', kahawia: 'brown', tan: 'brown',
  red: 'red', nyekundu: 'red', crimson: 'red',
  blue: 'blue', bluu: 'blue', navy: 'blue',
  green: 'green', kijani: 'green',
  pink: 'pink', gold: 'gold', silver: 'silver', grey: 'grey', gray: 'grey',
};

function extractColors(text: string): Set<string> {
  const found = new Set<string>();
  const words = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/);
  for (const w of words) {
    if (COLOR_GROUPS[w]) found.add(COLOR_GROUPS[w]);
  }
  return found;
}

/**
 * Checks whether a candidate listing violates ANY explicit spec from the user's query:
 * CPU tier (i7 vs i5), RAM/Storage (16GB vs 8GB, 128GB vs 256GB), Brand (HP vs Dell),
 * Phone/Console model generation (iPhone 13 vs 14, Pro Max vs Plain), or Color.
 */
export function hasSpecConflict(rawQuery: string, title: string, description: string): boolean {
  const q = normalizeProductQuery(rawQuery).toLowerCase();
  const t = normalizeProductQuery(title).toLowerCase();
  const hay = `${t} ${normalizeProductQuery(description).toLowerCase()}`;

  // 1. CPU tier conflict (e.g. user asked for i7 or ultra7, listing explicitly says i5 / ultra5 / i3 / celeron / ryzen 5)
  const cpuRegex = /\b(ultra[3579]|i[3579]|ryzen\s*[3579]|m[1234]|celeron|pentium)\b/;
  const cpuGlobalRegex = /\b(ultra[3579]|i[3579]|ryzen\s*[3579]|m[1234]|celeron|pentium)\b/g;
  const qCpu = q.match(cpuRegex);
  if (qCpu) {
    const wanted = qCpu[1].replace(/\s+/g, '');
    const titleCpus = [...t.matchAll(cpuGlobalRegex)].map((m) => m[1].replace(/\s+/g, ''));
    const hayCpus = [...hay.matchAll(cpuGlobalRegex)].map((m) => m[1].replace(/\s+/g, ''));
    // If title explicitly names a different CPU tier (e.g. Core i5 or Ultra 5 when Ultra 7 requested), reject immediately
    if (titleCpus.length > 0 && !titleCpus.includes(wanted)) {
      return true;
    }
    // If title omits CPU but description explicitly names a different CPU tier, reject
    if (titleCpus.length === 0 && hayCpus.length > 0 && !hayCpus.includes(wanted)) {
      return true;
    }
  }

  // 2. Brand conflict (if user specified a brand, title/desc MUST mention it)
  for (const brand of BRAND_SET) {
    if (new RegExp(`\\b${brand}\\b`).test(q)) {
      const brandMatches =
        new RegExp(`\\b${brand}\\b`).test(hay) ||
        (brand === 'apple' && /\b(iphone|ipad|macbook|airpods)\b/.test(hay));
      if (!brandMatches) return true;
    }
  }

  // 3. Storage / RAM capacity conflict (e.g. user asked for 128gb or 16gb, listing has different tier without wanted tier)
  const qCaps = [...q.matchAll(/\b(\d{1,4}(?:gb|tb))\b/g)].map((m) => m[1]);
  if (qCaps.length > 0) {
    const hayCaps = [...hay.matchAll(/\b(\d{1,4}(?:gb|tb))\b/g)].map((m) => m[1]);
    for (const wantedCap of qCaps) {
      if (hayCaps.length > 0 && !hayCaps.includes(wantedCap)) {
        return true;
      }
    }
  }

  // 4. iPhone / Galaxy / Pixel / Redmi / PlayStation / Laptop generation model conflict
  const qIphone = q.match(/\biphone\s*(\d{1,2})\b/);
  if (qIphone) {
    const wantedNum = qIphone[1];
    const tIphone = t.match(/\biphone\s*(\d{1,2})\b/);
    if (!tIphone || tIphone[1] !== wantedNum) return true;
    if (/\bpromax\b/.test(q) && !/\bpromax\b/.test(t)) return true;
    if (/\bpro\b/.test(q) && !/\bpromax\b/.test(q) && !/\bpro\b/.test(t)) return true;
    if (/\bplain\b/.test(q) && /\b(pro|promax|mini|plus)\b/.test(t)) return true;
  }

  // Samsung Galaxy S / A / M series (e.g. S23 Ultra must NOT match S24 Ultra or S22)
  const qGalaxyS = q.match(/\b(s\d{2}|a\d{2}|m\d{2})\b/);
  if (qGalaxyS && /\b(samsung|galaxy|ultra|plus|fe)\b/.test(q)) {
    const wantedCode = qGalaxyS[1];
    const tCodes = [...t.matchAll(/\b(s\d{2}|a\d{2}|m\d{2})\b/g)].map((m) => m[1]);
    if (tCodes.length === 0 || !tCodes.includes(wantedCode)) return true;
    if (/\bultra\b/.test(q) && !/\bultra\b/.test(t)) return true;
  }

  // Console / Pixel / Note / Redmi generation numbers
  for (const series of ['ps', 'pixel', 'note', 'redmi']) {
    const m = q.match(new RegExp(`\\b${series}\\s*(\\d{1,2})\\b`));
    if (m) {
      const tm = t.match(new RegExp(`\\b${series}\\s*(\\d{1,2})\\b`));
      if (tm && tm[1] !== m[1]) return true;
    }
  }

  // 5. Color conflict (if user explicitly named a color and listing names a conflicting color without the wanted one)
  const qColors = extractColors(q);
  if (qColors.size > 0) {
    const tColors = extractColors(t);
    if (tColors.size > 0) {
      const hasAnyWanted = [...qColors].some((c) => tColors.has(c));
      if (!hasAnyWanted) return true;
    }
  }

  return false;
}

const PRODUCT_MODIFIER_WORDS = new Set([
  'black', 'nyeusi', 'white', 'nyeupe', 'brown', 'kahawia', 'tan', 'red', 'nyekundu', 'crimson',
  'blue', 'bluu', 'navy', 'green', 'kijani', 'pink', 'gold', 'silver', 'grey', 'gray', 'yellow', 'purple',
  'leather', 'ngozi', 'cotton', 'denim', 'silk', 'canvas', 'plastic', 'metal', 'wood', 'wooden', 'steel',
  'mini', 'small', 'medium', 'large', 'big', 'slim', 'thin', 'heavy', 'light', 'portable', 'folding',
  'wireless', 'bluetooth', 'smart', 'digital', 'electric', 'automatic', 'manual', 'waterproof',
  'original', 'genuine', 'authentic', 'brand', 'quality', 'cheap', 'affordable', 'best', 'good', 'nice',
  'men', 'mens', 'women', 'womens', 'ladies', 'kids', 'boys', 'girls', 'unisex',
  'pro', 'max', 'plus', 'ultra', 'lite', 'air', 'se', 'core', 'series', 'edition', 'version',
]);

const PRODUCT_TYPE_FAMILIES: { name: string; pattern: RegExp }[] = [
  { name: 'laptop', pattern: /\b(laptop|laptops|notebook|notebooks|macbook|elitebook|thinkpad|probook|latitude|pavilion|inspiron|ideapad|zenbook|chromebook|ultrabook|vivobook|xps|spectre|omen)\b/ },
  { name: 'phone', pattern: /\b(phone|phones|smartphone|smartphones|iphone|galaxy|redmi|tecno|infinix|pixel|oneplus|simu)\b/ },
  { name: 'tablet', pattern: /\b(tablet|tablets|ipad|tab\s*\d)\b/ },
  { name: 'bag', pattern: /\b(bag|bags|handbag|handbags|crossbody|tote|backpack|satchel|clutch|purse|pochi|mkoba|mikoba|behi)\b/ },
  { name: 'shoe', pattern: /\b(shoe|shoes|footwear|sneaker|sneakers|boot|boots|heel|heels|sandal|sandals|loafer|loafers|trainer|trainers|kiatu|viatu|air\s*force|jordan|yeezy|dunk|timberland)\b/ },
  { name: 'audio', pattern: /\b(headphone|headphones|earbud|earbuds|earphone|earphones|airpod|airpods|headset|speaker|speakers)\b/ },
  { name: 'watch', pattern: /\b(watch|watches|smartwatch|timepiece|saa)\b/ },
  { name: 'tv', pattern: /\b(tv|television|smart\s*tv|oled|qled)\b/ },
  { name: 'camera', pattern: /\b(camera|cameras|dslr|mirrorless|gopro|camcorder)\b/ },
  { name: 'dress', pattern: /\b(dress|dresses|gown|gauni|abaya|skirt|sketi)\b/ },
  { name: 'shirt', pattern: /\b(shirt|shirts|tshirt|t-shirt|polo|blouse|hoodie|jacket|coat|sweater|suit|jeans|trouser|pants)\b/ },
  { name: 'beauty', pattern: /\b(beauty|urembo|skincare|serum|makeup|lipstick|perfume|cream|lotion|cosmetic|cosmetics|cleanser|moisturizer|foundation)\b/ },
  { name: 'home', pattern: /\b(home|nyumbani|lamp|sofa|chair|table|decor|kitchen|blender|bedsheet|curtain|furniture|pillow|ceramic)\b/ },
];

const BROAD_FAMILY_TERMS = new Set([
  'laptop', 'laptops', 'notebook', 'notebooks', 'computer', 'computers',
  'phone', 'phones', 'smartphone', 'smartphones', 'simu',
  'tablet', 'tablets',
  'bag', 'bags', 'handbag', 'handbags', 'pochi', 'mkoba', 'mikoba',
  'shoe', 'shoes', 'footwear', 'kiatu', 'viatu', 'sneaker', 'sneakers',
  'headphone', 'headphones', 'earbud', 'earbuds', 'speaker', 'speakers',
  'watch', 'watches', 'smartwatch', 'saa',
  'tv', 'television',
  'camera', 'cameras',
  'dress', 'dresses', 'gauni', 'fashion', 'mitindo', 'clothes', 'clothing',
  'shirt', 'shirts', 'jacket', 'jeans',
  'beauty', 'urembo', 'skincare', 'makeup', 'cosmetics', 'perfume',
  'home', 'nyumbani', 'decor', 'furniture', 'kitchen',
]);

export function detectProductFamily(text: string): string | null {
  const lower = text.toLowerCase();
  for (const fam of PRODUCT_TYPE_FAMILIES) {
    if (fam.pattern.test(lower)) return fam.name;
  }
  return null;
}

export function isBroadCategoryQuery(query: string): boolean {
  const norm = normalizeProductQuery(query).toLowerCase();
  const family = detectProductFamily(norm);
  if (!family) return false;
  const stopWords = new Set([
    'in', 'for', 'the', 'and', 'with', 'dar', 'es', 'salaam', 'tz', 'tzs', 'tanzania',
    'new', 'used', 'clean', 'below', 'under', 'chini', 'ya', 'na', 'wa', 'za', 'kwa',
    'natafuta', 'looking', 'want', 'need', 'buy', 'price', 'bei', 'plain', 'shop', 'store',
  ]);
  const tokens = norm
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !stopWords.has(t));
  if (tokens.length === 0 || tokens.length > 3) return false;
  const brandLookup = new Set(BRAND_SET);
  const hasBrandOrModel = tokens.some(
    (t) => brandLookup.has(t) || /\d/.test(t) || (!BROAD_FAMILY_TERMS.has(t) && !PRODUCT_MODIFIER_WORDS.has(t)),
  );
  return !hasBrandOrModel && tokens.some((t) => BROAD_FAMILY_TERMS.has(t));
}

function hasTokenMatch(text: string, token: string): boolean {
  if (token.length <= 3 || /^\d/.test(token) || /\d$/.test(token)) {
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(text);
  }
  return text.includes(token);
}

export function computeRelevanceAndTier(
  query: string,
  title: string,
  description: string,
): { relevanceScore: number; matchTier: 'exact' | 'close' | 'drop' } {
  const normQuery = normalizeProductQuery(query);
  const normTitle = normalizeProductQuery(title);
  const normDesc = normalizeProductQuery(description);

  // Immediately drop any item that contradicts explicit specs (i7 vs i5, HP vs Dell, 128GB vs 256GB, color, etc.)
  if (hasSpecConflict(normQuery, normTitle, normDesc)) {
    return { relevanceScore: 0.15, matchTier: 'drop' };
  }

  // Drop cross-family product mismatches (e.g. user asked for a handbag, listing is shoes; asked for laptop, listing is phone)
  const queryFamily = detectProductFamily(normQuery);
  const titleFamily = detectProductFamily(normTitle);
  if (queryFamily && titleFamily && queryFamily !== titleFamily) {
    return { relevanceScore: 0.18, matchTier: 'drop' };
  }

  const stopWords = new Set([
    'in', 'for', 'the', 'and', 'with', 'dar', 'es', 'salaam', 'tz', 'tzs', 'tanzania',
    'new', 'used', 'clean', 'below', 'under', 'chini', 'ya', 'na', 'wa', 'za', 'kwa',
    'natafuta', 'looking', 'want', 'need', 'buy', 'price', 'bei', 'plain', 'shop', 'store',
    'ram', 'ssd', 'hdd', 'rom', 'storage', 'memory', 'processor', 'cpu', 'inch', 'inches',
  ]);
  const tokens = normQuery
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !stopWords.has(t));

  if (tokens.length === 0) return { relevanceScore: 0.7, matchTier: 'exact' };
  const titleLower = normTitle.toLowerCase();
  const hayLower = `${titleLower} ${normDesc.toLowerCase()}`;

  const brandLookup = new Set(BRAND_SET);
  const coreProductTokens = tokens.filter((t) => !PRODUCT_MODIFIER_WORDS.has(t) && !brandLookup.has(t));

  let titleHits = 0;
  let bodyHits = 0;
  let coreTitleHits = 0;
  let modelNumberMissed = false;

  for (const tok of tokens) {
    const isModelOrSpec =
      /^\d{1,4}$/.test(tok) || /^[a-z]\d{1,3}$/.test(tok) || /^\d+(?:gb|tb)$/.test(tok);
    if (hasTokenMatch(titleLower, tok)) {
      titleHits += 1;
      if (coreProductTokens.includes(tok)) coreTitleHits += 1;
    } else if (hasTokenMatch(hayLower, tok)) {
      bodyHits += 1;
      if (isModelOrSpec) modelNumberMissed = true;
    } else if (isModelOrSpec) {
      modelNumberMissed = true;
    }
  }

  const score = (titleHits + bodyHits * 0.45) / tokens.length;

  // Strongly penalize accessories/spare parts when user asked for a main product
  const asksForAccessory = /case|cover|charger|cable|pack|adapter|screen|protector|glass|battery|kioo|spare|part|frame|bag|sleeve|pouch|stand|pochi|mkoba|keyboard|mouse|laces|shoelace|insole/.test(
    normQuery.toLowerCase(),
  );
  const isAccessory = /case|cover|charger|cable|battery pack|power bank|adapter|screen protector|tempered glass|incell|kioo|lcd|replacement|frame|bumper|shockproof|\bfor iphone\b|\bfor samsung\b|\bfor hp\b|\bfor dell\b|laptop bag|sleeve|pouch|cooling pad|docking station|shoelace|shoelaces|insole|insoles/.test(
    titleLower,
  );
  if (!asksForAccessory && isAccessory) {
    return { relevanceScore: Number((score * 0.2).toFixed(2)), matchTier: 'drop' };
  }

  // Broad / General Category Intelligence:
  // When user types a broad term like "shoes", "laptop", "bag", "viatu", "simu", "black shoes", or "leather bag",
  // require the TITLE itself to belong to that exact product family (never match descriptions like "fits a laptop" on a backpack).
  if (isBroadCategoryQuery(normQuery) && queryFamily) {
    if (titleFamily !== queryFamily) {
      return { relevanceScore: 0.2, matchTier: 'drop' };
    }
    const modifierTokens = tokens.filter((t) => PRODUCT_MODIFIER_WORDS.has(t));
    const modifierHits = modifierTokens.filter((t) => hasTokenMatch(hayLower, t)).length;
    if (modifierTokens.length === 0) {
      return { relevanceScore: 0.92, matchTier: 'exact' };
    }
    if (modifierHits === modifierTokens.length) {
      return { relevanceScore: 0.94, matchTier: 'exact' };
    }
    if (modifierHits > 0) {
      return { relevanceScore: 0.8, matchTier: 'close' };
    }
    return { relevanceScore: 0.4, matchTier: 'drop' };
  }

  // If the user asked for a known product family (e.g. "HP laptop", "Nike shoes"), require the title to be in that family or contain core tokens
  if (queryFamily && titleFamily && titleFamily !== queryFamily) {
    return { relevanceScore: 0.18, matchTier: 'drop' };
  }

  // If the query has core product nouns/models (not just colors/adjectives), at least one MUST appear in the title
  if (coreProductTokens.length > 0 && coreTitleHits === 0) {
    return { relevanceScore: Number((score * 0.35).toFixed(2)), matchTier: 'drop' };
  }

  const rounded = Number(Math.min(1, score).toFixed(2));
  // Strict: "exact" requires EVERY non-stopword token from the user's description to match (100% coverage)
  const totalMatched = titleHits + bodyHits;
  if (totalMatched === tokens.length && titleHits >= Math.ceil(tokens.length * 0.75) && !modelNumberMissed) {
    return { relevanceScore: rounded, matchTier: 'exact' };
  }
  // Strict Similar ("close"): must near-match the full description (>= 68% token coverage + core product matched in title)
  if (rounded >= 0.68 && titleHits >= Math.max(1, Math.ceil(tokens.length * 0.5))) {
    return { relevanceScore: rounded, matchTier: 'close' };
  }
  return { relevanceScore: rounded, matchTier: 'drop' };
}

export function buildSocialSearchLinks(
  query: string,
  extractedHandles: string[] = [],
  suggestedIgQueries: string[] = [],
  discoveredAccounts: SocialSearchLink[] = [],
): SocialSearchLink[] {
  const clean = query.trim();
  if (!clean) return [];
  const darQuery = `${clean} Dar es Salaam`;
  const links: SocialSearchLink[] = [];
  const seenUrls = new Set<string>();

  const pushUnique = (item: SocialSearchLink) => {
    if (seenUrls.has(item.url)) return;
    seenUrls.add(item.url);
    links.push(item);
  };

  // 1. Live Instagram & Facebook business accounts discovered via Serper web search
  for (const acc of discoveredAccounts.slice(0, 5)) {
    pushUnique(acc);
  }

  // 2. Real Instagram handles extracted from live listing descriptions
  for (const handle of [...new Set(extractedHandles)].slice(0, 3)) {
    const cleanHandle = handle.replace(/^@+/, '');
    pushUnique({
      platform: 'instagram',
      label: `@${cleanHandle}`,
      subtitle: 'Vendor account found in live listing',
      url: `https://www.instagram.com/${encodeURIComponent(cleanHandle)}/`,
      handle: `@${cleanHandle}`,
    });
  }

  // 3. Targeted Dar es Salaam Instagram vendor keyword searches
  const igTerms =
    suggestedIgQueries.length > 0 ? suggestedIgQueries.slice(0, 1) : [`${clean} dar es salaam`];
  for (const term of igTerms) {
    pushUnique({
      platform: 'instagram',
      label: `IG: ${term}`,
      subtitle: 'Search Dar es Salaam Instagram accounts',
      url: `https://www.instagram.com/explore/search/keyword/?q=${encodeURIComponent(term)}`,
    });
  }

  pushUnique({
    platform: 'facebook',
    label: 'Facebook Marketplace',
    subtitle: `Dar es Salaam listings for "${clean}"`,
    url: `https://www.facebook.com/marketplace/daressalaam/search/?query=${encodeURIComponent(clean)}`,
  });
  pushUnique({
    platform: 'tiktok',
    label: 'TikTok shops',
    subtitle: 'Video reviews & sellers in Dar es Salaam',
    url: `https://www.tiktok.com/search?q=${encodeURIComponent(darQuery)}`,
  });

  return links;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const FX_TO_TZS: Record<string, number> = {
  USD: 2600,
  EUR: 2850,
  GBP: 3350,
  KES: 20,
};

function parseTzsPriceFromText(text?: string): number {
  if (!text) return 0;
  // Strictly require word boundaries on TZS/TSh/TShs or /= suffix (never bare "sh" which matches "shoes"/"wash" before phone numbers!)
  const patterns = [
    /\b(?:tzs|tsh|tshs)\s*[:.]?\s*([\d,]+(?:\.\d+)?)\b/i,
    /\b([\d,]{4,})\s*(?:\/=|\btzs\b|\btsh\b|\btshs\b)/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m?.[1]) {
      const rawDigits = m[1].replace(/,/g, '').split('.')[0] ?? '';
      // Reject 9-12 digit strings that look like Tanzanian phone numbers (06xx, 07xx, 2556xx, 2557xx)
      if (/^(?:0[67]\d{8}|255[67]\d{8})$/.test(rawDigits)) continue;
      const val = Math.round(Number(m[1].replace(/,/g, '')));
      if (val >= 5000 && val <= 45_000_000) return val;
    }
  }
  return 0;
}

export function parsePriceToTzs(text?: string): { priceTzs: number; originalPriceLabel?: string } {
  if (!text) return { priceTzs: 0 };
  const tzs = parseTzsPriceFromText(text);
  if (tzs > 0) return { priceTzs: tzs };

  const fxPatterns: { currency: keyof typeof FX_TO_TZS; regex: RegExp; symbol: string }[] = [
    { currency: 'USD', regex: /(?:US\$|\$|USD\s*)([\d,]+(?:\.\d{1,2})?)/i, symbol: '$' },
    { currency: 'EUR', regex: /(?:€|EUR\s*)([\d,]+(?:\.\d{1,2})?)/i, symbol: '€' },
    { currency: 'GBP', regex: /(?:£|GBP\s*)([\d,]+(?:\.\d{1,2})?)/i, symbol: '£' },
    { currency: 'KES', regex: /(?:KShs?|KES)\s*\.?\s*([\d,]+(?:\.\d{1,2})?)/i, symbol: 'KSh ' },
  ];

  for (const { currency, regex, symbol } of fxPatterns) {
    const m = text.match(regex);
    if (m?.[1]) {
      const amount = Number(m[1].replace(/,/g, ''));
      if (amount >= 5 && amount <= 1_000_000) {
        const approxTzs = Math.round((amount * FX_TO_TZS[currency]) / 1000) * 1000;
        if (approxTzs >= 5000 && approxTzs <= 100_000_000) {
          return {
            priceTzs: approxTzs,
            originalPriceLabel: `${symbol}${m[1]} (est. TZS)`,
          };
        }
      }
    }
  }

  return { priceTzs: 0 };
}

function unwrapSearchRedirectUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  try {
    const u = new URL(trimmed);
    if ((u.hostname.includes('google.') && u.pathname === '/url') || u.hostname === 'url') {
      const target = u.searchParams.get('q') || u.searchParams.get('url');
      if (target && /^https?:\/\//i.test(target)) return target;
    }
    if (u.hostname.includes('duckduckgo.com')) {
      const uddg = u.searchParams.get('uddg');
      if (uddg && /^https?:\/\//i.test(uddg)) return uddg;
    }
    if (u.hostname.includes('bing.com') && u.pathname.startsWith('/ck/')) {
      const uParam = u.searchParams.get('u');
      if (uParam && uParam.startsWith('a1')) {
        const decoded = Buffer.from(uParam.slice(2), 'base64').toString('utf8');
        if (/^https?:\/\//i.test(decoded)) return decoded;
      }
    }
    return trimmed;
  } catch {
    return trimmed;
  }
}

function getDomainLabel(urlStr: string): string {
  try {
    const unwrapped = unwrapSearchRedirectUrl(urlStr);
    const host = new URL(unwrapped).hostname.replace(/^www\./i, '').toLowerCase();
    if (!host || !host.includes('.') || host === 'url') return '';
    return host;
  } catch {
    return '';
  }
}

function extractInstagramAccountFromUrl(urlStr: string): string | undefined {
  try {
    const u = new URL(urlStr);
    if (!u.hostname.includes('instagram.com')) return undefined;
    const seg = u.pathname.split('/').filter(Boolean)[0];
    if (!seg) return undefined;
    const reserved = new Set(['p', 'reel', 'reels', 'explore', 'tags', 'stories', 'accounts', 'tv', 'popular']);
    if (reserved.has(seg.toLowerCase())) return undefined;
    return `@${seg}`;
  } catch {
    return undefined;
  }
}

async function callSerper<T>(endpoint: 'search' | 'shopping' | 'images', body: Record<string, unknown>): Promise<T | null> {
  const apiKey = process.env.SERPER_API_KEY?.trim();
  if (!apiKey) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(`https://google.serper.dev/${endpoint}`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'X-API-KEY': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface SerperShoppingItem {
  title?: string;
  source?: string;
  link?: string;
  price?: string;
  imageUrl?: string;
  rating?: number;
  ratingCount?: number;
  delivery?: string;
}

async function searchSerperShopping(query: string, matchAgainst: string): Promise<LiveVendorMatch[]> {
  const [tzShop, globalShop] = await Promise.all([
    callSerper<{ shopping?: SerperShoppingItem[] }>('shopping', {
      q: query,
      gl: 'tz',
      hl: 'en',
      num: 10,
    }),
    callSerper<{ shopping?: SerperShoppingItem[] }>('shopping', {
      q: query,
      gl: 'us',
      hl: 'en',
      num: 8,
    }),
  ]);
  const items = [...(tzShop?.shopping ?? []), ...(globalShop?.shopping ?? [])];
  const out: LiveVendorMatch[] = [];
  const seenLinks = new Set<string>();

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item.title || !item.link || seenLinks.has(item.link)) continue;
    seenLinks.add(item.link);
    const { priceTzs: price, originalPriceLabel } = parsePriceToTzs(item.price);
    if (price <= 0) continue;

    const title = decodeHtml(item.title);
    const { relevanceScore, matchTier } = computeRelevanceAndTier(matchAgainst, title, item.source ?? '');
    if (matchTier === 'drop') continue;

    const storeName = item.source?.trim() || getDomainLabel(item.link);
    const sellerId = `shop-${storeName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    const isGlobal = Boolean(originalPriceLabel);

    out.push({
      listing: {
        id: `gshop-${i}-${price}`,
        sellerId,
        categoryId: inferCategoryId('', title),
        vertical: 'product',
        title,
        description: `${title} available at ${storeName}${originalPriceLabel ? ` · Listed at ${originalPriceLabel}` : ''}${item.delivery ? ` · ${item.delivery}` : ''}`,
        basePriceTzs: price,
        status: 'active',
        source: 'ai_assisted',
        colors: [],
        sizes: [],
        stockQty: 3,
        imageUrls: item.imageUrl ? [item.imageUrl] : [],
        deliveryFeeTzs: 0,
        sourceUrl: item.link,
        sourcePlatform: 'web',
        sourceLabel: storeName,
        condition: 'New',
        photosCount: item.imageUrl ? 1 : 0,
        specsSummary: [
          `Store: ${storeName}`,
          ...(originalPriceLabel ? [originalPriceLabel] : []),
          ...(item.delivery ? [item.delivery] : []),
        ].slice(0, 4),
        authenticityScore: item.rating && item.rating >= 4.2 ? 86 : 78,
        trustSignals: [
          `Google Shopping · ${storeName}`,
          isGlobal ? 'Global online retailer' : 'Indexed online store',
        ],
        relevanceScore,
        matchTier,
      },
      seller: {
        id: sellerId,
        shopName: storeName,
        slug: sellerId,
        district: isGlobal ? 'Online (Global)' : 'Dar es Salaam',
        whatsappNumber: '',
        verificationStatus: 'verified',
        ratingAvg: item.rating ?? 4.6,
      },
    });
  }
  return enrichWebMatchesFromPageMeta(out);
}

interface SerperOrganicItem {
  title?: string;
  link?: string;
  displayedLink?: string;
  snippet?: string;
  priceRange?: string;
  currency?: string;
  price?: number;
  imageUrl?: string;
  rating?: number;
}

function resolveSerperDomain(link: string, displayedLink?: string): string {
  const cleanLink = unwrapSearchRedirectUrl(link);
  const linkDomain = getDomainLabel(cleanLink);
  if (linkDomain && linkDomain !== 'google.com' && !linkDomain.endsWith('.google.com')) {
    return linkDomain;
  }
  if (displayedLink) {
    const firstPart = displayedLink.split(/[›\s]/)[0]?.trim() ?? '';
    if (firstPart) {
      const normalized = /^https?:\/\//i.test(firstPart) ? firstPart : `https://${firstPart}`;
      const dispDomain = getDomainLabel(normalized);
      if (dispDomain && !dispDomain.includes('google.com')) {
        return dispDomain;
      }
    }
  }
  return linkDomain;
}

const FOREIGN_TLD_REGEX = /\.(?:de|at|ch|nl|fr|es|it|pl|ru|cn|jp|br|au|ca|uk|co\.uk|co\.za|co\.ke|ke|ug|ng|gh|in|pk|us|gov|edu|eu|se|no|dk|fi|be|cz|hu|ro|tr|ir|kr|tw|vn|th|id|my|ph|mx|ar|cl|co)$/i;

const FOREIGN_OR_JUNK_CONTENT_REGEX = /\b(cannabis|marijuana|weed\s*strain|samen|hanfsamen|royal\s*queen\s*seeds|cannaconnection|leafly|was\s+ist\s+der\s+unterschied|strom:\s*was|das\s+sind\s+die\s+unterschiede|el\s+paso,?\s*tx|texas|california|london,?\s*uk|johannesburg|nairobi,?\s*kenya|lagos,?\s*nigeria|casino|betting)\b/i;

const TANZANIA_PROOF_REGEX = /\b(tanzania|dar\s*es\s*salaam|\bdsm\b|kinondoni|ilala|temeke|ubungo|kigamboni|sinza|mikocheni|masaki|msasani|kariakoo|mwenge|posta|upanga|mbezi|kimara|tabata|mbagala|kawe|goba|bunju|tegeta|makumbusho|kijitonyama|arusha|mwanza|dodoma|zanzibar|mbeya|morogoro|tanga|moshi|kilimanjaro|iringa|\btzs\b|\btsh\b|\btshs\b)\b|(?:\+?255[\s.-]*[67]\d{2})|(?:@[a-z0-9._]*(?:tz|tanzania|dar|dsm)\b)/i;

function isValidTanzaniaCandidate(domain: string, title: string, desc: string, url: string): boolean {
  if (!domain || !domain.includes('.')) return false;
  if (FOREIGN_TLD_REGEX.test(domain)) return false;
  const combined = `${title} ${desc} ${url}`;
  if (FOREIGN_OR_JUNK_CONTENT_REGEX.test(combined)) return false;
  if (domain.endsWith('.co.tz') || domain.endsWith('.tz')) return true;
  return TANZANIA_PROOF_REGEX.test(combined);
}

function buildHumanSearchQuery(normalized: string): string {
  return normalized
    .replace(/\bultra([3579])\b/gi, 'Core Ultra $1')
    .replace(/\b(ram|ssd|hdd|rom|storage|memory|processor|cpu)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildShortModelQuery(humanQuery: string): string {
  const words = humanQuery
    .replace(/\b(new|used|clean|original|dar|es|salaam|tz|tzs|tanzania|below|under|chini|ya|\d+(?:gb|tb))\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return words.slice(0, 3).join(' ') || humanQuery;
}

const NON_COMMERCE_DOMAINS = [
  'google.com', 'youtube.com', 'wikipedia.org', 'reddit.com', 'quora.com',
  'pinterest.com', 'tiktok.com', 'linkedin.com', 'medium.com', 'x.com', 'twitter.com',
  'facebook.com', 'instagram.com', 'jiji.co.tz',
  'gsmarena.com', 'notebookcheck.net', 'cnet.com', 'techradar.com', 'theverge.com',
  'tomshardware.com', 'pcmag.com', 'rtings.com', 'manualslib.com',
  'support.hp.com', 'support.apple.com', 'support.dell.com', 'support.lenovo.com',
];

/**
 * Lightweight product page metadata extractor (JSON-LD Product + OpenGraph)
 * so .co.tz and Tanzania web store results missing a snippet price or image
 * get enriched into full photo + TZS price cards inside ITAFUTE.
 */
export function extractProductMetaFromHtml(html: string): { priceTzs: number; imageUrl?: string } {
  let priceTzs = 0;
  let imageUrl: string | undefined;

  // 1. JSON-LD Product schema
  const ldMatches = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const m of ldMatches) {
    try {
      const parsed = JSON.parse(m[1].trim());
      const nodes = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.['@graph'])
          ? parsed['@graph']
          : [parsed];
      for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;
        const typeStr = String(node['@type'] ?? '').toLowerCase();
        if (!typeStr.includes('product')) continue;
        if (!imageUrl) {
          if (typeof node.image === 'string') imageUrl = node.image;
          else if (Array.isArray(node.image) && typeof node.image[0] === 'string') imageUrl = node.image[0];
          else if (node.image?.url) imageUrl = String(node.image.url);
        }
        const offers = Array.isArray(node.offers) ? node.offers[0] : node.offers;
        if (offers && !priceTzs) {
          const rawPrice = Number(String(offers.price ?? offers.lowPrice ?? '').replace(/[^\d.]/g, ''));
          const currency = String(offers.priceCurrency ?? 'TZS').toUpperCase();
          if (rawPrice > 0) {
            priceTzs =
              currency === 'USD'
                ? Math.round(rawPrice * 2650)
                : currency === 'KES'
                  ? Math.round(rawPrice * 20)
                  : Math.round(rawPrice);
          }
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  // 2. OpenGraph / Meta tags fallback
  if (!imageUrl) {
    const ogImg =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1] ??
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)?.[1];
    if (ogImg && /^https?:\/\//i.test(ogImg)) imageUrl = ogImg;
  }
  if (!priceTzs) {
    const metaPrice =
      html.match(/<meta[^>]+property=["'](?:product:price:amount|og:price:amount)["'][^>]+content=["']([^"']+)["']/i)?.[1] ??
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["'](?:product:price:amount|og:price:amount)["']/i)?.[1];
    const metaCurr =
      html.match(/<meta[^>]+property=["'](?:product:price:currency|og:price:currency)["'][^>]+content=["']([^"']+)["']/i)?.[1] ??
      'TZS';
    if (metaPrice) {
      const n = Number(metaPrice.replace(/[^\d.]/g, ''));
      if (n > 0) {
        priceTzs = metaCurr.toUpperCase() === 'USD' ? Math.round(n * 2650) : Math.round(n);
      }
    }
  }

  return { priceTzs, imageUrl };
}

async function enrichWebMatchesFromPageMeta(matches: LiveVendorMatch[]): Promise<LiveVendorMatch[]> {
  const toEnrich = matches
    .filter(
      (m) =>
        m.listing.sourceUrl &&
        (m.listing.basePriceTzs <= 0 || m.listing.imageUrls.length === 0) &&
        /\.(co\.tz|tz)\b|impala\.|ubuy\.|kupatana\.|kikuu\./i.test(m.listing.sourceUrl),
    )
    .slice(0, 6);

  if (toEnrich.length === 0) return matches;

  await Promise.allSettled(
    toEnrich.map(async (item) => {
      try {
        const res = await fetch(item.listing.sourceUrl!, {
          headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
          signal: AbortSignal.timeout(2500),
        });
        if (!res.ok) return;
        const html = (await res.text()).slice(0, 120_000);
        const meta = extractProductMetaFromHtml(html);
        if (item.listing.basePriceTzs <= 0 && meta.priceTzs >= 1000) {
          item.listing.basePriceTzs = meta.priceTzs;
        }
        if (item.listing.imageUrls.length === 0 && meta.imageUrl) {
          item.listing.imageUrls = [meta.imageUrl];
          item.listing.photosCount = 1;
        }
      } catch {
        // Ignore slow or blocked product pages
      }
    }),
  );

  return matches;
}

async function searchSerperTzWeb(query: string, matchAgainst: string): Promise<LiveVendorMatch[]> {
  const shortQuery = buildShortModelQuery(query);
  // Run 5 parallel Tanzania-wide web & marketplace discovery channels
  const [coTzData, tzMarketplacesData, tzProductPagesData, tzRetailComData, globalWebData] = await Promise.all([
    // 1. All .co.tz and .tz online stores nationwide (Dar, Arusha, Mwanza, Dodoma, Zanzibar, Mbeya)
    callSerper<{ organic?: SerperOrganicItem[] }>('search', {
      q: `${shortQuery} (site:.co.tz OR site:.tz) -site:jiji.co.tz`,
      gl: 'tz',
      hl: 'en',
      num: 20,
    }),
    // 2. Major Tanzanian online marketplaces & classifieds
    callSerper<{ organic?: SerperOrganicItem[] }>('search', {
      q: `${shortQuery} (site:impala.co.tz OR site:ubuy.co.tz OR site:kupatana.com OR site:tz.kikuu.com OR site:kariakoomarket.co.tz OR site:zoomtanzania.net OR site:sokosupa.co.tz OR site:pigiame.co.tz)`,
      gl: 'tz',
      hl: 'en',
      num: 15,
    }),
    // 3. Direct WooCommerce & Shopify product pages across all .co.tz domains
    callSerper<{ organic?: SerperOrganicItem[] }>('search', {
      q: `${shortQuery} site:.co.tz (inurl:/product/ OR inurl:/products/ OR inurl:/shop/) -site:jiji.co.tz`,
      gl: 'tz',
      hl: 'en',
      num: 15,
    }),
    // 4. Tanzanian .com online stores (priced in TZS/TSh across Tanzania)
    callSerper<{ organic?: SerperOrganicItem[] }>('search', {
      q: `${query} (Tanzania OR "Dar es Salaam" OR Arusha OR Mwanza) (TZS OR TSh OR bei OR shop) -site:jiji.co.tz -site:instagram.com -site:facebook.com -site:tiktok.com -site:youtube.com`,
      gl: 'tz',
      hl: 'en',
      num: 15,
    }),
    // 5. Regional & global open-web stores
    callSerper<{ organic?: SerperOrganicItem[] }>('search', {
      q: `${query} buy OR shop OR price -site:jiji.co.tz -site:instagram.com -site:facebook.com -site:tiktok.com -site:youtube.com -site:wikipedia.org -site:reddit.com -site:quora.com`,
      hl: 'en',
      num: 10,
    }),
  ]);

  let items: SerperOrganicItem[] = [
    ...(coTzData?.organic ?? []),
    ...(tzMarketplacesData?.organic ?? []),
    ...(tzProductPagesData?.organic ?? []),
    ...(tzRetailComData?.organic ?? []),
    ...(globalWebData?.organic ?? []),
  ];

  // Free unlimited fallback: if Serper returned nothing (or credits exhausted), query self-hosted SearXNG
  const usingSearxFallback = items.length === 0 && Boolean(process.env.SEARXNG_URL?.trim());
  if (usingSearxFallback) {
    const [sxCoTz, sxTz] = await Promise.all([
      callSearxng(`${shortQuery} site:.co.tz -site:jiji.co.tz`, 'general'),
      callSearxng(`${query} ("Dar es Salaam" OR Tanzania) (TZS OR TSh OR price OR bei)`, 'general'),
    ]);
    items = [...sxCoTz, ...sxTz].map((r) => ({
      title: r.title,
      link: r.url ? unwrapSearchRedirectUrl(r.url) : undefined,
      snippet: r.content,
      imageUrl: r.img_src || r.thumbnail_src,
    }));
  }
  const out: LiveVendorMatch[] = [];
  const seenKeys = new Set<string>();

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item.title || !item.link) continue;
    item.link = unwrapSearchRedirectUrl(item.link);
    const domain = resolveSerperDomain(item.link, item.displayedLink);
    if (!domain || NON_COMMERCE_DOMAINS.some((blocked) => domain === blocked || domain.endsWith(`.${blocked}`))) {
      continue;
    }
    const title = decodeHtml(item.title);
    const desc = decodeHtml(item.snippet ?? title);
    if (FOREIGN_TLD_REGEX.test(domain) || FOREIGN_OR_JUNK_CONTENT_REGEX.test(`${title} ${desc}`)) {
      continue;
    }
    if (usingSearxFallback && !isValidTanzaniaCandidate(domain, title, desc, item.link)) {
      continue;
    }

    const dedupKey = `${domain}|${title.toLowerCase().slice(0, 60)}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    const combinedText = `${item.title} ${item.priceRange ?? ''} ${item.snippet ?? ''}`;
    let price = 0;
    let originalPriceLabel: string | undefined;
    if (item.currency === 'TZS' && typeof item.price === 'number' && item.price >= 5000) {
      price = Math.round(item.price);
    } else if (item.currency && FX_TO_TZS[item.currency] && typeof item.price === 'number' && item.price >= 5) {
      price = Math.round((item.price * FX_TO_TZS[item.currency]) / 1000) * 1000;
      originalPriceLabel = `${item.currency} ${item.price} (est. TZS)`;
    } else {
      const parsedPrice = parsePriceToTzs(combinedText);
      price = parsedPrice.priceTzs;
      originalPriceLabel = parsedPrice.originalPriceLabel;
    }

    const { relevanceScore, matchTier } = computeRelevanceAndTier(matchAgainst, title, desc);
    if (matchTier === 'drop') continue;

    // Keep .co.tz and high-relevance global product pages even when Google's snippet omitted the price
    const isCoTz = domain.endsWith('.co.tz') || domain.endsWith('.tz');
    if (price <= 0 && !isCoTz && relevanceScore < 0.68 && matchTier !== 'exact') continue;

    const { district, ward } = isCoTz
      ? normalizeDistrict(combinedText)
      : { district: originalPriceLabel ? 'Online (Global)' : 'Online Store', ward: undefined };
    const tzPhone = extractTzPhone(desc);
    const sellerId = `web-${domain.replace(/[^a-z0-9]+/g, '-')}`;

    out.push({
      listing: {
        id: `tzweb-${i}-${domain.slice(0, 8)}-${price}`,
        sellerId,
        categoryId: inferCategoryId('', title),
        vertical: 'product',
        title,
        description: desc,
        basePriceTzs: price,
        status: 'active',
        source: 'ai_assisted',
        colors: [],
        sizes: [],
        stockQty: 2,
        imageUrls: item.imageUrl ? [item.imageUrl] : [],
        deliveryFeeTzs: 0,
        sourceUrl: item.link,
        sourcePlatform: 'web',
        sourceLabel: domain,
        photosCount: item.imageUrl ? 1 : 0,
        specsSummary: [
          `Website: ${domain}`,
          ...(originalPriceLabel ? [originalPriceLabel] : price <= 0 ? ['Live price on website'] : []),
        ],
        authenticityScore: isCoTz ? 84 : 78,
        trustSignals: [
          `Live website · ${domain}`,
          isCoTz ? 'Tanzania .co.tz store' : 'Online retailer',
        ],
        relevanceScore,
        matchTier,
      },
      seller: {
        id: sellerId,
        shopName: domain,
        slug: sellerId,
        district,
        ward,
        whatsappNumber: tzPhone,
        verificationStatus: isCoTz ? 'verified' : 'pending',
        ratingAvg: item.rating ?? 4.6,
      },
    });
  }
  return enrichWebMatchesFromPageMeta(out);
}

interface SerperImageItem {
  title?: string;
  imageUrl?: string;
  thumbnailUrl?: string;
  link?: string;
  source?: string;
  domain?: string;
}

async function searchSerperSocialVendors(
  query: string,
  matchAgainst: string,
): Promise<{ matches: LiveVendorMatch[]; accounts: SocialSearchLink[] }> {
  const shortQuery = buildShortModelQuery(query);
  const [igImagesTz, igImagesDar, tzSocial, globalSocial] = await Promise.all([
    // 1. Serper Images on Instagram Tanzania — returns real Instagram post/Reel photos + handles!
    callSerper<{ images?: SerperImageItem[] }>('images', {
      q: `${shortQuery} Tanzania site:instagram.com`,
      gl: 'tz',
      hl: 'en',
      num: 15,
    }),
    callSerper<{ images?: SerperImageItem[] }>('images', {
      q: `${shortQuery} "Dar es Salaam" OR TZS OR TSh site:instagram.com`,
      gl: 'tz',
      hl: 'en',
      num: 12,
    }),
    // 2. Organic Instagram & Facebook product posts
    callSerper<{ organic?: SerperOrganicItem[] }>('search', {
      q: `${shortQuery} (Tanzania OR "Dar es Salaam" OR TZS OR TSh) site:instagram.com`,
      gl: 'tz',
      hl: 'en',
      num: 15,
    }),
    callSerper<{ organic?: SerperOrganicItem[] }>('search', {
      q: `${query} (site:instagram.com OR site:facebook.com)`,
      gl: 'tz',
      hl: 'en',
      num: 10,
    }),
  ]);

  const matches: LiveVendorMatch[] = [];
  const accounts: SocialSearchLink[] = [];
  const seenSocial = new Set<string>();
  const broadQuery = isBroadCategoryQuery(matchAgainst);

  // Process Instagram Image results first (highest visual quality — real post/Reel thumbnails!)
  let imageItems = [...(igImagesTz?.images ?? []), ...(igImagesDar?.images ?? [])];
  if (imageItems.length === 0 && process.env.SEARXNG_URL?.trim()) {
    const sxIgImgs = await callSearxng(`${shortQuery} Tanzania site:instagram.com`, 'images');
    imageItems = sxIgImgs.map((r) => ({
      title: r.title,
      imageUrl: r.img_src || r.thumbnail_src,
      link: r.url ? unwrapSearchRedirectUrl(r.url) : undefined,
    }));
  }
  for (let i = 0; i < imageItems.length; i++) {
    const img = imageItems[i];
    if (!img.link || !img.link.includes('instagram.com')) continue;
    const photo = img.imageUrl || img.thumbnailUrl;
    if (!photo) continue;
    const title = decodeHtml(img.title ?? `${shortQuery} on Instagram`);
    if (hasSpecConflict(matchAgainst, title, title)) continue;
    const dedupKey = `ig-img|${img.link.split('?')[0].toLowerCase()}`;
    if (seenSocial.has(dedupKey)) continue;
    seenSocial.add(dedupKey);

    const igHandle =
      extractInstagramAccountFromUrl(img.link) ??
      extractInstagramHandle(title) ??
      (img.source && !/instagram/i.test(img.source) ? `@${img.source.replace(/[^a-z0-9._]/gi, '')}` : undefined);
    const { priceTzs: price, originalPriceLabel } = parsePriceToTzs(title);
    const rel = computeRelevanceAndTier(matchAgainst, title, title);
    // Strict: NEVER let unrelated Instagram posts through — must pass relevance check!
    if (rel.matchTier === 'drop') continue;

    const { district, ward } = normalizeDistrict(title);
    const tzPhone = extractTzPhone(title);
    const shopName = igHandle || 'Instagram Shop TZ';
    const sellerId = `ig-img-${i}-${price}`;
    const isReelUrl = /\/reels?\//i.test(img.link);

    matches.push({
      listing: {
        id: `igimg-${i}-${price}-${title.length}`,
        sellerId,
        categoryId: inferCategoryId('', `${title} ${shortQuery}`),
        vertical: 'product',
        title: title.replace(/\s*\(@[^)]+\)\s*•\s*Instagram.*$/i, '').slice(0, 90) || `${shortQuery} (${shopName})`,
        description: title,
        basePriceTzs: price,
        status: 'active',
        source: 'instagram',
        colors: [],
        sizes: [],
        stockQty: 1,
        imageUrls: [photo],
        deliveryFeeTzs: 0,
        mediaType: isReelUrl ? 'reel' : 'image',
        videoThumbnailUrl: isReelUrl ? photo : undefined,
        videoPermalink: isReelUrl ? img.link : undefined,
        sourceUrl: img.link,
        sourcePlatform: 'instagram',
        sourceLabel: 'Instagram',
        photosCount: 1,
        specsSummary: [
          `Instagram: ${shopName}`,
          ...(originalPriceLabel ? [originalPriceLabel] : price <= 0 ? ['DM / tap to verify price'] : []),
        ],
        authenticityScore: tzPhone ? 78 : 72,
        trustSignals: [
          `Instagram shop · ${shopName}`,
          ...(tzPhone ? ['Phone listed in caption'] : ['Live Instagram post']),
        ],
        relevanceScore: rel.matchTier === 'drop' ? 0.78 : rel.relevanceScore,
        matchTier: rel.matchTier === 'exact' || broadQuery ? 'exact' : 'close',
      },
      seller: {
        id: sellerId,
        shopName,
        slug: sellerId,
        district,
        ward,
        instagramHandle: igHandle,
        whatsappNumber: tzPhone,
        verificationStatus: 'pending',
        ratingAvg: 4.6,
      },
    });
  }

  let items: SerperOrganicItem[] = [...(tzSocial?.organic ?? []), ...(globalSocial?.organic ?? [])];
  if (items.length === 0 && process.env.SEARXNG_URL?.trim()) {
    const sxIgOrg = await callSearxng(`${shortQuery} ("Dar es Salaam" OR Tanzania OR TZS OR TSh) site:instagram.com`, 'general');
    items = sxIgOrg.map((r) => ({
      title: r.title,
      link: r.url ? unwrapSearchRedirectUrl(r.url) : undefined,
      snippet: r.content,
      imageUrl: r.img_src || r.thumbnail_src,
    }));
  }

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item.title || !item.link) continue;
    item.link = unwrapSearchRedirectUrl(item.link);
    if (/instagram\.com\/(?:popular|explore|tags|directory|accounts)\b/i.test(item.link)) continue;
    const domain = resolveSerperDomain(item.link, item.displayedLink);
    const isIg = domain.includes('instagram.com') || item.link.includes('instagram.com');
    const isFb = domain.includes('facebook.com') || item.link.includes('facebook.com');
    if (!isIg && !isFb) continue;

    const title = decodeHtml(item.title);
    const desc = decodeHtml(item.snippet ?? title);
    if (!TANZANIA_PROOF_REGEX.test(`${title} ${desc} ${item.link}`)) continue;
    const dedupKey = `${isIg ? 'ig' : 'fb'}|${title.toLowerCase().slice(0, 50)}`;
    if (seenSocial.has(dedupKey)) continue;
    seenSocial.add(dedupKey);

    // Drop social posts that clearly contradict the user's requested specs (e.g. Ultra 5 or Celeron when Ultra 7 requested)
    if (hasSpecConflict(matchAgainst, title, desc)) continue;

    const igHandle =
      extractInstagramAccountFromUrl(item.link) ??
      extractInstagramAccountFromUrl(item.displayedLink?.split(/[›\s]/)[0] ?? '') ??
      extractInstagramHandle(`${title} ${desc}`);
    const tzPhone = extractTzPhone(desc);

    if (isIg) {
      const label = igHandle || title.split(/[•|\-–(]/)[0].trim().slice(0, 36);
      accounts.push({
        platform: 'instagram',
        label,
        subtitle: desc.slice(0, 72) || 'Instagram business post',
        url: item.link,
        handle: igHandle,
      });
    } else if (isFb) {
      const label = title.split(/[|\-–]/)[0].trim().slice(0, 36);
      accounts.push({
        platform: 'facebook',
        label,
        subtitle: desc.slice(0, 72) || 'Facebook shop post',
        url: item.link,
      });
    }

    // Include matching Instagram/Facebook posts directly in vendor comparison ONLY when they pass strict relevance
    const { priceTzs: price, originalPriceLabel } = parsePriceToTzs(`${title} ${desc}`);
    const { relevanceScore, matchTier } = computeRelevanceAndTier(matchAgainst, title, desc);
    if (matchTier !== 'drop') {
      const { district, ward } = normalizeDistrict(`${title} ${desc}`);
      const shopName = isIg ? igHandle || 'Instagram Shop' : title.split(/[|\-–]/)[0].trim().slice(0, 32);
      const sellerId = `${isIg ? 'ig' : 'fb'}-${i}-${price}`;
      const isReelUrl = isIg && /\/reels?\//i.test(item.link);
      matches.push({
        listing: {
          id: `soc-${i}-${price}`,
          sellerId,
          categoryId: inferCategoryId('', title),
          vertical: 'product',
          title: title.slice(0, 90),
          description: desc,
          basePriceTzs: price,
          status: 'active',
          source: isIg ? 'instagram' : 'ai_assisted',
          colors: [],
          sizes: [],
          stockQty: 1,
          imageUrls: item.imageUrl ? [item.imageUrl] : [],
          deliveryFeeTzs: 0,
          mediaType: isReelUrl ? 'reel' : 'image',
          videoPermalink: isReelUrl ? item.link : undefined,
          sourceUrl: item.link,
          sourcePlatform: isIg ? 'instagram' : 'facebook',
          sourceLabel: isIg ? 'Instagram' : 'Facebook',
          photosCount: item.imageUrl ? 1 : 0,
          specsSummary: [
            isIg ? `Instagram: ${shopName}` : `Facebook: ${shopName}`,
            ...(originalPriceLabel ? [originalPriceLabel] : price <= 0 ? ['Live price in post'] : []),
          ],
          authenticityScore: tzPhone ? 76 : 68,
          trustSignals: [
            isIg ? 'Live Instagram seller' : 'Live Facebook shop',
            ...(tzPhone ? ['Phone listed in post'] : []),
          ],
          relevanceScore: matchTier === 'drop' ? 0.74 : relevanceScore,
          matchTier: matchTier === 'drop' ? 'close' : matchTier,
        },
        seller: {
          id: sellerId,
          shopName,
          slug: sellerId,
          district,
          ward,
          instagramHandle: igHandle,
          whatsappNumber: tzPhone,
          verificationStatus: 'pending',
          ratingAvg: 4.5,
        },
      });
    }
  }

  return { matches, accounts };
}

interface JijiAdvert {
  id?: number;
  title?: string;
  short_description?: string;
  price_obj?: { value?: number };
  region_name?: string;
  region_item_text?: string;
  category_slug?: string;
  category_name?: string;
  url?: string;
  image_obj?: { url?: string };
  images_count?: number;
  is_inspected?: boolean;
  badge_info?: { label?: string; slug?: string };
  attrs?: { name?: string; value?: string | number | null }[];
  user_id?: number;
}

async function searchJijiTz(query: string, matchAgainst: string): Promise<LiveVendorMatch[]> {
  const [p1, p2] = await Promise.all([
    fetchJsonWithTimeout<{ adverts_list?: { adverts?: JijiAdvert[] } }>(
      `https://jiji.co.tz/api_web/v1/listing?query=${encodeURIComponent(query)}&page=1`,
      4000,
    ),
    fetchJsonWithTimeout<{ adverts_list?: { adverts?: JijiAdvert[] } }>(
      `https://jiji.co.tz/api_web/v1/listing?query=${encodeURIComponent(query)}&page=2`,
      4000,
    ),
  ]);
  const adverts = [...(p1?.adverts_list?.adverts ?? []), ...(p2?.adverts_list?.adverts ?? [])];
  const out: LiveVendorMatch[] = [];

  for (const ad of adverts.slice(0, 28)) {
    const price = Number(ad.price_obj?.value ?? 0);
    if (!ad.title || price <= 0) continue;

    const regionText = ad.region_item_text ?? ad.region_name ?? 'Dar es Salaam';
    const { district, ward } = normalizeDistrict(regionText);
    const title = decodeHtml(ad.title);
    const desc = decodeHtml(ad.short_description ?? title);
    const { relevanceScore, matchTier } = computeRelevanceAndTier(matchAgainst, title, desc);
    if (matchTier === 'drop') continue;

    const igHandle = extractInstagramHandle(`${title} ${desc}`);
    const tzPhone = extractTzPhone(desc);

    const specs: string[] = [];
    let condition: string | undefined;
    for (const attr of ad.attrs ?? []) {
      if (!attr.name || attr.value === null || attr.value === undefined || attr.value === '') continue;
      const valStr = String(attr.value).trim();
      if (attr.name.toLowerCase() === 'condition') condition = valStr;
      specs.push(`${attr.name}: ${valStr}`);
    }

    const photosCount = Number(ad.images_count ?? (ad.image_obj?.url ? 1 : 0));
    const badgeLabel = ad.badge_info?.label;
    const isVerifiedTier = Boolean(badgeLabel || ad.is_inspected);

    let baseScore = 48;
    const signals: string[] = [];
    if (badgeLabel) {
      baseScore += 18;
      signals.push(`${badgeLabel} shop`);
    }
    if (ad.is_inspected) {
      baseScore += 12;
      signals.push('Inspected listing');
    }
    if (photosCount >= 3) {
      baseScore += 10;
      signals.push(`${photosCount} real photos`);
    } else if (photosCount >= 1) {
      baseScore += 5;
    }
    if (condition) baseScore += 5;
    if (ward) baseScore += 4;

    const fullUrl = ad.url
      ? ad.url.startsWith('http')
        ? ad.url
        : `https://jiji.co.tz${ad.url}`
      : undefined;

    const sellerId = `jiji-sel-${ad.user_id ?? ad.id}`;
    const shopLabel = igHandle
      ? igHandle
      : badgeLabel
        ? `Jiji ${badgeLabel} · ${ward ?? district}`
        : `Jiji · ${ward ?? district}`;

    out.push({
      listing: {
        id: `jiji-${ad.id}`,
        sellerId,
        categoryId: inferCategoryId(ad.category_slug ?? ad.category_name, title),
        vertical: 'product',
        title,
        description: desc,
        basePriceTzs: price,
        status: 'active',
        source: 'ai_assisted',
        colors: [],
        sizes: [],
        stockQty: 1,
        imageUrls: ad.image_obj?.url ? [ad.image_obj.url] : [],
        deliveryFeeTzs: 0,
        sourceUrl: fullUrl,
        sourcePlatform: 'jiji',
        sourceLabel: 'Jiji TZ',
        condition,
        photosCount,
        specsSummary: specs.slice(0, 4),
        authenticityScore: baseScore,
        trustSignals: signals,
        relevanceScore,
        matchTier,
      },
      seller: {
        id: sellerId,
        shopName: shopLabel,
        slug: sellerId,
        district,
        ward,
        instagramHandle: igHandle,
        whatsappNumber: tzPhone,
        verificationStatus: isVerifiedTier ? 'verified' : 'pending',
        ratingAvg: isVerifiedTier ? 4.7 : 4.3,
      },
    });
  }
  return out;
}

interface ShopifyProduct {
  id?: number | string;
  title?: string;
  price?: string | number;
  url?: string;
  image?: string;
  body?: string;
  vendor?: string;
  type?: string;
  available?: boolean;
}

async function searchShopifyStore(config: {
  platform: SourcePlatform;
  storeName: string;
  baseUrl: string;
  district: string;
  ward: string;
  query: string;
  matchAgainst: string;
}): Promise<LiveVendorMatch[]> {
  const url = `${config.baseUrl}/search/suggest.json?q=${encodeURIComponent(config.query)}&resources[type]=product&resources[limit]=10`;
  const data = await fetchJsonWithTimeout<{
    resources?: { results?: { products?: ShopifyProduct[] } };
  }>(url, 6000);
  const products = data?.resources?.results?.products ?? [];
  const out: LiveVendorMatch[] = [];

  for (const p of products) {
    const price = Math.round(Number(p.price ?? 0));
    if (!p.title || price <= 0) continue;
    const title = decodeHtml(p.title);
    const desc = decodeHtml(p.body ?? p.title);
    const { relevanceScore, matchTier } = computeRelevanceAndTier(config.matchAgainst, title, desc);
    if (matchTier === 'drop') continue;

    const fullUrl = p.url
      ? p.url.startsWith('http')
        ? p.url
        : `${config.baseUrl}${p.url.split('?')[0]}`
      : config.baseUrl;

    const specs: string[] = ['Condition: New', `Store: ${config.storeName}`];
    if (p.vendor) specs.push(`Brand: ${p.vendor}`);

    out.push({
      listing: {
        id: `${config.platform}-${p.id ?? title.slice(0, 12)}`,
        sellerId: `store-${config.platform}`,
        categoryId: inferCategoryId(p.type, title),
        vertical: 'product',
        title,
        description: desc,
        brand: p.vendor || undefined,
        basePriceTzs: price,
        status: 'active',
        source: 'ai_assisted',
        colors: [],
        sizes: [],
        stockQty: p.available === false ? 0 : 5,
        imageUrls: p.image ? [p.image] : [],
        deliveryFeeTzs: 0,
        sourceUrl: fullUrl,
        sourcePlatform: config.platform,
        sourceLabel: config.storeName,
        condition: 'New',
        photosCount: p.image ? 1 : 0,
        specsSummary: specs.slice(0, 4),
        authenticityScore: 80,
        trustSignals: [`Official ${config.storeName} store`, 'Brand new retail stock'],
        relevanceScore,
        matchTier,
      },
      seller: {
        id: `store-${config.platform}`,
        shopName: config.storeName,
        slug: config.platform,
        district: config.district,
        ward: config.ward,
        whatsappNumber: '',
        verificationStatus: 'verified',
        ratingAvg: 4.8,
      },
    });
  }
  return out;
}

interface WooProduct {
  id?: number;
  name?: string;
  permalink?: string;
  short_description?: string;
  description?: string;
  is_in_stock?: boolean;
  prices?: {
    price?: string;
    regular_price?: string;
    currency_code?: string;
    currency_minor_unit?: number;
  };
  images?: { src?: string }[];
  categories?: { slug?: string; name?: string }[];
}

async function searchWooStore(config: {
  platform: SourcePlatform;
  storeName: string;
  baseUrl: string;
  district: string;
  ward: string;
  query: string;
  matchAgainst: string;
}): Promise<LiveVendorMatch[]> {
  const url = `${config.baseUrl}/wp-json/wc/store/v1/products?search=${encodeURIComponent(config.query)}&per_page=10`;
  const products = await fetchJsonWithTimeout<WooProduct[]>(url, 6000);
  if (!Array.isArray(products)) return [];
  const out: LiveVendorMatch[] = [];

  for (const p of products) {
    const rawPrice = Number(p.prices?.price ?? 0);
    const minorUnit = Number(p.prices?.currency_minor_unit ?? 0);
    const price = minorUnit > 0 ? Math.round(rawPrice / 10 ** minorUnit) : Math.round(rawPrice);
    if (!p.name || price <= 0) continue;
    if (p.prices?.currency_code && p.prices.currency_code !== 'TZS') continue;

    const title = decodeHtml(p.name);
    const desc = decodeHtml(p.short_description || p.description || title);
    const { relevanceScore, matchTier } = computeRelevanceAndTier(config.matchAgainst, title, desc);
    if (matchTier === 'drop') continue;

    const images = (p.images ?? []).map((i) => i.src).filter((s): s is string => Boolean(s));
    const catSlug = p.categories?.[0]?.slug ?? p.categories?.[0]?.name;

    const specs: string[] = ['Condition: New', `Store: ${config.storeName}`];
    if (p.is_in_stock !== false) specs.push('In stock online');

    out.push({
      listing: {
        id: `${config.platform}-${p.id}`,
        sellerId: `store-${config.platform}`,
        categoryId: inferCategoryId(catSlug, title),
        vertical: 'product',
        title,
        description: desc,
        basePriceTzs: price,
        status: 'active',
        source: 'ai_assisted',
        colors: [],
        sizes: [],
        stockQty: p.is_in_stock === false ? 0 : 5,
        imageUrls: images.slice(0, 3),
        deliveryFeeTzs: 0,
        sourceUrl: p.permalink || config.baseUrl,
        sourcePlatform: config.platform,
        sourceLabel: config.storeName,
        condition: 'New',
        photosCount: images.length,
        specsSummary: specs.slice(0, 4),
        authenticityScore: images.length >= 2 ? 84 : 78,
        trustSignals: [`Official ${config.storeName} store`, 'Brand new retail stock'],
        relevanceScore,
        matchTier,
      },
      seller: {
        id: `store-${config.platform}`,
        shopName: config.storeName,
        slug: config.platform,
        district: config.district,
        ward: config.ward,
        whatsappNumber: '',
        verificationStatus: 'verified',
        ratingAvg: 4.7,
      },
    });
  }
  return out;
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? Math.round((sorted[mid - 1] + sorted[mid]) / 2) : sorted[mid];
}

function enrichAuthenticityAndDeals(items: LiveVendorMatch[]): LiveVendorMatch[] {
  const prices = items.map((i) => i.listing.basePriceTzs).filter((p) => p > 0);
  const median = computeMedian(prices);

  return items.map((entry) => {
    const price = entry.listing.basePriceTzs;
    const signals: string[] = [...(entry.listing.trustSignals ?? [])];
    let score = entry.listing.authenticityScore ?? 58;

    let deltaPct = 0;
    let dealLabel: LiveVendorMatch['listing']['dealLabel'] = 'fair_price';

    if (median > 0 && price > 0) {
      deltaPct = Math.round(((price - median) / median) * 100);
      if (deltaPct <= -45) {
        dealLabel = 'verify_price';
        score -= 14;
        signals.push('Price far below market — verify in person');
      } else if (deltaPct <= -8) {
        dealLabel = 'great_deal';
        score += 12;
        signals.push(`${Math.abs(deltaPct)}% below live average`);
      } else if (deltaPct <= 15) {
        dealLabel = 'fair_price';
        score += 10;
        signals.push('Aligned with Dar es Salaam market');
      } else {
        dealLabel = 'above_market';
        score += 4;
      }
    }

    const clampedScore = Math.max(35, Math.min(98, score));
    return {
      ...entry,
      listing: {
        ...entry.listing,
        authenticityScore: clampedScore,
        trustSignals: signals.slice(0, 3),
        priceDeltaPct: deltaPct,
        dealLabel,
      },
    };
  });
}

/**
 * Parallel multi-source aggregator across 6 live Tanzania marketplaces & online stores:
 * Jiji TZ, MyKariakoo, Empire, Bei Chee, Zudua, and Techsoko.
 */
export async function searchLiveDarVendorsBundle(params: {
  query: string;
  altQuery?: string;
  matchAgainst?: string;
  maxPriceTzs?: number;
  district?: string;
  category?: string;
  limit?: number;
}): Promise<LiveSearchBundle> {
  if (isLiveSearchDisabled()) return { matches: [], discoveredSocialAccounts: [] };

  const q = normalizeProductQuery(params.query);
  if (!q) return { matches: [], discoveredSocialAccounts: [] };
  const alt = params.altQuery ? normalizeProductQuery(params.altQuery) : undefined;
  const rawMatch = params.matchAgainst ? normalizeProductQuery(params.matchAgainst) : q;
  const storeQuery = buildHumanSearchQuery(alt && alt.toLowerCase() !== q.toLowerCase() ? alt : q);
  const humanQ = buildHumanSearchQuery(q);
  const shortModelQ = buildShortModelQuery(humanQ);
  const wooQuery = shortModelQ.split(/\s+/).slice(0, 2).join(' ') || storeQuery;
  const matchAgainst = rawMatch;

  const limit = params.limit ?? 48;

  // For broad single-category queries (e.g. "shoes", "laptop", "bag"), expand into sub-types for rich multi-style recall
  const broadFamily = isBroadCategoryQuery(matchAgainst) ? detectProductFamily(matchAgainst) : null;
  const subTypeExpansions: Record<string, string[]> = {
    shoe: ['sneakers', 'heels', 'sandals'],
    laptop: ['hp elitebook', 'macbook', 'dell latitude'],
    bag: ['handbag', 'tote bag', 'backpack'],
    dress: ['midi dress', 'abaya'],
    beauty: ['skincare serum', 'perfume'],
    home: ['table lamp', 'home decor'],
  };
  const extraJiji = broadFamily ? (subTypeExpansions[broadFamily] ?? []).slice(0, 2) : [];
  const jijiQueries = [...new Set([humanQ, shortModelQ, ...extraJiji, ...(alt ? [buildHumanSearchQuery(alt)] : [])])];

  const [socialSettled, ...storeSettled] = await Promise.allSettled([
    searchSerperSocialVendors(storeQuery, matchAgainst),
    searchSerperShopping(storeQuery, matchAgainst),
    searchSerperTzWeb(storeQuery, matchAgainst),
    ...jijiQueries.map((jq) => searchJijiTz(jq, matchAgainst)),
    searchShopifyStore({
      platform: 'mykariakoo',
      storeName: 'MyKariakoo',
      baseUrl: 'https://mykariakoo.co.tz',
      district: 'Ilala',
      ward: 'Kariakoo',
      query: storeQuery,
      matchAgainst,
    }),
    searchShopifyStore({
      platform: 'empire',
      storeName: 'Empire Online',
      baseUrl: 'https://empire.co.tz',
      district: 'Ilala',
      ward: 'Posta',
      query: storeQuery,
      matchAgainst,
    }),
    searchShopifyStore({
      platform: 'masumin',
      storeName: 'Masumin',
      baseUrl: 'https://masumin.co.tz',
      district: 'Ilala',
      ward: 'Jamhuri St',
      query: wooQuery,
      matchAgainst,
    }),
    searchWooStore({
      platform: 'beichee',
      storeName: 'Bei Chee',
      baseUrl: 'https://beichee.co.tz',
      district: 'Kinondoni',
      ward: 'Dar es Salaam',
      query: wooQuery,
      matchAgainst,
    }),
    searchWooStore({
      platform: 'zudua',
      storeName: 'Zudua',
      baseUrl: 'https://zudua.co.tz',
      district: 'Kinondoni',
      ward: 'Dar es Salaam',
      query: wooQuery,
      matchAgainst,
    }),
    searchWooStore({
      platform: 'techsoko',
      storeName: 'Techsoko',
      baseUrl: 'https://techsoko.co.tz',
      district: 'Ilala',
      ward: 'India St',
      query: wooQuery,
      matchAgainst,
    }),
    searchWooStore({
      platform: 'impala',
      storeName: 'Impala TZ',
      baseUrl: 'https://impala.co.tz',
      district: 'Kinondoni',
      ward: 'Dar es Salaam',
      query: wooQuery,
      matchAgainst,
    }),
    searchWooStore({
      platform: 'kariakoomarket',
      storeName: 'Kariakoo Market',
      baseUrl: 'https://kariakoomarket.co.tz',
      district: 'Ilala',
      ward: 'Kariakoo',
      query: wooQuery,
      matchAgainst,
    }),
    searchWooStore({
      platform: 'phoneplace',
      storeName: 'Phone Place TZ',
      baseUrl: 'https://phoneplace.co.tz',
      district: 'Ilala',
      ward: 'Kariakoo',
      query: wooQuery,
      matchAgainst,
    }),
    searchWooStore({
      platform: 'gadgetronix',
      storeName: 'Gadgetronix TZ',
      baseUrl: 'https://gadgetronix.co.tz',
      district: 'Arusha',
      ward: 'Arusha & Dar',
      query: wooQuery,
      matchAgainst,
    }),
  ]);

  let combined: LiveVendorMatch[] = [];
  let discoveredSocialAccounts: SocialSearchLink[] = [];

  if (socialSettled.status === 'fulfilled') {
    combined.push(...socialSettled.value.matches);
    discoveredSocialAccounts = socialSettled.value.accounts;
  }

  for (const res of storeSettled) {
    if (res.status === 'fulfilled') {
      combined.push(...res.value);
    }
  }

  // Apply user's maxPrice & district filters (city-wide Dar es Salaam and online/global stores always pass district filter)
  combined = combined.filter((entry) => {
    if (params.maxPriceTzs && entry.listing.basePriceTzs > 0 && entry.listing.basePriceTzs > params.maxPriceTzs) {
      return false;
    }
    const distLower = entry.seller.district.toLowerCase();
    if (
      params.district &&
      distLower !== 'dar es salaam' &&
      !distLower.startsWith('online') &&
      distLower !== params.district.toLowerCase() &&
      entry.seller.ward?.toLowerCase() !== params.district.toLowerCase()
    ) {
      return false;
    }
    return true;
  });

  // Deduplicate by title+price+platform AND cap per-source count to 3 so Jiji never crowds out global/TZ websites
  const seen = new Set<string>();
  const perSourceCount = new Map<string, number>();
  const deduped: LiveVendorMatch[] = [];

  // Sort by matchTier (exact first), then relevanceScore desc, then price asc (pushing unpriced 0 TZS after priced items)
  const priceSortVal = (p: number) => (p > 0 ? p : Number.MAX_SAFE_INTEGER);
  const preSorted = [...combined].sort((a, b) => {
    const tierA = a.listing.matchTier === 'exact' ? 0 : 1;
    const tierB = b.listing.matchTier === 'exact' ? 0 : 1;
    if (tierA !== tierB) return tierA - tierB;
    const relDiff = (b.listing.relevanceScore ?? 0) - (a.listing.relevanceScore ?? 0);
    if (Math.abs(relDiff) >= 0.1) return relDiff;
    return priceSortVal(a.listing.basePriceTzs) - priceSortVal(b.listing.basePriceTzs);
  });

  for (const item of preSorted) {
    const key = `${item.listing.sourcePlatform}|${item.listing.title.toLowerCase()}|${item.listing.basePriceTzs}`;
    if (seen.has(key)) continue;
    const srcKey = (item.listing.sourceLabel ?? item.listing.sourcePlatform ?? 'other').toLowerCase();
    const count = perSourceCount.get(srcKey) ?? 0;
    if (count >= 3) continue;
    seen.add(key);
    perSourceCount.set(srcKey, count + 1);
    deduped.push(item);
  }

  const enriched = enrichAuthenticityAndDeals(deduped);

  // Round-robin interleave distinct sources within each tier so local TZ stores, .co.tz websites, and global websites all surface
  const interleaveBySource = (items: LiveVendorMatch[]): LiveVendorMatch[] => {
    const buckets = new Map<string, LiveVendorMatch[]>();
    for (const item of items) {
      const k = (item.listing.sourceLabel ?? item.listing.sourcePlatform ?? 'other').toLowerCase();
      const arr = buckets.get(k) ?? [];
      arr.push(item);
      buckets.set(k, arr);
    }
    const out: LiveVendorMatch[] = [];
    let added = true;
    while (added) {
      added = false;
      for (const arr of buckets.values()) {
        const next = arr.shift();
        if (next) {
          out.push(next);
          added = true;
        }
      }
    }
    return out;
  };

  const exactItems = interleaveBySource(enriched.filter((i) => i.listing.matchTier === 'exact'));
  const closeItems = interleaveBySource(enriched.filter((i) => i.listing.matchTier !== 'exact'));
  const sorted = [...exactItems, ...closeItems].slice(0, limit);

  return { matches: sorted, discoveredSocialAccounts };
}

export async function searchLiveDarVendors(params: {
  query: string;
  altQuery?: string;
  maxPriceTzs?: number;
  district?: string;
  category?: string;
  limit?: number;
}): Promise<LiveVendorMatch[]> {
  const { matches } = await searchLiveDarVendorsBundle(params);
  return matches;
}

interface SerperPlaceItem {
  title?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  rating?: number;
  ratingCount?: number;
  category?: string;
  phoneNumber?: string;
  website?: string;
  cid?: string;
}

/**
 * Real-time Tanzania Service Provider discovery across 4 live channels:
 * 1. Google Places / Maps (real physical studios, salons, clinics, repair shops, agencies with phone, address & rating)
 * 2. Instagram Tanzania service accounts (salons, makeup artists, photographers, decorators, caterers, tailors)
 * 3. Tanzania service websites & directories (.co.tz / .tz / local booking pages)
 * 4. Jiji TZ service listings (including "Contact for price" listings)
 */
const SERVICE_CATEGORY_FALLBACK_IMAGES: Record<string, string> = {
  beauty_salon: 'https://images.unsplash.com/photo-1560066984-138dadb4c035?w=600&q=80',
  tailoring: 'https://images.unsplash.com/photo-1558769132-cb1aea458c5e?w=600&q=80',
  events: 'https://images.unsplash.com/photo-1519167758481-83f550bb49b3?w=600&q=80',
  photography: 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?w=600&q=80',
  repairs: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?w=600&q=80',
  cleaning: 'https://images.unsplash.com/photo-1581578731548-c64695cc6952?w=600&q=80',
  catering: 'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=600&q=80',
  logistics: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=600&q=80',
  tutoring: 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?w=600&q=80',
  design_tech: 'https://images.unsplash.com/photo-1561070791-2526d30994b5?w=600&q=80',
};

const SERVICE_TOPIC_RULES: Record<string, { allow: RegExp; block?: RegExp; searchTerms: string[] }> = {
  catering: {
    allow: /\b(cater\w*|food\w*|pilau|biryani|buffet|chakula|mapishi|mpishi|chef\w*|kitchen|menu|cake\w*|keki|bake\w*|restaurant\w*|meal\w*|snack\w*|bites|lunch|dinner|bbq|nyama)\b/i,
    block: /\b(flower\s*boutique|maua\s*pekee|car\s*wash|phone\s*repair|laptop|vacancy|jobs?\s+in|ajira)\b/i,
    searchTerms: ['catering', 'caterers', 'mapishi catering'],
  },
  beauty_salon: {
    allow: /\b(makeup|make-up|bridal|salon|saloon|saluni|hair\w*|braid\w*|kusuka|ususi|nail\w*|kucha|manicure|pedicure|barber\w*|kinyozi|spa|massage|beauty|urembo|lash\w*|wig\w*|stylist)\b/i,
    block: /\b(flower\s*boutique|catering|car\s*wash|vacancy|jobs?\s+in|ajira)\b/i,
    searchTerms: ['beauty salon', 'makeup studio', 'hair salon'],
  },
  tailoring: {
    allow: /\b(tailor\w*|cherehani|kushona|ushonaji|fundi\s*nguo|seamstress|dressmak\w*|bespoke|suit\w*|vitenge|kitenge|fashion\s*house|atelier|embroidery)\b/i,
    block: /\b(vacancy|jobs?\s+in|ajira|car\s*wash)\b/i,
    searchTerms: ['tailoring', 'fundi cherehani', 'bespoke tailor'],
  },
  events: {
    allow: /\b(event\w*|decor\w*|mapambo|mpambaji|wedding\w*|harusi|sherehe|send-?off|mc\b|dj\b|tent\w*|mahema|hall|ukumbi|planner|party|sound\s*system)\b/i,
    block: /\b(vacancy|jobs?\s+in|ajira|phone\s*repair)\b/i,
    searchTerms: ['event planner', 'wedding decor', 'mapambo sherehe'],
  },
  photography: {
    allow: /\b(photo\w*|video\w*|studio|picha|camera\w*|drone|cinematograph\w*|portrait|film\w*|shoot)\b/i,
    block: /\b(for\s*sale\s*only|used\s*camera\s*body|vacancy|jobs?\s+in|ajira)\b/i,
    searchTerms: ['photography studio', 'photographer', 'videographer'],
  },
  repairs: {
    allow: /\b(repair\w*|fix\w*|fundi|matengenezo|mechanic\w*|garage|gereji|plumb\w*|bomba|electric\w*|umeme|ac\b|air\s*condition\w*|fridge|carpenter|seremala|weld\w*|paint\w*|install\w*|technician|service|car\s*wash|cctv|solar)\b/i,
    block: /\b(vacancy|jobs?\s+in|ajira|catering|makeup)\b/i,
    searchTerms: ['repair service', 'technician fundi', 'maintenance'],
  },
  cleaning: {
    allow: /\b(clean\w*|usafi|laundry|dobi|dry\s*clean\w*|kufua|fumigat\w*|pest\s*control|hygiene|janitor\w*|carpet\s*wash|sofa\s*wash|car\s*wash)\b/i,
    block: /\b(vacancy|jobs?\s+in|ajira|catering)\b/i,
    searchTerms: ['cleaning services', 'laundry dobi', 'fumigation'],
  },
  logistics: {
    allow: /\b(movers?|moving|relocat\w*|kuhama|usafirishaji|logistic\w*|cargo|courier|freight|clearing|forwarding|transport\w*|delivery|truck|car\s*hire|car\s*rental|shuttle)\b/i,
    block: /\b(vacancy|jobs?\s+in|ajira)\b/i,
    searchTerms: ['logistics movers', 'transport courier', 'moving company'],
  },
  tutoring: {
    allow: /\b(tutor\w*|tuition|school|academy|college|training|course\w*|class\w*|lesson\w*|mwalimu|masomo|mafunzo|driving|coaching|institute)\b/i,
    block: /\b(vacancy|jobs?\s+in|ajira)\b/i,
    searchTerms: ['training center', 'tuition academy', 'courses'],
  },
  design_tech: {
    allow: /\b(design\w*|print\w*|brand\w*|graphic\w*|web\w*|software|tech\w*|digital|marketing|agency|signage|mabango|it\s*support|developer|creative|ubunifu)\b/i,
    block: /\b(vacancy|jobs?\s+in|ajira)\b/i,
    searchTerms: ['printing branding', 'web design agency', 'graphic design'],
  },
};

const LISTICLE_OR_JUNK_TITLE = /\b(top\s+\d+\s+best|\d+\s+best\s+|best\s+\d+\s+|jobs?\s+in\s+tanzania|vacanc(?:y|ies)|hiring\s+now|salary|wikipedia|dictionary|meaning\s+of|how\s+to\s+start\s+a)\b/i;
const UPCOUNTRY_CITIES = /\b(mwanza|arusha|dodoma|mbeya|tanga|moshi|kilimanjaro|iringa|morogoro|tabora|kigoma|shinyanga|bukoba|mtwara|songea|nairobi|kenya|kampala|uganda)\b/i;
const DAR_DISTRICTS = new Set(['dar es salaam', 'kinondoni', 'ilala', 'temeke', 'ubungo', 'kigamboni', 'sinza', 'mikocheni', 'masaki', 'kariakoo', 'mwenge', 'posta', 'msasani', 'mbezi']);

const GENERIC_SERVICE_WORDS = new Set([
  'service', 'services', 'huduma', 'repair', 'repairs', 'repaired', 'repairing', 'fix', 'fixed', 'fixing',
  'maintenance', 'matengenezo', 'kutengeneza', 'fundi', 'mafundi', 'technician', 'specialist', 'expert',
  'shop', 'store', 'studio', 'salon', 'saloon', 'saluni', 'company', 'companies', 'ltd', 'limited',
  'agency', 'center', 'centre', 'group', 'enterprise', 'hire', 'booking', 'book', 'provider', 'providers',
  'professional', 'mobile', 'home', 'house', 'office', 'best', 'top', 'good', 'cheap', 'affordable',
  'near', 'around', 'local', 'artist', 'maker', 'baker', 'planner', 'cleaner', 'cleaners', 'mover', 'movers',
]);

const SERVICE_SUBJECT_SYNONYMS: Record<string, RegExp> = {
  ac: /\b(ac|a\/c|air\s*condition\w*|aircon\w*|hvac|kiyoyozi|cooling|split\s*unit|refrigeration)\b/i,
  aircon: /\b(ac|a\/c|air\s*condition\w*|aircon\w*|hvac|kiyoyozi)\b/i,
  fridge: /\b(fridge\w*|refrigerat\w*|freezer\w*|friji|jokofu)\b/i,
  cake: /\b(cake\w*|keki|bake\w*|pastry|pastries|cupcake\w*|dessert\w*)\b/i,
  keki: /\b(cake\w*|keki|bake\w*|pastry)\b/i,
  wedding: /\b(wedding\w*|harusi|bridal|bride|send-?off|engagement|event\w*|sherehe)\b/i,
  bridal: /\b(bridal|bride\w*|wedding\w*|harusi|send-?off|glam)\b/i,
  makeup: /\b(makeup|make-up|mua\b|glam|cosmetic\w*|bridal\s*beauty)\b/i,
  braid: /\b(braid\w*|kusuka|msusi|ususi|knotless|cornrow\w*|dread\w*|locks|locs|twist\w*|hair\s*styl\w*)\b/i,
  braids: /\b(braid\w*|kusuka|msusi|ususi|knotless|cornrow\w*|hair\s*styl\w*)\b/i,
  braiding: /\b(braid\w*|kusuka|msusi|ususi|knotless|cornrow\w*|hair\s*styl\w*)\b/i,
  kusuka: /\b(braid\w*|kusuka|msusi|ususi|nywele|hair)\b/i,
  nail: /\b(nail\w*|kucha|manicure|pedicure|acrylic|gel\s*polish)\b/i,
  nails: /\b(nail\w*|kucha|manicure|pedicure|acrylic|gel\s*polish)\b/i,
  barber: /\b(barber\w*|kinyozi|haircut|fade|shave)\b/i,
  kinyozi: /\b(barber\w*|kinyozi|haircut)\b/i,
  massage: /\b(massage|spa|therapy|reflexology|wellness)\b/i,
  car: /\b(car\w*|auto\w*|vehicle\w*|gari|magari|motor)\b/i,
  wash: /\b(wash\w*|carwash|kuosha|detailing|valet|cleaning)\b/i,
  plumber: /\b(plumb\w*|bomba|mabomba|pipe\w*|water\s*leak|drain\w*|toilet)\b/i,
  plumbing: /\b(plumb\w*|bomba|mabomba|pipe\w*|water\s*leak|drain\w*)\b/i,
  electrician: /\b(electric\w*|umeme|wiring|power|inverter|generator)\b/i,
  umeme: /\b(electric\w*|umeme|wiring|solar)\b/i,
  solar: /\b(solar|inverter|panel\w*|backup\s*power)\b/i,
  cctv: /\b(cctv|security\s*camera\w*|surveillance|alarm)\b/i,
  phone: /\b(phone\w*|iphone|samsung|simu|screen\s*replace\w*|mobile\s*repair)\b/i,
  laptop: /\b(laptop\w*|computer\w*|macbook|pc\s*repair)\b/i,
  catering: /\b(cater\w*|mapishi|mpishi|buffet|pilau|biryani|chakula|food\s*service|event\s*food)\b/i,
  pilau: /\b(pilau|biryani|cater\w*|mapishi|mpishi|chakula|swahili\s*food)\b/i,
  tailor: /\b(tailor\w*|cherehani|kushona|ushonaji|seamstress|bespoke|suit\w*|dressmak\w*)\b/i,
  tailoring: /\b(tailor\w*|cherehani|kushona|ushonaji|seamstress|bespoke|suit\w*|dressmak\w*)\b/i,
  kushona: /\b(tailor\w*|cherehani|kushona|ushonaji|nguo)\b/i,
  cleaning: /\b(clean\w*|usafi|janitor\w*|maid|housekeep\w*|carpet|sofa|hygiene)\b/i,
  usafi: /\b(clean\w*|usafi|fumigat\w*|dobi|laundry)\b/i,
  laundry: /\b(laundry|dobi|dry\s*clean\w*|kufua|ironing)\b/i,
  dobi: /\b(laundry|dobi|dry\s*clean\w*|kufua)\b/i,
  fumigation: /\b(fumigat\w*|pest\s*control|wadudu)\b/i,
  photography: /\b(photo\w*|picha|videograph\w*|camera\w*|portrait|shoot|studio)\b/i,
  photographer: /\b(photo\w*|picha|videograph\w*|portrait|shoot|studio)\b/i,
  printing: /\b(print\w*|branding|signage|bango|mabango|banner\w*|t-?shirt|embroidery|stationery)\b/i,
  logo: /\b(logo\w*|graphic\w*|brand\w*|design\w*|creative)\b/i,
  website: /\b(website\w*|web\s*design\w*|web\s*develop\w*|software|digital\s*agency)\b/i,
  moving: /\b(movers?|moving|relocat\w*|kuhama|usafirishaji|cargo|truck|lorry|logistics)\b/i,
};

function matchesServiceTopic(
  rawQuery: string,
  coreKw: string,
  serviceCat: string,
  title: string,
  desc: string,
  locationHint: string,
): boolean {
  const hay = `${title} ${desc}`.toLowerCase();
  const titleLower = title.toLowerCase();
  if (LISTICLE_OR_JUNK_TITLE.test(title)) return false;
  if (FOREIGN_OR_JUNK_CONTENT_REGEX.test(hay)) return false;

  // Enforce city match: if user is searching in Dar es Salaam, exclude providers explicitly in Mwanza/Arusha/Dodoma/Kenya
  if (DAR_DISTRICTS.has(locationHint.toLowerCase())) {
    const titleHasOtherCity =
      UPCOUNTRY_CITIES.test(title) &&
      !/\bdar\b|\bdsm\b|\bkinondoni\b|\bilala\b|\bsinza\b|\bmikocheni\b|\bmasaki\b|\bkariakoo\b/i.test(hay);
    if (titleHasOtherCity) return false;
  }

  const rule = SERVICE_TOPIC_RULES[serviceCat];
  if (rule?.block && rule.block.test(hay) && !(rule.allow && rule.allow.test(title))) {
    return false;
  }

  // Extract SPECIFIC subject words from the user's query (excluding generic words like "repair", "service", "salon", "baker")
  const allQueryTokens = extractCoreServiceKeyword(rawQuery, serviceCat)
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  const specificSubjects = allQueryTokens.filter((w) => !GENERIC_SERVICE_WORDS.has(w));

  if (specificSubjects.length > 0) {
    // EVERY specific subject concept must match (or if 2+ subjects like "wedding cake" / "bridal makeup",
    // the primary head noun AND/OR all subjects must match; e.g. "AC" in "AC repair", "cake" in "wedding cake", "car"+"wash" in "car wash")
    const matchesSubject = (subj: string, targetText: string): boolean => {
      const syn = SERVICE_SUBJECT_SYNONYMS[subj];
      if (syn) return syn.test(targetText);
      const stem = subj.length >= 5 ? subj.slice(0, 4) : subj;
      return hasTokenMatch(targetText, subj) || (stem.length >= 4 && targetText.includes(stem));
    };

    // Primary head subject (usually last specific noun, e.g. "cake" in "wedding cake", "makeup" in "bridal makeup", "ac" in "ac")
    const headSubject = specificSubjects[specificSubjects.length - 1]!;
    if (!matchesSubject(headSubject, hay)) {
      return false;
    }

    // For 2-word compound subjects like "car wash" or "phone screen", also require the first subject ("car" / "phone")!
    if (specificSubjects.length >= 2) {
      const firstSubj = specificSubjects[0]!;
      const isOptionalOccasionModifier = /^(?:wedding|bridal|event|party|corporate|office|mobile|emergency)$/.test(firstSubj);
      if (!isOptionalOccasionModifier && !matchesSubject(firstSubj, hay)) {
        return false;
      }
    }

    // Also require at least one specific subject to appear prominently in the TITLE (not buried in an unrelated snippet)
    const anySubjectInTitle = specificSubjects.some((s) => matchesSubject(s, titleLower));
    if (!anySubjectInTitle && rule && !rule.allow.test(titleLower)) {
      return false;
    }
    return true;
  }

  // Only when the user typed a broad category with zero specific subject (e.g. tapped a category pill) use category vocabulary
  return rule ? rule.allow.test(hay) : true;
}

function cleanMojibake(input: string): string {
  return input
    .replace(/Â·/g, '·')
    .replace(/â€¢/g, '·')
    .replace(/â€“|â€”/g, '–')
    .replace(/â€™/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanServiceProviderText(rawTitle: string, rawDesc: string, handle?: string, domain?: string): {
  providerName: string;
  headline: string;
  summary: string;
} {
  const t = cleanMojibake(decodeHtml(rawTitle))
    .replace(/\s*\(@[^)]+\)\s*[•·|-]?\s*Instagram.*$/i, '')
    .replace(/\s*[•·|-]\s*Instagram\s*(photos and videos)?$/i, '')
    .replace(/\s*[|–-]\s*(Home|Official Website|WordPress|Tanzania|Dar es Salaam)\s*$/i, '')
    .trim();

  const parts = t.split(/\s*[|•·—–-]\s*/).map((p) => p.trim()).filter(Boolean);
  let providerName = parts[0] || handle || domain || 'Service Provider TZ';
  if (providerName.length > 42) {
    providerName = providerName.slice(0, 40).trim();
  }
  const headline = parts.length > 1 ? `${providerName} — ${parts.slice(1).join(' · ')}`.slice(0, 92) : t.slice(0, 92) || providerName;

  let summary = cleanMojibake(decodeHtml(rawDesc))
    .replace(/^\d[\d,.KkMm]*\s*Followers?,?\s*\d[\d,.KkMm]*\s*Following,?\s*\d[\d,.KkMm]*\s*Posts?\s*[-–·•]?\s*/i, '')
    .replace(/See Instagram photos and videos from [^:]+:\s*/i, '')
    .replace(/See Instagram photos and videos from [^.]+(\.|$)/i, '')
    .trim();
  if (!summary || summary.length < 12) {
    summary = headline;
  }
  return { providerName, headline, summary: summary.slice(0, 180) };
}

async function enrichServiceWebPages(items: LiveVendorMatch[]): Promise<void> {
  const targets = items
    .filter((m) => m.listing.sourcePlatform === 'web' && m.listing.sourceUrl && !m.listing.sourceUrl.includes('google.com/maps'))
    .slice(0, 6);
  if (targets.length === 0) return;

  await Promise.allSettled(
    targets.map(async (entry) => {
      try {
        const res = await fetch(entry.listing.sourceUrl!, {
          headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
          signal: AbortSignal.timeout(2400),
        });
        if (!res.ok) return;
        const html = (await res.text()).slice(0, 90_000);
        const meta = extractProductMetaFromHtml(html);
        if (meta.imageUrl && entry.listing.imageUrls.length === 0) {
          entry.listing.imageUrls = [meta.imageUrl];
          entry.listing.photosCount = 1;
        }
        if (!entry.seller.whatsappNumber) {
          const phone = extractTzPhone(html.replace(/<[^>]+>/g, ' '));
          if (phone) {
            entry.seller.whatsappNumber = phone;
          }
        }
      } catch {
        // Ignore slow or unreachable pages
      }
    }),
  );
}

function extractCoreServiceKeyword(raw: string, category?: string): string {
  const stop = new Set([
    'a', 'an', 'the', 'in', 'at', 'on', 'for', 'to', 'of', 'my', 'me', 'i', 'need', 'want',
    'looking', 'find', 'where', 'can', 'get', 'how', 'who', 'near', 'around', 'best', 'good',
    'cheap', 'dar', 'es', 'salaam', 'tanzania', 'kinondoni', 'ilala', 'temeke', 'ubungo',
    'kigamboni', 'sinza', 'mikocheni', 'masaki', 'kariakoo', 'mwenge', 'arusha', 'mwanza',
    'dodoma', 'zanzibar', 'nahitaji', 'natafuta', 'nataka', 'huduma', 'ya', 'wa', 'za', 'na',
    'chini', 'laki', 'elfu', 'service', 'services', 'provider', 'providers', 'company', 'companies', 'nyumbani',
  ]);
  const tokens = raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !stop.has(t));
  if (tokens.length > 0) return tokens.slice(0, 2).join(' ');
  const fallbackByCat: Record<string, string> = {
    beauty_salon: 'beauty salon',
    tailoring: 'tailoring',
    events: 'event decor',
    photography: 'photography',
    repairs: 'repair technician',
    cleaning: 'cleaning laundry',
    catering: 'catering',
    logistics: 'logistics movers',
    tutoring: 'tuition training',
    design_tech: 'printing design',
  };
  return (category && fallbackByCat[category]) || 'service';
}

export async function searchLiveTanzaniaServices(params: {
  query: string;
  altQuery?: string;
  category?: string;
  district?: string;
  limit?: number;
}): Promise<LiveSearchBundle> {
  if (isLiveSearchDisabled()) return { matches: [], discoveredSocialAccounts: [] };

  const serviceCat = params.category || 'repairs';
  const cleanQ = params.query.trim() || SERVICE_TOPIC_RULES[serviceCat]?.searchTerms[0] || serviceCat;
  const locationHint = params.district?.trim() || 'Dar es Salaam';
  const coreKw = extractCoreServiceKeyword(cleanQ, serviceCat);
  const kwParts = coreKw.split(/\s+/).filter(Boolean);
  const primaryKw = kwParts[kwParts.length - 1] || coreKw;
  const limit = params.limit ?? 20;
  const fallbackImg = SERVICE_CATEGORY_FALLBACK_IMAGES[serviceCat] ?? SERVICE_CATEGORY_FALLBACK_IMAGES.repairs;

  const [
    placesData,
    igOrgData,
    igImgData,
    webData,
    jijiKwData,
    jijiPrimaryKwData,
    osmPlaces,
    searxCoTz,
    searxTzWeb,
    searxIg,
    searxImages,
  ] = await Promise.all([
    callSerper<{ places?: SerperPlaceItem[] }>('places', {
      q: `${coreKw} ${locationHint} Tanzania`,
      gl: 'tz',
      hl: 'en',
      num: 10,
    }),
    callSerper<{ organic?: SerperOrganicItem[] }>('search', {
      q: `${coreKw} "${locationHint}" site:instagram.com`,
      gl: 'tz',
      hl: 'en',
      num: 10,
    }),
    callSerper<{ images?: SerperImageItem[] }>('images', {
      q: `${coreKw} Tanzania site:instagram.com`,
      gl: 'tz',
      hl: 'en',
      num: 8,
    }),
    callSerper<{ organic?: SerperOrganicItem[] }>('search', {
      q: `${coreKw} "${locationHint}" Tanzania -site:instagram.com -site:facebook.com -site:tiktok.com -site:youtube.com -site:jiji.co.tz -site:wikipedia.org`,
      gl: 'tz',
      hl: 'en',
      num: 10,
    }),
    // Jiji TZ Services — ONLY strict keyword search inside slug=services (NO unfiltered category dump!)
    fetchJsonWithTimeout<JijiApiResponse>(
      `https://jiji.co.tz/api_web/v1/listing?slug=services&query=${encodeURIComponent(coreKw)}&page=1`,
      5000,
    ),
    primaryKw !== coreKw
      ? fetchJsonWithTimeout<JijiApiResponse>(
          `https://jiji.co.tz/api_web/v1/listing?slug=services&query=${encodeURIComponent(primaryKw)}&page=1`,
          5000,
        )
      : Promise.resolve(null),
    // Free OpenStreetMap Tanzania physical business locations — pass FULL coreKw (never truncate "ac repair" to "repair"!)
    searchOsmTanzaniaPlaces(coreKw, locationHint, serviceCat),
    // Free self-hosted SearXNG: 1) Official .co.tz websites, 2) Google local TZ business sites, 3) Instagram TZ accounts, 4) Real Images
    callSearxng(`${coreKw} site:.co.tz -site:jiji.co.tz`, 'general'),
    callSearxng(`${coreKw} "${locationHint}" "Tanzania" -site:instagram.com -site:facebook.com -site:jiji.co.tz -site:tiktok.com -site:youtube.com -site:wikipedia.org`, 'general'),
    callSearxng(`${coreKw} "${locationHint}" site:instagram.com`, 'general'),
    callSearxng(`${coreKw} "${locationHint}" Tanzania`, 'images'),
  ]);

  const webBucket: LiveVendorMatch[] = [];
  const igBucket: LiveVendorMatch[] = [];
  const placeBucket: LiveVendorMatch[] = [];
  const jijiBucket: LiveVendorMatch[] = [];
  const discoveredSocialAccounts: SocialSearchLink[] = [];
  const seenKeys = new Set<string>();

  // Map SearXNG & Serper image thumbnails by domain / Instagram handle for rich visual cards
  const imageByDomainOrHandle = new Map<string, string>();
  const topicImagePool: string[] = [];
  for (const img of searxImages) {
    const src = img.img_src || img.thumbnail_src;
    if (!src || !/^https?:\/\//i.test(src)) continue;
    if (img.url) {
      const h = extractInstagramAccountFromUrl(img.url);
      if (h) imageByDomainOrHandle.set(h.toLowerCase(), src);
      const d = getDomainLabel(img.url).toLowerCase();
      if (d) imageByDomainOrHandle.set(d, src);
    }
    if (matchesServiceTopic(cleanQ, coreKw, serviceCat, img.title ?? '', img.content ?? '', locationHint)) {
      topicImagePool.push(src);
    }
  }
  for (const img of igImgData?.images ?? []) {
    const src = img.imageUrl || img.thumbnailUrl;
    if (!src || !img.link) continue;
    const h = extractInstagramAccountFromUrl(img.link);
    if (h) imageByDomainOrHandle.set(h.toLowerCase(), src);
    imageByDomainOrHandle.set(img.link.split('?')[0].toLowerCase(), src);
  }

  // 1. Google Websites (.co.tz & Tanzania business sites from SearXNG + Serper)
  const combinedWebOrganic: SerperOrganicItem[] = [
    ...searxCoTz.map((r) => ({ title: r.title, link: r.url, snippet: r.content, imageUrl: r.img_src || r.thumbnail_src })),
    ...(webData?.organic ?? []),
    ...searxTzWeb.map((r) => ({ title: r.title, link: r.url, snippet: r.content, imageUrl: r.img_src || r.thumbnail_src })),
  ];

  for (let i = 0; i < combinedWebOrganic.length; i++) {
    const item = combinedWebOrganic[i];
    if (!item.title || !item.link) continue;
    item.link = unwrapSearchRedirectUrl(item.link);
    if (/instagram\.com|facebook\.com|tiktok\.com|jiji\.co\.tz|youtube\.com|linkedin\.com|twitter\.com|x\.com|reddit\.com|tripadvisor\.|yelp\./i.test(item.link)) {
      continue;
    }
    const domain = resolveSerperDomain(item.link, item.displayedLink);
    if (!domain || NON_COMMERCE_DOMAINS.some((b) => domain === b || domain.endsWith(`.${b}`))) continue;

    const rawTitle = decodeHtml(item.title);
    const rawDesc = decodeHtml(item.snippet ?? rawTitle);
    // STRICT TANZANIA GROUNDING: Reject German .de, US, UK, cannabis, and non-Tanzanian websites!
    if (!isValidTanzaniaCandidate(domain, rawTitle, rawDesc, item.link)) continue;
    if (!matchesServiceTopic(cleanQ, coreKw, serviceCat, rawTitle, rawDesc, locationHint)) continue;

    const dedup = `web|${domain}`;
    if (seenKeys.has(dedup)) continue;
    seenKeys.add(dedup);

    const { providerName, headline, summary } = cleanServiceProviderText(rawTitle, rawDesc, undefined, domain);
    const { district, ward } = normalizeDistrict(`${rawTitle} ${rawDesc}`);
    const phone = extractTzPhone(`${rawTitle} ${rawDesc}`);
    const { priceTzs } = parsePriceToTzs(`${rawTitle} ${rawDesc}`);
    const isTzDomain = domain.endsWith('.co.tz') || domain.endsWith('.tz');
    const matchedImg = item.imageUrl || imageByDomainOrHandle.get(domain.toLowerCase());
    const sellerId = `web-svc-${i}-${domain.replace(/[^a-z0-9]+/g, '-').slice(0, 18)}`;

    webBucket.push({
      listing: {
        id: `svc-web-${i}-${domain.replace(/[^a-z0-9]+/g, '').slice(0, 10)}`,
        sellerId,
        categoryId: serviceCat,
        vertical: 'service',
        title: headline,
        description: summary,
        basePriceTzs: priceTzs,
        status: 'active',
        source: 'ai_assisted',
        colors: [],
        sizes: [],
        stockQty: 1,
        imageUrls: matchedImg ? [matchedImg] : [],
        deliveryFeeTzs: 0,
        serviceLocationMode: 'in_studio',
        sourceUrl: item.link,
        sourcePlatform: 'web',
        sourceLabel: isTzDomain ? `${domain} (TZ Web)` : domain,
        specsSummary: [`Website · ${domain}`, ...(phone ? [`Tel: ${phone}`] : [])],
        authenticityScore: isTzDomain ? 90 : 84,
        trustSignals: [isTzDomain ? `Official Tanzania website (${domain})` : `Business website (${domain})`],
        relevanceScore: isTzDomain ? 0.95 : 0.9,
        matchTier: 'exact',
      },
      seller: {
        id: sellerId,
        shopName: providerName,
        slug: sellerId,
        businessType: 'service',
        district,
        ward,
        whatsappNumber: phone,
        verificationStatus: isTzDomain ? 'verified' : 'pending',
        ratingAvg: isTzDomain ? 4.8 : 4.6,
      },
    });
  }

  // Enrich top Google Website service providers with live og:image & phone numbers from their site HTML
  await enrichServiceWebPages(webBucket);
  for (const w of webBucket) {
    if (w.listing.imageUrls.length === 0) {
      w.listing.imageUrls = [fallbackImg];
    }
  }

  // 2. Instagram Tanzania Service Providers (SearXNG + Serper — strictly real handles, zero /popular/ junk!)
  const combinedIgOrganic: SerperOrganicItem[] = [
    ...(igOrgData?.organic ?? []),
    ...searxIg.map((r) => ({ title: r.title, link: r.url, snippet: r.content, imageUrl: r.img_src || r.thumbnail_src })),
  ];

  for (let i = 0; i < combinedIgOrganic.length; i++) {
    const item = combinedIgOrganic[i];
    if (!item.link) continue;
    item.link = unwrapSearchRedirectUrl(item.link);
    if (!item.link.includes('instagram.com')) continue;
    // Reject junk non-account Instagram pages (/popular/, /explore/, /tags/, /directory/, /accounts/)
    if (/instagram\.com\/(?:popular|explore|tags|directory|accounts|about|legal|developer)\b/i.test(item.link)) {
      continue;
    }
    const handle =
      extractInstagramAccountFromUrl(item.link) ??
      extractInstagramHandle(`${item.title ?? ''} ${item.snippet ?? ''}`);
    if (!handle || /^@(?:popular|explore|instagram|reels?|p)$/i.test(handle)) continue;

    const rawTitle = decodeHtml(item.title ?? handle);
    const rawDesc = decodeHtml(item.snippet ?? rawTitle);
    if (FOREIGN_OR_JUNK_CONTENT_REGEX.test(`${rawTitle} ${rawDesc}`)) continue;
    if (!TANZANIA_PROOF_REGEX.test(`${rawTitle} ${rawDesc} ${handle} ${item.link}`)) continue;
    if (!matchesServiceTopic(cleanQ, coreKw, serviceCat, rawTitle, rawDesc, locationHint)) continue;

    const dedup = `ig|${handle.toLowerCase()}`;
    if (seenKeys.has(dedup)) continue;
    seenKeys.add(dedup);

    const { providerName, headline, summary } = cleanServiceProviderText(rawTitle, rawDesc, handle);
    const { district, ward } = normalizeDistrict(`${rawTitle} ${rawDesc}`);
    const phone = extractTzPhone(`${rawTitle} ${rawDesc}`);
    const { priceTzs } = parsePriceToTzs(`${rawTitle} ${rawDesc}`);
    const photo =
      item.imageUrl ||
      imageByDomainOrHandle.get(handle.toLowerCase()) ||
      imageByDomainOrHandle.get(item.link.split('?')[0].toLowerCase()) ||
      topicImagePool[igBucket.length % Math.max(1, topicImagePool.length)] ||
      fallbackImg;
    const cleanProfileUrl = `https://www.instagram.com/${handle.replace(/^@/, '')}/`;
    const sellerId = `ig-svc-${i}-${handle.replace(/[^a-z0-9]+/gi, '').toLowerCase().slice(0, 18)}`;

    discoveredSocialAccounts.push({
      platform: 'instagram',
      label: `${providerName} (${handle})`,
      subtitle: summary.slice(0, 75),
      url: cleanProfileUrl,
      handle,
    });

    igBucket.push({
      listing: {
        id: `svc-ig-${i}-${handle.replace(/[^a-z0-9]+/gi, '').slice(0, 12)}`,
        sellerId,
        categoryId: serviceCat,
        vertical: 'service',
        title: headline,
        description: summary,
        basePriceTzs: priceTzs,
        status: 'active',
        source: 'instagram',
        colors: [],
        sizes: [],
        stockQty: 1,
        imageUrls: [photo],
        deliveryFeeTzs: 0,
        sourceUrl: item.link,
        sourcePlatform: 'instagram',
        sourceLabel: 'Instagram TZ',
        specsSummary: [`Instagram ${handle}`, `${ward ? `${ward}, ` : ''}${district}`],
        authenticityScore: 85,
        trustSignals: [`Active Instagram Business · ${handle}`],
        relevanceScore: 0.92,
        matchTier: 'exact',
      },
      seller: {
        id: sellerId,
        shopName: providerName,
        slug: sellerId,
        businessType: 'service',
        district,
        ward,
        instagramHandle: handle,
        whatsappNumber: phone,
        verificationStatus: 'verified',
        ratingAvg: 4.7,
      },
    });
  }

  // 3. Google Places & OpenStreetMap Physical Locations (strictly topic-filtered)
  for (let i = 0; i < (placesData?.places ?? []).length; i++) {
    const place = placesData!.places![i];
    if (!place.title) continue;
    const name = decodeHtml(place.title);
    const address = place.address?.trim() || `${locationHint}, Tanzania`;
    if (!matchesServiceTopic(cleanQ, coreKw, serviceCat, name, `${place.category ?? ''} ${address}`, locationHint)) {
      continue;
    }
    const dedup = `place|${name.toLowerCase()}`;
    if (seenKeys.has(dedup)) continue;
    seenKeys.add(dedup);

    const { district, ward } = normalizeDistrict(address);
    const phone = place.phoneNumber?.trim() || '';
    const mapsUrl =
      place.website ||
      (place.cid
        ? `https://www.google.com/maps?cid=${encodeURIComponent(place.cid)}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${address}`)}`);

    const rating = typeof place.rating === 'number' && place.rating > 0 ? place.rating : 4.7;
    const reviewLabel = place.ratingCount ? `${rating.toFixed(1)}★ (${place.ratingCount})` : `${rating.toFixed(1)}★ Maps`;
    const sellerId = `gplace-${i}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 20)}`;
    placeBucket.push({
      listing: {
        id: `svc-gplace-${i}-${name.length}`,
        sellerId,
        categoryId: serviceCat,
        vertical: 'service',
        title: place.category ? `${name} — ${place.category}` : name,
        description: `${address}${phone ? ` · Tel: ${phone}` : ''}`,
        basePriceTzs: 0,
        status: 'active',
        source: 'ai_assisted',
        colors: [],
        sizes: [],
        stockQty: 1,
        imageUrls: [fallbackImg],
        deliveryFeeTzs: 0,
        serviceLocationMode: 'in_studio',
        sourceUrl: mapsUrl,
        sourcePlatform: 'web',
        sourceLabel: 'Google Maps',
        specsSummary: [reviewLabel, address],
        authenticityScore: 92,
        trustSignals: ['Verified Google Maps location', reviewLabel],
        relevanceScore: 0.96,
        matchTier: 'exact',
      },
      seller: {
        id: sellerId,
        shopName: name,
        slug: sellerId,
        businessType: 'service',
        district,
        ward: ward || address.split(',')[0]?.trim(),
        whatsappNumber: phone,
        verificationStatus: 'verified',
        ratingAvg: rating,
      },
    });
  }

  for (const osmItem of osmPlaces) {
    if (!matchesServiceTopic(cleanQ, coreKw, serviceCat, osmItem.seller.shopName, osmItem.listing.description, locationHint)) {
      continue;
    }
    const dedup = `osm|${osmItem.seller.shopName.toLowerCase()}`;
    if (seenKeys.has(dedup)) continue;
    seenKeys.add(dedup);
    if (osmItem.listing.imageUrls.length === 0) {
      osmItem.listing.imageUrls = [fallbackImg];
    }
    placeBucket.push(osmItem);
  }

  // 4. Jiji TZ Services — strictly keyword-matched & topic-verified (capped so Jiji NEVER crowds out Google & Instagram!)
  const jijiServiceAds = [
    ...(jijiKwData?.adverts_list?.adverts ?? []),
    ...(jijiPrimaryKwData?.adverts_list?.adverts ?? []),
  ];
  for (const ad of jijiServiceAds) {
    if (jijiBucket.length >= 5) break;
    if (!ad.title) continue;
    const rawTitle = decodeHtml(ad.title);
    const rawDesc = decodeHtml(ad.short_description ?? rawTitle);
    const regionText = ad.region_item_text ?? ad.region_name ?? locationHint;
    if (!matchesServiceTopic(cleanQ, coreKw, serviceCat, rawTitle, `${rawDesc} ${regionText}`, locationHint)) {
      continue;
    }
    const dedup = `jiji-svc|${rawTitle.toLowerCase().slice(0, 45)}`;
    if (seenKeys.has(dedup)) continue;
    seenKeys.add(dedup);

    const price = Number(ad.price_obj?.value ?? 0);
    const { district, ward } = normalizeDistrict(regionText);
    const phone = extractTzPhone(rawDesc);
    const igHandle = extractInstagramHandle(`${rawTitle} ${rawDesc}`);
    const fullUrl = ad.url ? (ad.url.startsWith('http') ? ad.url : `https://jiji.co.tz${ad.url}`) : undefined;
    const sellerId = `jiji-svc-${ad.user_id ?? ad.id}`;
    const { providerName, headline, summary } = cleanServiceProviderText(rawTitle, rawDesc, igHandle);

    jijiBucket.push({
      listing: {
        id: `svc-jiji-${ad.id}`,
        sellerId,
        categoryId: serviceCat,
        vertical: 'service',
        title: headline,
        description: summary,
        basePriceTzs: price,
        status: 'active',
        source: 'ai_assisted',
        colors: [],
        sizes: [],
        stockQty: 1,
        imageUrls: ad.image_obj?.url ? [ad.image_obj.url] : [fallbackImg],
        deliveryFeeTzs: 0,
        sourceUrl: fullUrl,
        sourcePlatform: 'jiji',
        sourceLabel: 'Jiji Services TZ',
        specsSummary: [`${ward ? `${ward}, ` : ''}${district}`, ...(price > 0 ? [] : ['Request quote'])],
        authenticityScore: 78,
        trustSignals: ['Verified Tanzania service listing'],
        relevanceScore: 0.84,
        matchTier: 'exact',
      },
      seller: {
        id: sellerId,
        shopName: providerName,
        slug: sellerId,
        businessType: 'service',
        district,
        ward,
        instagramHandle: igHandle,
        whatsappNumber: phone,
        verificationStatus: 'pending',
        ratingAvg: 4.5,
      },
    });
  }

  // Round-robin interleave across Google Websites, Instagram TZ, Physical Places, and Jiji Services
  // so every search showcases a balanced, diverse mix of real providers!
  const interleaved: LiveVendorMatch[] = [];
  const queues = [webBucket, igBucket, placeBucket, webBucket, igBucket, jijiBucket];
  let cursor = 0;
  while (interleaved.length < limit && cursor < 40) {
    let pushedAny = false;
    for (const q of queues) {
      if (q.length > 0 && interleaved.length < limit) {
        interleaved.push(q.shift()!);
        pushedAny = true;
      }
    }
    if (!pushedAny) break;
    cursor++;
  }

  return {
    matches: interleaved,
    discoveredSocialAccounts: discoveredSocialAccounts.slice(0, 8),
  };
}
