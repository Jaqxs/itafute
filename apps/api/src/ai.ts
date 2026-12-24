import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { HiiParsedQuery, ProductListing, SellerProfile } from '../../../packages/shared/src/types.ts';
import {
  HII_FEW_SHOT_TURNS,
  HII_RESPONSE_SCHEMA,
  HII_SYSTEM_INSTRUCTION,
  VERIFY_FEW_SHOT_TURNS,
  VERIFY_RESPONSE_SCHEMA,
  VERIFY_SYSTEM_INSTRUCTION,
  VISION_RESPONSE_SCHEMA,
  VISION_SYSTEM_INSTRUCTION,
} from './aiPromptSpec.ts';
import { detectServiceIntent, isServiceCategory, parseHiiQuery } from './hiiParser.ts';

export interface MarketHubAdvice {
  area: string;
  district: string;
  why: string;
}

export interface RequestDraftSuggestion {
  descriptionText: string;
  suggestedBudgetTzs: number;
  suggestedDistrict: string;
}

export interface HiiStructuredBrief {
  language: 'en' | 'sw';
  vertical?: 'product' | 'service';
  intent: 'buy_now' | 'compare_prices' | 'browse' | 'availability_check';
  itemName: string;
  productSummary?: string;
  category: string;
  color: string;
  material: string;
  brand: string;
  district: string;
  ward: string;
  maxPriceTzs: number;
  priceMinTzs: number;
  priceMaxTzs: number;
  budgetVerdict: 'within_market' | 'below_market' | 'above_market' | 'no_budget';
  budgetNote: string;
  howToAccess?: string[];
  marketHubs: MarketHubAdvice[];
  qualityChecks: string[];
  instagramSearchQueries?: string[];
  keywords: string[];
  matchedListingIds: string[];
  requestDraft: RequestDraftSuggestion;
}

export interface VisionStructuredBrief {
  itemName: string;
  category: string;
  color: string;
  material: string;
  brand: string;
  visualDetails: string;
  priceMinTzs: number;
  priceMaxTzs: number;
  marketHubs: MarketHubAdvice[];
  qualityChecks: string[];
  keywords: string[];
  matchedListingIds: string[];
  requestDraft: RequestDraftSuggestion;
}

export interface HiiAiResult {
  parsed: HiiParsedQuery;
  brief?: HiiStructuredBrief;
  assistantMessage: string;
  matchedListingIds: string[];
  aiPowered: boolean;
}

export interface VisionAiResult {
  detectedCategory?: string;
  detectedColor?: string;
  detectedMaterial?: string;
  keywords: string[];
  summary: string;
  brief?: VisionStructuredBrief;
  matchedListingIds: string[];
  aiPowered: boolean;
}

let envLoaded = false;

export function loadRootEnvIfPresent(): void {
  if (envLoaded) return;
  envLoaded = true;
  try {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const rootEnvPath = path.resolve(dir, '../../../.env');
    if (!fs.existsSync(rootEnvPath)) return;
    const raw = fs.readFileSync(rootEnvPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore env read errors
  }
}

export function isAiEnabled(): boolean {
  if (process.env.ITAFUTE_DISABLE_LIVE_AI === '1' || process.env.NODE_ENV === 'test') {
    return false;
  }
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export const isOpenAiEnabled = isAiEnabled;

function buildCatalogSnapshot(activeListings: ProductListing[], allSellers: SellerProfile[]): string {
  const compact = activeListings.slice(0, 40).map((l) => {
    const seller = allSellers.find((s) => s.id === l.sellerId);
    return {
      id: l.id,
      title: l.title,
      vertical: l.vertical ?? 'product',
      category: l.categoryId,
      brand: l.brand ?? '',
      colors: l.colors,
      priceTzs: l.basePriceTzs,
      pricingModel: l.pricingModel ?? '',
      serviceDuration: l.serviceDuration ?? '',
      serviceLocationMode: l.serviceLocationMode ?? '',
      district: seller?.district ?? '',
    };
  });
  return JSON.stringify(compact);
}

function buildFallbackServiceBrief(
  rawQuery: string,
  parsed: HiiParsedQuery,
  matchedListingIds: string[],
): HiiStructuredBrief {
  const lower = rawQuery.toLowerCase();
  const isSw = /\b(nahitaji|natafuta|huduma|fundi|saluni|kusuka|sherehe|usafi|dobi|mapishi|kuhama|mwalimu|chini ya|laki|elfu|nyumbani)\b/i.test(lower);
  const cat = parsed.category ?? 'repairs';
  const districtLabel = parsed.district
    ? parsed.district.charAt(0).toUpperCase() + parsed.district.slice(1)
    : 'Dar es Salaam';

  const SERVICE_GUIDES: Record<
    string,
    {
      nameEn: string;
      nameSw: string;
      min: number;
      max: number;
      hubsEn: MarketHubAdvice[];
      hubsSw: MarketHubAdvice[];
      checksEn: string[];
      checksSw: string[];
    }
  > = {
    beauty_salon: {
      nameEn: 'Salon, Braiding & Makeup Service',
      nameSw: 'Huduma ya Saluni, Kusuka & Makeup',
      min: 30000,
      max: 250000,
      hubsEn: [
        { area: 'Sinza & Mikocheni', district: 'Kinondoni', why: 'Top-rated bridal makeup and braiding studios' },
        { area: 'Kariakoo & Posta', district: 'Ilala', why: 'Accessible walk-in salons and hair stylists' },
      ],
      hubsSw: [
        { area: 'Sinza & Mikocheni', district: 'Kinondoni', why: 'Saluni za kisasa za makeup na kusuka' },
        { area: 'Kariakoo & Posta', district: 'Ilala', why: 'Saluni nyingi zenye bei nafuu na huduma ya haraka' },
      ],
      checksEn: [
        'Review recent unedited portfolio photos of the stylist before booking',
        'Confirm whether hair extensions, products, or home-visit transport are included',
      ],
      checksSw: [
        'Kagua picha halisi za kazi zilizopita za mtoa huduma kabla ya kuweka miadi',
        'Thibitisha kama rasta, vipodozi, au nauli ya kuja nyumbani vimo kwenye bei',
      ],
    },
    repairs: {
      nameEn: 'Fundi & Repair Service',
      nameSw: 'Huduma ya Fundi & Matengenezo',
      min: 25000,
      max: 150000,
      hubsEn: [
        { area: 'Mwenge & Sinza', district: 'Kinondoni', why: 'Mobile AC, appliance, and home repair technicians' },
        { area: 'Kariakoo · Aggrey St', district: 'Ilala', why: 'Electronics, phone, and spare-parts specialists' },
      ],
      hubsSw: [
        { area: 'Mwenge & Sinza', district: 'Kinondoni', why: 'Mafundi wa AC, umeme na matengenezo ya nyumbani' },
        { area: 'Kariakoo · Aggrey St', district: 'Ilala', why: 'Mafundi wa simu, kompyuta na vipuri halisi' },
      ],
      checksEn: [
        'Agree on diagnosis/transport fee and spare-part cost before work begins',
        'Test the repaired item thoroughly before releasing final payment',
      ],
      checksSw: [
        'Kubaliana gharama ya ukaguzi, usafiri na vipuri kabla kazi haijaanza',
        'Jaribu kifaa kilichotengenezwa kwa umakini kabla ya kumalizia malipo',
      ],
    },
    tailoring: {
      nameEn: 'Tailoring (Fundi Cherehani)',
      nameSw: 'Ushonaji (Fundi Cherehani)',
      min: 30000,
      max: 180000,
      hubsEn: [
        { area: 'Mwenge & Sinza', district: 'Kinondoni', why: 'Custom vitenge, dresses, and suit tailors' },
        { area: 'Kariakoo · Uhuru St', district: 'Ilala', why: 'Fast tailoring next to major fabric markets' },
      ],
      hubsSw: [
        { area: 'Mwenge & Sinza', district: 'Kinondoni', why: 'Mafundi bora wa vitenge, gauni na suti' },
        { area: 'Kariakoo · Uhuru St', district: 'Ilala', why: 'Ushonaji wa haraka karibu na maduka ya vitambaa' },
      ],
      checksEn: [
        'Ask for a mid-way fitting date at least 3 days before your event',
        'Confirm whether lining, zippers, and fabric are included in the quote',
      ],
      checksSw: [
        'Panga siku ya kupima nguo (fitting) angalau siku 3 kabla ya shughuli',
        'Thibitisha kama kitambaa cha ndani na zipu vimo kwenye gharama',
      ],
    },
    events: {
      nameEn: 'Events, MC & Decor Service',
      nameSw: 'Huduma ya Sherehe, MC & Mapambo',
      min: 200000,
      max: 1500000,
      hubsEn: [
        { area: 'Mikocheni & Kijitonyama', district: 'Kinondoni', why: 'Full-service wedding, send-off, and decor teams' },
        { area: 'Posta & Upanga', district: 'Ilala', why: 'Corporate event planners and sound providers' },
      ],
      hubsSw: [
        { area: 'Mikocheni & Kijitonyama', district: 'Kinondoni', why: 'Wapambaji na waandaaji wa harusi na send-off' },
        { area: 'Posta & Upanga', district: 'Ilala', why: 'Huduma za mikutano, sauti na mapambo' },
      ],
      checksEn: [
        'Verify past event photos/videos and confirm exact setup & teardown times',
        'Get an itemized list of chairs, lighting, flowers, and transport costs',
      ],
      checksSw: [
        'Kagua picha na video za sherehe zilizopita na muda wa kuanza kupamba',
        'Pata mchanganuo wa viti, taa, maua na gharama ya usafiri kwa maandishi',
      ],
    },
    photography: {
      nameEn: 'Photography & Video Service',
      nameSw: 'Huduma ya Picha na Video',
      min: 150000,
      max: 900000,
      hubsEn: [
        { area: 'Mikocheni & Masaki', district: 'Kinondoni', why: 'Commercial, portrait, and wedding studios' },
        { area: 'Sinza & Mwenge', district: 'Kinondoni', why: 'Event photographers and drone videographers' },
      ],
      hubsSw: [
        { area: 'Mikocheni & Masaki', district: 'Kinondoni', why: 'Studio za picha za harusi, biashara na portrait' },
        { area: 'Sinza & Mwenge', district: 'Kinondoni', why: 'Wapiga picha wa sherehe na video za drone' },
      ],
      checksEn: [
        'Confirm number of edited photos, video length, and delivery turnaround days',
        'Check sample reels to verify lighting and audio quality',
      ],
      checksSw: [
        'Thibitisha idadi ya picha zitakazohaririwa, urefu wa video na siku za kukabidhi',
        'Angalia kazi zilizopita kuthibitisha ubora wa mwanga na sauti',
      ],
    },
    cleaning: {
      nameEn: 'Home Cleaning & Laundry (Dobi)',
      nameSw: 'Huduma ya Usafi wa Nyumba & Dobi',
      min: 35000,
      max: 150000,
      hubsEn: [
        { area: 'Kinondoni & Msasani', district: 'Kinondoni', why: 'On-demand home deep-cleaning and sofa wash teams' },
        { area: 'Ilala & Ubungo', district: 'Ilala', why: 'Pickup & delivery laundry (dobi) services' },
      ],
      hubsSw: [
        { area: 'Kinondoni & Msasani', district: 'Kinondoni', why: 'Vikundi vya usafi wa nyumba, sofa na mazulia' },
        { area: 'Ilala & Ubungo', district: 'Ilala', why: 'Huduma za dobi zenye kuchukua na kurudisha nguo' },
      ],
      checksEn: [
        'Confirm whether detergents, vacuum equipment, and team size are included',
        'Specify room count or sofa/carpet items upfront for an accurate fixed price',
      ],
      checksSw: [
        'Thibitisha kama sabuni, mashine za usafi na idadi ya wafanyakazi vimo kwenye bei',
        'Taja idadi ya vyumba au sofa mapema ili kupata bei kamili',
      ],
    },
    catering: {
      nameEn: 'Catering & Event Cooking',
      nameSw: 'Huduma ya Mapishi & Catering',
      min: 150000,
      max: 1200000,
      hubsEn: [
        { area: 'Sinza & Kinondoni', district: 'Kinondoni', why: 'Pilau, biryani, and buffet caterers for events' },
        { area: 'Ilala & Kariakoo', district: 'Ilala', why: 'Bulk event cooking and snack suppliers' },
      ],
      hubsSw: [
        { area: 'Sinza & Kinondoni', district: 'Kinondoni', why: 'Wapishi wa pilau, biriani na buffet za sherehe' },
        { area: 'Ilala & Kariakoo', district: 'Ilala', why: 'Huduma za mapishi ya jumla na vitafunwa' },
      ],
      checksEn: [
        'Request a tasting sample and confirm per-plate cost vs full-package cost',
        'Confirm whether serving dishes, chafing warmers, and waiters are included',
      ],
      checksSw: [
        'Omba kuonja sampuli na thibitisha bei kwa sahani au kwa shughuli nzima',
        'Hakikisha kama vyombo vya kupakulia na wahudumu vimo kwenye mkataba',
      ],
    },
  };

  const guide = SERVICE_GUIDES[cat] ?? SERVICE_GUIDES.repairs;
  const howToAccess = isSw
    ? [
        'Fungua Explore > Huduma (Services) kwenye ITAFUTE ili kuona watoa huduma waliosajiliwa, bei zao, muda wa huduma, na kama wanakuja nyumbani au wapo studio.',
        'Bonyeza mtoa huduma kuwasiliana naye moja kwa moja (WhatsApp/Simu) kuthibitisha siku, eneo lako, na gharama kamili kabla ya kuanza.',
        'Kama unataka kulinganisha bei zaidi, tuma Ombi la Huduma (ITAFUTE Requests) hapa chini ili watoa huduma wa karibu wakutumie ofa zao.',
      ]
    : [
        'Open Explore > Services on ITAFUTE to browse registered service providers, compare transparent TZS rates, duration, and Studio vs Home Visit availability.',
        'Tap a provider to contact them via WhatsApp or book directly, confirming your date, location, and exact scope before work starts.',
        'Want competing quotes? Tap "Post Service Request" below so verified providers near you send tailored offers directly.',
      ];

  return {
    language: isSw ? 'sw' : 'en',
    vertical: 'service',
    intent: 'buy_now',
    itemName: isSw ? guide.nameSw : guide.nameEn,
    productSummary: isSw
      ? `Mwongozo wa kupata ${guide.nameSw.toLowerCase()} ${districtLabel} kupitia watoa huduma waliosajiliwa kwenye ITAFUTE.`
      : `How to book verified ${guide.nameEn.toLowerCase()} in ${districtLabel} through ITAFUTE Service Providers.`,
    category: cat,
    color: '',
    material: '',
    brand: '',
    district: parsed.district ? districtLabel : '',
    ward: '',
    maxPriceTzs: parsed.maxPriceTzs ?? 0,
    priceMinTzs: guide.min,
    priceMaxTzs: guide.max,
    budgetVerdict: parsed.maxPriceTzs
      ? parsed.maxPriceTzs < guide.min
        ? 'below_market'
        : parsed.maxPriceTzs > guide.max
          ? 'above_market'
          : 'within_market'
      : 'no_budget',
    budgetNote: isSw
      ? `Bei za kawaida za ${guide.nameSw} Tanzania ni kati ya TZS ${guide.min.toLocaleString('en-US')} na TZS ${guide.max.toLocaleString('en-US')} kulingana na ukubwa wa kazi na eneo.`
      : `Typical Tanzania rates for ${guide.nameEn} range from TZS ${guide.min.toLocaleString('en-US')} to TZS ${guide.max.toLocaleString('en-US')} depending on scope and location.`,
    howToAccess,
    marketHubs: isSw ? guide.hubsSw : guide.hubsEn,
    qualityChecks: isSw ? guide.checksSw : guide.checksEn,
    keywords: parsed.keywords,
    matchedListingIds,
    requestDraft: {
      descriptionText: rawQuery,
      suggestedBudgetTzs: parsed.maxPriceTzs || guide.min,
      suggestedDistrict:
        (['Kinondoni', 'Ilala', 'Temeke', 'Ubungo', 'Kigamboni'].includes(districtLabel)
          ? districtLabel
          : 'Kinondoni'),
    },
  };
}

async function callGeminiStructured<T>(
  systemInstruction: string,
  contents: unknown[],
  responseSchema: unknown,
  timeoutMs = 22000,
): Promise<T | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const model = process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const payload = JSON.stringify({
    systemInstruction: {
      parts: [{ text: systemInstruction }],
    },
    contents,
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema,
    },
  });

  // Up to 3 attempts with brief backoff on transient 429/503 spikes
  for (let attempt = 0; attempt < 3; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: payload,
      });

      if ((res.status === 429 || res.status === 503 || res.status === 502 || res.status === 504) && attempt < 2) {
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        continue;
      }
      if (!res.ok) {
        console.warn('[ITAFUTE AI] Gemini HTTP error:', res.status, (await res.text()).slice(0, 220));
        return null;
      }
      const data = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) return null;
      const cleaned = text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      return JSON.parse(cleaned) as T;
    } catch (err) {
      console.warn('[ITAFUTE AI] Gemini request error:', err instanceof Error ? err.message : String(err));
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 500));
      }
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

export async function analyzeHiiQueryWithAI(
  rawQuery: string,
  activeListings: ProductListing[] = [],
  allSellers: SellerProfile[] = [],
): Promise<HiiAiResult> {
  const fallback = parseHiiQuery(rawQuery);
  const serviceIntent = detectServiceIntent(rawQuery);
  const serviceQueryDetected = serviceIntent.isService || isServiceCategory(fallback.category);

  if (!isAiEnabled()) {
    if (serviceQueryDetected) {
      const matchedIds = activeListings
        .filter((l) => l.vertical === 'service' && (!fallback.category || l.categoryId === fallback.category))
        .map((l) => l.id);
      const svcBrief = buildFallbackServiceBrief(rawQuery, fallback, matchedIds);
      return {
        parsed: fallback,
        brief: svcBrief,
        assistantMessage: svcBrief.budgetNote,
        matchedListingIds: matchedIds,
        aiPowered: false,
      };
    }
    return {
      parsed: fallback,
      assistantMessage: '',
      matchedListingIds: [],
      aiPowered: false,
    };
  }

  const catalogJson = buildCatalogSnapshot(activeListings, allSellers);
  const contents = [
    ...HII_FEW_SHOT_TURNS,
    {
      role: 'user',
      parts: [{ text: `USER_QUERY: ${rawQuery}\nLIVE_CATALOG: ${catalogJson}` }],
    },
  ];

  const brief = await callGeminiStructured<HiiStructuredBrief>(
    HII_SYSTEM_INSTRUCTION,
    contents,
    HII_RESPONSE_SCHEMA,
  );

  if (!brief) {
    if (serviceQueryDetected) {
      const matchedIds = activeListings
        .filter((l) => l.vertical === 'service' && (!fallback.category || l.categoryId === fallback.category))
        .map((l) => l.id);
      const svcBrief = buildFallbackServiceBrief(rawQuery, fallback, matchedIds);
      return {
        parsed: fallback,
        brief: svcBrief,
        assistantMessage: svcBrief.budgetNote,
        matchedListingIds: matchedIds,
        aiPowered: false,
      };
    }
    return {
      parsed: fallback,
      assistantMessage: '',
      matchedListingIds: [],
      aiPowered: false,
    };
  }

  const normalizedDistrict = brief.district && brief.district !== 'none' ? brief.district : '';
  const isFinalService =
    serviceQueryDetected || brief.vertical === 'service' || isServiceCategory(brief.category);
  const normalizedCategory = isFinalService
    ? (isServiceCategory(brief.category)
        ? brief.category
        : serviceIntent.category ?? (isServiceCategory(fallback.category) ? fallback.category : 'repairs'))
    : brief.category && brief.category !== 'other'
      ? brief.category
      : fallback.category;

  const parsed: HiiParsedQuery = {
    rawQuery,
    category: normalizedCategory,
    color: brief.color?.toLowerCase() || fallback.color,
    material: brief.material?.toLowerCase() || fallback.material,
    maxPriceTzs: brief.maxPriceTzs > 0 ? brief.maxPriceTzs : fallback.maxPriceTzs,
    district: normalizedDistrict.toLowerCase() || fallback.district,
    keywords: brief.keywords?.length > 0 ? brief.keywords : fallback.keywords,
  };

  // Guarantee rich howToAccess steps for every service query even if Gemini returned an empty array
  let finalHowToAccess = Array.isArray(brief.howToAccess) ? brief.howToAccess.filter(Boolean) : [];
  if (isFinalService && finalHowToAccess.length < 2) {
    const fallbackGuide = buildFallbackServiceBrief(rawQuery, parsed, []);
    finalHowToAccess = fallbackGuide.howToAccess ?? [];
  }

  return {
    parsed,
    brief: {
      ...brief,
      vertical: isFinalService ? 'service' : 'product',
      category: normalizedCategory ?? brief.category,
      district: normalizedDistrict,
      howToAccess: finalHowToAccess,
      marketHubs: brief.marketHubs.slice(0, 3),
      qualityChecks: brief.qualityChecks.slice(0, 2),
    },
    assistantMessage: brief.budgetNote,
    matchedListingIds: Array.isArray(brief.matchedListingIds) ? brief.matchedListingIds : [],
    aiPowered: true,
  };
}

async function resolveImageBase64(input: {
  imageBase64?: string;
  imageUri?: string;
}): Promise<{ mimeType: string; data: string } | null> {
  if (input.imageBase64) {
    const dataUrlMatch = input.imageBase64.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (dataUrlMatch) {
      return { mimeType: dataUrlMatch[1], data: dataUrlMatch[2] };
    }
    return { mimeType: 'image/jpeg', data: input.imageBase64 };
  }

  if (input.imageUri && /^https?:\/\//i.test(input.imageUri)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(input.imageUri, { signal: controller.signal });
      if (!res.ok) return null;
      const mimeType = res.headers.get('content-type')?.split(';')[0] ?? 'image/jpeg';
      const buf = Buffer.from(await res.arrayBuffer());
      return { mimeType, data: buf.toString('base64') };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

export async function analyzeProductImageWithAI(
  input: {
    imageBase64?: string;
    imageUri?: string;
    categoryHint?: string;
  },
  activeListings: ProductListing[] = [],
  allSellers: SellerProfile[] = [],
): Promise<VisionAiResult> {
  const fallback: VisionAiResult = {
    detectedCategory: input.categoryHint,
    keywords: input.categoryHint ? [input.categoryHint] : [],
    summary: '',
    matchedListingIds: [],
    aiPowered: false,
  };

  if (!isAiEnabled()) return fallback;

  const img = await resolveImageBase64(input);
  if (!img) return fallback;

  const catalogJson = buildCatalogSnapshot(activeListings, allSellers);
  const contents = [
    {
      role: 'user',
      parts: [
        {
          text: `Identify this product for a Dar es Salaam buyer.${input.categoryHint ? ` Category hint: ${input.categoryHint}.` : ''}\nLIVE_CATALOG: ${catalogJson}`,
        },
        { inlineData: { mimeType: img.mimeType, data: img.data } },
      ],
    },
  ];

  const brief = await callGeminiStructured<VisionStructuredBrief>(
    VISION_SYSTEM_INSTRUCTION,
    contents,
    VISION_RESPONSE_SCHEMA,
    16000,
  );

  if (!brief) return fallback;

  return {
    detectedCategory: brief.category && brief.category !== 'other' ? brief.category : input.categoryHint,
    detectedColor: brief.color?.toLowerCase() || undefined,
    detectedMaterial: brief.material?.toLowerCase() || undefined,
    keywords: brief.keywords?.length > 0 ? brief.keywords : fallback.keywords,
    summary: brief.visualDetails || brief.itemName,
    brief: {
      ...brief,
      marketHubs: brief.marketHubs.slice(0, 3),
      qualityChecks: brief.qualityChecks.slice(0, 2),
    },
    matchedListingIds: Array.isArray(brief.matchedListingIds) ? brief.matchedListingIds : [],
    aiPowered: true,
  };
}

export interface VerifiedCandidateDecision {
  id: string;
  verdict: 'exact' | 'close' | 'reject';
  matchScore: number;
  matchReason: string;
}

/**
 * Uses Gemini with strict responseSchema to verify every live listing against
 * the user's exact requested details, rejecting random/unrelated items.
 */
export async function verifyAndRankListingsWithAI(
  userQuery: string,
  candidates: {
    id: string;
    title: string;
    priceTzs: number;
    store: string;
    district: string;
    condition?: string;
    description: string;
  }[],
): Promise<Map<string, VerifiedCandidateDecision>> {
  const map = new Map<string, VerifiedCandidateDecision>();
  if (!isAiEnabled() || candidates.length === 0) return map;

  const compact = candidates.slice(0, 20).map((c) => ({
    id: c.id,
    title: c.title.slice(0, 95),
    desc: (c.description ?? '').slice(0, 115),
    priceTzs: c.priceTzs,
    store: c.store,
    district: c.district,
  }));

  const res = await callGeminiStructured<{ decisions?: VerifiedCandidateDecision[] }>(
    VERIFY_SYSTEM_INSTRUCTION,
    [
      ...VERIFY_FEW_SHOT_TURNS,
      {
        role: 'user',
        parts: [
          {
            text: `USER_QUERY: ${userQuery}\nCANDIDATE_LISTINGS: ${JSON.stringify(compact)}`,
          },
        ],
      },
    ],
    VERIFY_RESPONSE_SCHEMA,
    22000,
  );

  for (const d of res?.decisions ?? []) {
    if (d.id) map.set(d.id, d);
  }
  return map;
}

export function scoreVisualMatch(
  listing: ProductListing,
  seller: SellerProfile,
  vision: VisionAiResult,
): number {
  let score = 0.55;
  if (vision.matchedListingIds.includes(listing.id)) score += 0.3;
  if (vision.detectedCategory && listing.categoryId === vision.detectedCategory) score += 0.14;
  if (vision.detectedColor && listing.colors.includes(vision.detectedColor.toLowerCase())) score += 0.1;
  const hay = `${listing.title} ${listing.description} ${listing.brand ?? ''} ${seller.shopName}`.toLowerCase();
  if (vision.detectedMaterial && hay.includes(vision.detectedMaterial.toLowerCase())) score += 0.05;
  let kwHits = 0;
  for (const kw of vision.keywords) {
    if (kw.length > 2 && hay.includes(kw.toLowerCase())) kwHits += 1;
  }
  score += Math.min(0.08, kwHits * 0.02);
  return Math.min(0.99, Number(score.toFixed(2)));
}
