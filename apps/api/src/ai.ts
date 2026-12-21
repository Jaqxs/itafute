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
import { parseHiiQuery } from './hiiParser.ts';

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
      category: l.categoryId,
      brand: l.brand ?? '',
      colors: l.colors,
      priceTzs: l.basePriceTzs,
      district: seller?.district ?? '',
    };
  });
  return JSON.stringify(compact);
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
  if (!isAiEnabled()) {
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
    return {
      parsed: fallback,
      assistantMessage: '',
      matchedListingIds: [],
      aiPowered: false,
    };
  }

  const normalizedDistrict = brief.district && brief.district !== 'none' ? brief.district : '';
  const normalizedCategory = brief.category && brief.category !== 'other' ? brief.category : fallback.category;
  const parsed: HiiParsedQuery = {
    rawQuery,
    category: normalizedCategory,
    color: brief.color?.toLowerCase() || fallback.color,
    material: brief.material?.toLowerCase() || fallback.material,
    maxPriceTzs: brief.maxPriceTzs > 0 ? brief.maxPriceTzs : fallback.maxPriceTzs,
    district: normalizedDistrict.toLowerCase() || fallback.district,
    keywords: brief.keywords?.length > 0 ? brief.keywords : fallback.keywords,
  };

  return {
    parsed,
    brief: {
      ...brief,
      district: normalizedDistrict,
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

  const compact = candidates.slice(0, 12).map((c) => ({
    id: c.id,
    title: c.title.slice(0, 90),
    priceTzs: c.priceTzs,
    store: c.store,
    district: c.district,
    condition: c.condition ?? '',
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
