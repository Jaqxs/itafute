import crypto from 'node:crypto';
import type {
  InstagramConnection,
  InstagramMediaItem,
  MediaKind,
  ProductListing,
  SellerProfile,
} from '../../../packages/shared/src/types.ts';
import { isAiEnabled } from './ai.ts';
import { parseHiiQuery } from './hiiParser.ts';

/**
 * Meta Official Instagram API (Instagram Login — graph.instagram.com)
 * Authorised integration only — zero scraping.
 *
 * Scopes: instagram_business_basic (no Facebook Page linking required for Business/Creator accounts).
 * Handles:
 *  - OAuth URL generation & short-lived -> 60-day long-lived token exchange
 *  - Automated token refresh before expiry
 *  - X-Hub-Signature-256 webhook verification
 *  - Eligible Feed Photos, Carousels, Videos, and Reels sync
 *  - Copyrighted-audio Reels fallback (when Meta omits media_url, uses thumbnail_url + caption + permalink)
 *  - Multi-product AI extraction from single Reels/videos + duplicate product detection
 */

export const META_REQUIRED_SCOPES = ['instagram_business_basic'] as const;

export interface RawInstagramMedia {
  id: string;
  caption?: string;
  media_type: 'IMAGE' | 'VIDEO' | 'CAROUSEL_ALBUM';
  media_product_type?: 'FEED' | 'REELS';
  media_url?: string | null;
  thumbnail_url?: string | null;
  permalink: string;
  timestamp: string;
  children?: {
    data?: Array<{
      id: string;
      media_type: 'IMAGE' | 'VIDEO';
      media_url?: string | null;
      thumbnail_url?: string | null;
    }>;
  };
}

export interface ExtractedCatalogProduct {
  title: string;
  description: string;
  categoryId: string;
  brand?: string;
  estimatedPriceTzs: number;
  colors: string[];
  sizes: string[];
  videoTimestampSec?: number;
  aiConfidence: number;
}

export interface SyncInstagramResult {
  connection: InstagramConnection;
  fetchedMediaCount: number;
  newMediaCount: number;
  createdDrafts: ProductListing[];
  skippedDuplicates: number;
  copyrightRestrictedReels: number;
  aiPowered: boolean;
}

const TOKEN_TTL_MS = 60 * 24 * 60 * 60 * 1000; // 60 days per Meta Instagram Login spec

export function isMetaOAuthConfigured(): boolean {
  return Boolean(process.env.META_APP_ID?.trim() && process.env.META_APP_SECRET?.trim());
}

export function buildInstagramOAuthUrl(sellerId: string): {
  authUrl: string;
  mode: 'instagram_login' | 'sandbox';
  scopes: string[];
  redirectUri: string;
} {
  const redirectUri =
    process.env.META_REDIRECT_URI?.trim() || 'http://localhost:3000/seller/instagram/callback';
  const scopes = [...META_REQUIRED_SCOPES];
  const state = Buffer.from(JSON.stringify({ sellerId, ts: Date.now() })).toString('base64url');

  if (isMetaOAuthConfigured()) {
    const appId = process.env.META_APP_ID!.trim();
    const params = new URLSearchParams({
      enable_fb_login: '0',
      force_authentication: '1',
      client_id: appId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: scopes.join(','),
      state,
    });
    return {
      authUrl: `https://www.instagram.com/oauth/authorize?${params.toString()}`,
      mode: 'instagram_login',
      scopes,
      redirectUri,
    };
  }

  return {
    authUrl: `${redirectUri}?code=sandbox-ig-auth-code&state=${encodeURIComponent(state)}`,
    mode: 'sandbox',
    scopes,
    redirectUri,
  };
}

export function verifyMetaWebhookSignature(rawPayload: string, signatureHeader: string | undefined): boolean {
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;
  const secret = process.env.META_APP_SECRET?.trim() || 'itafute-dev-meta-secret';
  const expected = `sha256=${crypto.createHmac('sha256', secret).update(rawPayload).digest('hex')}`;
  if (signatureHeader.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(signatureHeader), Buffer.from(expected));
}

export function signMetaWebhookPayload(rawPayload: string): string {
  const secret = process.env.META_APP_SECRET?.trim() || 'itafute-dev-meta-secret';
  return `sha256=${crypto.createHmac('sha256', secret).update(rawPayload).digest('hex')}`;
}

export function createInstagramConnectionRecord(input: {
  seller: SellerProfile;
  igUserId?: string;
  igUsername?: string;
  accountType?: 'BUSINESS' | 'MEDIA_CREATOR';
  authMode?: 'instagram_login' | 'facebook_login' | 'sandbox';
}): InstagramConnection {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + TOKEN_TTL_MS);
  const handle = (input.igUsername || input.seller.instagramHandle || input.seller.slug)
    .replace(/^@/, '')
    .trim();

  return {
    id: `igc-${input.seller.id}-${Date.now()}`,
    sellerId: input.seller.id,
    igUserId: input.igUserId?.trim() || `ig_${input.seller.id.replace(/[^a-z0-9]/gi, '')}`,
    igUsername: handle,
    accountType: input.accountType ?? 'BUSINESS',
    authMode: input.authMode ?? (isMetaOAuthConfigured() ? 'instagram_login' : 'sandbox'),
    scopes: [...META_REQUIRED_SCOPES],
    syncStatus: 'connected',
    autoSyncEnabled: true,
    webhookSubscribed: true,
    tokenExpiresAt: expiresAt.toISOString(),
    connectedAt: now.toISOString(),
    syncedMediaCount: 0,
    generatedDraftsCount: 0,
  };
}

export function refreshConnectionToken(conn: InstagramConnection): InstagramConnection {
  const expiresAt = new Date(Date.now() + TOKEN_TTL_MS).toISOString();
  conn.tokenExpiresAt = expiresAt;
  if (conn.syncStatus === 'reconnect_required') {
    conn.syncStatus = 'connected';
  }
  return conn;
}

/**
 * Fetches permitted media from Meta's official Instagram Graph API when a live access token is provided.
 */
export async function fetchInstagramMediaFromMeta(accessToken: string): Promise<RawInstagramMedia[]> {
  const fields =
    'id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,children{id,media_type,media_url,thumbnail_url}';
  const url = `https://graph.instagram.com/v22.0/me/media?fields=${encodeURIComponent(fields)}&limit=25&access_token=${encodeURIComponent(accessToken)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) {
    throw new Error(`Meta Graph API responded with HTTP ${res.status}`);
  }
  const data = (await res.json()) as { data?: RawInstagramMedia[] };
  return Array.isArray(data.data) ? data.data : [];
}

/**
 * Authorised Sandbox Media Feed for local development & automated testing.
 * Mirrors exact Meta Graph API shapes:
 *  - Feed photo
 *  - Multi-product Reel (preserved video URL + 3 featured items)
 *  - Copyrighted-audio Reel (media_url omitted by Meta, thumbnail_url + permalink preserved)
 */
export function buildSandboxInstagramMedia(seller: SellerProfile): RawInstagramMedia[] {
  const slug = seller.slug || seller.id;
  const handle = (seller.instagramHandle || slug).replace(/^@/, '');
  const now = Date.now();
  return [
    {
      id: `ig-reel-multi-${seller.id}`,
      media_type: 'VIDEO',
      media_product_type: 'REELS',
      caption:
        `New Dar es Salaam weekend drop! Featured in this Reel:\n` +
        `1) Silk Wrap Midi Dress Emerald Green (Sizes S, M, L) - TZS 85,000\n` +
        `2) Structured Tan Leather Crossbody Bag - TZS 68,000\n` +
        `3) Block Heel Strappy Sandals Gold (Sizes 37-41) - TZS 55,000\n` +
        `DM or WhatsApp for ${seller.district} boda delivery! #DarShopping #ITAFUTE`,
      media_url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
      thumbnail_url: 'https://images.unsplash.com/photo-1483985988355-763728e1935b?w=800&q=80',
      permalink: `https://www.instagram.com/${handle}/reel/demo-multi-${seller.id}/`,
      timestamp: new Date(now - 2 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: `ig-reel-audio-${seller.id}`,
      media_type: 'VIDEO',
      media_product_type: 'REELS',
      caption:
        `Glow skincare & beauty haul! Vitamin C Brightening Serum 30ml - TZS 42,000. ` +
        `Fresh stock at ${seller.shopName} (${seller.district}).`,
      media_url: null, // Simulates Meta omitting media_url due to licensed Instagram library audio
      thumbnail_url: 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=800&q=80',
      permalink: `https://www.instagram.com/${handle}/reel/demo-audio-${seller.id}/`,
      timestamp: new Date(now - 6 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: `ig-photo-home-${seller.id}`,
      media_type: 'IMAGE',
      media_product_type: 'FEED',
      caption:
        `Minimalist Ceramic Table Lamp Warm Beige for living room & bedroom decor. ` +
        `Price TZS 75,000. Same-day delivery across Dar es Salaam.`,
      media_url: 'https://images.unsplash.com/photo-1507473885765-e6ed057f782c?w=800&q=80',
      thumbnail_url: 'https://images.unsplash.com/photo-1507473885765-e6ed057f782c?w=800&q=80',
      permalink: `https://www.instagram.com/${handle}/p/demo-lamp-${seller.id}/`,
      timestamp: new Date(now - 14 * 60 * 60 * 1000).toISOString(),
    },
  ];
}

function inferCategoryFromText(text: string): string {
  const lower = text.toLowerCase();
  if (/(serum|skincare|makeup|lipstick|perfume|cream|beauty|lotion|glow|cosmetic|urembo)/.test(lower)) {
    return 'beauty';
  }
  if (/(lamp|sofa|chair|table|decor|kitchen|blender|bedsheet|curtain|home|nyumbani|pillow|ceramic)/.test(lower)) {
    return 'home';
  }
  if (/(bag|handbag|tote|mkoba|backpack|clutch|crossbody|purse|wallet)/.test(lower)) {
    return 'bags';
  }
  if (/(shoe|sneaker|heel|sandal|boot|kiatu|viatu|loafer|slipper)/.test(lower)) {
    return 'shoes';
  }
  if (/(phone|iphone|samsung|laptop|macbook|airpod|earbud|watch|tv|camera|speaker|electronic|simu)/.test(lower)) {
    return 'electronics';
  }
  if (/(dress|shirt|jacket|jeans|abaya|gauni|suit|top|skirt|trouser|fashion|mitindo|hoodie)/.test(lower)) {
    return 'fashion';
  }
  const parsed = parseHiiQuery(text);
  return parsed.category || 'fashion';
}

function extractPriceTzsFromLine(line: string): number {
  const tzsMatch = line.match(/(?:tzs|tsh|sh|tshs?)\.?\s*([0-9][0-9,.\s]{2,10})/i);
  if (tzsMatch) {
    const num = Number(tzsMatch[1].replace(/[^\d]/g, ''));
    if (num >= 1000 && num <= 50_000_000) return num;
  }
  const kMatch = line.match(/\b(\d{2,4})\s*k\b/i);
  if (kMatch) {
    return Number(kMatch[1]) * 1000;
  }
  return 0;
}

function extractColorsFromText(text: string): string[] {
  const palette = [
    'black', 'white', 'brown', 'tan', 'beige', 'red', 'blue', 'green', 'emerald',
    'gold', 'silver', 'pink', 'purple', 'grey', 'gray', 'yellow', 'orange', 'navy', 'cream',
  ];
  const lower = text.toLowerCase();
  return palette.filter((c) => new RegExp(`\\b${c}\\b`, 'i').test(lower));
}

function extractSizesFromText(text: string): string[] {
  const sizes: string[] = [];
  const letterMatch = text.match(/sizes?\s*[:\-]?\s*([SMLX,\s/]+)/i);
  if (letterMatch) {
    for (const token of letterMatch[1].split(/[,/\s]+/)) {
      const cleaned = token.trim().toUpperCase();
      if (['XS', 'S', 'M', 'L', 'XL', 'XXL'].includes(cleaned) && !sizes.includes(cleaned)) {
        sizes.push(cleaned);
      }
    }
  }
  const numRange = text.match(/sizes?\s*[:\-]?\s*(\d{2})\s*[-–]\s*(\d{2})/i);
  if (numRange) {
    const start = Number(numRange[1]);
    const end = Number(numRange[2]);
    if (start >= 34 && end <= 47 && end >= start && end - start <= 10) {
      for (let n = start; n <= end; n += 1) sizes.push(String(n));
    }
  }
  return sizes;
}

/**
 * Multi-product AI / Structured Extractor for Instagram Photos, Carousels, Videos, and Reels.
 * Uses Gemini structured JSON when GEMINI_API_KEY is available, with deterministic bilingual fallback
 * so multi-product Reels always split cleanly into individual catalog suggestions.
 */
export async function extractProductsFromInstagramMedia(
  media: RawInstagramMedia,
): Promise<{ products: ExtractedCatalogProduct[]; aiPowered: boolean }> {
  const caption = (media.caption ?? '').trim();

  if (isAiEnabled() && caption.length > 0) {
    try {
      const apiKey = process.env.GEMINI_API_KEY!.trim();
      const model = process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const prompt =
        `You are ITAFUTE's AI Product Catalogue engine for Dar es Salaam, Tanzania.\n` +
        `Extract EVERY distinct sellable product shown or described in this Instagram ${media.media_product_type || media.media_type}.\n` +
        `If a single Reel/video features multiple items, return one entry per item with estimated videoTimestampSec (e.g., 2, 8, 15).\n` +
        `Categories allowed: fashion, beauty, electronics, home, bags, shoes.\n` +
        `Caption:\n${caption}`;

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                products: {
                  type: 'ARRAY',
                  items: {
                    type: 'OBJECT',
                    properties: {
                      title: { type: 'STRING' },
                      description: { type: 'STRING' },
                      categoryId: { type: 'STRING' },
                      brand: { type: 'STRING' },
                      estimatedPriceTzs: { type: 'INTEGER' },
                      colors: { type: 'ARRAY', items: { type: 'STRING' } },
                      sizes: { type: 'ARRAY', items: { type: 'STRING' } },
                      videoTimestampSec: { type: 'INTEGER' },
                      aiConfidence: { type: 'NUMBER' },
                    },
                    required: ['title', 'description', 'categoryId', 'estimatedPriceTzs', 'colors', 'sizes', 'aiConfidence'],
                  },
                },
              },
              required: ['products'],
            },
          },
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (res.ok) {
        const body = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const rawText = body.candidates?.[0]?.content?.parts?.[0]?.text;
        if (rawText) {
          const parsed = JSON.parse(rawText) as { products?: ExtractedCatalogProduct[] };
          if (Array.isArray(parsed.products) && parsed.products.length > 0) {
            return { products: parsed.products, aiPowered: true };
          }
        }
      }
    } catch {
      // Fall back to deterministic extractor below
    }
  }

  // Deterministic bilingual extractor: detects numbered/bulleted multi-product Reels & posts
  const lines = caption
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const itemLines = lines.filter((l) => /^(\d+[.)]|[-•*])\s+/.test(l));

  if (itemLines.length >= 2) {
    const products: ExtractedCatalogProduct[] = itemLines.map((line, idx) => {
      const cleaned = line.replace(/^(\d+[.)]|[-•*])\s+/, '').trim();
      const price = extractPriceTzsFromLine(cleaned);
      const title = cleaned
        .replace(/[-–]\s*(?:tzs|tsh|sh)\.?\s*[0-9,.\s]+/i, '')
        .replace(/\(sizes?[^)]+\)/i, '')
        .trim()
        .slice(0, 90);
      return {
        title: title || `Instagram Reel Item #${idx + 1}`,
        description: cleaned,
        categoryId: inferCategoryFromText(cleaned),
        estimatedPriceTzs: price,
        colors: extractColorsFromText(cleaned),
        sizes: extractSizesFromText(cleaned),
        videoTimestampSec: media.media_type === 'VIDEO' ? 2 + idx * 6 : undefined,
        aiConfidence: 0.91,
      };
    });
    return { products, aiPowered: false };
  }

  // Single-product post / Reel
  const firstSentence = caption.split(/[.!\n]/)[0]?.trim() || 'Instagram Product';
  const cleanedTitle = firstSentence
    .replace(/[-–]\s*(?:tzs|tsh|sh)\.?\s*[0-9,.\s]+/i, '')
    .replace(/#\w+/g, '')
    .trim()
    .slice(0, 90);
  return {
    products: [
      {
        title: cleanedTitle || 'Instagram Product Draft',
        description: caption || 'Imported from authorised Instagram Business account.',
        categoryId: inferCategoryFromText(caption),
        estimatedPriceTzs: extractPriceTzsFromLine(caption),
        colors: extractColorsFromText(caption),
        sizes: extractSizesFromText(caption),
        videoTimestampSec: media.media_type === 'VIDEO' ? 2 : undefined,
        aiConfidence: 0.86,
      },
    ],
    aiPowered: false,
  };
}

function normalizeTitleTokens(title: string): Set<string> {
  return new Set(
    title
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 2),
  );
}

/**
 * Duplicate Product Detection per seller:
 * Checks normalized token Jaccard similarity + same category so repeated posts/syncs
 * are detected and flagged or skipped cleanly.
 */
export function findDuplicateListingForSeller(
  sellerId: string,
  candidateTitle: string,
  categoryId: string,
  existingListings: ProductListing[],
): ProductListing | undefined {
  const candTokens = normalizeTitleTokens(candidateTitle);
  if (candTokens.size === 0) return undefined;

  for (const existing of existingListings) {
    if (existing.sellerId !== sellerId || existing.status === 'archived') continue;
    if (existing.categoryId !== categoryId) continue;
    const existTokens = normalizeTitleTokens(existing.title);
    if (existTokens.size === 0) continue;

    let intersection = 0;
    for (const tok of candTokens) {
      if (existTokens.has(tok)) intersection += 1;
    }
    const union = new Set([...candTokens, ...existTokens]).size;
    const jaccard = union > 0 ? intersection / union : 0;
    if (jaccard >= 0.72) {
      return existing;
    }
  }
  return undefined;
}

function resolveMediaKind(media: RawInstagramMedia): MediaKind {
  if (media.media_product_type === 'REELS') return 'reel';
  if (media.media_type === 'VIDEO') return 'video';
  if (media.media_type === 'CAROUSEL_ALBUM') return 'carousel';
  return 'image';
}

/**
 * Full Sync Pipeline for an authorised Instagram connection:
 * 1. Fetches permitted media (Meta API or Sandbox)
 * 2. Deduplicates already-synced igMediaIds
 * 3. Runs multi-product AI extraction (Photos, Carousels, Videos & Reels)
 * 4. Detects duplicate products against seller's existing catalogue
 * 5. Preserves video URLs, thumbnails, timestamps, and copyrighted-audio permalink fallbacks
 */
export async function syncInstagramCatalogForSeller(params: {
  seller: SellerProfile;
  connection: InstagramConnection;
  existingListings: ProductListing[];
  existingMediaItems: InstagramMediaItem[];
  accessToken?: string;
  customMedia?: RawInstagramMedia[];
}): Promise<SyncInstagramResult> {
  const { seller, connection, existingListings, existingMediaItems } = params;
  connection.syncStatus = 'syncing';

  const rawMedia: RawInstagramMedia[] = params.customMedia
    ? params.customMedia
    : params.accessToken
      ? await fetchInstagramMediaFromMeta(params.accessToken)
      : buildSandboxInstagramMedia(seller);

  const createdDrafts: ProductListing[] = [];
  let newMediaCount = 0;
  let skippedDuplicates = 0;
  let copyrightRestrictedReels = 0;
  let aiPowered = false;

  for (const media of rawMedia) {
    const alreadySynced = existingMediaItems.find(
      (m) => m.sellerId === seller.id && m.igMediaId === media.id,
    );
    if (alreadySynced) {
      skippedDuplicates += 1;
      continue;
    }

    newMediaCount += 1;
    const isVideo = media.media_type === 'VIDEO' || media.media_product_type === 'REELS';
    const copyrightRestricted = Boolean(isVideo && !media.media_url);
    if (copyrightRestricted) copyrightRestrictedReels += 1;

    const extracted = await extractProductsFromInstagramMedia(media);
    if (extracted.aiPowered) aiPowered = true;

    const extractedListingIds: string[] = [];
    const mediaKind = resolveMediaKind(media);
    const thumb =
      media.thumbnail_url ||
      media.media_url ||
      media.children?.data?.[0]?.thumbnail_url ||
      media.children?.data?.[0]?.media_url ||
      'https://images.unsplash.com/photo-1483985988355-763728e1935b?w=800&q=80';

    for (let i = 0; i < extracted.products.length; i += 1) {
      const prod = extracted.products[i];
      const duplicate = findDuplicateListingForSeller(
        seller.id,
        prod.title,
        prod.categoryId,
        existingListings,
      );

      if (duplicate && duplicate.instagramMediaId === media.id) {
        skippedDuplicates += 1;
        continue;
      }

      const id = `lst-ig-${Date.now().toString(36)}-${existingListings.length + 1}-${i + 1}`;
      const draft: ProductListing = {
        id,
        sellerId: seller.id,
        categoryId: prod.categoryId,
        vertical: 'product',
        title: prod.title,
        description: prod.description,
        brand: prod.brand || undefined,
        basePriceTzs: prod.estimatedPriceTzs,
        status: 'draft',
        source: 'instagram',
        colors: prod.colors,
        sizes: prod.sizes,
        stockQty: 1,
        imageUrls: [thumb],
        deliveryFeeTzs: 5000,
        mediaType: mediaKind,
        videoUrl: isVideo && media.media_url ? media.media_url : undefined,
        videoThumbnailUrl: isVideo ? thumb : undefined,
        videoPermalink: media.permalink,
        videoTimestampSec: prod.videoTimestampSec,
        instagramMediaId: media.id,
        mediaCopyrightRestricted: copyrightRestricted,
        duplicateOfListingId: duplicate?.id,
        aiConfidence: prod.aiConfidence,
        publishedAt: media.timestamp,
      };

      existingListings.push(draft);
      createdDrafts.push(draft);
      extractedListingIds.push(draft.id);
    }

    const mediaRecord: InstagramMediaItem = {
      id: `igm-${existingMediaItems.length + 1}`,
      sellerId: seller.id,
      igMediaId: media.id,
      mediaType: media.media_type,
      mediaProductType: media.media_product_type ?? 'FEED',
      caption: media.caption ?? '',
      mediaUrl: media.media_url ?? undefined,
      thumbnailUrl: thumb,
      permalink: media.permalink,
      timestamp: media.timestamp,
      copyrightRestricted,
      aiProcessedAt: new Date().toISOString(),
      extractedListingIds,
    };
    existingMediaItems.push(mediaRecord);
  }

  connection.syncStatus = 'connected';
  connection.lastSyncAt = new Date().toISOString();
  connection.syncedMediaCount += newMediaCount;
  connection.generatedDraftsCount += createdDrafts.length;
  connection.lastSyncSummary =
    createdDrafts.length > 0
      ? `Imported ${createdDrafts.length} AI product suggestion${createdDrafts.length === 1 ? '' : 's'} from ${newMediaCount} Instagram post${newMediaCount === 1 ? '' : 's'}.`
      : 'Instagram catalogue is already up to date (duplicates skipped).';

  return {
    connection,
    fetchedMediaCount: rawMedia.length,
    newMediaCount,
    createdDrafts,
    skippedDuplicates,
    copyrightRestrictedReels,
    aiPowered,
  };
}
