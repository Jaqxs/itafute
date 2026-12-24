process.env.ITAFUTE_DISABLE_LIVE_AI = '1';
process.env.ITAFUTE_DISABLE_LIVE_SEARCH = '1';
process.env.ITAFUTE_IN_MEMORY = '1';

import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type http from 'node:http';
import { parseHiiQuery } from '../src/hiiParser.ts';
import { computeRelevanceAndTier, hasSpecConflict, normalizeProductQuery, parsePriceToTzs } from '../src/liveSearch.ts';
import { signMetaWebhookPayload } from '../src/instagramSync.ts';
import { createApiServer } from '../src/server.ts';
import { listings, productRequests, resetStore, riders, sellerOffers, sellers } from '../src/store.ts';

let server: http.Server;
let baseUrl: string;

function seedTestFixtures() {
  resetStore();
  sellers.push(
    {
      id: 'sel-1',
      shopName: 'Zuri Bags TZ',
      slug: 'zuri-bags-tz',
      district: 'Kinondoni',
      ward: 'Sinza',
      instagramHandle: '@zuribagstz',
      whatsappNumber: '+255712000101',
      verificationStatus: 'verified',
      ratingAvg: 4.8,
    },
    {
      id: 'sel-2',
      shopName: 'Kariakoo Luxe',
      slug: 'kariakoo-luxe',
      district: 'Ilala',
      ward: 'Kariakoo',
      instagramHandle: '@kariakooluxe',
      whatsappNumber: '+255713000202',
      verificationStatus: 'verified',
      ratingAvg: 4.6,
    },
    {
      id: 'sel-3',
      shopName: 'Msasani Glow Boutique',
      slug: 'msasani-glow',
      district: 'Kinondoni',
      ward: 'Msasani',
      whatsappNumber: '+255714000303',
      verificationStatus: 'pending',
      ratingAvg: 4.5,
    },
  );

  listings.push(
    {
      id: 'lst-1',
      sellerId: 'sel-1',
      categoryId: 'bags',
      vertical: 'product',
      title: 'Classic Brown Leather Handbag',
      description: 'Genuine brown leather handbag',
      basePriceTzs: 82000,
      canonicalGroupId: 'canon-brown-leather-bag',
      status: 'active',
      source: 'instagram',
      colors: ['brown'],
      sizes: ['Medium'],
      stockQty: 6,
      imageUrls: [],
      deliveryFeeTzs: 5000,
    },
    {
      id: 'lst-2',
      sellerId: 'sel-2',
      categoryId: 'bags',
      vertical: 'product',
      title: 'Classic Brown Leather Handbag',
      description: 'Same genuine brown leather handbag',
      basePriceTzs: 89000,
      canonicalGroupId: 'canon-brown-leather-bag',
      status: 'active',
      source: 'manual',
      colors: ['brown'],
      sizes: ['Medium'],
      stockQty: 12,
      imageUrls: [],
      deliveryFeeTzs: 4000,
    },
    {
      id: 'lst-3',
      sellerId: 'sel-1',
      categoryId: 'bags',
      vertical: 'product',
      title: 'Woven Straw Beach Tote',
      description: 'Draft from Instagram',
      basePriceTzs: 0,
      status: 'draft',
      source: 'instagram',
      colors: ['tan'],
      sizes: ['Large'],
      stockQty: 0,
      imageUrls: [],
    },
    {
      id: 'lst-4',
      sellerId: 'sel-1',
      categoryId: 'shoes',
      vertical: 'product',
      title: 'White Everyday Runner Sneakers',
      description: 'Breathable sneakers',
      basePriceTzs: 74000,
      status: 'active',
      source: 'manual',
      colors: ['white'],
      sizes: ['42'],
      stockQty: 5,
      imageUrls: [],
      deliveryFeeTzs: 5000,
    },
    {
      id: 'lst-5',
      sellerId: 'sel-2',
      categoryId: 'shoes',
      vertical: 'product',
      title: 'White Everyday Runner Sneakers',
      description: 'Kariakoo runners',
      basePriceTzs: 69000,
      status: 'active',
      source: 'instagram',
      colors: ['white'],
      sizes: ['42'],
      stockQty: 4,
      imageUrls: [],
      deliveryFeeTzs: 6000,
    },
  );

  productRequests.push({
    id: 'req-408',
    customerId: 'cust-1',
    categoryId: 'bags',
    descriptionText: 'Brown leather handbag below TZS 100,000',
    budgetMaxTzs: 100000,
    deliveryRequired: true,
    district: 'Kinondoni',
    status: 'open',
    createdAt: new Date().toISOString(),
  });

  sellerOffers.push({
    id: 'off-1',
    requestId: 'req-408',
    sellerId: 'sel-2',
    sellerName: 'Kariakoo Luxe',
    offeredPriceTzs: 86000,
    deliveryFeeTzs: 4000,
    etaMinutes: 75,
    stockConfirmed: true,
    photoUrls: [],
    status: 'pending',
  });

  riders.push({
    id: 'rid-1',
    fullName: 'Juma Hassan',
    phone: '+255754110201',
    plateNumber: 'MC 482 DZM',
    district: 'Kinondoni',
    ratingAvg: 4.9,
    isOnline: true,
    verificationStatus: 'verified',
  });
}

before(async () => {
  seedTestFixtures();
  server = createApiServer();
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

describe('ITAFUTE HII Bilingual Parser', () => {
  it('parses English query with budget, color, material, and category', () => {
    const parsed = parseHiiQuery('Brown leather handbag below TZS 100,000');
    assert.equal(parsed.category, 'bags');
    assert.equal(parsed.color, 'brown');
    assert.equal(parsed.material, 'leather');
    assert.equal(parsed.maxPriceTzs, 100000);
  });

  it('parses Swahili query with budget, color, material, and category', () => {
    const parsed = parseHiiQuery('Natafuta pochi ya ngozi ya kahawia chini ya TZS 100,000');
    assert.equal(parsed.category, 'bags');
    assert.equal(parsed.color, 'brown');
    assert.equal(parsed.material, 'leather');
    assert.equal(parsed.maxPriceTzs, 100000);
  });

  it('normalizes spoken specs and strictly rejects CPU, storage, model, and brand mismatches', () => {
    assert.equal(normalizeProductQuery('alaptop elitebook icore 7'), 'laptop elitebook i7');
    assert.equal(hasSpecConflict('alaptop elitebook icore 7', 'HP EliteBook 840 Core i5 8GB', ''), true);
    assert.equal(hasSpecConflict('alaptop elitebook icore 7', 'HP EliteBook 840 Core i7 16GB', ''), false);
    assert.equal(
      computeRelevanceAndTier('alaptop elitebook icore 7', 'HP EliteBook 840 Core i5 8GB', '').matchTier,
      'drop',
    );
    assert.equal(
      computeRelevanceAndTier('alaptop elitebook icore 7', 'HP EliteBook 840 Core i7 16GB Laptop', '').matchTier,
      'exact',
    );
    assert.equal(hasSpecConflict('iPhone 13 128GB', 'Apple iPhone 13 256GB', ''), true);
    assert.equal(hasSpecConflict('iPhone 13 128GB', 'Apple iPhone 14 128GB', ''), true);
    assert.equal(hasSpecConflict('brown leather handbag', 'Black leather handbag', ''), true);
    // Cross-family product mismatch MUST be dropped (never shown in Similar)
    assert.equal(
      computeRelevanceAndTier('brown leather handbag', 'Brown leather shoes for men', '').matchTier,
      'drop',
    );
    // Genuine near-match goes to Similar (close)
    assert.equal(
      computeRelevanceAndTier('HP EliteBook 840 G5 Core i7', 'HP EliteBook 840 G6 Core i7 16GB', '').matchTier,
      'close',
    );
    // Intel Core Ultra 7 + typo normalization ("ulta core 7" -> "ultra7", rejects Ultra 5 / Core i5)
    assert.equal(
      normalizeProductQuery('hp elitebook g11 ulta core 7 ssd 512gb ram 16gb'),
      'hp elitebook g11 ultra7 ssd 512gb ram 16gb',
    );
    assert.equal(
      computeRelevanceAndTier(
        'hp elitebook g11 ulta core 7 ssd 512gb ram 16gb',
        'HP EliteBook 840 G11 Core Ultra 7 16GB 512GB SSD',
        '',
      ).matchTier,
      'exact',
    );
    assert.equal(
      computeRelevanceAndTier(
        'hp elitebook g11 ulta core 7 ssd 512gb ram 16gb',
        'HP EliteBook 840 G11 Ultra 5 16GB 512GB SSD',
        '',
      ).matchTier,
      'drop',
    );
    // Multi-currency conversion for global web stores
    const usd = parsePriceToTzs('$400.00');
    assert.equal(usd.priceTzs, 1040000);
    assert.ok(usd.originalPriceLabel?.includes('$400'));
    assert.equal(parsePriceToTzs('TSh 850,000').priceTzs, 850000);
    // Regression: "sh" inside "Shoes" followed by a phone number must NEVER be misparsed as TZS 85,215,000
    assert.equal(parsePriceToTzs('Nike Air Force 1 White Shoes 0785215000').priceTzs, 0);
    // Regression: Samsung Galaxy S23 Ultra must strictly reject S24 Ultra
    assert.equal(
      computeRelevanceAndTier('Samsung Galaxy S23 Ultra 256GB', 'Samsung Galaxy S24 Ultra 256GB + 12GB', '').matchTier,
      'drop',
    );
  });
});

describe('ITAFUTE API v1 Endpoints', () => {
  it('returns price comparison sorted lowest price first', async () => {
    const res = await fetch(`${baseUrl}/api/v1/compare/canon-brown-leather-bag`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.offers.length, 2);
    assert.equal(data.offers[0].listing.basePriceTzs, 82000);
    assert.equal(data.offers[1].listing.basePriceTzs, 89000);
  });

  it('separates verified_identical from visually_similar in image search', async () => {
    const res = await fetch(`${baseUrl}/api/v1/search/image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ categoryHint: 'bags' }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.results[0].matchType, 'verified_identical');
    assert.equal(data.results[1].matchType, 'visually_similar');
  });

  it('masks customerId on seller request feed and accepts seller offers', async () => {
    const reqRes = await fetch(`${baseUrl}/api/v1/requests`);
    const reqData = await reqRes.json();
    assert.equal(reqData.requests[0].customerId, undefined);

    const offerRes = await fetch(`${baseUrl}/api/v1/requests/req-408/offers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sellerId: 'sel-1', offeredPriceTzs: 85000, deliveryFeeTzs: 5000 }),
    });
    assert.equal(offerRes.status, 201);
    const offerData = await offerRes.json();
    assert.equal(offerData.offer.sellerName, 'Zuri Bags TZ');
  });

  it('allows seller to confirm price/stock and publish Instagram draft', async () => {
    const approveRes = await fetch(`${baseUrl}/api/v1/seller/instagram/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ listingId: 'lst-3', priceTzs: 65000, stockQty: 8 }),
    });
    assert.equal(approveRes.status, 200);
    const data = await approveRes.json();
    assert.equal(data.listing.status, 'active');
    assert.equal(data.listing.basePriceTzs, 65000);
  });

  it('verifies seller in admin and writes immutable audit log', async () => {
    const verifyRes = await fetch(`${baseUrl}/api/v1/admin/sellers/sel-3/verify`, { method: 'PATCH' });
    assert.equal(verifyRes.status, 200);
    const verifyData = await verifyRes.json();
    assert.equal(verifyData.seller.verificationStatus, 'verified');

    const auditRes = await fetch(`${baseUrl}/api/v1/admin/audit-logs`);
    const auditData = await auditRes.json();
    assert.equal(auditData.auditLogs.length >= 1, true);
    assert.equal(auditData.auditLogs[0].action, 'VERIFY_SELLER');
  });

  it('filters search results by category and lists/accepts seller offers for a request', async () => {
    const searchRes = await fetch(`${baseUrl}/api/v1/search?category=shoes&sort=price_asc`);
    assert.equal(searchRes.status, 200);
    const searchData = await searchRes.json();
    assert.equal(searchData.count, 2);
    assert.equal(searchData.results[0].listing.basePriceTzs, 69000);

    const offersRes = await fetch(`${baseUrl}/api/v1/requests/req-408/offers`);
    assert.equal(offersRes.status, 200);
    const offersData = await offersRes.json();
    assert.equal(offersData.offers.length >= 1, true);

    const offerId = offersData.offers[0].id;
    const acceptRes = await fetch(`${baseUrl}/api/v1/requests/req-408/offers/${offerId}/accept`, {
      method: 'PATCH',
    });
    assert.equal(acceptRes.status, 200);
    const acceptData = await acceptRes.json();
    assert.equal(acceptData.offer.status, 'accepted');
    assert.equal(acceptData.request.status, 'accepted');
  });

  it('completes Phase 2 checkout, Mobile Money confirmation, and ITAFUTE Boda dispatch', async () => {
    const payStatusRes = await fetch(`${baseUrl}/api/v1/payments/status`);
    assert.equal(payStatusRes.status, 200);
    const payStatus = await payStatusRes.json();
    assert.equal(payStatus.configured, true);

    const createRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        listingId: 'lst-1',
        quantity: 1,
        customerPhone: '+255712345678',
        deliveryAddress: 'Shekilango Road, Sinza',
        deliveryDistrict: 'Kinondoni',
        paymentMethod: 'mpesa',
      }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.order.totalTzs, 87000);
    assert.equal(created.order.status, 'pending_payment');
    assert.equal(created.order.providerRef.startsWith('TZ-MPE-'), true);

    const payRes = await fetch(`${baseUrl}/api/v1/orders/${created.order.id}/pay`, {
      method: 'POST',
    });
    assert.equal(payRes.status, 200);
    const paid = await payRes.json();
    assert.equal(paid.order.paymentStatus, 'paid');
    assert.equal(paid.order.status, 'rider_assigned');
    assert.equal(paid.order.rider.district, 'Kinondoni');

    const pickRes = await fetch(`${baseUrl}/api/v1/orders/${created.order.id}/advance`, {
      method: 'PATCH',
    });
    const picked = await pickRes.json();
    assert.equal(picked.order.status, 'picked_up');

    const deliverRes = await fetch(`${baseUrl}/api/v1/orders/${created.order.id}/advance`, {
      method: 'PATCH',
    });
    const delivered = await deliverRes.json();
    assert.equal(delivered.order.status, 'delivered');
    assert.equal(delivered.order.etaMinutes, 0);
  });

  it('supports Phase 3 Seller Portal catalog, Instagram AI draft import, analytics, and Admin governance', async () => {
    const sellersRes = await fetch(`${baseUrl}/api/v1/sellers`);
    assert.equal(sellersRes.status, 200);
    const sellersData = await sellersRes.json();
    assert.ok(sellersData.sellers.length >= 3);

    // Import an Instagram caption into the seller draft queue
    const importRes = await fetch(`${baseUrl}/api/v1/seller/instagram/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sellerId: 'sel-1',
        caption: 'HP EliteBook 840 G11 Core Ultra 7 16GB 512GB SSD brand new, bei TSh 2,350,000 Kariakoo',
      }),
    });
    assert.equal(importRes.status, 201);
    const imported = await importRes.json();
    assert.equal(imported.draft.status, 'draft');
    assert.equal(imported.draft.basePriceTzs, 2350000);

    // Update listing stock/price via PATCH and verify seller analytics
    const patchRes = await fetch(`${baseUrl}/api/v1/listings/${imported.draft.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'active', stockQty: 4 }),
    });
    assert.equal(patchRes.status, 200);
    const patched = await patchRes.json();
    assert.equal(patched.listing.status, 'active');
    assert.equal(patched.listing.stockQty, 4);

    const analyticsRes = await fetch(`${baseUrl}/api/v1/seller/sel-1/analytics`);
    assert.equal(analyticsRes.status, 200);
    const analytics = await analyticsRes.json();
    assert.ok(analytics.activeListings >= 2);

    // Admin overview, rider onboarding + verification, and seller status update
    const riderRes = await fetch(`${baseUrl}/api/v1/admin/riders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Bakari Omari',
        phone: '+255715990011',
        plateNumber: 'MC 901 DZM',
        district: 'Ilala',
      }),
    });
    assert.equal(riderRes.status, 201);
    const riderData = await riderRes.json();
    const verifyRiderRes = await fetch(`${baseUrl}/api/v1/admin/riders/${riderData.rider.id}/verify`, {
      method: 'PATCH',
    });
    assert.equal(verifyRiderRes.status, 200);
    const verifiedRider = await verifyRiderRes.json();
    assert.equal(verifiedRider.rider.verificationStatus, 'verified');

    const overviewRes = await fetch(`${baseUrl}/api/v1/admin/overview`);
    assert.equal(overviewRes.status, 200);
    const overview = await overviewRes.json();
    assert.ok(overview.kpis.onlineRiders >= 2);
    assert.ok(overview.auditLogs.length > 0);
  });

  it('connects Instagram once, extracts multi-product Reels + copyright fallback, detects duplicates, verifies webhooks, and powers Discovery Feed', async () => {
    // 1. One-time Instagram Professional connection + automatic sync
    const connectRes = await fetch(`${baseUrl}/api/v1/seller/instagram/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sellerId: 'sel-1',
        igUsername: '@kariakoo_boutique_tz',
        accountType: 'BUSINESS',
        autoSyncNow: true,
      }),
    });
    assert.equal(connectRes.status, 200);
    const connected = await connectRes.json();
    assert.equal(connected.connection.syncStatus, 'connected');
    assert.equal(connected.connection.igUsername, 'kariakoo_boutique_tz');
    assert.ok(connected.connection.scopes.includes('instagram_business_basic'));

    // Multi-product Reel (3 items) + copyrighted-audio Reel (1 item) + Home photo (1 item) = 5 drafts
    assert.equal(connected.syncResult.createdDrafts.length, 5);
    assert.equal(connected.syncResult.copyrightRestrictedReels, 1);

    const multiReelDrafts = connected.syncResult.createdDrafts.filter(
      (d: { instagramMediaId?: string }) => d.instagramMediaId === 'ig-reel-multi-sel-1',
    );
    assert.equal(multiReelDrafts.length, 3);
    assert.ok(multiReelDrafts.every((d: { mediaType?: string; videoUrl?: string }) => d.mediaType === 'reel' && Boolean(d.videoUrl)));

    const copyrightDraft = connected.syncResult.createdDrafts.find(
      (d: { mediaCopyrightRestricted?: boolean }) => d.mediaCopyrightRestricted === true,
    );
    assert.ok(copyrightDraft);
    assert.equal(copyrightDraft.videoUrl, undefined);
    assert.ok(copyrightDraft.videoPermalink);

    // 2. Repeated sync skips already-imported media cleanly (duplicate protection)
    const resyncRes = await fetch(`${baseUrl}/api/v1/seller/instagram/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sellerId: 'sel-1' }),
    });
    assert.equal(resyncRes.status, 200);
    const resynced = await resyncRes.json();
    assert.equal(resynced.createdDrafts.length, 0);
    assert.equal(resynced.skippedDuplicates, 3);

    // 3. Publish drafts (including video-discovered items + 1 sponsored item)
    for (let i = 0; i < connected.syncResult.createdDrafts.length; i += 1) {
      const draft = connected.syncResult.createdDrafts[i];
      const approveRes = await fetch(`${baseUrl}/api/v1/seller/instagram/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listingId: draft.id,
          priceTzs: draft.basePriceTzs || 65000,
          stockQty: 5,
          isSponsored: i === 4,
        }),
      });
      assert.equal(approveRes.status, 200);
    }

    // 4. Video-discovered products are searchable alongside ordinary listings
    const searchVideoRes = await fetch(`${baseUrl}/api/v1/search?q=Silk%20Wrap%20Midi%20Dress`);
    assert.equal(searchVideoRes.status, 200);
    const searchVideo = await searchVideoRes.json();
    assert.ok(searchVideo.results.some((r: { listing: { mediaType?: string } }) => r.listing.mediaType === 'reel'));

    // 5. Automatic Shopping Discovery Feed returns Videos/Reels, New, Trending, Categories, Personalised & Sponsored
    const feedRes = await fetch(
      `${baseUrl}/api/v1/discovery/feed?district=Ilala&recentCategories=fashion,beauty`,
    );
    assert.equal(feedRes.status, 200);
    const feed = await feedRes.json();
    assert.ok(feed.videosAndReels.length >= 2);
    const multiReelGroup = feed.videosAndReels.find(
      (v: { mediaId: string }) => v.mediaId === 'ig-reel-multi-sel-1',
    );
    assert.ok(multiReelGroup);
    assert.equal(multiReelGroup.products.length, 3);
    assert.ok(feed.newFromConnectedShops.length > 0);
    assert.ok(feed.trendingProducts.length > 0);
    assert.ok(feed.categorySpotlights.fashion.length > 0);
    assert.ok(feed.categorySpotlights.beauty.length > 0);
    assert.ok(feed.personalizedForYou.length > 0);
    assert.ok(feed.sponsoredProducts.length >= 1);
    assert.equal(feed.sponsoredProducts[0].listing.isSponsored, true);
    assert.equal(feed.sponsoredProducts[0].listing.sponsorLabel, 'Sponsored');

    // 6. Meta Webhook rejects invalid signature and accepts verified X-Hub-Signature-256
    const badSigRes = await fetch(`${baseUrl}/api/v1/webhooks/instagram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': 'sha256=invalid' },
      body: JSON.stringify({ entry: [] }),
    });
    assert.equal(badSigRes.status, 401);

    const webhookBody = JSON.stringify({
      entry: [
        {
          id: connected.connection.igUserId,
          media: [
            {
              id: 'ig-webhook-post-999',
              media_type: 'IMAGE',
              media_product_type: 'FEED',
              caption: 'Wireless Bluetooth Speaker Waterproof - TZS 95,000 Dar es Salaam',
              media_url: 'https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?w=800',
              permalink: 'https://www.instagram.com/kariakoo_boutique_tz/p/webhook999/',
              timestamp: new Date().toISOString(),
            },
          ],
        },
      ],
    });
    const goodSigRes = await fetch(`${baseUrl}/api/v1/webhooks/instagram`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-hub-signature-256': signMetaWebhookPayload(webhookBody),
      },
      body: webhookBody,
    });
    assert.equal(goodSigRes.status, 200);
    const webhookData = await goodSigRes.json();
    assert.equal(webhookData.received, true);
    assert.equal(webhookData.syncedAccounts, 1);
    assert.equal(webhookData.newDrafts, 1);
  });

  it('intelligently matches broad general queries (shoes, laptop, bag, viatu) while rejecting accessories and preserving strict spec precision', async () => {
    const { computeRelevanceAndTier, isBroadCategoryQuery } = await import('../src/liveSearch.ts');

    // Broad detection
    assert.equal(isBroadCategoryQuery('shoes'), true);
    assert.equal(isBroadCategoryQuery('laptop'), true);
    assert.equal(isBroadCategoryQuery('bag'), true);
    assert.equal(isBroadCategoryQuery('viatu'), true);
    assert.equal(isBroadCategoryQuery('HP EliteBook 840 G5 Core i7 16GB'), false);

    // Broad "shoes" matches sneakers & heels without literal word "shoes", rejects laces & handbags
    assert.equal(computeRelevanceAndTier('shoes', 'Nike Air Force 1 White Low', 'Fresh Dar stock').matchTier, 'exact');
    assert.equal(computeRelevanceAndTier('shoes', 'Block Heel Strappy Sandals Gold', 'Sizes 37-41').matchTier, 'exact');
    assert.equal(computeRelevanceAndTier('shoes', 'Replacement Flat Cotton Shoelaces', 'Pair').matchTier, 'drop');
    assert.equal(computeRelevanceAndTier('shoes', 'Tan Leather Crossbody Handbag', 'Women bag').matchTier, 'drop');

    // Broad "laptop" matches EliteBook & MacBook, rejects charger, iPhone, AND backpacks whose description mentions laptop
    assert.equal(computeRelevanceAndTier('laptop', 'HP EliteBook 840 G11 Core Ultra 7', '16GB 512GB').matchTier, 'exact');
    assert.equal(computeRelevanceAndTier('laptop', 'Apple MacBook Air M2 256GB', 'Sealed').matchTier, 'exact');
    assert.equal(computeRelevanceAndTier('laptop', 'HP 65W USB-C Laptop Charger Adapter', 'Original').matchTier, 'drop');
    assert.equal(computeRelevanceAndTier('laptop', 'iPhone 14 Pro Max 256GB', 'Clean used').matchTier, 'drop');
    assert.equal(computeRelevanceAndTier('laptop', 'Canvas Travel Backpack', 'Fits a 15-inch laptop easily').matchTier, 'drop');

    // Broad "bag" matches tote/crossbody/backpack even without literal word "bag"
    assert.equal(computeRelevanceAndTier('bag', 'Structured Tan Leather Tote', 'Office size').matchTier, 'exact');
    assert.equal(computeRelevanceAndTier('bag', 'Classic Canvas Backpack', 'Water resistant').matchTier, 'exact');

    // End-to-end /api/v1/search?q=shoes and ?q=laptop find local listings intelligently
    const shoesSearch = await (await fetch(`${baseUrl}/api/v1/search?q=shoes`)).json();
    assert.ok(shoesSearch.results.length >= 1);
    assert.ok(
      shoesSearch.results.some((r: { listing: { categoryId: string } }) => r.listing.categoryId === 'shoes'),
    );

    const laptopSearch = await (await fetch(`${baseUrl}/api/v1/search?q=laptop`)).json();
    assert.ok(
      laptopSearch.results.some((r: { listing: { title: string } }) => /elitebook/i.test(r.listing.title)),
    );

    // Nationwide .co.tz product page JSON-LD & OpenGraph metadata extraction
    const { extractProductMetaFromHtml } = await import('../src/liveSearch.ts');
    const sampleHtml = `
      <html><head>
        <meta property="og:image" content="https://shop.co.tz/img/shoe.jpg" />
        <script type="application/ld+json">
          {"@type":"Product","name":"Nike Air Max","offers":{"price":"145000","priceCurrency":"TZS"}}
        </script>
      </head></html>`;
    const meta = extractProductMetaFromHtml(sampleHtml);
    assert.equal(meta.priceTzs, 145000);
    assert.equal(meta.imageUrl, 'https://shop.co.tz/img/shoe.jpg');
  });

  it('registers a seller shop with Phone + PIN, blocks duplicate phone, rejects wrong PIN, and signs into own shop', async () => {
    const regRes = await fetch(`${baseUrl}/api/v1/seller/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shopName: 'Sinza Luxury Shoes',
        district: 'Kinondoni',
        ward: 'Sinza',
        whatsappNumber: '0755123456',
        instagramHandle: '@sinzaluxury',
        pin: '2580',
      }),
    });
    assert.equal(regRes.status, 201);
    const registered = await regRes.json();
    assert.equal(registered.seller.shopName, 'Sinza Luxury Shoes');
    assert.ok(registered.token);

    // Duplicate phone blocked (normalized +255755123456 matches 0755123456)
    const dupRes = await fetch(`${baseUrl}/api/v1/seller/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shopName: 'Another Shop',
        district: 'Ilala',
        whatsappNumber: '+255755123456',
        pin: '9999',
      }),
    });
    assert.equal(dupRes.status, 409);

    // Wrong PIN rejected
    const badPinRes = await fetch(`${baseUrl}/api/v1/seller/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '+255755123456', pin: '0000' }),
    });
    assert.equal(badPinRes.status, 401);

    // Valid login succeeds and returns the exact shop
    const loginRes = await fetch(`${baseUrl}/api/v1/seller/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '+255 755 123 456', pin: '2580' }),
    });
    assert.equal(loginRes.status, 200);
    const loggedIn = await loginRes.json();
    assert.equal(loggedIn.seller.id, registered.seller.id);
    assert.ok(loggedIn.token);
  });

  it('diversifies Explore feed across shops & categories and adapts ordering to user taste', async () => {
    const { rankAndDiversifyFeed } = await import('../src/rankingEngine.ts');

    const makeItem = (
      id: string,
      sellerId: string,
      shopName: string,
      categoryId: string,
      title: string,
      district = 'Kinondoni',
      brand?: string,
    ) => ({
      listing: {
        id,
        sellerId,
        title,
        description: `${title} available in Dar es Salaam`,
        categoryId,
        brand,
        basePriceTzs: 95000,
        currency: 'TZS' as const,
        stockQty: 5,
        status: 'active' as const,
        imageUrls: ['https://example.com/item.jpg'],
        sourceChannel: 'manual' as const,
        trendingScore: 80,
      },
      seller: {
        id: sellerId,
        shopName,
        district,
        ward: 'Sinza',
        whatsappNumber: '+255700000001',
        verificationStatus: 'verified' as const,
        ratingAvg: 4.8,
        deliveryReady: true,
      },
    });

    const pool = [
      // 6 items from the same shop & same category (the monotonous feed bug)
      makeItem('a1', 'shop-a', 'Kariakoo Kicks', 'shoes', 'Nike Air Force 1 White', 'Ilala', 'Nike'),
      makeItem('a2', 'shop-a', 'Kariakoo Kicks', 'shoes', 'Adidas Superstar Black', 'Ilala', 'Adidas'),
      makeItem('a3', 'shop-a', 'Kariakoo Kicks', 'shoes', 'Puma Suede Classic', 'Ilala', 'Puma'),
      makeItem('a4', 'shop-a', 'Kariakoo Kicks', 'shoes', 'New Balance 550 Cream', 'Ilala', 'New Balance'),
      makeItem('a5', 'shop-a', 'Kariakoo Kicks', 'shoes', 'Vans Old Skool Canvas', 'Ilala', 'Vans'),
      makeItem('a6', 'shop-a', 'Kariakoo Kicks', 'shoes', 'Converse Chuck 70 High', 'Ilala', 'Converse'),
      // Variety from other shops & categories
      makeItem('b1', 'shop-b', 'Zuri Bags TZ', 'bags', 'Structured Tan Leather Tote', 'Kinondoni', 'Zuri'),
      makeItem('c1', 'shop-c', 'Dar Tech Hub', 'electronics', 'Apple MacBook Air M2 256GB', 'Ilala', 'Apple'),
      makeItem('d1', 'shop-d', 'Mikocheni Couture', 'fashion', 'Silk Wrap Midi Dress Emerald', 'Kinondoni', 'Mikocheni'),
      makeItem('e1', 'shop-e', 'Masaki Glow', 'beauty', 'Vitamin C Radiance Serum 30ml', 'Kinondoni', 'Glow'),
    ];

    const diversified = rankAndDiversifyFeed(pool, { maxPerShop: 2, limit: 6 });
    assert.equal(diversified.length, 6);

    // No two consecutive items from the same shop
    for (let i = 1; i < diversified.length; i += 1) {
      assert.notEqual(
        diversified[i].seller.id,
        diversified[i - 1].seller.id,
        `Expected diverse shops at positions ${i - 1} and ${i}`,
      );
    }

    // Shop A is capped to at most 2 items in top 6
    const shopACount = diversified.filter((x) => x.seller.id === 'shop-a').length;
    assert.ok(shopACount <= 2, `Expected shop-a <= 2, got ${shopACount}`);

    // At least 4 distinct categories appear in top 6
    const distinctCats = new Set(diversified.map((x) => x.listing.categoryId));
    assert.ok(distinctCats.size >= 4, `Expected >= 4 categories, got ${distinctCats.size}`);

    // Taste adaptation: shopper browsing electronics + searching "macbook" gets MacBook #1
    const tailored = rankAndDiversifyFeed(pool, {
      recentCategories: ['electronics'],
      recentQueries: ['macbook'],
      recentBrands: ['Apple'],
      maxPerShop: 2,
      limit: 6,
    });
    assert.equal(tailored[0].listing.id, 'c1');
    // Still diversifies right after the tailored top pick
    assert.notEqual(tailored[1].seller.id, tailored[0].seller.id);

    // End-to-end /api/v1/search?sort=recommended with taste parameters
    const searchRes = await fetch(
      `${baseUrl}/api/v1/search?sort=recommended&recentCategories=fashion,bags&recentQueries=dress`,
    );
    assert.equal(searchRes.status, 200);
    const searchData = await searchRes.json();
    assert.ok(Array.isArray(searchData.results) && searchData.results.length > 0);
  });

  it('runs full ITAFUTE Creator Marketplace & Studio lifecycle (zero fake samples, register, recommend, upload video, duration-locked payout, analytics & admin config)', async () => {
    // 1. Starts with zero fake/sample creators (only real joined creators)
    const emptyRes = await fetch(`${baseUrl}/api/v1/creators`);
    assert.equal(emptyRes.status, 200);
    const emptyData = await emptyRes.json();
    assert.equal(emptyData.creators.length, 0);

    // 2. Register a real creator profile with payout account name & bank name + all socials
    const regRes = await fetch(`${baseUrl}/api/v1/creators`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Neema Juma',
        handle: '@neemastyle_tz',
        location: 'Arusha',
        followersCount: 42000,
        startingPriceTzs: 150000,
        categories: ['fashion', 'beauty'],
        instagramUrl: 'https://instagram.com/neemastyle_tz',
        tiktokUrl: 'https://tiktok.com/@neemastyle_tz',
        payoutMethod: 'bank',
        payoutAccountName: 'Neema Juma Mwanga',
        payoutBankName: 'CRDB Bank',
        payoutAccount: '0152000112233',
      }),
    });
    assert.equal(regRes.status, 201);
    const regData = await regRes.json();
    assert.equal(regData.creator.handle, '@neemastyle_tz');
    assert.equal(regData.creator.statsSource, 'self_reported');

    // 3. Auto-recommend matching creators for TZS 1,000,000 budget (10% commission -> 900,000 pool)
    const recRes = await fetch(`${baseUrl}/api/v1/creators/recommend`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'fashion',
        location: 'Arusha',
        totalBudgetTzs: 1000000,
        creatorsRequired: 5,
      }),
    });
    assert.equal(recRes.status, 200);
    const recData = await recRes.json();
    assert.equal(recData.recommended.length, 1);
    assert.equal(recData.budgetBreakdown.platformCommissionTzs, 100000);
    assert.equal(recData.budgetBreakdown.creatorsPoolTzs, 900000);

    // 4. Create campaign with Creator Studio video brief & 7-day duration lock
    const campRes = await fetch(`${baseUrl}/api/v1/campaigns`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sellerId: 'sel-1',
        title: 'Dar Skincare Launch',
        category: 'beauty',
        briefText: 'Demonstrate our Vitamin C serum in your own authentic style.',
        referenceVideoUrl: 'https://www.tiktok.com/@brand/video/ref-1',
        campaignDurationDays: 7,
        totalBudgetTzs: 1000000,
        creatorsRequired: 2,
        creatorIds: [regData.creator.id],
      }),
    });
    assert.equal(campRes.status, 201);
    const createdCamp = await campRes.json();
    assert.equal(createdCamp.campaign.platformCommissionTzs, 100000);
    assert.equal(createdCamp.campaign.creatorsPoolTzs, 900000);
    assert.equal(createdCamp.campaign.campaignDurationDays, 7);
    assert.equal(createdCamp.invites.length, 1);

    const campId = createdCamp.campaign.id;
    const inviteId = createdCamp.invites[0].id;

    // 5. Business funds campaign before proceeding
    const payRes = await fetch(`${baseUrl}/api/v1/campaigns/${campId}/pay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paymentMethod: 'mpesa' }),
    });
    assert.equal(payRes.status, 200);
    const paidCamp = await payRes.json();
    assert.equal(paidCamp.campaign.paymentStatus, 'paid');

    // 6. Creator accepts -> empty submit rejected -> valid submit persists links -> approve schedules auto-payout
    const accRes = await fetch(`${baseUrl}/api/v1/campaigns/${campId}/invites/${inviteId}/respond`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'accept' }),
    });
    assert.equal(accRes.status, 200);

    const emptySubRes = await fetch(`${baseUrl}/api/v1/campaigns/${campId}/invites/${inviteId}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(emptySubRes.status, 400);

    const subRes = await fetch(`${baseUrl}/api/v1/campaigns/${campId}/invites/${inviteId}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        submittedVideoUrl: 'https://itafute.app/studio/neema-demo.mp4',
        publicationUrl: 'https://instagram.com/reel/neema123',
      }),
    });
    assert.equal(subRes.status, 200);
    const submitted = await subRes.json();
    assert.equal(submitted.invite.publicationUrl, 'https://instagram.com/reel/neema123');

    const revRes = await fetch(`${baseUrl}/api/v1/campaigns/${campId}/invites/${inviteId}/review`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'approve' }),
    });
    assert.equal(revRes.status, 200);
    const reviewed = await revRes.json();
    assert.equal(reviewed.invite.status, 'approved');
    assert.equal(reviewed.invite.payoutStatus, 'scheduled');
    assert.ok(reviewed.invite.eligibleForPayoutAt);
    assert.equal(reviewed.invite.publicationUrl, 'https://instagram.com/reel/neema123');

    const payoutRes = await fetch(`${baseUrl}/api/v1/campaigns/${campId}/invites/${inviteId}/payout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(payoutRes.status, 200);
    const paidOut = await payoutRes.json();
    assert.equal(paidOut.invite.payoutStatus, 'paid');
    assert.ok(paidOut.invite.payoutRef);

    // 7. Campaign Analytics & Admin Config
    const analyticsRes = await fetch(`${baseUrl}/api/v1/campaigns/${campId}/analytics`);
    assert.equal(analyticsRes.status, 200);
    const analyticsData = await analyticsRes.json();
    assert.equal(analyticsData.analytics.videosApproved, 1);

    const cfgRes = await fetch(`${baseUrl}/api/v1/admin/creators/config`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ defaultCommissionPct: 12 }),
    });
    assert.equal(cfgRes.status, 200);
    const cfgData = await cfgRes.json();
    assert.equal(cfgData.config.defaultCommissionPct, 12);

    // 8. Persistent Creator Phone + PIN Auth, Profile Edit & Personalized Dashboard
    const authRegRes = await fetch(`${baseUrl}/api/v1/creator/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Salma Kibwana',
        handle: '@salma_dar',
        phone: '0754889900',
        pin: '4321',
        location: 'Dar es Salaam',
        startingPriceTzs: 160000,
      }),
    });
    assert.equal(authRegRes.status, 201);
    const authReg = await authRegRes.json();
    assert.equal(authReg.creator.handle, '@salma_dar');
    assert.ok(authReg.token);

    // Duplicate phone blocked
    const dupPhoneRes = await fetch(`${baseUrl}/api/v1/creator/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Another',
        handle: '@another_tz',
        phone: '+255754889900',
        pin: '1111',
      }),
    });
    assert.equal(dupPhoneRes.status, 409);

    // Wrong PIN rejected
    const badLoginRes = await fetch(`${baseUrl}/api/v1/creator/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '+255754889900', pin: '0000' }),
    });
    assert.equal(badLoginRes.status, 401);

    // Valid login succeeds
    const goodLoginRes = await fetch(`${baseUrl}/api/v1/creator/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '0754 889 900', pin: '4321' }),
    });
    assert.equal(goodLoginRes.status, 200);
    const goodLogin = await goodLoginRes.json();
    assert.equal(goodLogin.creator.id, authReg.creator.id);

    // Update profile & check personalized dashboard
    const patchProfRes = await fetch(`${baseUrl}/api/v1/creators/${authReg.creator.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ availability: 'busy', startingPriceTzs: 195000 }),
    });
    assert.equal(patchProfRes.status, 200);
    const patchedProf = await patchProfRes.json();
    assert.equal(patchedProf.creator.availability, 'busy');
    assert.equal(patchedProf.creator.startingPriceTzs, 195000);

    const dashRes = await fetch(`${baseUrl}/api/v1/creators/${authReg.creator.id}/dashboard`);
    assert.equal(dashRes.status, 200);
    const dash = await dashRes.json();
    assert.equal(dash.creator.id, authReg.creator.id);
    assert.ok(dash.wallet);
    assert.ok(Array.isArray(dash.openOpportunities));
  });

  it('separates Product Sellers from Service Providers and filters search by vertical', async () => {
    // Register a Service Provider via seller auth
    const svcRegRes = await fetch(`${baseUrl}/api/v1/seller/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shopName: 'Glamour Studio DSM',
        businessType: 'service',
        district: 'Dar es Salaam',
        ward: 'Mikocheni',
        whatsappNumber: '+255766112233',
        pin: '2468',
      }),
    });
    assert.equal(svcRegRes.status, 201);
    const svcReg = await svcRegRes.json();
    assert.equal(svcReg.seller.businessType, 'service');

    // Publish a service listing under beauty_salon category
    const svcListRes = await fetch(`${baseUrl}/api/v1/listings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sellerId: svcReg.seller.id,
        title: 'Bridal Makeup & Hair Package',
        categoryId: 'beauty_salon',
        vertical: 'service',
        basePriceTzs: 250000,
        pricingModel: 'starting_from',
        serviceDuration: '2 hrs',
        serviceLocationMode: 'mobile_home',
        availabilityNote: 'Mon–Sun 7am–8pm',
      }),
    });
    assert.equal(svcListRes.status, 201);
    const svcList = await svcListRes.json();
    assert.equal(svcList.listing.vertical, 'service');
    assert.equal(svcList.listing.pricingModel, 'starting_from');
    assert.equal(svcList.listing.serviceDuration, '2 hrs');
    assert.equal(svcList.listing.serviceLocationMode, 'mobile_home');

    // Search with vertical=service returns only services
    const onlySvcRes = await fetch(`${baseUrl}/api/v1/search?vertical=service&registeredOnly=true`);
    assert.equal(onlySvcRes.status, 200);
    const onlySvc = await onlySvcRes.json();
    assert.ok(onlySvc.results.length >= 1);
    assert.ok(onlySvc.results.every((r: { listing: { vertical?: string } }) => r.listing.vertical === 'service'));
    assert.ok(onlySvc.results.some((r: { listing: { id: string } }) => r.listing.id === svcList.listing.id));

    // Search with vertical=product excludes services
    const onlyProdRes = await fetch(`${baseUrl}/api/v1/search?vertical=product&registeredOnly=true`);
    assert.equal(onlyProdRes.status, 200);
    const onlyProd = await onlyProdRes.json();
    assert.ok(onlyProd.results.every((r: { listing: { vertical?: string } }) => (r.listing.vertical ?? 'product') === 'product'));
    assert.ok(!onlyProd.results.some((r: { listing: { id: string } }) => r.listing.id === svcList.listing.id));

    // AI Assistant (/api/v1/hii/query) recognizes service queries and explains how to access the service
    const hiiSvcRes = await fetch(`${baseUrl}/api/v1/hii/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'Looking for bridal makeup salon in Dar es Salaam' }),
    });
    assert.equal(hiiSvcRes.status, 200);
    const hiiSvc = await hiiSvcRes.json();
    assert.equal(hiiSvc.brief?.vertical, 'service');
    assert.equal(hiiSvc.brief?.category, 'beauty_salon');
    assert.ok(Array.isArray(hiiSvc.brief?.howToAccess) && hiiSvc.brief.howToAccess.length >= 3);
    assert.ok(hiiSvc.matches.some((m: { listing: { id: string } }) => m.listing.id === svcList.listing.id));

    // Phrase-level service disambiguation: "phone repair" must route to repairs service, NOT electronics product
    const phoneRepairRes = await fetch(`${baseUrl}/api/v1/hii/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'Where can I get my phone screen repaired in Kinondoni?' }),
    });
    assert.equal(phoneRepairRes.status, 200);
    const phoneRepair = await phoneRepairRes.json();
    assert.equal(phoneRepair.brief?.vertical, 'service');
    assert.equal(phoneRepair.brief?.category, 'repairs');
    assert.ok(Array.isArray(phoneRepair.brief?.howToAccess) && phoneRepair.brief.howToAccess.length >= 3);
    assert.ok(phoneRepair.matches.every((m: { listing: { vertical?: string } }) => m.listing.vertical === 'service'));
  });

  it('runs full Customer Account auth, In-App Service Booking lifecycle, and Real-Time Notifications', async () => {
    // 1. Register Customer Account with Phone + PIN
    const custRegRes = await fetch(`${baseUrl}/api/v1/customer/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Neema Joseph',
        phone: '+255744112299',
        district: 'Dar es Salaam',
        defaultAddress: 'Mikocheni B, Rose Garden Rd',
        pin: '5678',
      }),
    });
    assert.equal(custRegRes.status, 201);
    const custReg = await custRegRes.json();
    assert.equal(custReg.customer.fullName, 'Neema Joseph');
    assert.ok(custReg.token);

    // Duplicate customer phone blocked, wrong PIN rejected, valid login succeeds
    const dupRes = await fetch(`${baseUrl}/api/v1/customer/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'Dup', phone: '0744 112 299', pin: '1111' }),
    });
    assert.equal(dupRes.status, 409);

    const badPinRes = await fetch(`${baseUrl}/api/v1/customer/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '0744112299', pin: '0000' }),
    });
    assert.equal(badPinRes.status, 401);

    const loginRes = await fetch(`${baseUrl}/api/v1/customer/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '0744 112 299', pin: '5678' }),
    });
    assert.equal(loginRes.status, 200);

    // Register Expo Push token for customer
    const pushRes = await fetch(`${baseUrl}/api/v1/push/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: 'ExponentPushToken[test-neema-token]',
        role: 'customer',
        userId: custReg.customer.id,
        phone: custReg.customer.phone,
        platform: 'ios',
      }),
    });
    assert.equal(pushRes.status, 200);

    // 2. Register a Service Provider & quote-based AC repair service listing
    const provRes = await fetch(`${baseUrl}/api/v1/seller/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shopName: 'CoolAir Technicians TZ',
        businessType: 'service',
        district: 'Dar es Salaam',
        ward: 'Sinza',
        whatsappNumber: '+255755334455',
        pin: '1357',
      }),
    });
    assert.equal(provRes.status, 201);
    const prov = await provRes.json();

    const svcRes = await fetch(`${baseUrl}/api/v1/listings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sellerId: prov.seller.id,
        title: 'Home Split AC Servicing & Gas Refill',
        categoryId: 'repairs',
        vertical: 'service',
        basePriceTzs: 0,
        serviceDuration: '1 hr',
        serviceLocationMode: 'mobile_home',
      }),
    });
    assert.equal(svcRes.status, 201);
    const svc = await svcRes.json();

    // 3. Customer creates an In-App Service Booking
    const bkgRes = await fetch(`${baseUrl}/api/v1/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        listingId: svc.listing.id,
        customerId: custReg.customer.id,
        customerName: custReg.customer.fullName,
        customerPhone: custReg.customer.phone,
        preferredDate: '2026-12-26',
        preferredTimeSlot: '10:30 AM',
        locationMode: 'mobile_home',
        serviceAddress: 'Mikocheni B, Rose Garden Rd',
        district: 'Dar es Salaam',
        notes: '2 LG split AC units need servicing',
      }),
    });
    assert.equal(bkgRes.status, 201);
    const { booking } = await bkgRes.json();
    assert.equal(booking.status, 'pending');
    assert.equal(booking.sellerId, prov.seller.id);

    // Service Provider immediately receives booking_created notification
    const provNotifRes = await fetch(`${baseUrl}/api/v1/notifications?role=seller&userId=${prov.seller.id}`);
    assert.equal(provNotifRes.status, 200);
    const provNotifs = await provNotifRes.json();
    assert.ok(provNotifs.unreadCount >= 1);
    assert.equal(provNotifs.notifications[0].type, 'booking_created');

    // 4. Service Provider confirms booking with a custom TZS 90,000 quote & note
    const confirmRes = await fetch(`${baseUrl}/api/v1/bookings/${booking.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'confirmed',
        quotedPriceTzs: 90000,
        providerNote: 'Confirmed for 10:30 AM, bringing R410A gas gauge.',
        actorRole: 'seller',
      }),
    });
    assert.equal(confirmRes.status, 200);
    const confirmed = await confirmRes.json();
    assert.equal(confirmed.booking.status, 'confirmed');
    assert.equal(confirmed.booking.agreedPriceTzs, 90000);

    // Customer receives real-time booking_updated notification
    const custNotifRes = await fetch(
      `${baseUrl}/api/v1/notifications?role=customer&userId=${custReg.customer.id}`,
    );
    const custNotifs = await custNotifRes.json();
    assert.ok(custNotifs.unreadCount >= 2);
    assert.equal(custNotifs.notifications[0].type, 'booking_updated');

    // 5. Customer pays via M-Pesa & Provider marks completed
    const payBkgRes = await fetch(`${baseUrl}/api/v1/bookings/${booking.id}/pay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paymentMethod: 'mpesa', customerPhone: custReg.customer.phone }),
    });
    assert.equal(payBkgRes.status, 200);
    const paidBkg = await payBkgRes.json();
    assert.equal(paidBkg.booking.paymentStatus, 'paid');

    const compRes = await fetch(`${baseUrl}/api/v1/bookings/${booking.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'completed', actorRole: 'seller' }),
    });
    assert.equal(compRes.status, 200);

    // Analytics reflects paid service booking revenue
    const statRes = await fetch(`${baseUrl}/api/v1/seller/${prov.seller.id}/analytics`);
    const stats = await statRes.json();
    assert.equal(stats.grossRevenueTzs, 90000);
    assert.equal(stats.totalOrders, 1);

    // Mark all customer notifications read
    const readAllRes = await fetch(`${baseUrl}/api/v1/notifications/read-all`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'customer', userId: custReg.customer.id }),
    });
    assert.equal(readAllRes.status, 200);
    const afterReadRes = await fetch(
      `${baseUrl}/api/v1/notifications?role=customer&userId=${custReg.customer.id}`,
    );
    const afterRead = await afterReadRes.json();
    assert.equal(afterRead.unreadCount, 0);
  });

  it('persists creator cover photo & custom service rates and updates product images on edit', async () => {
    const suffix = Date.now().toString().slice(-6);
    const crtRes = await fetch(`${baseUrl}/api/v1/creator/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Zahara Studio',
        handle: `@zahara_${suffix}`,
        phone: `0768${suffix}`,
        pin: '4321',
        avatarUrl: 'data:image/jpeg;base64,AVATAR123',
        coverImageUrl: 'data:image/jpeg;base64,COVER16X9',
        startingPriceTzs: 200000,
      }),
    });
    assert.equal(crtRes.status, 201);
    const crtBody = await crtRes.json();
    assert.equal(crtBody.creator.coverImageUrl, 'data:image/jpeg;base64,COVER16X9');

    // Update cover photo & custom service rates
    const patchCrtRes = await fetch(`${baseUrl}/api/v1/creators/${crtBody.creator.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        coverImageUrl: 'data:image/jpeg;base64,NEW_COVER_16X9',
        serviceRates: {
          reel: 220000,
          story: 95000,
          photoshoot: 140000,
          package: 480000,
        },
      }),
    });
    assert.equal(patchCrtRes.status, 200);
    const patchedCrt = await patchCrtRes.json();
    assert.equal(patchedCrt.creator.coverImageUrl, 'data:image/jpeg;base64,NEW_COVER_16X9');
    assert.equal(patchedCrt.creator.serviceRates.reel, 220000);
    assert.equal(patchedCrt.creator.serviceRates.package, 480000);

    // Create a product and replace its images during product edit
    const sellerRes = await fetch(`${baseUrl}/api/v1/sellers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shopName: `Kariakoo Gear ${suffix}`,
        businessType: 'product',
        district: 'Dar es Salaam',
        whatsappNumber: `+255719${suffix}`,
      }),
    });
    assert.equal(sellerRes.status, 201);
    const sellerBody = await sellerRes.json();

    const createProdRes = await fetch(`${baseUrl}/api/v1/listings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sellerId: sellerBody.seller.id,
        title: 'Sony WH-1000XM5 Headphones',
        categoryId: 'electronics',
        basePriceTzs: 850000,
        stockQty: 4,
        imageUrls: ['data:image/jpeg;base64,OLD_PHOTO'],
      }),
    });
    assert.equal(createProdRes.status, 201);
    const prodBody = await createProdRes.json();
    assert.deepEqual(prodBody.listing.imageUrls, ['data:image/jpeg;base64,OLD_PHOTO']);

    const editProdRes = await fetch(`${baseUrl}/api/v1/listings/${prodBody.listing.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Sony WH-1000XM5 Wireless ANC Headphones',
        basePriceTzs: 820000,
        imageUrls: ['data:image/jpeg;base64,NEW_MAIN_PHOTO', 'data:image/jpeg;base64,SECOND_ANGLE'],
      }),
    });
    assert.equal(editProdRes.status, 200);
    const editedProd = await editProdRes.json();
    assert.equal(editedProd.listing.title, 'Sony WH-1000XM5 Wireless ANC Headphones');
    assert.equal(editedProd.listing.basePriceTzs, 820000);
    assert.deepEqual(editedProd.listing.imageUrls, [
      'data:image/jpeg;base64,NEW_MAIN_PHOTO',
      'data:image/jpeg;base64,SECOND_ANGLE',
    ]);
  });
});
