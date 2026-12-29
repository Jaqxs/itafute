import crypto from 'node:crypto';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  analyzeHiiQueryWithAI,
  analyzeProductImageWithAI,
  isOpenAiEnabled,
  loadRootEnvIfPresent,
  scoreVisualMatch,
  verifyAndRankListingsWithAI,
} from './ai.ts';
import {
  indexerStatus,
  runTanzaniaCatalogIndexPass,
  startBackgroundCatalogIndexer,
} from './catalogIndexer.ts';
import { detectServiceIntent, isServiceCategory, parseHiiQuery } from './hiiParser.ts';
import {
  buildSocialSearchLinks,
  computeRelevanceAndTier,
  detectProductFamily,
  getSearchProvidersHealth,
  isBroadCategoryQuery,
  LIVE_SOURCES_LIST,
  searchLiveDarVendors,
  searchLiveDarVendorsBundle,
  searchLiveTanzaniaServices,
  type LiveVendorMatch,
} from './liveSearch.ts';
import {
  buildInstagramOAuthUrl,
  createInstagramConnectionRecord,
  isMetaOAuthConfigured,
  META_REQUIRED_SCOPES,
  refreshConnectionToken,
  syncInstagramCatalogForSeller,
  verifyMetaWebhookSignature,
  type RawInstagramMedia,
} from './instagramSync.ts';
import { handleCreatorRoutes } from './creatorRoutes.ts';
import {
  handleOrderProtectionRoutes,
  reconcileOrdersAndReminders,
  resolveRequestedDeliverySchedule,
} from './orderWorkflow.ts';
import {
  applySellerProfileFields,
  handleServiceDirectoryRoutes,
  matchQueryToProfessions,
} from './serviceDirectoryRoutes.ts';
import { paymentGateway } from './payments.ts';
import { rankAndDiversifyFeed } from './rankingEngine.ts';
import {
  auditLogs,
  creatorFollows,
  creators,
  customerAccounts,
  customers,
  getStoreHealth,
  initStore,
  instagramConnections,
  instagramMediaItems,
  listings,
  orders,
  productRequests,
  providerReviews,
  riders,
  saveStore,
  sellerAccounts,
  sellerOffers,
  sellers,
  serviceBookings,
  shopFollows,
} from './store.ts';
import {
  listRecipientNotifications,
  markNotificationsRead,
  normalizePhoneKey,
  notifyRecipient,
  registerPushDevice,
} from './notifications.ts';
import type {
  CustomerProfile,
  DeliverySchedulePreset,
  DiscoveryFeedResponse,
  DiscoveryListingItem,
  DiscoveryVideoItem,
  Order,
  OrderDeliveryMethod,
  OrderLineItem,
  PaymentMethod,
  ProductListing,
  SellerProfile,
  ShopFollow,
  ServiceBooking,
  ServiceBookingStatus,
  ServiceLocationMode,
} from '../../../packages/shared/src/types.ts';

loadRootEnvIfPresent();

function json(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  });
  res.end(JSON.stringify(body));
}

async function readRawBody(req: http.IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

async function readBody<T = Record<string, unknown>>(req: http.IncomingMessage): Promise<T> {
  const raw = (await readRawBody(req)).trim();
  return raw ? (JSON.parse(raw) as T) : ({} as T);
}

function normalizeTzPhone(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.startsWith('0') && digits.length >= 10) return `255${digits.slice(1)}`;
  if (digits.startsWith('255')) return digits;
  return digits;
}

function settleOrderPaid(order: Order): void {
  order.paymentStatus = 'paid';
  order.payoutStatus = 'held_in_escrow';
  order.fulfillmentStatus = order.fulfillmentStatus ?? 'new_order';

  const isBoda = (order.deliveryMethod ?? 'boda') === 'boda';
  const matchedRider = isBoda
    ? (riders.find((r) => r.isOnline && r.verificationStatus === 'verified' && r.district === order.sellerDistrict) ??
      riders.find((r) => r.isOnline && r.verificationStatus === 'verified'))
    : undefined;

  if (matchedRider) {
    order.rider = matchedRider;
    order.etaMinutes = order.sellerDistrict === order.deliveryDistrict ? 35 : 55;
    order.status = 'rider_assigned';
    notifyRecipient({
      recipientRole: 'rider',
      recipientId: matchedRider.id,
      recipientPhone: matchedRider.phone,
      type: 'rider_assigned',
      title: `Delivery Assigned (${order.id.toUpperCase()})`,
      body: `${order.sellerName} (${order.sellerDistrict}) → ${order.deliveryDistrict}: ${order.listingTitle} × ${order.quantity}.`,
      entityId: order.id,
    });
  } else {
    order.status = 'paid';
  }
  order.updatedAt = new Date().toISOString();

  notifyRecipient({
    recipientRole: 'seller',
    recipientId: order.sellerId,
    type: 'order_update',
    title: `Payment Confirmed: ${order.id.toUpperCase()}`,
    body: `TZS ${order.totalTzs.toLocaleString('en-US')} paid & protected for ${order.listingTitle} (Requested: ${order.requestedDeliveryLabel || 'ASAP'}).`,
    entityId: order.id,
  });
  notifyRecipient({
    recipientRole: 'customer',
    recipientId: order.customerId || '',
    recipientPhone: order.customerPhone,
    type: 'order_update',
    title: `Payment Protected (${order.id.toUpperCase()})`,
    body: order.rider
      ? `ITAFUTE Boda ${order.rider.fullName} (${order.rider.plateNumber}) is assigned — ETA ~${order.etaMinutes} mins.`
      : `Your payment of TZS ${order.totalTzs.toLocaleString('en-US')} is safeguarded under ITAFUTE Buyer Protection.`,
    entityId: order.id,
  });
}

function hashSellerPin(pin: string, salt: string): string {
  return crypto.scryptSync(pin, salt, 32).toString('hex');
}

function verifySellerPin(pin: string, salt: string, expectedHash: string): boolean {
  const actual = hashSellerPin(pin, salt);
  if (actual.length !== expectedHash.length) return false;
  return crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expectedHash));
}

function issueSellerToken(sellerId: string): string {
  const secret = process.env.JWT_SECRET?.trim() || 'itafute-dev-jwt-secret';
  const payload = Buffer.from(JSON.stringify({ sellerId, role: 'seller', iat: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function issueCustomerToken(customerId: string): string {
  const secret = process.env.JWT_SECRET?.trim() || 'itafute-dev-jwt-secret';
  const payload = Buffer.from(JSON.stringify({ customerId, role: 'customer', iat: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function recordAudit(actorId: string, action: string, entityType: string, entityId: string) {
  auditLogs.push({
    id: `aud-${auditLogs.length + 1}`,
    actorId,
    action,
    entityType,
    entityId,
    createdAt: new Date().toISOString(),
  });
  saveStore();
}

async function applyGeminiPrecisionFilter(
  userQuery: string,
  candidates: LiveVendorMatch[],
): Promise<LiveVendorMatch[]> {
  if (!userQuery.trim() || candidates.length === 0) return candidates;
  const broad = isBroadCategoryQuery(userQuery);
  const batch = candidates.slice(0, broad ? 36 : 24);
  const decisions = await verifyAndRankListingsWithAI(
    userQuery,
    batch.map((c) => ({
      id: c.listing.id,
      title: c.listing.title,
      priceTzs: c.listing.basePriceTzs,
      store: c.listing.sourceLabel ?? c.seller.shopName,
      district: c.seller.district,
      condition: c.listing.condition,
      description: c.listing.description,
    })),
  );

  if (decisions.size === 0) return batch;

  const isServiceBatch = batch.some((c) => c.listing.vertical === 'service');
  const verified: LiveVendorMatch[] = [];
  const minScore = isServiceBatch ? 62 : broad ? 65 : 78;
  for (const item of batch) {
    const decision = decisions.get(item.listing.id);
    if (!decision) {
      // Candidates outside Gemini's 20-item window keep only high-confidence deterministic exact matches
      if (item.listing.matchTier === 'exact' && (item.listing.relevanceScore ?? 0) >= 0.9) {
        verified.push(item);
      }
      continue;
    }
    if (decision.verdict === 'reject' || decision.matchScore < minScore) continue;
    verified.push({
      ...item,
      listing: {
        ...item.listing,
        matchTier: decision.verdict === 'exact' && decision.matchScore >= (broad || isServiceBatch ? 85 : 90) ? 'exact' : 'close',
        aiMatchScore: decision.matchScore,
        aiMatchReason: decision.matchReason,
      },
    });
  }

  if (verified.length === 0 && isServiceBatch) {
    return batch.filter((c) => c.listing.vertical === 'service').slice(0, 12);
  }

  return verified.sort((a, b) => {
    const tierA = a.listing.matchTier === 'exact' ? 0 : 1;
    const tierB = b.listing.matchTier === 'exact' ? 0 : 1;
    if (tierA !== tierB) return tierA - tierB;
    const scoreDiff = (b.listing.aiMatchScore ?? 0) - (a.listing.aiMatchScore ?? 0);
    if (Math.abs(scoreDiff) >= 10) return scoreDiff;
    const priceA = a.listing.basePriceTzs > 0 ? a.listing.basePriceTzs : Number.MAX_SAFE_INTEGER;
    const priceB = b.listing.basePriceTzs > 0 ? b.listing.basePriceTzs : Number.MAX_SAFE_INTEGER;
    return priceA - priceB;
  });
}

export function createApiServer() {
  return http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') return json(res, 204, {});

    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname;

    try {
      if (req.method === 'GET' && path === '/api/v1/health') {
        return json(res, 200, {
          status: 'ok',
          service: 'itafute-api',
          phase: 2,
          aiConfigured: isOpenAiEnabled(),
          storage: getStoreHealth(),
          searchProviders: getSearchProvidersHealth(),
        });
      }

      // ITAFUTE Creator Marketplace & Creator Studio routes
      if (await handleCreatorRoutes(req, res, url)) {
        return;
      }

      // ITAFUTE Marketplace Order Management, Delivery Scheduling, Bus Parcels & Buyer/Seller Protection
      if (await handleOrderProtectionRoutes(req, res, url)) {
        return;
      }

      // ITAFUTE Dynamic Services & Professionals Directory, Problem Matcher & Admin Categories
      if (await handleServiceDirectoryRoutes(req, res, url)) {
        return;
      }

      // Product Search + Filters + Sorting (Local shops + Real-Time Web/Marketplace Vendors)
      if (req.method === 'GET' && path === '/api/v1/search') {
        const q = (url.searchParams.get('q') ?? '').trim();
        const qLower = q.toLowerCase();
        const maxPrice = Number(url.searchParams.get('maxPrice') ?? 0) || undefined;
        const district = (url.searchParams.get('district') ?? '').trim();
        const category = (url.searchParams.get('category') ?? '').trim();
        const vertical = (url.searchParams.get('vertical') ?? '').trim().toLowerCase();
        const sort = url.searchParams.get('sort') ?? 'price_asc';
        const recentCategories = (url.searchParams.get('recentCategories') ?? '')
          .split(',')
          .map((c) => c.trim().toLowerCase())
          .filter(Boolean);
        const recentQueries = (url.searchParams.get('recentQueries') ?? '')
          .split(',')
          .map((x) => x.trim().toLowerCase())
          .filter(Boolean);
        const recentBrands = (url.searchParams.get('recentBrands') ?? '')
          .split(',')
          .map((b) => b.trim().toLowerCase())
          .filter(Boolean);
        const followerKey = (url.searchParams.get('followerKey') ?? '').trim();
        const followedShopIdsParam = (url.searchParams.get('followedShopIds') ?? '')
          .split(',')
          .map((id) => id.trim())
          .filter(Boolean);

        const followedSellerIds = new Set<string>(followedShopIdsParam);
        if (followerKey) {
          for (const f of shopFollows) {
            if (f.followerKey === followerKey) followedSellerIds.add(f.sellerId);
          }
        }

        const parsedSearch = q ? parseHiiQuery(q) : null;
        const broadSearch = q ? isBroadCategoryQuery(q) : false;
        const queryFamily = q ? detectProductFamily(q) : null;
        const problemDiagnosis = q ? matchQueryToProfessions(q) : null;
        const diagnosedProfIds = new Set(problemDiagnosis?.matchedProfessions.map((p) => p.id) ?? []);

        const localMatched = listings
          .filter((l) => l.status === 'active' && !l.sellerId.startsWith('idx-'))
          .map((l) => ({ listing: l, seller: sellers.find((s) => s.id === l.sellerId)! }))
          .map(({ listing, seller }) => {
            if (!seller || seller.id.startsWith('idx-')) return null;
            if ((vertical === 'product' || vertical === 'service') && (listing.vertical ?? 'product') !== vertical) {
              return null;
            }
            if (category && listing.categoryId.toLowerCase() !== category.toLowerCase()) return null;
            if (maxPrice && listing.basePriceTzs > maxPrice) return null;
            if (district) {
              const dLow = district.toLowerCase();
              const distHit =
                seller.district.toLowerCase() === dLow ||
                seller.region?.toLowerCase() === dLow ||
                seller.districtName?.toLowerCase() === dLow ||
                seller.ward?.toLowerCase() === dLow ||
                (seller.areasCovered ?? []).some((a) => a.toLowerCase().includes(dLow));
              if (!distHit) return null;
            }
            if (!qLower) {
              return { listing: { ...listing, matchTier: 'exact' as const, relevanceScore: 1 }, seller };
            }

            // Problem-to-Profession & Swahili/Fundi alias match for registered professionals
            // Skip when the query is a plain physical product query (e.g. "laptop", "shoes")
            if (
              diagnosedProfIds.size > 0 &&
              !broadSearch &&
              !queryFamily &&
              (listing.vertical === 'service' || seller.businessType === 'service') &&
              (seller.professionIds ?? []).some((pid) => diagnosedProfIds.has(pid))
            ) {
              return {
                listing: { ...listing, matchTier: 'exact' as const, relevanceScore: 0.96 },
                seller,
              };
            }

            const hay = `${listing.title} ${listing.description} ${listing.brand ?? ''} ${listing.categoryId} ${listing.colors.join(' ')} ${seller.shopName}`;
            const directHit = hay.toLowerCase().includes(qLower);
            const rel = computeRelevanceAndTier(
              q,
              `${listing.title} ${listing.brand ?? ''}`.trim(),
              `${listing.description} ${listing.categoryId} ${listing.colors.join(' ')}`,
            );

            // Strict broad-term match: require the listing's TITLE product family to match the query's product family
            // (so searching "laptop" never returns phones/TVs/headphones just because they share categoryId "electronics")
            const listingTitleFamily = detectProductFamily(`${listing.title} ${listing.brand ?? ''}`);
            const broadCategoryHit =
              broadSearch &&
              Boolean(queryFamily) &&
              listingTitleFamily === queryFamily;

            if (rel.matchTier !== 'drop') {
              return {
                listing: { ...listing, matchTier: rel.matchTier, relevanceScore: rel.relevanceScore },
                seller,
              };
            }
            if (broadCategoryHit) {
              return {
                listing: { ...listing, matchTier: 'exact' as const, relevanceScore: 0.9 },
                seller,
              };
            }
            if (!queryFamily && directHit) {
              return {
                listing: { ...listing, matchTier: 'exact' as const, relevanceScore: 0.88 },
                seller,
              };
            }
            return null;
          })
          .filter((x): x is NonNullable<typeof x> => Boolean(x));

        // Browsing Explore (!q && !serviceCategory) shows ONLY listings from registered ITAFUTE sellers/providers.
        // Actively searching (q is non-empty) OR tapping a Service Category pill also queries live Tanzania Services
        // (for service queries/categories) or live Tanzania Vendors (for product queries) so real-time results always appear.
        const registeredOnly = url.searchParams.get('registeredOnly') === 'true';
        const svcIntent = q ? detectServiceIntent(q) : { isService: false };
        const isServiceSearch =
          vertical === 'service' ||
          svcIntent.isService ||
          (Boolean(problemDiagnosis?.isProblemOrProfessionMatch) && !broadSearch && !queryFamily) ||
          isServiceCategory(category);
        let liveMatched: LiveVendorMatch[] = [];
        let discoveredSocialAccounts: Awaited<ReturnType<typeof searchLiveDarVendorsBundle>>['discoveredSocialAccounts'] = [];
        if (!registeredOnly && (q || isServiceCategory(category)) && (isServiceSearch || localMatched.length === 0)) {
          const resolvedSvcCat =
            svcIntent.category || (isServiceCategory(category) ? category : undefined);
          const liveBundle = isServiceSearch
            ? await searchLiveTanzaniaServices({
              query: q || resolvedSvcCat?.replace(/_/g, ' ') || 'services',
              category: resolvedSvcCat,
              district: district || undefined,
              limit: 24,
            })
            : await searchLiveDarVendorsBundle({
              query: q,
              matchAgainst: q,
              maxPriceTzs: maxPrice,
              district: district || undefined,
              category: category || undefined,
              limit: 48,
            });
          liveMatched = q
            ? await applyGeminiPrecisionFilter(q, liveBundle.matches)
            : liveBundle.matches;
          discoveredSocialAccounts = liveBundle.discoveredSocialAccounts;
        }

        let matched = [...localMatched, ...liveMatched].filter((m) => {
          if (!q) return true;
          if (isServiceSearch) return (m.listing.vertical ?? 'product') === 'service';
          const rel = 'relevanceScore' in m.listing ? (m.listing.relevanceScore ?? 0.8) : 0.8;
          return rel >= 0.6;
        });

        if (sort === 'recommended') {
          matched = rankAndDiversifyFeed(matched, {
            district: district || undefined,
            recentCategories,
            recentQueries,
            recentBrands,
            maxPerShop: 2,
            limit: 48,
          });
        } else {
          matched.sort((a, b) => {
            if (q) {
              const tierA = 'matchTier' in a.listing && a.listing.matchTier === 'close' ? 1 : 0;
              const tierB = 'matchTier' in b.listing && b.listing.matchTier === 'close' ? 1 : 0;
              if (tierA !== tierB) return tierA - tierB;
            }
            if (sort === 'price_desc') return b.listing.basePriceTzs - a.listing.basePriceTzs;
            const pA = a.listing.basePriceTzs > 0 ? a.listing.basePriceTzs : Number.MAX_SAFE_INTEGER;
            const pB = b.listing.basePriceTzs > 0 ? b.listing.basePriceTzs : Number.MAX_SAFE_INTEGER;
            return pA - pB;
          });
        }

        return json(res, 200, {
          count: matched.length,
          results: matched,
          sourcesSearched: registeredOnly
            ? ['ITAFUTE Sellers, Services & Creators']
            : LIVE_SOURCES_LIST,
          socialLinks: !registeredOnly && q ? buildSocialSearchLinks(q, [], [], discoveredSocialAccounts) : [],
        });
      }

      // ITAFUTE HII Natural-Language Assistant (Gemini AI + Real-Time Vendor Search & Price Comparison)
      if (req.method === 'POST' && path === '/api/v1/hii/query') {
        const body = await readBody<{ query: string }>(req);
        const rawQuery = (body.query ?? '').trim();
        const activeListings = listings.filter((l) => l.status === 'active');
        const ai = await analyzeHiiQueryWithAI(rawQuery, activeListings, sellers);
        const { parsed, brief } = ai;

        const semanticIds = new Set(ai.matchedListingIds);
        const isServiceSearch =
          brief?.vertical === 'service' ||
          isServiceCategory(parsed.category) ||
          detectServiceIntent(rawQuery).isService;
        const hiiQueryFamily = detectProductFamily(rawQuery);
        const hiiIsBroad = isBroadCategoryQuery(rawQuery);
        const localMatches = activeListings
          .filter((l) => {
            if (isServiceSearch && l.vertical !== 'service') return false;
            if (!isServiceSearch && l.vertical === 'service') return false;
            if (semanticIds.size > 0 && semanticIds.has(l.id)) return true;
            if (parsed.category && l.categoryId !== parsed.category) return false;
            if (parsed.color && !l.colors.includes(parsed.color)) return false;
            if (parsed.maxPriceTzs && l.basePriceTzs > parsed.maxPriceTzs) return false;
            if (parsed.district) {
              const seller = sellers.find((s) => s.id === l.sellerId);
              if (
                seller &&
                seller.district.toLowerCase() !== parsed.district.toLowerCase() &&
                seller.ward?.toLowerCase() !== parsed.district.toLowerCase()
              ) {
                return false;
              }
            }
            if (!isServiceSearch && hiiIsBroad && hiiQueryFamily) {
              const lf = detectProductFamily(`${l.title} ${l.description} ${l.categoryId}`);
              if (lf && lf !== hiiQueryFamily) return false;
            }
            return true;
          })
          .map((l) => ({
            listing: { ...l, matchTier: 'exact' as const, relevanceScore: 0.95 },
            seller: sellers.find((s) => s.id === l.sellerId)!,
          }))
          .filter((entry) => Boolean(entry.seller));

        // Build clean live search query from Gemini's structured extraction
        const searchTerm =
          (brief?.brand && brief?.itemName && !brief.itemName.toLowerCase().includes(brief.brand.toLowerCase())
            ? `${brief.brand} ${brief.itemName}`
            : brief?.itemName) ||
          parsed.keywords.slice(0, 3).join(' ') ||
          rawQuery;

        const englishAlt =
          brief?.keywords
            ?.filter((k) => /^[a-z0-9\s-]+$/i.test(k))
            .slice(0, 2)
            .join(' ') || undefined;

        let bundle = isServiceSearch
          ? await searchLiveTanzaniaServices({
            query: rawQuery,
            altQuery: englishAlt || searchTerm,
            category: parsed.category,
            district: brief?.district || parsed.district,
            limit: 20,
          })
          : await searchLiveDarVendorsBundle({
            query: searchTerm,
            altQuery: englishAlt,
            matchAgainst: rawQuery,
            maxPriceTzs: parsed.maxPriceTzs,
            district: brief?.district || parsed.district,
            category: parsed.category,
            limit: 42,
          });

        // If strict district/budget filters returned 0 live listings, broaden search query while STILL matching against full description
        if (!isServiceSearch && bundle.matches.length === 0 && searchTerm) {
          bundle = await searchLiveDarVendorsBundle({
            query: searchTerm,
            altQuery: englishAlt,
            matchAgainst: rawQuery,
            maxPriceTzs: parsed.maxPriceTzs,
            limit: 24,
          });
        }
        if (!isServiceSearch && bundle.matches.length === 0 && (englishAlt || searchTerm)) {
          bundle = await searchLiveDarVendorsBundle({
            query: englishAlt || searchTerm.split(/\s+/).slice(0, 2).join(' '),
            matchAgainst: rawQuery,
            limit: 20,
          });
        }

        // Run Gemini's trained Precision Verifier on BOTH Products AND Services to eliminate any general/off-topic items
        const verifiedLive = await applyGeminiPrecisionFilter(rawQuery, bundle.matches);

        const matches = [...localMatches, ...verifiedLive].sort((a, b) => {
          const tierA = 'matchTier' in a.listing && a.listing.matchTier === 'close' ? 1 : 0;
          const tierB = 'matchTier' in b.listing && b.listing.matchTier === 'close' ? 1 : 0;
          if (tierA !== tierB) return tierA - tierB;
          return a.listing.basePriceTzs - b.listing.basePriceTzs;
        });

        const prices = matches.map((m) => m.listing.basePriceTzs).filter((p) => p > 0);
        const trustScores = matches
          .map((m) => ('authenticityScore' in m.listing ? (m.listing.authenticityScore ?? 0) : 0))
          .filter((s) => s > 0);
        const priceSummary =
          prices.length > 0
            ? {
              lowestTzs: Math.min(...prices),
              highestTzs: Math.max(...prices),
              vendorCount: matches.length,
              averageAuthenticity:
                trustScores.length > 0
                  ? Math.round(trustScores.reduce((a, b) => a + b, 0) / trustScores.length)
                  : undefined,
            }
            : undefined;

        const extractedHandles = matches
          .map((m) => m.seller.instagramHandle)
          .filter((h): h is string => Boolean(h));

        return json(res, 200, {
          parsed,
          brief,
          assistantMessage: ai.assistantMessage,
          aiPowered: ai.aiPowered,
          matches,
          priceSummary,
          sourcesSearched: LIVE_SOURCES_LIST,
          socialLinks: buildSocialSearchLinks(
            searchTerm,
            extractedHandles,
            brief?.instagramSearchQueries ?? [],
            bundle.discoveredSocialAccounts,
          ),
          suggestProductRequest: matches.length === 0,
        });
      }

      // Image Search (Gemini Vision + Real-Time Vendor Discovery)
      if (req.method === 'POST' && path === '/api/v1/search/image') {
        const body = await readBody<{
          categoryHint?: string;
          imageUri?: string;
          imageBase64?: string;
        }>(req);

        const activeListings = listings.filter((l) => l.status === 'active');
        const vision = await analyzeProductImageWithAI(body, activeListings, sellers);

        const localFiltered = activeListings.filter(
          (l) => !vision.detectedCategory || l.categoryId === vision.detectedCategory,
        );
        const localPool = localFiltered.length > 0 ? localFiltered : activeListings;

        const visionSearchTerm =
          vision.brief?.itemName ||
          vision.keywords.slice(0, 2).join(' ') ||
          body.categoryHint ||
          '';

        const liveMatches = visionSearchTerm
          ? await searchLiveDarVendors({
            query: visionSearchTerm,
            category: vision.detectedCategory,
            limit: 10,
          })
          : [];

        const combinedPool = [
          ...localPool
            .map((l) => {
              const seller = sellers.find((s) => s.id === l.sellerId);
              return seller ? { listing: l, seller } : null;
            })
            .filter((x): x is { listing: ProductListing; seller: SellerProfile } => x !== null),
          ...liveMatches,
        ];

        const ranked = combinedPool
          .map(({ listing, seller }) => ({
            listing,
            seller,
            similarityScore: vision.aiPowered ? scoreVisualMatch(listing, seller, vision) : 0,
          }))
          .sort((a, b) => b.similarityScore - a.similarityScore);

        const results = ranked.map((entry, idx) => ({
          listing: entry.listing,
          seller: entry.seller,
          matchType: (idx === 0 ? 'verified_identical' : 'visually_similar') as
            | 'verified_identical'
            | 'visually_similar',
          similarityScore: vision.aiPowered
            ? entry.similarityScore
            : idx === 0
              ? 0.98
              : 0.84,
        }));

        return json(res, 200, {
          results,
          brief: vision.brief,
          aiPowered: vision.aiPowered,
          aiSummary: vision.summary,
          detectedCategory: vision.detectedCategory,
          sourcesSearched: LIVE_SOURCES_LIST,
          socialLinks: buildSocialSearchLinks(visionSearchTerm),
        });
      }

      // Seller Auth: Register New Shop or Service Provider with Phone + PIN
      if (req.method === 'POST' && path === '/api/v1/seller/auth/register') {
        const body = await readBody<
          Partial<SellerProfile> & {
            shopName: string;
            district: string;
            ward?: string;
            whatsappNumber: string;
            instagramHandle?: string;
            returnPolicy?: string;
            businessType?: 'product' | 'service';
            pin: string;
          }
        >(req);

        const shopName = body.shopName?.trim();
        const phoneNormalized = normalizeTzPhone(body.whatsappNumber ?? '');
        const pin = String(body.pin ?? '').trim();

        if (!shopName || phoneNormalized.length < 9 || pin.length < 4) {
          return json(res, 400, {
            error: 'Shop name, valid phone/WhatsApp number, and a 4+ digit PIN are required.',
          });
        }

        const existingAcc = sellerAccounts.find((a) => a.phoneNormalized === phoneNormalized);
        if (existingAcc) {
          return json(res, 409, {
            error: 'This phone number already has a registered shop. Please Sign In instead.',
          });
        }

        const slug = shopName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
        const seller: SellerProfile = {
          id: `sel-${Date.now().toString(36)}-${sellers.length + 1}`,
          shopName,
          slug: slug || `shop-${sellers.length + 1}`,
          businessType: body.businessType === 'service' ? 'service' : 'product',
          region: body.region?.trim() || body.district?.trim() || 'Dar es Salaam',
          district: body.district?.trim() || 'Dar es Salaam',
          ward: body.ward?.trim() || undefined,
          instagramHandle: body.instagramHandle?.trim() || undefined,
          whatsappNumber: body.whatsappNumber.trim(),
          verificationStatus: 'pending',
          ratingAvg: 5.0,
          returnPolicy: body.returnPolicy?.trim() || '7-day exchange for unused items with receipt',
        };
        sellers.push(seller);
        applySellerProfileFields(seller, body);

        const pinSalt = crypto.randomBytes(16).toString('hex');
        const pinHash = hashSellerPin(pin, pinSalt);
        sellerAccounts.push({
          id: `sacc-${sellerAccounts.length + 1}`,
          sellerId: seller.id,
          phoneNormalized,
          pinSalt,
          pinHash,
          createdAt: new Date().toISOString(),
        });

        recordAudit(seller.id, 'REGISTER_SELLER_ACCOUNT', 'seller', seller.id);
        return json(res, 201, {
          seller,
          token: issueSellerToken(seller.id),
        });
      }

      // Seller Auth: Sign In with Phone + PIN to access own shop
      if (req.method === 'POST' && path === '/api/v1/seller/auth/login') {
        const body = await readBody<{ phone: string; pin: string }>(req);
        const phoneNormalized = normalizeTzPhone(body.phone ?? '');
        const pin = String(body.pin ?? '').trim();

        if (phoneNormalized.length < 9 || pin.length < 4) {
          return json(res, 400, { error: 'Enter your phone number and PIN.' });
        }

        const account = sellerAccounts.find((a) => a.phoneNormalized === phoneNormalized);
        if (!account) {
          return json(res, 404, { error: 'No shop found for this phone number. Register your shop first.' });
        }
        if (!verifySellerPin(pin, account.pinSalt, account.pinHash)) {
          return json(res, 401, { error: 'Incorrect PIN. Please try again.' });
        }

        const seller = sellers.find((s) => s.id === account.sellerId);
        if (!seller) {
          return json(res, 404, { error: 'Shop profile not found.' });
        }

        return json(res, 200, {
          seller,
          token: issueSellerToken(seller.id),
        });
      }

      // Seller In-App Storefront (Complete Shop Details + Products, Services, Categories, Reels, Reviews, Stats & Follow State)
      const storefrontMatch = path.match(/^\/api\/v1\/sellers\/([^/]+)\/storefront$/);
      if (req.method === 'GET' && storefrontMatch) {
        const sellerId = storefrontMatch[1];
        const seller = sellers.find((s) => s.id === sellerId);
        if (!seller) return json(res, 404, { error: 'Seller shop not found' });

        const followerKey = (url.searchParams.get('followerKey') ?? '').trim();
        const shopListings = listings.filter((l) => l.sellerId === seller.id && l.status === 'active');
        const products = shopListings.filter((l) => (l.vertical ?? 'product') !== 'service');
        const services = shopListings.filter((l) => l.vertical === 'service');

        // Build dynamic category breakdown from the shop's own active listings
        const catCounts = new Map<string, number>();
        for (const item of shopListings) {
          const cid = item.categoryId || 'general';
          catCounts.set(cid, (catCounts.get(cid) ?? 0) + 1);
        }
        const categories = Array.from(catCounts.entries())
          .map(([id, count]) => ({ id, count }))
          .sort((a, b) => b.count - a.count);

        const featuredProducts = [...products]
          .sort((a, b) => {
            const sa = (a.isSponsored ? 100 : 0) + (a.trendingScore ?? 0) + (a.imageUrls.length > 0 ? 10 : 0);
            const sb = (b.isSponsored ? 100 : 0) + (b.trendingScore ?? 0) + (b.imageUrls.length > 0 ? 10 : 0);
            return sb - sa;
          })
          .slice(0, 6);

        const reviews = providerReviews
          .filter((r) => r.sellerId === seller.id)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

        const followers = shopFollows.filter((f) => f.sellerId === seller.id);
        const isFollowing = followerKey ? followers.some((f) => f.followerKey === followerKey) : false;

        const completedOrdersCount = orders.filter(
          (o) => o.sellerId === seller.id && (o.fulfillmentStatus === 'completed' || o.status === 'delivered'),
        ).length;

        const shopReels = instagramMediaItems
          .filter((m) => m.sellerId === seller.id && (m.thumbnailUrl || m.mediaUrl))
          .slice(0, 12);

        const enrichedSeller: SellerProfile = {
          ...seller,
          reviewsCount: reviews.length,
          itafuteFollowersCount: followers.length,
        };

        return json(res, 200, {
          seller: enrichedSeller,
          products,
          services,
          featuredProducts,
          categories,
          reviews,
          reels: shopReels,
          isFollowing,
          totalListings: shopListings.length,
          stats: {
            totalProducts: products.length,
            totalServices: services.length,
            totalOrdersCompleted: completedOrdersCount,
            followersCount: followers.length,
            reviewsCount: reviews.length,
            ratingAvg: seller.ratingAvg,
            categoriesCount: categories.length,
          },
        });
      }

      // Toggle Follow / Unfollow a Seller Shop on ITAFUTE
      const shopFollowMatch = path.match(/^\/api\/v1\/sellers\/([^/]+)\/follow$/);
      if (req.method === 'POST' && shopFollowMatch) {
        const sellerId = shopFollowMatch[1];
        const seller = sellers.find((s) => s.id === sellerId);
        if (!seller) return json(res, 404, { error: 'Seller shop not found' });

        const body = await readBody<{ followerKey?: string; followerName?: string }>(req);
        const followerKey = body.followerKey?.trim() || 'guest-default';
        const followerName = body.followerName?.trim() || undefined;

        const existingIdx = shopFollows.findIndex(
          (f) => f.sellerId === seller.id && f.followerKey === followerKey,
        );
        let following = false;
        if (existingIdx >= 0) {
          shopFollows.splice(existingIdx, 1);
          following = false;
        } else {
          const follow: ShopFollow = {
            id: `sflw-${Date.now().toString(36)}-${shopFollows.length + 1}`,
            sellerId: seller.id,
            followerKey,
            followerName,
            createdAt: new Date().toISOString(),
          };
          shopFollows.push(follow);
          following = true;
          notifyRecipient({
            recipientRole: 'seller',
            recipientId: seller.id,
            recipientPhone: seller.whatsappNumber,
            type: 'order_update',
            title: 'New Shop Follower',
            body: `${followerName || 'An ITAFUTE shopper'} started following ${seller.shopName}.`,
            entityId: seller.id,
          });
        }

        const followersCount = shopFollows.filter((f) => f.sellerId === seller.id).length;
        seller.itafuteFollowersCount = followersCount;
        saveStore();
        return json(res, 200, { following, followersCount });
      }

      // List Registered Sellers (excludes external auto-indexed web stores; supports ?status=pending|verified|suspended)
      if (req.method === 'GET' && path === '/api/v1/sellers') {
        const statusFilter = url.searchParams.get('status')?.trim().toLowerCase();
        const registeredOnly = sellers.filter((s) => !s.id.startsWith('idx-'));
        const filtered = statusFilter
          ? registeredOnly.filter((s) => s.verificationStatus.toLowerCase() === statusFilter)
          : registeredOnly;
        return json(res, 200, { sellers: filtered });
      }

      // Register Real Seller & Create Real Listing
      if (req.method === 'POST' && path === '/api/v1/sellers') {
        const body = await readBody<Partial<SellerProfile>>(req);
        if (!body.shopName || !body.whatsappNumber || !body.district) {
          return json(res, 400, { error: 'shopName, district, and whatsappNumber are required' });
        }
        const created: SellerProfile = {
          id: `sel-${sellers.length + 1}`,
          shopName: body.shopName.trim(),
          slug: body.shopName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          businessType: body.businessType === 'service' ? 'service' : 'product',
          region: body.region?.trim() || body.district.trim(),
          district: body.district.trim(),
          ward: body.ward?.trim(),
          instagramHandle: body.instagramHandle?.trim(),
          whatsappNumber: body.whatsappNumber.trim(),
          verificationStatus: body.verificationStatus ?? 'pending',
          ratingAvg: body.ratingAvg ?? 5.0,
          returnPolicy: body.returnPolicy?.trim(),
        };
        sellers.push(created);
        applySellerProfileFields(created, body);
        recordAudit(created.id, 'REGISTER_SELLER', 'seller', created.id);
        return json(res, 201, { seller: created });
      }

      // Update Seller / Service Provider Profile
      if (req.method === 'PATCH' && /^\/api\/v1\/sellers\/[^/]+$/.test(path)) {
        const sellerId = path.split('/')[4];
        const seller = sellers.find((s) => s.id === sellerId);
        if (!seller) return json(res, 404, { error: 'Seller not found' });
        const body = await readBody<Partial<SellerProfile>>(req);
        if (typeof body.shopName === 'string' && body.shopName.trim()) {
          seller.shopName = body.shopName.trim();
          seller.slug = seller.shopName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        }
        if (typeof body.district === 'string' && body.district.trim()) seller.district = body.district.trim();
        if (typeof body.ward === 'string') seller.ward = body.ward.trim() || undefined;
        if (typeof body.whatsappNumber === 'string' && body.whatsappNumber.trim()) {
          seller.whatsappNumber = body.whatsappNumber.trim();
        }
        if (typeof body.instagramHandle === 'string') seller.instagramHandle = body.instagramHandle.trim() || undefined;
        if (typeof body.returnPolicy === 'string') seller.returnPolicy = body.returnPolicy.trim() || undefined;
        if (body.businessType === 'product' || body.businessType === 'service') {
          seller.businessType = body.businessType;
        }
        applySellerProfileFields(seller, body);
        recordAudit(seller.id, 'UPDATE_SELLER_PROFILE', 'seller', seller.id);
        return json(res, 200, { seller });
      }

      // List Offers Submitted by a Specific Seller
      if (req.method === 'GET' && /^\/api\/v1\/seller\/[^/]+\/offers$/.test(path)) {
        const sellerId = path.split('/')[4];
        const offers = sellerOffers.filter((o) => o.sellerId === sellerId);
        return json(res, 200, { sellerId, offers });
      }

      // List Listings (supports ?sellerId=...&status=active|draft|paused)
      if (req.method === 'GET' && path === '/api/v1/listings') {
        const sellerId = url.searchParams.get('sellerId')?.trim();
        const statusFilter = url.searchParams.get('status')?.trim();
        const filtered = listings.filter((l) => {
          if (sellerId && l.sellerId !== sellerId) return false;
          if (statusFilter && l.status !== statusFilter) return false;
          return true;
        });
        return json(res, 200, { listings: filtered });
      }

      // Product Detail Recommended Products:
      // Priority 1: Matching/similar products from the SAME shop
      // Priority 2: Matching products from OTHER shops sharing the same criteria
      if (req.method === 'GET' && /^\/api\/v1\/listings\/[^/]+\/recommended$/.test(path)) {
        const listingId = decodeURIComponent(path.split('/')[4]);
        const target = listings.find((l) => l.id === listingId);

        const targetTitle = (target?.title ?? url.searchParams.get('title') ?? '').trim();
        const targetCategory = (target?.categoryId ?? url.searchParams.get('categoryId') ?? '').trim().toLowerCase();
        const targetSellerId = (target?.sellerId ?? url.searchParams.get('sellerId') ?? '').trim();
        const targetBrand = (target?.brand ?? url.searchParams.get('brand') ?? '').trim().toLowerCase();
        const targetVertical = target?.vertical ?? 'product';
        const targetGroup = target?.canonicalGroupId?.trim();
        const targetPrice = target?.basePriceTzs ?? Number(url.searchParams.get('basePriceTzs') ?? 0);
        const targetColors = new Set((target?.colors ?? []).map((c) => c.toLowerCase()));
        const targetSizes = new Set((target?.sizes ?? []).map((s) => s.toLowerCase()));

        const STOP_WORDS = new Set([
          'the', 'and', 'for', 'with', 'from', 'new', 'original', 'best', 'quality', 'size', 'color',
        ]);
        const tokenize = (text: string): Set<string> =>
          new Set(
            text
              .toLowerCase()
              .replace(/[^a-z0-9\s]/g, ' ')
              .split(/\s+/)
              .filter((w) => w.length >= 3 && !STOP_WORDS.has(w)),
          );
        const targetTokens = tokenize(`${targetTitle} ${target?.description ?? ''}`);

        const scoreCandidate = (cand: ProductListing): number => {
          let score = 0;
          if (targetGroup && cand.canonicalGroupId === targetGroup) score += 50;
          if (targetCategory && cand.categoryId.toLowerCase() === targetCategory) score += 35;
          if (targetBrand && cand.brand && cand.brand.toLowerCase() === targetBrand) score += 22;

          const candTokens = tokenize(`${cand.title} ${cand.description}`);
          let sharedTokens = 0;
          for (const tok of targetTokens) {
            if (candTokens.has(tok)) sharedTokens += 1;
          }
          score += Math.min(40, sharedTokens * 12);

          let sharedAttr = 0;
          for (const c of cand.colors) {
            if (targetColors.has(c.toLowerCase())) sharedAttr += 1;
          }
          for (const s of cand.sizes) {
            if (targetSizes.has(s.toLowerCase())) sharedAttr += 1;
          }
          score += Math.min(16, sharedAttr * 8);

          if (targetPrice > 0 && cand.basePriceTzs > 0) {
            const ratio = Math.abs(cand.basePriceTzs - targetPrice) / targetPrice;
            if (ratio <= 0.4) score += 10;
          }
          return score;
        };

        const sameShopScored: Array<{ item: DiscoveryListingItem; score: number }> = [];
        const otherShopsScored: Array<{ item: DiscoveryListingItem; score: number }> = [];

        for (const cand of listings) {
          if (cand.id === listingId) continue;
          if (cand.status !== 'active' || cand.stockQty <= 0) continue;
          if ((cand.vertical ?? 'product') !== targetVertical) continue;

          const seller = sellers.find((s) => s.id === cand.sellerId);
          if (!seller || seller.verificationStatus === 'suspended') continue;

          const criteriaScore = scoreCandidate(cand);
          if (cand.sellerId === targetSellerId && targetSellerId) {
            // Priority 1: Same shop — matching criteria rank highest, followed by other products in this shop
            sameShopScored.push({ item: { listing: cand, seller }, score: criteriaScore });
          } else {
            // Priority 2: Other shops — must match at least one criterion (category, brand, group, or keyword)
            if (criteriaScore >= 24) {
              otherShopsScored.push({ item: { listing: cand, seller }, score: criteriaScore });
            }
          }
        }

        sameShopScored.sort((a, b) => b.score - a.score);
        otherShopsScored.sort((a, b) => b.score - a.score);

        const sameShop = sameShopScored.slice(0, 8).map((x) => x.item);
        const otherShops = otherShopsScored.slice(0, 12).map((x) => x.item);
        const recommended = [...sameShop, ...otherShops].slice(0, 16);

        return json(res, 200, { sameShop, otherShops, recommended });
      }

      if (req.method === 'POST' && path === '/api/v1/listings') {
        const body = await readBody<Partial<ProductListing>>(req);
        if (!body.sellerId || !body.title || typeof body.basePriceTzs !== 'number') {
          return json(res, 400, { error: 'sellerId, title, and basePriceTzs are required' });
        }
        const ownerSeller = sellers.find((s) => s.id === body.sellerId);
        const resolvedVertical =
          body.vertical === 'service' || body.vertical === 'product'
            ? body.vertical
            : ownerSeller?.businessType === 'service'
              ? 'service'
              : 'product';
        const created: ProductListing = {
          id: `lst-${listings.length + 1}`,
          sellerId: body.sellerId,
          categoryId: body.categoryId ?? 'general',
          vertical: resolvedVertical,
          title: body.title.trim(),
          description: body.description?.trim() ?? '',
          brand: body.brand?.trim(),
          basePriceTzs: body.basePriceTzs,
          canonicalGroupId: body.canonicalGroupId,
          status: body.status ?? 'active',
          source: body.source ?? 'manual',
          colors: body.colors ?? [],
          sizes: body.sizes ?? [],
          stockQty: body.stockQty ?? 1,
          imageUrls: body.imageUrls ?? [],
          deliveryFeeTzs: body.deliveryFeeTzs ?? 0,
          pricingModel: body.pricingModel,
          serviceDuration: body.serviceDuration?.trim() || undefined,
          serviceLocationMode: body.serviceLocationMode,
          availabilityNote: body.availabilityNote?.trim() || undefined,
        };
        listings.push(created);
        saveStore();
        return json(res, 201, { listing: created });
      }

      // Update Listing (price, stock, title, status, category, service fields)
      if (req.method === 'PATCH' && /^\/api\/v1\/listings\/[^/]+$/.test(path)) {
        const listingId = path.split('/')[4];
        const item = listings.find((l) => l.id === listingId);
        if (!item) return json(res, 404, { error: 'Listing not found' });
        const body = await readBody<Partial<ProductListing>>(req);
        if (typeof body.title === 'string' && body.title.trim()) item.title = body.title.trim();
        if (typeof body.brand === 'string') item.brand = body.brand.trim() || undefined;
        if (typeof body.description === 'string') item.description = body.description.trim();
        if (typeof body.categoryId === 'string' && body.categoryId.trim()) item.categoryId = body.categoryId.trim();
        if (body.vertical === 'product' || body.vertical === 'service') item.vertical = body.vertical;
        if (typeof body.basePriceTzs === 'number' && body.basePriceTzs >= 0) item.basePriceTzs = body.basePriceTzs;
        if (typeof body.stockQty === 'number' && body.stockQty >= 0) item.stockQty = body.stockQty;
        if (typeof body.deliveryFeeTzs === 'number' && body.deliveryFeeTzs >= 0) item.deliveryFeeTzs = body.deliveryFeeTzs;
        if (Array.isArray(body.imageUrls)) item.imageUrls = body.imageUrls;
        if (body.pricingModel) item.pricingModel = body.pricingModel;
        if (typeof body.serviceDuration === 'string') item.serviceDuration = body.serviceDuration.trim() || undefined;
        if (body.serviceLocationMode) item.serviceLocationMode = body.serviceLocationMode;
        if (typeof body.availabilityNote === 'string') item.availabilityNote = body.availabilityNote.trim() || undefined;
        if (body.status && ['draft', 'active', 'out_of_stock', 'archived'].includes(body.status)) item.status = body.status;
        saveStore();
        return json(res, 200, { listing: item });
      }

      // Delete Listing
      if (req.method === 'DELETE' && /^\/api\/v1\/listings\/[^/]+$/.test(path)) {
        const listingId = path.split('/')[4];
        const idx = listings.findIndex((l) => l.id === listingId);
        if (idx === -1) return json(res, 404, { error: 'Listing not found' });
        const [removed] = listings.splice(idx, 1);
        saveStore();
        return json(res, 200, { deleted: removed.id });
      }

      // Price Comparison by Canonical Product Group
      if (req.method === 'GET' && path.startsWith('/api/v1/compare/')) {
        const groupId = path.split('/').pop();
        const offers = listings
          .filter((l) => l.status === 'active' && l.canonicalGroupId === groupId)
          .map((l) => ({ listing: l, seller: sellers.find((s) => s.id === l.sellerId)! }))
          .sort((a, b) => a.listing.basePriceTzs - b.listing.basePriceTzs);
        return json(res, 200, { canonicalGroupId: groupId, offers });
      }

      // Customer Requests (ITAFUTE HII)
      if (req.method === 'GET' && path === '/api/v1/requests') {
        // Mask customer PII when returning to sellers
        const masked = productRequests.map(({ customerId: _hidden, ...rest }) => rest);
        return json(res, 200, { requests: masked });
      }

      if (req.method === 'POST' && path === '/api/v1/requests') {
        const body = await readBody<{
          customerId?: string;
          customerPhone?: string;
          descriptionText: string;
          budgetMaxTzs?: number;
          district: string;
          deliveryRequired?: boolean;
          referenceImageUrl?: string;
        }>(req);
        const created = {
          id: `req-${409 + productRequests.length}`,
          customerId: body.customerId?.trim() || 'cust-1',
          customerPhone: body.customerPhone?.trim() || undefined,
          descriptionText: body.descriptionText,
          referenceImageUrl: body.referenceImageUrl,
          budgetMaxTzs: body.budgetMaxTzs,
          deliveryRequired: body.deliveryRequired ?? true,
          district: body.district ?? 'Kinondoni',
          status: 'open' as const,
          createdAt: new Date().toISOString(),
        };
        productRequests.push(created);
        saveStore();
        return json(res, 201, { request: created });
      }

      // List Offers for a Customer Request
      if (req.method === 'GET' && /^\/api\/v1\/requests\/[^/]+\/offers$/.test(path)) {
        const requestId = path.split('/')[4];
        const offers = sellerOffers
          .filter((o) => o.requestId === requestId)
          .sort((a, b) => a.offeredPriceTzs + a.deliveryFeeTzs - (b.offeredPriceTzs + b.deliveryFeeTzs));
        return json(res, 200, { requestId, offers });
      }

      // Customer Accepts a Seller Offer
      if (req.method === 'PATCH' && /^\/api\/v1\/requests\/[^/]+\/offers\/[^/]+\/accept$/.test(path)) {
        const parts = path.split('/');
        const requestId = parts[4];
        const offerId = parts[6];
        const offer = sellerOffers.find((o) => o.id === offerId && o.requestId === requestId);
        if (!offer) return json(res, 404, { error: 'Offer not found' });

        for (const candidate of sellerOffers) {
          if (candidate.requestId === requestId) {
            candidate.status = candidate.id === offerId ? 'accepted' : 'rejected';
          }
        }
        const request = productRequests.find((r) => r.id === requestId);
        if (request) request.status = 'accepted';
        saveStore();

        const acceptedSeller = sellers.find((s) => s.id === offer.sellerId);
        notifyRecipient({
          recipientRole: 'seller',
          recipientId: offer.sellerId,
          recipientPhone: acceptedSeller?.whatsappNumber,
          type: 'offer_accepted',
          title: 'Your Quote Was Accepted!',
          body: `A buyer accepted your TZS ${offer.offeredPriceTzs.toLocaleString('en-US')} offer${request ? ` for "${request.descriptionText.slice(0, 50)}"` : ''}.`,
          entityId: requestId,
        });

        return json(res, 200, { offer, request });
      }

      // Seller Submits Offer for a Customer Request
      if (req.method === 'POST' && /^\/api\/v1\/requests\/[^/]+\/offers$/.test(path)) {
        const requestId = path.split('/')[4];
        const body = await readBody<{ sellerId: string; offeredPriceTzs: number; deliveryFeeTzs?: number; etaMinutes?: number }>(req);
        const seller = sellers.find((s) => s.id === body.sellerId);
        if (!seller) return json(res, 404, { error: 'Seller not found' });

        const offer = {
          id: `off-${sellerOffers.length + 1}`,
          requestId,
          sellerId: seller.id,
          sellerName: seller.shopName,
          offeredPriceTzs: body.offeredPriceTzs,
          deliveryFeeTzs: body.deliveryFeeTzs ?? 0,
          etaMinutes: body.etaMinutes ?? 90,
          stockConfirmed: true,
          photoUrls: [],
          status: 'pending' as const,
        };
        sellerOffers.push(offer);
        saveStore();

        const targetReq = productRequests.find((r) => r.id === requestId);
        notifyRecipient({
          recipientRole: 'customer',
          recipientId: targetReq?.customerId || 'cust-1',
          recipientPhone: targetReq?.customerPhone,
          type: 'offer_received',
          title: `New Quote from ${seller.shopName}`,
          body: `${seller.shopName} offered TZS ${offer.offeredPriceTzs.toLocaleString('en-US')}${targetReq ? ` for "${targetReq.descriptionText.slice(0, 48)}"` : ''}.`,
          entityId: requestId,
        });

        return json(res, 201, { offer });
      }

      // Automatic Shopping Discovery Feed (Videos/Reels, New, Trending, Categories, Personalised, Sponsored)
      if (req.method === 'GET' && path === '/api/v1/discovery/feed') {
        const district = (url.searchParams.get('district') ?? '').trim().toLowerCase();
        const recentCategories = (url.searchParams.get('recentCategories') ?? '')
          .split(',')
          .map((c) => c.trim().toLowerCase())
          .filter(Boolean);
        const recentQueries = (url.searchParams.get('recentQueries') ?? '')
          .split(',')
          .map((q) => q.trim().toLowerCase())
          .filter(Boolean);
        const recentBrands = (url.searchParams.get('recentBrands') ?? '')
          .split(',')
          .map((b) => b.trim().toLowerCase())
          .filter(Boolean);
        const followerKey = (url.searchParams.get('followerKey') ?? '').trim();
        const followedShopIdsParam = (url.searchParams.get('followedShopIds') ?? '')
          .split(',')
          .map((id) => id.trim())
          .filter(Boolean);

        const followedSellerIds = new Set<string>(followedShopIdsParam);
        if (followerKey) {
          for (const f of shopFollows) {
            if (f.followerKey === followerKey) followedSellerIds.add(f.sellerId);
          }
        }

        const connectedSellerIds = new Set(
          instagramConnections
            .filter((c) => c.syncStatus === 'connected' || c.syncStatus === 'syncing')
            .map((c) => c.sellerId),
        );

        // Strict: Discovery Feed on Explore ONLY shows products from registered ITAFUTE sellers
        const activeItems: DiscoveryListingItem[] = listings
          .filter((l) => l.status === 'active' && !l.sellerId.startsWith('idx-'))
          .map((l) => {
            const seller = sellers.find((s) => s.id === l.sellerId && !s.id.startsWith('idx-'));
            return seller ? { listing: l, seller } : null;
          })
          .filter((x): x is DiscoveryListingItem => Boolean(x));

        // 1. Product Videos & Reels (group multi-product items sharing the same Reel/video)
        const videoMap = new Map<string, DiscoveryVideoItem>();
        for (const item of activeItems) {
          const l = item.listing;
          const isVideo = l.mediaType === 'reel' || l.mediaType === 'video' || Boolean(l.videoUrl);
          if (!isVideo) continue;
          const mediaKey = l.instagramMediaId || l.videoUrl || l.id;
          const existing = videoMap.get(mediaKey);
          if (existing) {
            existing.products.push(l);
          } else {
            const mediaMeta = instagramMediaItems.find((m) => m.igMediaId === l.instagramMediaId);
            videoMap.set(mediaKey, {
              mediaId: mediaKey,
              seller: item.seller,
              videoUrl: l.videoUrl,
              thumbnailUrl:
                l.videoThumbnailUrl ||
                l.imageUrls[0] ||
                'https://images.unsplash.com/photo-1483985988355-763728e1935b?w=800&q=80',
              permalink: l.videoPermalink || mediaMeta?.permalink,
              caption: mediaMeta?.caption || l.description,
              mediaProductType: l.mediaType === 'reel' ? 'REELS' : 'FEED',
              copyrightRestricted: Boolean(l.mediaCopyrightRestricted),
              products: [l],
            });
          }
        }
        const videosAndReels = Array.from(videoMap.values()).slice(0, 12);

        // 2. Build ranked candidate pools (STRICT: registered ITAFUTE sellers only)
        const nonSponsored = activeItems.filter((i) => !i.listing.isSponsored);

        // Allocate sponsored items first and mark them as used so they never repeat in organic shelves
        const usedIds = new Set<string>();
        const sponsoredProducts = activeItems
          .filter((i) => Boolean(i.listing.isSponsored))
          .map((i) => {
            usedIds.add(i.listing.id);
            return {
              ...i,
              listing: {
                ...i.listing,
                isSponsored: true,
                sponsorLabel: i.listing.sponsorLabel || 'Sponsored',
              },
            };
          })
          .slice(0, 6);

        const newCandidates = [...nonSponsored]
          .filter(
            (i) =>
              !i.seller.id.startsWith('idx-') &&
              (connectedSellerIds.has(i.seller.id) ||
                i.listing.source === 'instagram' ||
                i.listing.source === 'manual'),
          )
          .sort((a, b) => {
            const aConn = connectedSellerIds.has(a.seller.id) ? 0 : 1;
            const bConn = connectedSellerIds.has(b.seller.id) ? 0 : 1;
            if (aConn !== bConn) return aConn - bConn;
            const ta = a.listing.publishedAt ? Date.parse(a.listing.publishedAt) : 0;
            const tb = b.listing.publishedAt ? Date.parse(b.listing.publishedAt) : 0;
            return tb - ta;
          });

        const trendingCandidates = rankAndDiversifyFeed(nonSponsored, {
          district: district || undefined,
          maxPerShop: 2,
          limit: nonSponsored.length || 12,
        });

        const personalizedRaw = rankAndDiversifyFeed(nonSponsored, {
          district: district || undefined,
          recentCategories,
          recentQueries,
          recentBrands,
          maxPerShop: 2,
          limit: nonSponsored.length || 12,
        });

        const personalizedCandidates =
          followedSellerIds.size > 0
            ? [
                ...personalizedRaw.filter((i) => followedSellerIds.has(i.seller.id)),
                ...personalizedRaw.filter((i) => !followedSellerIds.has(i.seller.id)),
              ]
            : personalizedRaw;

        const byCatCandidates = (cats: string[]) =>
          rankAndDiversifyFeed(
            nonSponsored.filter((i) => cats.includes(i.listing.categoryId.toLowerCase())),
            {
              district: district || undefined,
              recentQueries,
              recentBrands,
              maxPerShop: 2,
              limit: nonSponsored.length || 10,
            },
          );

        const newFromConnectedShops: DiscoveryListingItem[] = [];
        const trendingProducts: DiscoveryListingItem[] = [];
        const personalizedForYou: DiscoveryListingItem[] = [];
        const categorySpotlights = {
          fashion: [] as DiscoveryListingItem[],
          beauty: [] as DiscoveryListingItem[],
          electronics: [] as DiscoveryListingItem[],
          home: [] as DiscoveryListingItem[],
        };

        // Round-robin disjoint allocator: guarantees ZERO product repeats across
        // New, Trending, Category Spotlights (Fashion/Beauty/Electronics/Home), and Recommended For You
        const buckets: Array<{
          candidates: DiscoveryListingItem[];
          out: DiscoveryListingItem[];
          cap: number;
          cursor: number;
        }> = [
            { candidates: byCatCandidates(['beauty']), out: categorySpotlights.beauty, cap: 8, cursor: 0 },
            { candidates: byCatCandidates(['fashion', 'bags', 'shoes']), out: categorySpotlights.fashion, cap: 8, cursor: 0 },
            { candidates: byCatCandidates(['electronics']), out: categorySpotlights.electronics, cap: 8, cursor: 0 },
            { candidates: byCatCandidates(['home']), out: categorySpotlights.home, cap: 8, cursor: 0 },
            { candidates: trendingCandidates, out: trendingProducts, cap: 8, cursor: 0 },
            { candidates: personalizedCandidates, out: personalizedForYou, cap: 8, cursor: 0 },
            { candidates: newCandidates, out: newFromConnectedShops, cap: 8, cursor: 0 },
          ];

        let placed = true;
        while (placed) {
          placed = false;
          for (const bucket of buckets) {
            if (bucket.out.length >= bucket.cap) continue;
            while (bucket.cursor < bucket.candidates.length) {
              const cand = bucket.candidates[bucket.cursor];
              bucket.cursor += 1;
              if (!usedIds.has(cand.listing.id)) {
                usedIds.add(cand.listing.id);
                bucket.out.push(cand);
                placed = true;
                break;
              }
            }
          }
        }

        const payload: DiscoveryFeedResponse = {
          videosAndReels,
          newFromConnectedShops,
          trendingProducts,
          categorySpotlights,
          personalizedForYou,
          sponsoredProducts,
          meta: {
            totalActiveListings: activeItems.length,
            connectedShopsCount: connectedSellerIds.size,
            videoListingsCount: activeItems.filter(
              (i) => i.listing.mediaType === 'reel' || i.listing.mediaType === 'video' || Boolean(i.listing.videoUrl),
            ).length,
            generatedAt: new Date().toISOString(),
          },
        };
        return json(res, 200, payload);
      }

      // Seller Instagram Authorised Connection, Auto-Sync, Token Refresh & Webhook
      if (req.method === 'GET' && path === '/api/v1/seller/instagram/status') {
        const sellerId = url.searchParams.get('sellerId')?.trim();
        if (!sellerId) return json(res, 400, { error: 'sellerId is required' });
        const connection = instagramConnections.find((c) => c.sellerId === sellerId) ?? null;
        const mediaItems = instagramMediaItems.filter((m) => m.sellerId === sellerId);
        return json(res, 200, {
          connection,
          mediaItems,
          metaConfig: {
            oauthConfigured: isMetaOAuthConfigured(),
            requiredScopes: META_REQUIRED_SCOPES,
            authMethod: 'Instagram API with Instagram Login (graph.instagram.com)',
          },
        });
      }

      if (req.method === 'POST' && path === '/api/v1/seller/instagram/connect') {
        const body = await readBody<{
          sellerId: string;
          igUsername?: string;
          accountType?: 'BUSINESS' | 'MEDIA_CREATOR';
          autoSyncNow?: boolean;
          customMedia?: RawInstagramMedia[];
        }>(req);
        if (!body.sellerId) return json(res, 400, { error: 'sellerId is required' });
        const seller = sellers.find((s) => s.id === body.sellerId);
        if (!seller) return json(res, 404, { error: 'Seller not found' });

        const oauth = buildInstagramOAuthUrl(seller.id);
        let connection = instagramConnections.find((c) => c.sellerId === seller.id);
        if (!connection) {
          connection = createInstagramConnectionRecord({
            seller,
            igUsername: body.igUsername || seller.instagramHandle,
            accountType: body.accountType ?? 'BUSINESS',
            authMode: oauth.mode,
          });
          instagramConnections.push(connection);
        } else {
          connection.syncStatus = 'connected';
          connection.autoSyncEnabled = true;
          if (body.igUsername?.trim()) {
            connection.igUsername = body.igUsername.trim().replace(/^@/, '');
          }
          refreshConnectionToken(connection);
        }

        if (connection.igUsername) {
          seller.instagramHandle = `@${connection.igUsername}`;
        }

        recordAudit(seller.id, 'CONNECT_INSTAGRAM_ACCOUNT', 'instagram_connection', connection.id);

        let syncResult = null;
        if (body.autoSyncNow !== false) {
          syncResult = await syncInstagramCatalogForSeller({
            seller,
            connection,
            existingListings: listings,
            existingMediaItems: instagramMediaItems,
            customMedia: body.customMedia,
          });
          saveStore();
        }

        return json(res, 200, {
          oauth,
          connection,
          syncResult,
        });
      }

      if (req.method === 'POST' && path === '/api/v1/seller/instagram/sync') {
        const body = await readBody<{
          sellerId: string;
          accessToken?: string;
          customMedia?: RawInstagramMedia[];
        }>(req);
        if (!body.sellerId) return json(res, 400, { error: 'sellerId is required' });
        const seller = sellers.find((s) => s.id === body.sellerId);
        if (!seller) return json(res, 404, { error: 'Seller not found' });

        const connection = instagramConnections.find((c) => c.sellerId === seller.id);
        if (!connection || connection.syncStatus === 'disconnected') {
          return json(res, 400, { error: 'Instagram account not connected. Connect once before syncing.' });
        }

        const syncResult = await syncInstagramCatalogForSeller({
          seller,
          connection,
          existingListings: listings,
          existingMediaItems: instagramMediaItems,
          accessToken: body.accessToken,
          customMedia: body.customMedia,
        });
        recordAudit(seller.id, 'SYNC_INSTAGRAM_CATALOG', 'instagram_connection', connection.id);
        return json(res, 200, syncResult);
      }

      if (req.method === 'POST' && path === '/api/v1/seller/instagram/refresh-token') {
        const body = await readBody<{ sellerId: string }>(req);
        const connection = instagramConnections.find((c) => c.sellerId === body.sellerId);
        if (!connection) return json(res, 404, { error: 'Instagram connection not found' });
        refreshConnectionToken(connection);
        recordAudit(connection.sellerId, 'REFRESH_INSTAGRAM_TOKEN', 'instagram_connection', connection.id);
        return json(res, 200, { connection });
      }

      if (req.method === 'POST' && path === '/api/v1/seller/instagram/disconnect') {
        const body = await readBody<{ sellerId: string }>(req);
        const connection = instagramConnections.find((c) => c.sellerId === body.sellerId);
        if (!connection) return json(res, 404, { error: 'Instagram connection not found' });
        connection.syncStatus = 'disconnected';
        connection.autoSyncEnabled = false;
        connection.webhookSubscribed = false;
        recordAudit(connection.sellerId, 'DISCONNECT_INSTAGRAM_ACCOUNT', 'instagram_connection', connection.id);
        return json(res, 200, { connection });
      }

      // Meta Official Webhook Endpoint (GET verification challenge + POST X-Hub-Signature-256 intake)
      if (req.method === 'GET' && path === '/api/v1/webhooks/instagram') {
        const mode = url.searchParams.get('hub.mode');
        const token = url.searchParams.get('hub.verify_token');
        const challenge = url.searchParams.get('hub.challenge') ?? '';
        const expectedToken = process.env.META_WEBHOOK_VERIFY_TOKEN?.trim() || 'itafute-meta-verify';
        if (mode === 'subscribe' && token === expectedToken) {
          res.writeHead(200, { 'Content-Type': 'text/plain' });
          res.end(challenge);
          return;
        }
        return json(res, 403, { error: 'Webhook verification failed' });
      }

      if (req.method === 'POST' && path === '/api/v1/webhooks/instagram') {
        const rawPayload = await readRawBody(req);
        const sig = req.headers['x-hub-signature-256'];
        const sigHeader = Array.isArray(sig) ? sig[0] : sig;
        if (!verifyMetaWebhookSignature(rawPayload, sigHeader)) {
          return json(res, 401, { error: 'Invalid X-Hub-Signature-256' });
        }

        const payload = rawPayload ? (JSON.parse(rawPayload) as {
          entry?: Array<{ id?: string; media?: RawInstagramMedia[] }>;
        }) : {};

        let syncedAccounts = 0;
        let newDrafts = 0;
        for (const entry of payload.entry ?? []) {
          const conn = instagramConnections.find(
            (c) => c.igUserId === entry.id && c.syncStatus === 'connected' && c.autoSyncEnabled,
          );
          if (!conn) continue;
          const seller = sellers.find((s) => s.id === conn.sellerId);
          if (!seller) continue;
          const result = await syncInstagramCatalogForSeller({
            seller,
            connection: conn,
            existingListings: listings,
            existingMediaItems: instagramMediaItems,
            customMedia: entry.media,
          });
          syncedAccounts += 1;
          newDrafts += result.createdDrafts.length;
        }
        saveStore();
        return json(res, 200, { received: true, syncedAccounts, newDrafts });
      }

      // Seller Instagram Draft Queue, AI Caption Importer & Approval
      if (req.method === 'GET' && path === '/api/v1/seller/instagram/drafts') {
        const sellerId = url.searchParams.get('sellerId')?.trim();
        const drafts = listings.filter(
          (l) => l.status === 'draft' && l.source === 'instagram' && (!sellerId || l.sellerId === sellerId),
        );
        return json(res, 200, { drafts });
      }

      if (req.method === 'POST' && path === '/api/v1/seller/instagram/import') {
        const body = await readBody<{
          sellerId: string;
          caption: string;
          postUrl?: string;
          imageUrl?: string;
        }>(req);
        if (!body.sellerId || !body.caption?.trim()) {
          return json(res, 400, { error: 'sellerId and caption are required' });
        }
        const seller = sellers.find((s) => s.id === body.sellerId);
        if (!seller) return json(res, 404, { error: 'Seller not found' });

        const ai = await analyzeHiiQueryWithAI(body.caption.trim(), [], []);
        const priceMatch = body.caption.match(/(?:tzs|tsh|tshs|sh)\s*\.?\s*([\d,]+)|([\d,]{4,})\s*(?:\/=|tzs|tsh)/i);
        const extractedPrice = priceMatch
          ? Math.round(Number((priceMatch[1] ?? priceMatch[2] ?? '0').replace(/,/g, '')))
          : (ai.brief?.priceMinTzs ?? 0);

        const title =
          (ai.brief?.brand && ai.brief?.itemName && !ai.brief.itemName.toLowerCase().includes(ai.brief.brand.toLowerCase())
            ? `${ai.brief.brand} ${ai.brief.itemName}`
            : ai.brief?.itemName) ||
          body.caption.split(/[\n.!?]/)[0].trim().slice(0, 80);

        const draft: ProductListing = {
          id: `lst-ig-${listings.length + 1}`,
          sellerId: seller.id,
          categoryId: ai.brief?.category || ai.parsed.category || 'general',
          vertical: 'product',
          title,
          description: body.caption.trim(),
          brand: ai.brief?.brand || undefined,
          basePriceTzs: extractedPrice >= 1000 ? extractedPrice : 0,
          status: 'draft',
          source: 'instagram',
          colors: ai.brief?.color ? [ai.brief.color] : ai.parsed.color ? [ai.parsed.color] : [],
          sizes: [],
          stockQty: 3,
          imageUrls: body.imageUrl?.trim() ? [body.imageUrl.trim()] : [],
          deliveryFeeTzs: 5000,
        };
        listings.push(draft);
        recordAudit(seller.id, 'IMPORT_INSTAGRAM_DRAFT', 'listing', draft.id);
        return json(res, 201, { draft, aiPowered: ai.aiPowered });
      }

      if (req.method === 'POST' && path === '/api/v1/seller/instagram/approve') {
        const body = await readBody<{
          listingId: string;
          priceTzs: number;
          stockQty: number;
          title?: string;
          colors?: string[];
          sizes?: string[];
          categoryId?: string;
          isSponsored?: boolean;
        }>(req);
        const item = listings.find((l) => l.id === body.listingId);
        if (!item) return json(res, 404, { error: 'Draft not found' });
        item.basePriceTzs = body.priceTzs;
        item.stockQty = body.stockQty;
        if (body.title?.trim()) item.title = body.title.trim();
        if (Array.isArray(body.colors)) item.colors = body.colors;
        if (Array.isArray(body.sizes)) item.sizes = body.sizes;
        if (body.categoryId?.trim()) item.categoryId = body.categoryId.trim();
        if (typeof body.isSponsored === 'boolean') {
          item.isSponsored = body.isSponsored;
          item.sponsorLabel = body.isSponsored ? 'Sponsored' : undefined;
        }
        item.status = 'active';
        item.publishedAt = item.publishedAt ?? new Date().toISOString();
        saveStore();
        return json(res, 200, { listing: item });
      }

      // Seller 1-Click Website Catalog Auto-Sync (Shopify / WooCommerce stores)
      if (req.method === 'POST' && path === '/api/v1/seller/website/sync') {
        const body = await readBody<{ sellerId: string; storeUrl: string; limit?: number }>(req);
        if (!body.sellerId || !body.storeUrl?.trim()) {
          return json(res, 400, { error: 'sellerId and storeUrl are required' });
        }
        const seller = sellers.find((s) => s.id === body.sellerId);
        if (!seller) return json(res, 404, { error: 'Seller not found' });

        let normalizedBase: string;
        try {
          const parsedUrl = new URL(
            /^https?:\/\//i.test(body.storeUrl.trim()) ? body.storeUrl.trim() : `https://${body.storeUrl.trim()}`,
          );
          normalizedBase = `${parsedUrl.protocol}//${parsedUrl.host}`;
        } catch {
          return json(res, 400, { error: 'Invalid storeUrl' });
        }

        const maxImport = Math.min(25, Math.max(1, body.limit ?? 12));
        const imported: ProductListing[] = [];
        let platformDetected: 'shopify' | 'woocommerce' | 'none' = 'none';

        const fetchWithTimeout = async (target: string) => {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 7000);
          try {
            const r = await fetch(target, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
            if (!r.ok) return null;
            return await r.json();
          } catch {
            return null;
          } finally {
            clearTimeout(t);
          }
        };

        // 1. Try Shopify /products.json
        const shopifyData = (await fetchWithTimeout(`${normalizedBase}/products.json?limit=${maxImport}`)) as {
          products?: Array<{
            id?: number | string;
            title?: string;
            body_html?: string;
            vendor?: string;
            product_type?: string;
            variants?: Array<{ price?: string; available?: boolean }>;
            images?: Array<{ src?: string }>;
          }>;
        } | null;

        if (Array.isArray(shopifyData?.products) && shopifyData.products.length > 0) {
          platformDetected = 'shopify';
          for (const p of shopifyData.products.slice(0, maxImport)) {
            const price = Math.round(Number(p.variants?.[0]?.price ?? 0));
            if (!p.title || price <= 0) continue;
            const title = p.title.trim();
            if (listings.some((l) => l.sellerId === seller.id && l.title.toLowerCase() === title.toLowerCase())) {
              continue;
            }
            const created: ProductListing = {
              id: `lst-web-${listings.length + 1}`,
              sellerId: seller.id,
              categoryId: 'general',
              vertical: 'product',
              title,
              description: (p.body_html ?? title).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300),
              brand: p.vendor?.trim() || undefined,
              basePriceTzs: price,
              status: 'active',
              source: 'ai_assisted',
              colors: [],
              sizes: [],
              stockQty: p.variants?.[0]?.available === false ? 0 : 5,
              imageUrls: p.images?.[0]?.src ? [p.images[0].src] : [],
              deliveryFeeTzs: 5000,
            };
            listings.push(created);
            imported.push(created);
          }
        } else {
          // 2. Try WooCommerce Store API
          const wooData = (await fetchWithTimeout(
            `${normalizedBase}/wp-json/wc/store/v1/products?per_page=${maxImport}`,
          )) as Array<{
            id?: number;
            name?: string;
            short_description?: string;
            is_in_stock?: boolean;
            prices?: { price?: string; currency_minor_unit?: number };
            images?: Array<{ src?: string }>;
          }> | null;

          if (Array.isArray(wooData) && wooData.length > 0) {
            platformDetected = 'woocommerce';
            for (const p of wooData.slice(0, maxImport)) {
              const rawPrice = Number(p.prices?.price ?? 0);
              const minor = Number(p.prices?.currency_minor_unit ?? 0);
              const price = minor > 0 ? Math.round(rawPrice / 10 ** minor) : Math.round(rawPrice);
              if (!p.name || price <= 0) continue;
              const title = p.name.trim();
              if (listings.some((l) => l.sellerId === seller.id && l.title.toLowerCase() === title.toLowerCase())) {
                continue;
              }
              const created: ProductListing = {
                id: `lst-web-${listings.length + 1}`,
                sellerId: seller.id,
                categoryId: 'general',
                vertical: 'product',
                title,
                description: (p.short_description ?? title).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300),
                basePriceTzs: price,
                status: 'active',
                source: 'ai_assisted',
                colors: [],
                sizes: [],
                stockQty: p.is_in_stock === false ? 0 : 5,
                imageUrls: p.images?.[0]?.src ? [p.images[0].src] : [],
                deliveryFeeTzs: 5000,
              };
              listings.push(created);
              imported.push(created);
            }
          }
        }

        if (imported.length > 0) {
          recordAudit(seller.id, 'SYNC_WEBSITE_CATALOG', 'seller', seller.id);
        }

        return json(res, 200, {
          platformDetected,
          importedCount: imported.length,
          listings: imported,
          message:
            imported.length > 0
              ? `Synced ${imported.length} products from ${normalizedBase} (${platformDetected}).`
              : platformDetected === 'none'
                ? `Could not detect a public Shopify or WooCommerce catalog feed at ${normalizedBase}.`
                : `Store catalog at ${normalizedBase} is already up to date.`,
        });
      }

      // Seller Live Analytics (includes both Product Orders and Paid Service Bookings)
      if (req.method === 'GET' && /^\/api\/v1\/seller\/[^/]+\/analytics$/.test(path)) {
        const sellerId = path.split('/')[4];
        const sellerListings = listings.filter((l) => l.sellerId === sellerId);
        const sellerOrders = orders.filter((o) => o.sellerId === sellerId);
        const sellerBookings = serviceBookings.filter((b) => b.sellerId === sellerId);
        const sellerSubmittedOffers = sellerOffers.filter((o) => o.sellerId === sellerId);
        const orderRevenue = sellerOrders
          .filter((o) => o.paymentStatus === 'paid')
          .reduce((sum, o) => sum + o.totalTzs, 0);
        const bookingRevenue = sellerBookings
          .filter((b) => b.paymentStatus === 'paid')
          .reduce((sum, b) => sum + (b.quotedPriceTzs ?? b.agreedPriceTzs), 0);

        return json(res, 200, {
          sellerId,
          activeListings: sellerListings.filter((l) => l.status === 'active').length,
          draftListings: sellerListings.filter((l) => l.status === 'draft').length,
          totalStockUnits: sellerListings.reduce((sum, l) => sum + l.stockQty, 0),
          openBuyerRequests: productRequests.filter((r) => r.status === 'open').length,
          offersSubmitted: sellerSubmittedOffers.length,
          offersAccepted: sellerSubmittedOffers.filter((o) => o.status === 'accepted').length,
          totalOrders: sellerOrders.length + sellerBookings.length,
          grossRevenueTzs: orderRevenue + bookingRevenue,
        });
      }

      // Admin Overview Dashboard KPIs
      if (req.method === 'GET' && path === '/api/v1/admin/overview') {
        const gmvTzs = orders
          .filter((o) => o.paymentStatus === 'paid')
          .reduce((sum, o) => sum + o.totalTzs, 0);
        return json(res, 200, {
          kpis: {
            totalSellers: sellers.length,
            verifiedSellers: sellers.filter((s) => s.verificationStatus === 'verified').length,
            pendingSellers: sellers.filter((s) => s.verificationStatus === 'pending').length,
            activeListings: listings.filter((l) => l.status === 'active').length,
            openRequests: productRequests.filter((r) => r.status === 'open').length,
            totalOrders: orders.length,
            gmvTzs,
            onlineRiders: riders.filter((r) => r.verificationStatus === 'verified' && r.isOnline).length,
          },
          sellers,
          riders,
          auditLogs: [...auditLogs].reverse().slice(0, 50),
        });
      }

      // Admin Seller Verification / Status Update + Audit Trail
      if (req.method === 'PATCH' && /^\/api\/v1\/admin\/sellers\/[^/]+\/verify$/.test(path)) {
        const sellerId = path.split('/')[5];
        const seller = sellers.find((s) => s.id === sellerId);
        if (!seller) return json(res, 404, { error: 'Seller not found' });
        seller.verificationStatus = 'verified';
        recordAudit('admin-1', 'VERIFY_SELLER', 'seller', seller.id);
        return json(res, 200, { seller });
      }

      if (req.method === 'PATCH' && /^\/api\/v1\/admin\/sellers\/[^/]+\/status$/.test(path)) {
        const sellerId = path.split('/')[5];
        const seller = sellers.find((s) => s.id === sellerId);
        if (!seller) return json(res, 404, { error: 'Seller not found' });
        const body = await readBody<{ verificationStatus: SellerProfile['verificationStatus'] }>(req);
        if (!['pending', 'verified', 'suspended'].includes(body.verificationStatus)) {
          return json(res, 400, { error: 'Invalid verificationStatus' });
        }
        seller.verificationStatus = body.verificationStatus;
        recordAudit('admin-1', `SELLER_${body.verificationStatus.toUpperCase()}`, 'seller', seller.id);
        return json(res, 200, { seller });
      }

      // Admin Register & Verify ITAFUTE Boda Riders
      if (req.method === 'POST' && path === '/api/v1/admin/riders') {
        const body = await readBody<{ fullName: string; phone: string; plateNumber: string; district: string }>(req);
        if (!body.fullName?.trim() || !body.phone?.trim() || !body.plateNumber?.trim()) {
          return json(res, 400, { error: 'fullName, phone, and plateNumber are required' });
        }
        const rider = {
          id: `rid-${riders.length + 1}`,
          fullName: body.fullName.trim(),
          phone: body.phone.trim(),
          plateNumber: body.plateNumber.trim().toUpperCase(),
          district: body.district?.trim() || 'Kinondoni',
          ratingAvg: 5.0,
          isOnline: true,
          verificationStatus: 'pending' as const,
        };
        riders.push(rider);
        recordAudit('admin-1', 'REGISTER_RIDER', 'rider', rider.id);
        return json(res, 201, { rider });
      }

      if (req.method === 'PATCH' && /^\/api\/v1\/admin\/riders\/[^/]+\/verify$/.test(path)) {
        const riderId = path.split('/')[5];
        const rider = riders.find((r) => r.id === riderId);
        if (!rider) return json(res, 404, { error: 'Rider not found' });
        rider.verificationStatus = 'verified';
        rider.isOnline = true;
        recordAudit('admin-1', 'VERIFY_RIDER', 'rider', rider.id);
        return json(res, 200, { rider });
      }

      if (req.method === 'GET' && path === '/api/v1/admin/audit-logs') {
        return json(res, 200, { auditLogs });
      }

      // Admin Tanzania Catalog Indexer Status & On-Demand Trigger
      if (req.method === 'GET' && path === '/api/v1/admin/indexer/status') {
        return json(res, 200, { indexer: indexerStatus });
      }

      if (req.method === 'POST' && path === '/api/v1/admin/indexer/run') {
        const status = await runTanzaniaCatalogIndexPass({
          sellers,
          listings,
          onSave: saveStore,
        });
        recordAudit('admin-1', 'RUN_TANZANIA_CATALOG_INDEXER', 'system', 'indexer');
        return json(res, 200, { indexer: status });
      }

      // Phase 2: Payment Adapter Status (AzamPay / Selcom Sandbox Ready)
      if (req.method === 'GET' && path === '/api/v1/payments/status') {
        return json(res, 200, {
          phase: 2,
          configured: true,
          provider: paymentGateway.providerName,
          methods: ['mpesa', 'tigopesa', 'airtel_money', 'card'],
          message: `${paymentGateway.providerName} active for M-Pesa, Tigo Pesa, Airtel Money, and Card payments.`,
        });
      }

      // Persistent Following List (Followed Creators & Followed Shops for a viewer/customer)
      if (req.method === 'GET' && path === '/api/v1/following') {
        const followerKey = url.searchParams.get('followerKey')?.trim();
        const customerId = url.searchParams.get('customerId')?.trim();
        const keys = new Set<string>();
        if (followerKey) keys.add(followerKey);
        if (customerId) keys.add(customerId);

        if (keys.size === 0) {
          return json(res, 200, { creators: [], shops: [], creatorIds: [], shopIds: [] });
        }

        const creatorIdSet = new Set(
          creatorFollows.filter((f) => keys.has(f.followerKey)).map((f) => f.creatorId),
        );
        const shopIdSet = new Set(
          shopFollows.filter((f) => keys.has(f.followerKey)).map((f) => f.sellerId),
        );

        const followedCreators = creators.filter(
          (c) => creatorIdSet.has(c.id) && c.verificationStatus !== 'suspended',
        );
        const followedShops = sellers.filter(
          (s) => shopIdSet.has(s.id) && s.verificationStatus !== 'suspended',
        );

        return json(res, 200, {
          creators: followedCreators,
          shops: followedShops,
          creatorIds: Array.from(creatorIdSet),
          shopIds: Array.from(shopIdSet),
        });
      }

      // Merge Guest Follows into Signed-In Customer Account without duplicates
      if (req.method === 'POST' && path === '/api/v1/following/sync') {
        const body = await readBody<{
          guestFollowerKey?: string;
          customerId?: string;
          customerName?: string;
        }>(req);
        const guestKey = String(body.guestFollowerKey ?? '').trim();
        const custKey = String(body.customerId ?? '').trim();
        if (!guestKey || !custKey || guestKey === custKey) {
          return json(res, 200, { migratedCreators: 0, migratedShops: 0 });
        }

        let migratedCreators = 0;
        for (let i = creatorFollows.length - 1; i >= 0; i -= 1) {
          const f = creatorFollows[i];
          if (f.followerKey !== guestKey) continue;
          const alreadyExists = creatorFollows.some(
            (other) => other.creatorId === f.creatorId && other.followerKey === custKey,
          );
          if (alreadyExists) {
            creatorFollows.splice(i, 1);
          } else {
            f.followerKey = custKey;
            if (body.customerName?.trim()) f.followerName = body.customerName.trim();
            migratedCreators += 1;
          }
          const crt = creators.find((c) => c.id === f.creatorId);
          if (crt) {
            crt.itafuteFollowersCount = creatorFollows.filter((x) => x.creatorId === crt.id).length;
          }
        }

        let migratedShops = 0;
        for (let i = shopFollows.length - 1; i >= 0; i -= 1) {
          const f = shopFollows[i];
          if (f.followerKey !== guestKey) continue;
          const alreadyExists = shopFollows.some(
            (other) => other.sellerId === f.sellerId && other.followerKey === custKey,
          );
          if (alreadyExists) {
            shopFollows.splice(i, 1);
          } else {
            f.followerKey = custKey;
            if (body.customerName?.trim()) f.followerName = body.customerName.trim();
            migratedShops += 1;
          }
          const sel = sellers.find((s) => s.id === f.sellerId);
          if (sel) {
            sel.itafuteFollowersCount = shopFollows.filter((x) => x.sellerId === sel.id).length;
          }
        }

        saveStore();
        return json(res, 200, { migratedCreators, migratedShops });
      }

      // Phase 2: Verified Online ITAFUTE Boda Riders
      if (req.method === 'GET' && path === '/api/v1/riders') {
        return json(res, 200, {
          riders: riders.filter((r) => r.verificationStatus === 'verified' && r.isOnline),
        });
      }

      // Phase 2: List Orders (newest first; supports ?customerId=...&customerPhone=...&sellerId=...)
      if (req.method === 'GET' && path === '/api/v1/orders') {
        reconcileOrdersAndReminders();
        const custId = url.searchParams.get('customerId')?.trim();
        const custPhoneKey = normalizePhoneKey(url.searchParams.get('customerPhone') ?? undefined);
        const selId = url.searchParams.get('sellerId')?.trim();
        const filtered = orders.filter((o) => {
          if (selId && o.sellerId !== selId) return false;
          if (custId || custPhoneKey) {
            const byId = Boolean(custId && o.customerId === custId);
            const byPhone = Boolean(custPhoneKey && normalizePhoneKey(o.customerPhone) === custPhoneKey);
            return byId || byPhone;
          }
          return true;
        });
        const sorted = [...filtered].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        return json(res, 200, { orders: sorted });
      }

      // Phase 2: Get Single Order
      if (req.method === 'GET' && /^\/api\/v1\/orders\/[^/]+$/.test(path)) {
        reconcileOrdersAndReminders();
        const orderId = path.split('/')[4];
        const order = orders.find((o) => o.id === orderId);
        if (!order) return json(res, 404, { error: 'Order not found' });
        return json(res, 200, { order });
      }

      // Phase 2: Create Order & Initiate Mobile Money / Card Payment
      if (req.method === 'POST' && path === '/api/v1/orders') {
        const body = await readBody<{
          listingId: string;
          quantity?: number;
          customerId?: string;
          customerName?: string;
          customerPhone: string;
          deliveryAddress: string;
          deliveryDistrict: string;
          deliveryMethod?: OrderDeliveryMethod;
          deliverySchedulePreset?: DeliverySchedulePreset;
          requestedDeliveryDate?: string;
          paymentMethod: PaymentMethod;
        }>(req);

        const listing = listings.find((l) => l.id === body.listingId && l.status === 'active');
        if (!listing) return json(res, 404, { error: 'Listing not available' });

        const seller = sellers.find((s) => s.id === listing.sellerId);
        if (!seller) return json(res, 404, { error: 'Seller not found' });

        const quantity = Math.max(1, Math.min(20, Math.floor(body.quantity ?? 1)));
        if (listing.stockQty < quantity) {
          return json(res, 400, { error: 'Insufficient stock available' });
        }

        const deliveryMethod: OrderDeliveryMethod =
          body.deliveryMethod === 'bus_upcountry' || body.deliveryMethod === 'shop_pickup'
            ? body.deliveryMethod
            : 'boda';
        const itemPriceTzs = listing.basePriceTzs * quantity;
        const deliveryFeeTzs = deliveryMethod === 'shop_pickup' ? 0 : (listing.deliveryFeeTzs ?? 0);
        const totalTzs = itemPriceTzs + deliveryFeeTzs;
        const orderId = `ord-${1001 + orders.length}`;

        const payment = await paymentGateway.initiatePayment({
          orderId,
          amountTzs: totalTzs,
          customerPhone: body.customerPhone ?? '',
          method: body.paymentMethod ?? 'mpesa',
        });

        if (payment.status === 'failed') {
          return json(res, 400, { error: 'Invalid payment phone number or amount' });
        }

        const schedule = resolveRequestedDeliverySchedule(
          body.deliverySchedulePreset,
          body.requestedDeliveryDate,
        );

        listing.stockQty -= quantity;
        const now = new Date().toISOString();
        const order: Order = {
          id: orderId,
          listingId: listing.id,
          listingTitle: listing.title,
          sellerId: seller.id,
          sellerName: seller.shopName,
          sellerDistrict: seller.district,
          customerId: body.customerId?.trim() || undefined,
          customerName: body.customerName?.trim() || undefined,
          customerPhone: body.customerPhone.trim(),
          deliveryAddress: body.deliveryAddress.trim() || `${body.deliveryDistrict}, Tanzania`,
          deliveryDistrict: body.deliveryDistrict || seller.district,
          deliveryMethod,
          deliverySchedulePreset: schedule.preset,
          requestedDeliveryDate: schedule.requestedDeliveryDate,
          requestedDeliveryLabel: schedule.requestedDeliveryLabel,
          quantity,
          itemPriceTzs,
          deliveryFeeTzs,
          totalTzs,
          paymentMethod: body.paymentMethod ?? 'mpesa',
          paymentStatus: 'pending',
          payoutStatus: 'awaiting_payment',
          providerRef: payment.providerRef,
          status: 'pending_payment',
          fulfillmentStatus: 'new_order',
          createdAt: now,
          updatedAt: now,
        };

        orders.push(order);
        recordAudit(order.customerId ?? 'cust-1', 'CREATE_ORDER', 'order', order.id);

        notifyRecipient({
          recipientRole: 'seller',
          recipientId: seller.id,
          recipientPhone: seller.whatsappNumber,
          type: 'order_update',
          title: `New Order ${order.id.toUpperCase()}`,
          body: `${order.listingTitle} × ${order.quantity} (TZS ${order.totalTzs.toLocaleString('en-US')}) · Delivery: ${schedule.requestedDeliveryLabel} (${deliveryMethod === 'bus_upcountry' ? 'Upcountry Bus' : deliveryMethod === 'shop_pickup' ? 'Store Pickup' : 'Boda Boda'}).`,
          entityId: order.id,
        });

        return json(res, 201, { order, payment });
      }

      // Multi-Item Cart Checkout (Consolidated per Shop with Single Delivery Fee per Shop)
      if (req.method === 'POST' && path === '/api/v1/orders/cart') {
        const body = await readBody<{
          items?: Array<{ listingId: string; quantity?: number }>;
          customerId?: string;
          customerName?: string;
          customerPhone: string;
          deliveryAddress: string;
          deliveryDistrict: string;
          deliveryMethod?: OrderDeliveryMethod;
          deliverySchedulePreset?: DeliverySchedulePreset;
          requestedDeliveryDate?: string;
          paymentMethod: PaymentMethod;
        }>(req);

        const rawItems = Array.isArray(body.items) ? body.items : [];
        if (rawItems.length === 0) {
          return json(res, 400, { error: 'Your cart is empty.' });
        }

        // Merge duplicate listingIds in payload
        const qtyByListing = new Map<string, number>();
        for (const entry of rawItems) {
          const lid = String(entry?.listingId ?? '').trim();
          if (!lid) continue;
          const q = Math.max(1, Math.min(20, Math.floor(Number(entry.quantity ?? 1))));
          qtyByListing.set(lid, Math.min(20, (qtyByListing.get(lid) ?? 0) + q));
        }
        if (qtyByListing.size === 0) {
          return json(res, 400, { error: 'No valid products in cart.' });
        }

        // Atomic upfront validation before deducting any stock
        const groupedBySeller = new Map<
          string,
          { seller: SellerProfile; entries: Array<{ listing: ProductListing; quantity: number }> }
        >();

        for (const [lid, qty] of qtyByListing.entries()) {
          const listing = listings.find((l) => l.id === lid && l.status === 'active');
          if (!listing) {
            return json(res, 404, { error: `Product ${lid} is no longer available.` });
          }
          if (listing.vertical === 'service') {
            return json(res, 400, { error: `"${listing.title}" is a service and must be booked directly.` });
          }
          if (listing.stockQty < qty) {
            return json(res, 400, {
              error: `Insufficient stock for "${listing.title}" (${listing.stockQty} available).`,
            });
          }
          const seller = sellers.find((s) => s.id === listing.sellerId);
          if (!seller) {
            return json(res, 404, { error: `Shop for "${listing.title}" was not found.` });
          }
          const group = groupedBySeller.get(seller.id) ?? { seller, entries: [] };
          group.entries.push({ listing, quantity: qty });
          groupedBySeller.set(seller.id, group);
        }

        const deliveryMethod: OrderDeliveryMethod =
          body.deliveryMethod === 'bus_upcountry' || body.deliveryMethod === 'shop_pickup'
            ? body.deliveryMethod
            : 'boda';
        const schedule = resolveRequestedDeliverySchedule(
          body.deliverySchedulePreset,
          body.requestedDeliveryDate,
        );

        // Compute total across all shop orders and validate payment initiation upfront
        let grandTotalTzs = 0;
        const preparedGroups: Array<{
          seller: SellerProfile;
          entries: Array<{ listing: ProductListing; quantity: number }>;
          lineItems: OrderLineItem[];
          totalUnits: number;
          itemPriceTzs: number;
          deliveryFeeTzs: number;
          totalTzs: number;
        }> = [];

        for (const group of groupedBySeller.values()) {
          const lineItems: OrderLineItem[] = group.entries.map(({ listing, quantity }) => {
            const unitPriceTzs = listing.discountPriceTzs ?? listing.basePriceTzs;
            return {
              listingId: listing.id,
              title: listing.title,
              quantity,
              unitPriceTzs,
              lineTotalTzs: unitPriceTzs * quantity,
              imageUrl: listing.imageUrls?.[0],
            };
          });
          const totalUnits = lineItems.reduce((sum, li) => sum + li.quantity, 0);
          const itemPriceTzs = lineItems.reduce((sum, li) => sum + li.lineTotalTzs, 0);
          const deliveryFeeTzs =
            deliveryMethod === 'shop_pickup'
              ? 0
              : Math.max(0, ...group.entries.map((e) => e.listing.deliveryFeeTzs ?? 0));
          const totalTzs = itemPriceTzs + deliveryFeeTzs;
          grandTotalTzs += totalTzs;
          preparedGroups.push({
            seller: group.seller,
            entries: group.entries,
            lineItems,
            totalUnits,
            itemPriceTzs,
            deliveryFeeTzs,
            totalTzs,
          });
        }

        const firstOrderId = `ord-${1001 + orders.length}`;
        const batchPayment = await paymentGateway.initiatePayment({
          orderId: firstOrderId,
          amountTzs: grandTotalTzs,
          customerPhone: body.customerPhone ?? '',
          method: body.paymentMethod ?? 'mpesa',
        });

        if (batchPayment.status === 'failed') {
          return json(res, 400, { error: 'Invalid payment phone number or amount' });
        }

        const now = new Date().toISOString();
        const createdOrders: Order[] = [];

        for (const grp of preparedGroups) {
          for (const { listing, quantity } of grp.entries) {
            listing.stockQty -= quantity;
            if (listing.stockQty <= 0) {
              listing.stockQty = 0;
            }
          }

          const orderId = `ord-${1001 + orders.length}`;
          const firstItem = grp.lineItems[0];
          const extraItemsCount = grp.lineItems.length - 1;
          const summaryTitle =
            extraItemsCount > 0
              ? `${firstItem.title} + ${extraItemsCount} more`
              : firstItem.title;

          const order: Order = {
            id: orderId,
            listingId: firstItem.listingId,
            listingTitle: summaryTitle,
            items: grp.lineItems,
            sellerId: grp.seller.id,
            sellerName: grp.seller.shopName,
            sellerDistrict: grp.seller.district,
            customerId: body.customerId?.trim() || undefined,
            customerName: body.customerName?.trim() || undefined,
            customerPhone: body.customerPhone.trim(),
            deliveryAddress: body.deliveryAddress.trim() || `${body.deliveryDistrict}, Tanzania`,
            deliveryDistrict: body.deliveryDistrict || grp.seller.district,
            deliveryMethod,
            deliverySchedulePreset: schedule.preset,
            requestedDeliveryDate: schedule.requestedDeliveryDate,
            requestedDeliveryLabel: schedule.requestedDeliveryLabel,
            quantity: grp.totalUnits,
            itemPriceTzs: grp.itemPriceTzs,
            deliveryFeeTzs: grp.deliveryFeeTzs,
            totalTzs: grp.totalTzs,
            paymentMethod: body.paymentMethod ?? 'mpesa',
            paymentStatus: 'pending',
            payoutStatus: 'awaiting_payment',
            providerRef: batchPayment.providerRef,
            status: 'pending_payment',
            fulfillmentStatus: 'new_order',
            createdAt: now,
            updatedAt: now,
          };

          orders.push(order);
          createdOrders.push(order);
          recordAudit(order.customerId ?? 'cust-1', 'CREATE_CART_ORDER', 'order', order.id);

          notifyRecipient({
            recipientRole: 'seller',
            recipientId: grp.seller.id,
            recipientPhone: grp.seller.whatsappNumber,
            type: 'order_update',
            title: `New Order ${order.id.toUpperCase()}`,
            body: `${order.listingTitle} (${grp.totalUnits} pcs · TZS ${order.totalTzs.toLocaleString('en-US')}) · Delivery: ${schedule.requestedDeliveryLabel}.`,
            entityId: order.id,
          });
        }

        return json(res, 201, {
          orders: createdOrders,
          grandTotalTzs,
          payment: batchPayment,
        });
      }

      // Confirm Payment for Multiple Cart Orders in One Tap
      if (req.method === 'POST' && path === '/api/v1/orders/pay-batch') {
        const body = await readBody<{ orderIds?: string[] }>(req);
        const ids = Array.isArray(body.orderIds) ? body.orderIds : [];
        if (ids.length === 0) {
          return json(res, 400, { error: 'orderIds array is required' });
        }

        const confirmed: Order[] = [];
        for (const id of ids) {
          const order = orders.find((o) => o.id === id);
          if (!order) continue;
          if (order.paymentStatus !== 'paid') {
            const webhookPayload = JSON.stringify({
              orderId: order.id,
              providerRef: order.providerRef,
              status: 'paid',
            });
            const signature = paymentGateway.signWebhookPayload(webhookPayload);
            if (!paymentGateway.verifyWebhookSignature(webhookPayload, signature)) {
              return json(res, 400, { error: 'Webhook verification failed' });
            }
            settleOrderPaid(order);
            recordAudit('payment-gateway', 'CONFIRM_PAYMENT_AND_DISPATCH', 'order', order.id);
          }
          confirmed.push(order);
        }

        return json(res, 200, { orders: confirmed });
      }

      // Phase 2: Confirm Payment & Safeguard Funds in Protected Escrow
      if (req.method === 'POST' && /^\/api\/v1\/orders\/[^/]+\/pay$/.test(path)) {
        const orderId = path.split('/')[4];
        const order = orders.find((o) => o.id === orderId);
        if (!order) return json(res, 404, { error: 'Order not found' });

        if (order.paymentStatus === 'paid') {
          return json(res, 200, { order });
        }

        const webhookPayload = JSON.stringify({ orderId: order.id, providerRef: order.providerRef, status: 'paid' });
        const signature = paymentGateway.signWebhookPayload(webhookPayload);
        if (!paymentGateway.verifyWebhookSignature(webhookPayload, signature)) {
          return json(res, 400, { error: 'Webhook verification failed' });
        }

        settleOrderPaid(order);
        recordAudit('payment-gateway', 'CONFIRM_PAYMENT_AND_DISPATCH', 'order', order.id);

        return json(res, 200, { order });
      }

      // Phase 2: Advance ITAFUTE Boda Delivery Milestone (rider_assigned -> picked_up -> delivered)
      if (req.method === 'PATCH' && /^\/api\/v1\/orders\/[^/]+\/advance$/.test(path)) {
        const orderId = path.split('/')[4];
        const order = orders.find((o) => o.id === orderId);
        if (!order) return json(res, 404, { error: 'Order not found' });

        const now = new Date().toISOString();
        if (order.status === 'rider_assigned' || order.fulfillmentStatus === 'ready_for_pickup') {
          order.status = 'picked_up';
          order.fulfillmentStatus = 'dispatched';
          order.riderCollectedAt = order.riderCollectedAt ?? now;
          order.etaMinutes = 18;
        } else if (order.status === 'picked_up' || order.fulfillmentStatus === 'dispatched') {
          order.status = 'delivered';
          order.fulfillmentStatus = 'delivered';
          order.riderDeliveredAt = order.riderDeliveredAt ?? now;
          order.deliveredAt = order.deliveredAt ?? now;
          order.autoCompleteEligibleAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
          order.etaMinutes = 0;
        }
        order.updatedAt = now;
        recordAudit(order.rider?.id ?? 'rider', `ORDER_${order.status.toUpperCase()}`, 'order', order.id);

        notifyRecipient({
          recipientRole: 'customer',
          recipientId: order.customerId || '',
          recipientPhone: order.customerPhone,
          type: 'order_update',
          title:
            order.status === 'delivered'
              ? `Order Delivered (${order.id.toUpperCase()})`
              : `Boda On The Way (${order.id.toUpperCase()})`,
          body:
            order.status === 'delivered'
              ? `${order.listingTitle} has been delivered. Asante for shopping on ITAFUTE!`
              : `Your rider picked up ${order.listingTitle} from ${order.sellerName} — arriving in ~18 mins.`,
          entityId: order.id,
        });

        return json(res, 200, { order });
      }

      // =====================================================================
      // OPTION 4: CUSTOMER ACCOUNTS (PHONE + PIN) & REAL-TIME NOTIFICATIONS
      // =====================================================================
      if (req.method === 'POST' && path === '/api/v1/customer/auth/register') {
        const body = await readBody<{
          fullName: string;
          phone: string;
          district?: string;
          ward?: string;
          defaultAddress?: string;
          pin: string;
        }>(req);

        const fullName = body.fullName?.trim();
        const phoneNormalized = normalizeTzPhone(body.phone ?? '');
        const pin = String(body.pin ?? '').trim();

        if (!fullName || phoneNormalized.length < 9 || pin.length < 4) {
          return json(res, 400, {
            error: 'Full name, valid Tanzania phone number, and a 4+ digit PIN are required.',
          });
        }

        if (customerAccounts.some((a) => a.phoneNormalized === phoneNormalized)) {
          return json(res, 409, {
            error: 'This phone number already has a customer account. Please Sign In instead.',
          });
        }

        const customer: CustomerProfile = {
          id: `cust-${Date.now().toString(36)}-${customers.length + 1}`,
          fullName,
          phone: body.phone.trim(),
          district: body.district?.trim() || 'Dar es Salaam',
          ward: body.ward?.trim() || undefined,
          defaultAddress: body.defaultAddress?.trim() || undefined,
          createdAt: new Date().toISOString(),
        };
        customers.push(customer);

        const pinSalt = crypto.randomBytes(16).toString('hex');
        const pinHash = hashSellerPin(pin, pinSalt);
        customerAccounts.push({
          id: `cacc-${customerAccounts.length + 1}`,
          customerId: customer.id,
          phoneNormalized,
          pinSalt,
          pinHash,
          createdAt: customer.createdAt,
        });

        recordAudit(customer.id, 'REGISTER_CUSTOMER_ACCOUNT', 'customer', customer.id);
        return json(res, 201, {
          customer,
          token: issueCustomerToken(customer.id),
        });
      }

      if (req.method === 'POST' && path === '/api/v1/customer/auth/login') {
        const body = await readBody<{ phone: string; pin: string }>(req);
        const phoneNormalized = normalizeTzPhone(body.phone ?? '');
        const pin = String(body.pin ?? '').trim();

        if (phoneNormalized.length < 9 || pin.length < 4) {
          return json(res, 400, { error: 'Enter your phone number and 4+ digit PIN.' });
        }

        const account = customerAccounts.find((a) => a.phoneNormalized === phoneNormalized);
        if (!account) {
          return json(res, 404, { error: 'No customer account found for this phone number. Register first.' });
        }
        if (!verifySellerPin(pin, account.pinSalt, account.pinHash)) {
          return json(res, 401, { error: 'Incorrect PIN. Please try again.' });
        }

        const customer = customers.find((c) => c.id === account.customerId);
        if (!customer) {
          return json(res, 404, { error: 'Customer profile not found.' });
        }

        return json(res, 200, {
          customer,
          token: issueCustomerToken(customer.id),
        });
      }

      if (req.method === 'PATCH' && /^\/api\/v1\/customers\/[^/]+$/.test(path)) {
        const custId = path.split('/')[4];
        const customer = customers.find((c) => c.id === custId);
        if (!customer) return json(res, 404, { error: 'Customer not found' });
        const body = await readBody<Partial<CustomerProfile>>(req);
        if (typeof body.fullName === 'string' && body.fullName.trim()) customer.fullName = body.fullName.trim();
        if (typeof body.district === 'string' && body.district.trim()) customer.district = body.district.trim();
        if (typeof body.ward === 'string') customer.ward = body.ward.trim() || undefined;
        if (typeof body.defaultAddress === 'string') customer.defaultAddress = body.defaultAddress.trim() || undefined;
        saveStore();
        return json(res, 200, { customer });
      }

      // List Notifications & Unread Count
      if (req.method === 'GET' && path === '/api/v1/notifications') {
        const roleParam = (url.searchParams.get('role') ?? 'customer').toLowerCase();
        const role = (['customer', 'seller', 'creator'].includes(roleParam) ? roleParam : 'customer') as
          | 'customer'
          | 'seller'
          | 'creator';
        const userId = url.searchParams.get('userId') ?? undefined;
        const phone = url.searchParams.get('phone') ?? undefined;
        return json(res, 200, listRecipientNotifications({ role, userId, phone }));
      }

      if (req.method === 'POST' && path === '/api/v1/notifications/read-all') {
        const body = await readBody<{
          role?: 'customer' | 'seller' | 'creator';
          userId?: string;
          phone?: string;
        }>(req);
        const updated = markNotificationsRead({
          role: body.role ?? 'customer',
          userId: body.userId,
          phone: body.phone,
        });
        return json(res, 200, { updated });
      }

      if (req.method === 'PATCH' && /^\/api\/v1\/notifications\/[^/]+\/read$/.test(path)) {
        const notificationId = path.split('/')[4];
        const updated = markNotificationsRead({ notificationId });
        return json(res, 200, { updated });
      }

      if (req.method === 'POST' && path === '/api/v1/push/register') {
        const body = await readBody<{
          token: string;
          role: 'customer' | 'seller' | 'creator';
          userId: string;
          phone?: string;
          platform?: 'ios' | 'android' | 'web';
        }>(req);
        if (!body.token?.trim() || !body.userId?.trim()) {
          return json(res, 400, { error: 'token and userId are required' });
        }
        const device = registerPushDevice(body);
        return json(res, 200, { device });
      }

      // =====================================================================
      // OPTION 2: IN-APP SERVICE BOOKINGS & APPOINTMENT MANAGEMENT
      // =====================================================================
      if (req.method === 'GET' && path === '/api/v1/bookings') {
        const sellerId = url.searchParams.get('sellerId')?.trim();
        const customerId = url.searchParams.get('customerId')?.trim();
        const customerPhoneKey = normalizePhoneKey(url.searchParams.get('customerPhone') ?? undefined);

        const filtered = serviceBookings.filter((b) => {
          if (sellerId && b.sellerId !== sellerId) return false;
          if (customerId || customerPhoneKey) {
            const byId = Boolean(customerId && b.customerId === customerId);
            const byPhone = Boolean(customerPhoneKey && normalizePhoneKey(b.customerPhone) === customerPhoneKey);
            return byId || byPhone;
          }
          return true;
        });

        const sorted = [...filtered].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        return json(res, 200, { bookings: sorted });
      }

      if (req.method === 'POST' && path === '/api/v1/bookings') {
        const body = await readBody<{
          listingId: string;
          serviceTitle?: string;
          categoryId?: string;
          sellerId?: string;
          sellerName?: string;
          sellerPhone?: string;
          customerId?: string;
          customerName: string;
          customerPhone: string;
          preferredDate: string;
          preferredTimeSlot: string;
          locationMode?: ServiceLocationMode;
          serviceAddress?: string;
          district?: string;
          notes?: string;
          agreedPriceTzs?: number;
        }>(req);

        const customerName = body.customerName?.trim();
        const customerPhone = body.customerPhone?.trim();
        const preferredDate = body.preferredDate?.trim();
        const preferredTimeSlot = body.preferredTimeSlot?.trim();

        if (!body.listingId || !customerName || !customerPhone || !preferredDate || !preferredTimeSlot) {
          return json(res, 400, {
            error: 'listingId, customerName, customerPhone, preferredDate, and preferredTimeSlot are required.',
          });
        }

        const localListing = listings.find((l) => l.id === body.listingId);
        const localSeller = localListing
          ? sellers.find((s) => s.id === localListing.sellerId)
          : body.sellerId
            ? sellers.find((s) => s.id === body.sellerId)
            : undefined;

        const resolvedSellerId = localSeller?.id ?? body.sellerId ?? 'external-provider';
        const resolvedSellerName = localSeller?.shopName ?? body.sellerName?.trim() ?? 'Service Provider';
        const resolvedSellerPhone = localSeller?.whatsappNumber ?? body.sellerPhone?.trim() ?? '';
        const resolvedTitle = localListing?.title ?? body.serviceTitle?.trim() ?? 'Service Appointment';
        const resolvedCategory = localListing?.categoryId ?? body.categoryId ?? 'other_service';
        const resolvedPrice =
          typeof body.agreedPriceTzs === 'number'
            ? body.agreedPriceTzs
            : (localListing?.basePriceTzs ?? 0);

        const now = new Date().toISOString();
        const booking: ServiceBooking = {
          id: `bkg-${2001 + serviceBookings.length}`,
          listingId: body.listingId,
          serviceTitle: resolvedTitle,
          categoryId: resolvedCategory,
          sellerId: resolvedSellerId,
          sellerName: resolvedSellerName,
          sellerPhone: resolvedSellerPhone,
          customerId: body.customerId?.trim() || undefined,
          customerName,
          customerPhone,
          preferredDate,
          preferredTimeSlot,
          locationMode: body.locationMode ?? localListing?.serviceLocationMode ?? 'in_studio',
          serviceAddress: body.serviceAddress?.trim() || undefined,
          district: body.district?.trim() || localSeller?.district || 'Dar es Salaam',
          notes: body.notes?.trim() || undefined,
          agreedPriceTzs: Math.max(0, resolvedPrice),
          paymentStatus: 'pending',
          status: 'pending',
          createdAt: now,
          updatedAt: now,
        };

        serviceBookings.push(booking);
        recordAudit(booking.customerId ?? 'cust-1', 'CREATE_SERVICE_BOOKING', 'booking', booking.id);

        if (localSeller) {
          notifyRecipient({
            recipientRole: 'seller',
            recipientId: localSeller.id,
            recipientPhone: localSeller.whatsappNumber,
            type: 'booking_created',
            title: `New Booking: ${booking.serviceTitle}`,
            body: `${booking.customerName} requested ${booking.preferredDate} at ${booking.preferredTimeSlot} (${booking.locationMode === 'mobile_home' ? 'Home Visit' : booking.locationMode === 'online' ? 'Online' : 'At Studio'}).`,
            entityId: booking.id,
          });
        }

        notifyRecipient({
          recipientRole: 'customer',
          recipientId: booking.customerId || '',
          recipientPhone: booking.customerPhone,
          type: 'booking_created',
          title: `Booking Sent (${booking.id.toUpperCase()})`,
          body: `Requested "${booking.serviceTitle}" with ${booking.sellerName} on ${booking.preferredDate} at ${booking.preferredTimeSlot}.`,
          entityId: booking.id,
        });

        return json(res, 201, { booking });
      }

      if (req.method === 'PATCH' && /^\/api\/v1\/bookings\/[^/]+$/.test(path)) {
        const bookingId = path.split('/')[4];
        const booking = serviceBookings.find((b) => b.id === bookingId);
        if (!booking) return json(res, 404, { error: 'Booking not found' });

        const body = await readBody<{
          status?: ServiceBookingStatus;
          quotedPriceTzs?: number;
          preferredDate?: string;
          preferredTimeSlot?: string;
          providerNote?: string;
          actorRole?: 'customer' | 'seller';
        }>(req);

        if (body.status && ['pending', 'confirmed', 'rescheduled', 'completed', 'cancelled'].includes(body.status)) {
          booking.status = body.status;
        }
        if (typeof body.quotedPriceTzs === 'number' && body.quotedPriceTzs >= 0) {
          booking.quotedPriceTzs = body.quotedPriceTzs;
          if (body.quotedPriceTzs > 0) booking.agreedPriceTzs = body.quotedPriceTzs;
        }
        if (typeof body.preferredDate === 'string' && body.preferredDate.trim()) {
          booking.preferredDate = body.preferredDate.trim();
        }
        if (typeof body.preferredTimeSlot === 'string' && body.preferredTimeSlot.trim()) {
          booking.preferredTimeSlot = body.preferredTimeSlot.trim();
        }
        if (typeof body.providerNote === 'string') {
          booking.providerNote = body.providerNote.trim() || undefined;
        }
        booking.updatedAt = new Date().toISOString();
        saveStore();

        if (body.actorRole === 'customer' && booking.status === 'cancelled') {
          notifyRecipient({
            recipientRole: 'seller',
            recipientId: booking.sellerId,
            recipientPhone: booking.sellerPhone,
            type: 'booking_updated',
            title: `Booking Cancelled (${booking.id.toUpperCase()})`,
            body: `${booking.customerName} cancelled the appointment for "${booking.serviceTitle}".`,
            entityId: booking.id,
          });
        } else {
          const priceNote =
            booking.agreedPriceTzs > 0 ? ` · Rate: TZS ${booking.agreedPriceTzs.toLocaleString('en-US')}` : '';
          notifyRecipient({
            recipientRole: 'customer',
            recipientId: booking.customerId || '',
            recipientPhone: booking.customerPhone,
            type: 'booking_updated',
            title: `Appointment ${booking.status.toUpperCase()}: ${booking.sellerName}`,
            body: `"${booking.serviceTitle}" (${booking.preferredDate} at ${booking.preferredTimeSlot}) is now ${booking.status}${priceNote}.${booking.providerNote ? ` Note: ${booking.providerNote}` : ''}`,
            entityId: booking.id,
          });
        }

        return json(res, 200, { booking });
      }

      if (req.method === 'POST' && /^\/api\/v1\/bookings\/[^/]+\/pay$/.test(path)) {
        const bookingId = path.split('/')[4];
        const booking = serviceBookings.find((b) => b.id === bookingId);
        if (!booking) return json(res, 404, { error: 'Booking not found' });

        const body = await readBody<{ paymentMethod?: PaymentMethod; customerPhone?: string }>(req);
        const amount = booking.quotedPriceTzs ?? booking.agreedPriceTzs;
        if (amount <= 0) {
          return json(res, 400, { error: 'Wait for provider to confirm service rate before paying.' });
        }

        const payment = await paymentGateway.initiatePayment({
          orderId: booking.id,
          amountTzs: amount,
          customerPhone: body.customerPhone?.trim() || booking.customerPhone,
          method: body.paymentMethod ?? 'mpesa',
        });
        if (payment.status === 'failed') {
          return json(res, 400, { error: 'Invalid payment phone number.' });
        }

        booking.paymentMethod = body.paymentMethod ?? 'mpesa';
        booking.paymentStatus = 'paid';
        booking.providerRef = payment.providerRef;
        if (booking.status === 'pending') booking.status = 'confirmed';
        booking.updatedAt = new Date().toISOString();
        recordAudit(booking.customerId ?? 'cust-1', 'PAY_SERVICE_BOOKING', 'booking', booking.id);

        notifyRecipient({
          recipientRole: 'seller',
          recipientId: booking.sellerId,
          recipientPhone: booking.sellerPhone,
          type: 'booking_updated',
          title: `Booking Paid: TZS ${amount.toLocaleString('en-US')}`,
          body: `${booking.customerName} paid for "${booking.serviceTitle}" (${booking.preferredDate} · ${booking.preferredTimeSlot}).`,
          entityId: booking.id,
        });

        return json(res, 200, { booking, payment });
      }

      return json(res, 404, { error: 'Not found' });
    } catch (err) {
      return json(res, 500, { error: err instanceof Error ? err.message : 'Internal server error' });
    }
  });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const port = Number(process.env.PORT ?? 4000);
  await initStore();
  // Remove any previously auto-indexed external sample shops/listings so only joined shops remain
  let purgedExternal = false;
  for (let i = sellers.length - 1; i >= 0; i -= 1) {
    if (sellers[i].id.startsWith('idx-')) {
      sellers.splice(i, 1);
      purgedExternal = true;
    }
  }
  for (let i = listings.length - 1; i >= 0; i -= 1) {
    if (listings[i].sellerId.startsWith('idx-')) {
      listings.splice(i, 1);
      purgedExternal = true;
    }
  }
  if (purgedExternal) saveStore();
  createApiServer().listen(port, '0.0.0.0', () => {
    console.log(`ITAFUTE API listening on http://localhost:${port}`);
    const nets = os.networkInterfaces();
    for (const iface of Object.values(nets)) {
      for (const info of iface ?? []) {
        if (info.family === 'IPv4' && !info.internal) {
          console.log(`ITAFUTE API LAN URL: http://${info.address}:${port}`);
        }
      }
    }
  });
}
