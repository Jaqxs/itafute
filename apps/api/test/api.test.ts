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

    // Verify ZERO duplicate product IDs across any Explore feed shelf
    const shelfLists = [
      feed.sponsoredProducts,
      feed.newFromConnectedShops,
      feed.trendingProducts,
      feed.categorySpotlights.fashion,
      feed.categorySpotlights.beauty,
      feed.categorySpotlights.electronics,
      feed.categorySpotlights.home,
      feed.personalizedForYou,
    ];
    const seenAcrossShelves = new Set<string>();
    for (const shelf of shelfLists) {
      for (const item of shelf) {
        assert.equal(
          seenAcrossShelves.has(item.listing.id),
          false,
          `Duplicate product ${item.listing.id} appeared across multiple Explore shelves`,
        );
        seenAcrossShelves.add(item.listing.id);
      }
    }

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

  it('runs complete Marketplace Orders, Delivery Scheduling, Boda Collection Guard, Bus Parcels, Auto-Completion & Dispute Protection', async () => {
    // --- PART A: Local Boda Order + Scheduled Tomorrow + Worker Assignment + Strict Rider Guard + Buyer Confirmation ---
    const ordARes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        listingId: 'lst-1',
        quantity: 1,
        customerName: 'Asha Mwakasege',
        customerPhone: '+255713880011',
        deliveryAddress: 'Mikocheni B, Rose Garden Rd',
        deliveryDistrict: 'Kinondoni',
        deliveryMethod: 'boda',
        deliverySchedulePreset: 'tomorrow',
        paymentMethod: 'mpesa',
      }),
    });
    assert.equal(ordARes.status, 201);
    const { order: ordA } = await ordARes.json();
    assert.equal(ordA.deliverySchedulePreset, 'tomorrow');
    assert.equal(ordA.requestedDeliveryLabel, 'Tomorrow');
    assert.equal(ordA.fulfillmentStatus, 'new_order');

    const payARes = await fetch(`${baseUrl}/api/v1/orders/${ordA.id}/pay`, { method: 'POST' });
    assert.equal(payARes.status, 200);
    const paidA = (await payARes.json()).order;
    assert.equal(paidA.payoutStatus, 'held_in_escrow');

    // Trigger automated reminder sweep -> sends due-tomorrow reminder to shop
    const recTomorrowRes = await fetch(`${baseUrl}/api/v1/orders/reconcile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(recTomorrowRes.status, 200);
    const recSummary = await recTomorrowRes.json();
    assert.ok(recSummary.sellerRemindersSent >= 1);

    // Add shop worker and assign order
    const wrkRes = await fetch(`${baseUrl}/api/v1/sellers/${paidA.sellerId}/workers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Hamisi', phone: '+255714001122', roleLabel: 'Packer' }),
    });
    assert.equal(wrkRes.status, 201);
    const { worker } = await wrkRes.json();

    const assignRes = await fetch(`${baseUrl}/api/v1/orders/${ordA.id}/assign-worker`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workerId: worker.id }),
    });
    assert.equal(assignRes.status, 200);
    assert.equal((await assignRes.json()).order.assignedWorker.name, 'Hamisi');

    // Progress shop statuses: accepted -> preparing -> ready_for_pickup
    for (const st of ['accepted', 'preparing', 'ready_for_pickup']) {
      const stRes = await fetch(`${baseUrl}/api/v1/orders/${ordA.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fulfillmentStatus: st }),
      });
      assert.equal(stRes.status, 200);
    }

    // STRICT RULE: Rider CANNOT mark delivered before confirming parcel collection
    const prematureDeliverRes = await fetch(`${baseUrl}/api/v1/orders/${ordA.id}/rider/deliver`, {
      method: 'POST',
    });
    assert.equal(prematureDeliverRes.status, 400);

    // Rider confirms collection -> then confirms delivery
    const collectRes = await fetch(`${baseUrl}/api/v1/orders/${ordA.id}/rider/collect`, {
      method: 'POST',
    });
    assert.equal(collectRes.status, 200);
    assert.equal((await collectRes.json()).order.fulfillmentStatus, 'dispatched');

    const deliverRes = await fetch(`${baseUrl}/api/v1/orders/${ordA.id}/rider/deliver`, {
      method: 'POST',
    });
    assert.equal(deliverRes.status, 200);
    assert.equal((await deliverRes.json()).order.fulfillmentStatus, 'delivered');

    // Buyer confirms receipt ("Yes, I received my order") -> Completed & Seller Payout Released
    const confirmRes = await fetch(`${baseUrl}/api/v1/orders/${ordA.id}/confirm-receipt`, {
      method: 'POST',
    });
    assert.equal(confirmRes.status, 200);
    const completedA = (await confirmRes.json()).order;
    assert.equal(completedA.fulfillmentStatus, 'completed');
    assert.equal(completedA.payoutStatus, 'released');

    // --- PART B: Upcountry Bus Parcel + Ticket Receipt + 48-Hour Auto-Completion Window ---
    const ordBRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        listingId: 'lst-2',
        quantity: 1,
        customerName: 'Baraka Lema',
        customerPhone: '+255755220033',
        deliveryAddress: 'Arusha Main Bus Terminal',
        deliveryDistrict: 'Arusha',
        deliveryMethod: 'bus_upcountry',
        paymentMethod: 'tigopesa',
      }),
    });
    assert.equal(ordBRes.status, 201);
    const { order: ordB } = await ordBRes.json();
    await fetch(`${baseUrl}/api/v1/orders/${ordB.id}/pay`, { method: 'POST' });

    const busDispRes = await fetch(`${baseUrl}/api/v1/orders/${ordB.id}/bus-dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transportCompany: 'Tahmeed Coach',
        receiptImageUrl: 'data:image/jpeg;base64,TAHMEED_TICKET_8842',
        trackingNumber: 'TH-8842',
        expectedArrivalDate: '2026-12-30',
        collectionPointInfo: 'Arusha Stand Office #4',
      }),
    });
    assert.equal(busDispRes.status, 200);
    const busDispatched = (await busDispRes.json()).order;
    assert.equal(busDispatched.busParcel.transportCompany, 'Tahmeed Coach');
    assert.equal(busDispatched.busParcel.receiptImageUrl, 'data:image/jpeg;base64,TAHMEED_TICKET_8842');

    // Mark arrived at destination stand -> starts 48h window
    const arrivedRes = await fetch(`${baseUrl}/api/v1/orders/${ordB.id}/bus-arrived`, {
      method: 'POST',
    });
    assert.equal(arrivedRes.status, 200);
    const arrivedOrder = (await arrivedRes.json()).order;
    const arrivedMs = Date.parse(arrivedOrder.deliveredAt);

    // At +25 hours, 48h upcountry window must NOT auto-complete yet
    await fetch(`${baseUrl}/api/v1/orders/reconcile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nowIso: new Date(arrivedMs + 25 * 60 * 60 * 1000).toISOString() }),
    });
    const check25h = await (await fetch(`${baseUrl}/api/v1/orders/${ordB.id}`)).json();
    assert.equal(check25h.order.fulfillmentStatus, 'delivered');

    // At +49 hours with valid bus ticket evidence & no dispute -> auto-completes!
    await fetch(`${baseUrl}/api/v1/orders/reconcile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nowIso: new Date(arrivedMs + 49 * 60 * 60 * 1000).toISOString() }),
    });
    const check49h = await (await fetch(`${baseUrl}/api/v1/orders/${ordB.id}`)).json();
    assert.equal(check49h.order.fulfillmentStatus, 'completed');
    assert.equal(check49h.order.autoCompleted, true);
    assert.equal(check49h.order.payoutStatus, 'released');

    // --- PART C: Buyer & Seller Protection / Dispute Centre + Segregated Refund Reserve ---
    const ordCRes = await fetch(`${baseUrl}/api/v1/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        listingId: 'lst-1',
        quantity: 1,
        customerName: 'Neema Kweka',
        customerPhone: '+255784990077',
        deliveryAddress: 'Oysterbay, Haile Selassie Rd',
        deliveryDistrict: 'Kinondoni',
        paymentMethod: 'airtel_money',
      }),
    });
    assert.equal(ordCRes.status, 201);
    const { order: ordC } = await ordCRes.json();
    await fetch(`${baseUrl}/api/v1/orders/${ordC.id}/pay`, { method: 'POST' });

    // Buyer opens dispute -> pauses seller payout immediately
    const openDspRes = await fetch(`${baseUrl}/api/v1/orders/${ordC.id}/dispute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reason: 'damaged_product',
        buyerExplanation: 'Outer sole detached inside the box upon opening.',
        buyerEvidenceUrls: ['data:image/jpeg;base64,DAMAGED_SHOE_PHOTO'],
      }),
    });
    assert.equal(openDspRes.status, 201);
    const { dispute, order: disputedOrder } = await openDspRes.json();
    assert.equal(disputedOrder.payoutStatus, 'paused_dispute');
    assert.equal(disputedOrder.fulfillmentStatus, 'disputed');

    // Seller responds with optional evidence
    const sellerReplyRes = await fetch(`${baseUrl}/api/v1/disputes/${dispute.id}/seller-response`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sellerResponse: 'We apologize — ready to approve full refund upon return pickup.',
      }),
    });
    assert.equal(sellerReplyRes.status, 200);
    assert.equal((await sellerReplyRes.json()).dispute.status, 'seller_responded');

    // Verify segregated Refund Reserve before & after resolution
    const reserveBefore = await (await fetch(`${baseUrl}/api/v1/admin/refund-reserve`)).json();
    assert.equal(reserveBefore.segregatedPools.strictSegregationEnforced, true);
    assert.ok(reserveBefore.segregatedPools.pausedDisputeOrdersTzs >= ordC.totalTzs);

    // Admin resolves in buyer's favour -> refunded from THIS order's held escrow (never touching other buyers/sellers)
    const resolveRes = await fetch(`${baseUrl}/api/v1/admin/disputes/${dispute.id}/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decision: 'refund_buyer',
        resolutionNotes: 'Approved full buyer refund from held order escrow.',
      }),
    });
    assert.equal(resolveRes.status, 200);
    const resolvedBody = await resolveRes.json();
    assert.equal(resolvedBody.dispute.refundFundingSource, 'escrow_hold');
    assert.equal(resolvedBody.order.paymentStatus, 'refunded');
    assert.equal(resolvedBody.order.payoutStatus, 'refunded');
  });

  it('runs full Services & Professionals Directory lifecycle (dynamic A-M categories, multi-profession, problem search, Swahili aliases, Kawe ward-first ranking, category requests & Admin tools)', async () => {
    // 1. Dynamic directory starts with all 13 main categories (A-M) and problem rules
    const dirRes = await fetch(`${baseUrl}/api/v1/services/directory`);
    assert.equal(dirRes.status, 200);
    const dir = await dirRes.json();
    assert.ok(dir.mainCategories.length >= 13, `Expected >= 13 main categories, got ${dir.mainCategories.length}`);
    assert.ok(dir.professions.length >= 80, `Expected rich profession catalog, got ${dir.professions.length}`);
    assert.ok(dir.problemRules.length >= 8);

    const findProfId = (namePart: string) => {
      const p = dir.professions.find((x: { nameEn: string }) =>
        x.nameEn.toLowerCase().includes(namePart.toLowerCase()),
      );
      assert.ok(p, `Could not find profession matching "${namePart}"`);
      return p.id as string;
    };

    const painterId = findProfId('painter');
    const gypsumId = findProfId('gypsum');
    const interiorId = findProfId('interior');
    const plumberId = findProfId('plumber');
    const iphoneRepairId = findProfId('iphone');
    const dentistId = findProfId('dentist');

    // 2. Register multi-profession provider (Painter + Gypsum + Interior Design) based in Kawe, Kinondoni
    const pro1Res = await fetch(`${baseUrl}/api/v1/sellers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shopName: 'Kazi Bora Finishing',
        businessType: 'service',
        district: 'Dar es Salaam',
        region: 'Dar es Salaam',
        districtName: 'Kinondoni',
        ward: 'Kawe',
        areasCovered: ['Kawe', 'Mikocheni', 'Mbezi Beach'],
        coverageScope: 'district',
        workLocationType: 'travels_to_customer',
        professionIds: [painterId, gypsumId, interiorId],
        whatsappNumber: '+255754100200',
        startingPriceTzs: 150000,
        bio: 'Painting, gypsum ceilings and interior finishing across Kinondoni.',
      }),
    });
    assert.equal(pro1Res.status, 201);
    const { seller: pro1 } = await pro1Res.json();
    assert.equal(pro1.professionIds.length, 3);

    // Register two plumbers: one in Temeke (same region), one in Mwenge who explicitly covers Kawe
    const plumTemekeRes = await fetch(`${baseUrl}/api/v1/sellers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shopName: 'Temeke Pipes Ltd',
        businessType: 'service',
        district: 'Dar es Salaam',
        region: 'Dar es Salaam',
        districtName: 'Temeke',
        ward: 'Mbagala',
        areasCovered: ['Mbagala', 'Tandika'],
        coverageScope: 'district',
        workLocationType: 'travels_to_customer',
        professionIds: [plumberId],
        whatsappNumber: '+255754200300',
      }),
    });
    assert.equal(plumTemekeRes.status, 201);

    const plumKaweRes = await fetch(`${baseUrl}/api/v1/sellers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shopName: 'Rapid Plumbing Mwenge',
        businessType: 'service',
        district: 'Dar es Salaam',
        region: 'Dar es Salaam',
        districtName: 'Kinondoni',
        ward: 'Mwenge',
        areasCovered: ['Mwenge', 'Kawe', 'Sinza'],
        coverageScope: 'district',
        workLocationType: 'travels_to_customer',
        professionIds: [plumberId],
        whatsappNumber: '+255754300400',
      }),
    });
    assert.equal(plumKaweRes.status, 201);
    const { seller: plumKawe } = await plumKaweRes.json();

    // Register iPhone repair tech & regulated healthcare dentist
    const techRes = await fetch(`${baseUrl}/api/v1/sellers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shopName: 'Kariakoo iFix Lab',
        businessType: 'service',
        district: 'Dar es Salaam',
        region: 'Dar es Salaam',
        districtName: 'Ilala',
        ward: 'Kariakoo',
        workLocationType: 'fixed_location',
        professionIds: [iphoneRepairId],
        whatsappNumber: '+255754400500',
        startingPriceTzs: 85000,
      }),
    });
    assert.equal(techRes.status, 201);
    const { seller: tech } = await techRes.json();

    const docRes = await fetch(`${baseUrl}/api/v1/sellers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shopName: 'Tabasamu Dental Clinic',
        businessType: 'service',
        district: 'Dar es Salaam',
        region: 'Dar es Salaam',
        districtName: 'Kinondoni',
        ward: 'Mikocheni',
        workLocationType: 'fixed_location',
        professionIds: [dentistId],
        credentialLicenseNumber: 'MCT-TZ-88291',
        whatsappNumber: '+255754500600',
      }),
    });
    assert.equal(docRes.status, 201);
    const { seller: doc } = await docRes.json();

    // 3. Problem-based search: "My iPhone screen is broken" -> returns real registered iPhone repair tech
    const iphoneRes = await fetch(
      `${baseUrl}/api/v1/services/professionals?q=${encodeURIComponent('My iPhone screen is broken')}`,
    );
    const iphoneData = await iphoneRes.json();
    assert.equal(iphoneData.matchedProblemOrProfession, true);
    assert.ok(iphoneData.professionals.some((p: { seller: { id: string } }) => p.seller.id === tech.id));

    // 4. Problem-based search with NO registered electrician -> diagnoses electrician, returns ZERO fake providers
    const elecRes = await fetch(
      `${baseUrl}/api/v1/services/professionals?q=${encodeURIComponent('My electricity keeps going off')}`,
    );
    const elecData = await elecRes.json();
    assert.equal(elecData.matchedProblemOrProfession, true);
    assert.ok(
      elecData.matchedProfessions.some((p: { nameEn: string }) =>
        p.nameEn.toLowerCase().includes('electrician'),
      ),
    );
    assert.equal(elecData.professionals.length, 0, 'Must never invent fake service providers');

    // 5. Swahili / Tanzanian aliases map to the SAME central painter ID
    for (const aliasQuery of ['fundi rangi', 'mchoraji nyumba']) {
      const aRes = await fetch(
        `${baseUrl}/api/v1/services/professionals?q=${encodeURIComponent(aliasQuery)}`,
      );
      const aData = await aRes.json();
      assert.equal(aData.matchedProblemOrProfession, true);
      assert.ok(aData.matchedProfessions.some((p: { id: string }) => p.id === painterId));
      assert.ok(aData.professionals.some((p: { seller: { id: string } }) => p.seller.id === pro1.id));
    }

    // 6. Location ranking: customer in Kawe searches plumber -> provider covering Kawe ranks #1
    const kaweRes = await fetch(
      `${baseUrl}/api/v1/services/professionals?q=${encodeURIComponent('My sink is leaking')}&region=${encodeURIComponent('Dar es Salaam')}&ward=Kawe&scope=near_me`,
    );
    const kaweData = await kaweRes.json();
    assert.ok(kaweData.professionals.length >= 2);
    assert.equal(kaweData.professionals[0].seller.id, plumKawe.id);
    assert.equal(kaweData.professionals[0].locationTier, 'ward_or_covered_area');

    // 7. "My profession isn't listed" -> Admin links duplicate as alias + approves brand-new profession
    const dupReqRes = await fetch(`${baseUrl}/api/v1/services/category-requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sellerId: pro1.id,
        professionName: 'Mpaka Rangi Nyumba',
        description: 'House painting specialist spelling',
        suggestedMainCategoryId: 'cat-construction',
      }),
    });
    assert.equal(dupReqRes.status, 201);
    const { request: dupReq } = await dupReqRes.json();

    const linkRes = await fetch(`${baseUrl}/api/v1/admin/services/requests/${dupReq.id}/decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'link_existing', existingProfessionId: painterId }),
    });
    assert.equal(linkRes.status, 200);
    const linked = await linkRes.json();
    assert.equal(linked.request.status, 'linked_existing');
    assert.ok(linked.profession.aliases.includes('Mpaka Rangi Nyumba'));

    const newReqRes = await fetch(`${baseUrl}/api/v1/services/category-requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sellerId: pro1.id,
        professionName: 'Epoxy Floor Specialist',
        description: '3D metallic epoxy floor coating for homes and offices',
        suggestedMainCategoryId: 'cat-construction',
      }),
    });
    const { request: newReq } = await newReqRes.json();
    const approveRes = await fetch(`${baseUrl}/api/v1/admin/services/requests/${newReq.id}/decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'approve_new', nameSw: 'Fundi Sakafu za Epoxy' }),
    });
    assert.equal(approveRes.status, 201);
    const approved = await approveRes.json();
    assert.equal(approved.request.status, 'approved');

    // 8. Admin dynamically adds a brand-new Main Category (no code change)
    const addCatRes = await fetch(`${baseUrl}/api/v1/admin/services/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nameEn: 'Marine & Boating', nameSw: 'Huduma za Bahari' }),
    });
    assert.equal(addCatRes.status, 201);
    const dirAfter = await (await fetch(`${baseUrl}/api/v1/services/directory`)).json();
    assert.ok(dirAfter.mainCategories.length === dir.mainCategories.length + 1);

    // 9. Regulated healthcare credential verification, customer review & listing report
    const verifyCredRes = await fetch(`${baseUrl}/api/v1/admin/sellers/${doc.id}/credentials`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credentialVerified: true, verificationStatus: 'verified' }),
    });
    assert.equal(verifyCredRes.status, 200);
    assert.equal((await verifyCredRes.json()).seller.credentialVerified, true);

    const revRes = await fetch(`${baseUrl}/api/v1/services/providers/${doc.id}/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customerName: 'Asha M.', rating: 5, comment: 'Clean clinic and gentle dentist.' }),
    });
    assert.equal(revRes.status, 201);
    assert.equal((await revRes.json()).reviewsCount, 1);

    const reportRes = await fetch(`${baseUrl}/api/v1/services/providers/${plumKawe.id}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reporterPhone: '+255700111222', reason: 'Unresponsive after deposit' }),
    });
    assert.equal(reportRes.status, 201);
    const { report } = await reportRes.json();

    const resolveRepRes = await fetch(`${baseUrl}/api/v1/admin/services/reports/${report.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'dismissed' }),
    });
    assert.equal(resolveRepRes.status, 200);
    assert.equal((await resolveRepRes.json()).report.status, 'dismissed');
  });

  it('supports in-app Seller Storefront, Creator Follow, Written Reviews, and Direct Creator Bookings', async () => {
    // 1. Register a real seller with both a product and a service
    const selRes = await fetch(`${baseUrl}/api/v1/sellers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shopName: 'Kariakoo Direct Hub',
        businessType: 'product',
        district: 'Dar es Salaam',
        ward: 'Kariakoo',
        whatsappNumber: '+255712111222',
        instagramHandle: '@kariakoodirect',
      }),
    });
    assert.equal(selRes.status, 201);
    const { seller } = await selRes.json();

    await fetch(`${baseUrl}/api/v1/listings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sellerId: seller.id,
        categoryId: 'fashion',
        vertical: 'product',
        title: 'Kitenge Linen Shirt',
        description: 'Tailored cotton shirt',
        basePriceTzs: 45000,
        stockQty: 10,
        deliveryFeeTzs: 5000,
        status: 'active',
        source: 'manual',
      }),
    });
    await fetch(`${baseUrl}/api/v1/listings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sellerId: seller.id,
        categoryId: 'fashion',
        vertical: 'service',
        title: 'Custom Suit Fitting',
        description: 'In-shop tailoring measurement',
        basePriceTzs: 25000,
        stockQty: 1,
        status: 'active',
        source: 'manual',
      }),
    });

    const sfRes = await fetch(`${baseUrl}/api/v1/sellers/${seller.id}/storefront`);
    assert.equal(sfRes.status, 200);
    const sf = await sfRes.json();
    assert.equal(sf.seller.instagramHandle, '@kariakoodirect');
    assert.equal(sf.products.length, 1);
    assert.equal(sf.services.length, 1);
    assert.equal(sf.totalListings, 2);
    assert.equal(sf.stats.totalProducts, 1);
    assert.equal(sf.stats.totalServices, 1);
    assert.equal(sf.categories.length, 1);
    assert.equal(sf.featuredProducts.length, 1);

    // Follow & unfollow shop storefront
    const sfFlw1 = await (
      await fetch(`${baseUrl}/api/v1/sellers/${seller.id}/follow`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ followerKey: 'cust-77', followerName: 'Amina' }),
      })
    ).json();
    assert.equal(sfFlw1.following, true);
    assert.equal(sfFlw1.followersCount, 1);

    const sfAfter = await (
      await fetch(`${baseUrl}/api/v1/sellers/${seller.id}/storefront?followerKey=cust-77`)
    ).json();
    assert.equal(sfAfter.isFollowing, true);
    assert.equal(sfAfter.stats.followersCount, 1);

    const sfFlw2 = await (
      await fetch(`${baseUrl}/api/v1/sellers/${seller.id}/follow`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ followerKey: 'cust-77' }),
      })
    ).json();
    assert.equal(sfFlw2.following, false);
    assert.equal(sfFlw2.followersCount, 0);

    // 2. Register a creator -> Follow / Unfollow -> Written Reviews -> Direct Booking
    const cRes = await fetch(`${baseUrl}/api/v1/creators`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Baraka Studio',
        handle: '@barakastudio_tz',
        location: 'Dar es Salaam',
        startingPriceTzs: 180000,
        instagramUrl: '@barakastudio_tz',
        tiktokUrl: '@barakastudio_tz',
      }),
    });
    assert.equal(cRes.status, 201);
    const { creator } = await cRes.json();

    // Follow
    const flw1 = await (
      await fetch(`${baseUrl}/api/v1/creators/${creator.id}/follow`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ followerKey: 'cust-77', followerName: 'Amina' }),
      })
    ).json();
    assert.equal(flw1.following, true);
    assert.equal(flw1.itafuteFollowersCount, 1);

    const socialCheck = await (
      await fetch(`${baseUrl}/api/v1/creators/${creator.id}/social?followerKey=cust-77`)
    ).json();
    assert.equal(socialCheck.isFollowing, true);
    assert.equal(socialCheck.itafuteFollowersCount, 1);

    // Unfollow toggle
    const flw2 = await (
      await fetch(`${baseUrl}/api/v1/creators/${creator.id}/follow`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ followerKey: 'cust-77' }),
      })
    ).json();
    assert.equal(flw2.following, false);
    assert.equal(flw2.itafuteFollowersCount, 0);

    // Written Review
    const revRes = await fetch(`${baseUrl}/api/v1/creators/${creator.id}/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        authorId: 'cust-77',
        authorName: 'Amina K.',
        rating: 4,
        comment: 'Delivered crisp product video on time inside ITAFUTE!',
      }),
    });
    assert.equal(revRes.status, 201);
    const revData = await revRes.json();
    assert.equal(revData.reviewsCount, 1);
    assert.equal(revData.ratingAvg, 4);

    // Direct In-App Creator Booking
    const bkRes = await fetch(`${baseUrl}/api/v1/creators/${creator.id}/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        serviceTitle: 'Reel or TikTok Video',
        agreedPriceTzs: 180000,
        customerId: 'cust-77',
        customerName: 'Amina K.',
        customerPhone: '+255754888999',
        preferredDate: '2026-12-30',
        briefNotes: 'Promote our new December collection.',
      }),
    });
    assert.equal(bkRes.status, 201);
    const { booking } = await bkRes.json();
    assert.equal(booking.status, 'pending');

    const confRes = await fetch(`${baseUrl}/api/v1/creator-bookings/${booking.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'confirmed', creatorNote: 'Confirmed for Dec 30!' }),
    });
    assert.equal(confRes.status, 200);
    assert.equal((await confRes.json()).booking.status, 'confirmed');
  });

  it('supports Multi-Item Cart checkout (consolidated per shop), Persistent Following & guest-to-customer sync, and Customer Creator Bookings', async () => {
    // 1. Register two product shops (Shop A with 2 items, Shop B with 1 item)
    const shopARes = await fetch(`${baseUrl}/api/v1/sellers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shopName: 'Mikocheni Home & Style',
        businessType: 'product',
        district: 'Kinondoni',
        ward: 'Mikocheni',
        whatsappNumber: '+255712333111',
      }),
    });
    assert.equal(shopARes.status, 201);
    const { seller: shopA } = await shopARes.json();

    const shopBRes = await fetch(`${baseUrl}/api/v1/sellers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shopName: 'Kariakoo Tech Corner',
        businessType: 'product',
        district: 'Ilala',
        ward: 'Kariakoo',
        whatsappNumber: '+255712333222',
      }),
    });
    assert.equal(shopBRes.status, 201);
    const { seller: shopB } = await shopBRes.json();

    const itemA1 = (
      await (
        await fetch(`${baseUrl}/api/v1/listings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sellerId: shopA.id,
            title: 'Handwoven Sisal Basket',
            categoryId: 'home',
            vertical: 'product',
            basePriceTzs: 30000,
            stockQty: 5,
            deliveryFeeTzs: 5000,
          }),
        })
      ).json()
    ).listing;

    const itemA2 = (
      await (
        await fetch(`${baseUrl}/api/v1/listings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sellerId: shopA.id,
            title: 'Ceramic Coffee Set',
            categoryId: 'home',
            vertical: 'product',
            basePriceTzs: 45000,
            stockQty: 4,
            deliveryFeeTzs: 7000,
          }),
        })
      ).json()
    ).listing;

    const itemB1 = (
      await (
        await fetch(`${baseUrl}/api/v1/listings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sellerId: shopB.id,
            title: 'USB-C Fast Charger 65W',
            categoryId: 'electronics',
            vertical: 'product',
            basePriceTzs: 35000,
            stockQty: 6,
            deliveryFeeTzs: 4000,
          }),
        })
      ).json()
    ).listing;

    // 2. Multi-Item Cart Checkout: 2x itemA1 + 1x itemA2 (same shop) + 1x itemB1 (second shop)
    const cartRes = await fetch(`${baseUrl}/api/v1/orders/cart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [
          { listingId: itemA1.id, quantity: 2 },
          { listingId: itemA2.id, quantity: 1 },
          { listingId: itemB1.id, quantity: 1 },
        ],
        customerId: 'cust-cart-99',
        customerName: 'Salma Hassan',
        customerPhone: '+255755222333',
        deliveryAddress: 'Masaki, Haile Selassie Rd',
        deliveryDistrict: 'Kinondoni',
        deliveryMethod: 'boda',
        deliverySchedulePreset: 'asap',
        paymentMethod: 'mpesa',
      }),
    });
    assert.equal(cartRes.status, 201);
    const cartData = await cartRes.json();
    assert.equal(cartData.orders.length, 2, 'Cart across 2 shops must create 2 consolidated shop orders');

    const orderShopA = cartData.orders.find((o: { sellerId: string }) => o.sellerId === shopA.id);
    const orderShopB = cartData.orders.find((o: { sellerId: string }) => o.sellerId === shopB.id);
    assert.ok(orderShopA);
    assert.ok(orderShopB);

    // Shop A: (2 * 30,000) + (1 * 45,000) = 105,000 subtotal + ONE single delivery fee (max(5000, 7000) = 7000) = 112,000
    assert.equal(orderShopA.items.length, 2);
    assert.equal(orderShopA.quantity, 3);
    assert.equal(orderShopA.itemPriceTzs, 105000);
    assert.equal(orderShopA.deliveryFeeTzs, 7000);
    assert.equal(orderShopA.totalTzs, 112000);
    assert.ok(orderShopA.listingTitle.includes('+ 1 more'));

    // Shop B: 35,000 + 4,000 = 39,000
    assert.equal(orderShopB.items.length, 1);
    assert.equal(orderShopB.totalTzs, 39000);
    assert.equal(cartData.grandTotalTzs, 151000);

    // Stock deducted accurately
    const shopAStorefront = await (await fetch(`${baseUrl}/api/v1/sellers/${shopA.id}/storefront`)).json();
    const updatedA1 = shopAStorefront.products.find((p: { id: string }) => p.id === itemA1.id);
    assert.equal(updatedA1.stockQty, 3);

    // Batch payment confirmation settles all cart orders into protected escrow
    const batchPayRes = await fetch(`${baseUrl}/api/v1/orders/pay-batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderIds: [orderShopA.id, orderShopB.id] }),
    });
    assert.equal(batchPayRes.status, 200);
    const batchPaid = await batchPayRes.json();
    assert.equal(batchPaid.orders.length, 2);
    assert.ok(
      batchPaid.orders.every(
        (o: { paymentStatus: string; payoutStatus: string }) =>
          o.paymentStatus === 'paid' && o.payoutStatus === 'held_in_escrow',
      ),
    );

    // 3. Persistent Following & Guest-to-Customer Sync
    const crtRes = await fetch(`${baseUrl}/api/v1/creators`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Nadia Content Lab',
        handle: '@nadiacontent_tz',
        location: 'Dar es Salaam',
        startingPriceTzs: 160000,
      }),
    });
    assert.equal(crtRes.status, 201);
    const { creator } = await crtRes.json();

    const guestKey = 'viewer-device-abc123';
    await fetch(`${baseUrl}/api/v1/sellers/${shopA.id}/follow`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ followerKey: guestKey }),
    });
    await fetch(`${baseUrl}/api/v1/creators/${creator.id}/follow`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ followerKey: guestKey }),
    });

    const guestFollowing = await (
      await fetch(`${baseUrl}/api/v1/following?followerKey=${encodeURIComponent(guestKey)}`)
    ).json();
    assert.equal(guestFollowing.shops.length, 1);
    assert.equal(guestFollowing.creators.length, 1);

    // Customer already followed Shop B while signed in, then syncs guest follows
    await fetch(`${baseUrl}/api/v1/sellers/${shopB.id}/follow`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ followerKey: 'cust-cart-99', followerName: 'Salma' }),
    });
    const syncRes = await fetch(`${baseUrl}/api/v1/following/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        guestFollowerKey: guestKey,
        customerId: 'cust-cart-99',
        customerName: 'Salma Hassan',
      }),
    });
    assert.equal(syncRes.status, 200);
    const syncedFollowing = await (
      await fetch(`${baseUrl}/api/v1/following?customerId=cust-cart-99`)
    ).json();
    assert.equal(syncedFollowing.shops.length, 2);
    assert.equal(syncedFollowing.creators.length, 1);

    // 4. Customer Creator Bookings: guest books by phone -> signs in -> lists by ID/phone -> cancels pending booking
    const guestBkRes = await fetch(`${baseUrl}/api/v1/creators/${creator.id}/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        serviceTitle: 'Product Photography',
        agreedPriceTzs: 160000,
        customerName: 'Salma Hassan',
        customerPhone: '0755 222 333',
        preferredDate: '2026-12-31',
        briefNotes: 'Studio shots for 5 baskets.',
      }),
    });
    assert.equal(guestBkRes.status, 201);
    const { booking: crtBooking } = await guestBkRes.json();

    // Matches when both customerId AND customerPhone are passed (even though guest booking had no customerId)
    const myCrtBkgs = await (
      await fetch(
        `${baseUrl}/api/v1/creator-bookings?customerId=cust-cart-99&customerPhone=${encodeURIComponent('+255755222333')}`,
      )
    ).json();
    assert.ok(myCrtBkgs.bookings.some((b: { id: string }) => b.id === crtBooking.id));

    const cancelCrtBkg = await fetch(`${baseUrl}/api/v1/creator-bookings/${crtBooking.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'cancelled', actorRole: 'customer' }),
    });
    assert.equal(cancelCrtBkg.status, 200);
    assert.equal((await cancelCrtBkg.json()).booking.status, 'cancelled');
  });

  it('ranks Product Detail recommended products with Priority 1 (same shop) before Priority 2 (other shops matching criteria)', async () => {
    const s1 = (
      await (
        await fetch(`${baseUrl}/api/v1/sellers`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            shopName: 'Kariakoo Leather Studio',
            businessType: 'product',
            district: 'Ilala',
            whatsappNumber: '+255712100100',
          }),
        })
      ).json()
    ).seller;

    const s2 = (
      await (
        await fetch(`${baseUrl}/api/v1/sellers`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            shopName: 'Sinza Shoe Palace',
            businessType: 'product',
            district: 'Kinondoni',
            whatsappNumber: '+255712200200',
          }),
        })
      ).json()
    ).seller;

    const mainProd = (
      await (
        await fetch(`${baseUrl}/api/v1/listings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sellerId: s1.id,
            title: 'Clarks Brown Leather Loafers',
            categoryId: 'shoes',
            brand: 'Clarks',
            basePriceTzs: 120000,
            stockQty: 5,
            colors: ['brown'],
          }),
        })
      ).json()
    ).listing;

    const sameShopMatch = (
      await (
        await fetch(`${baseUrl}/api/v1/listings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sellerId: s1.id,
            title: 'Clarks Black Leather Oxford Shoes',
            categoryId: 'shoes',
            brand: 'Clarks',
            basePriceTzs: 130000,
            stockQty: 4,
          }),
        })
      ).json()
    ).listing;

    const otherShopMatch = (
      await (
        await fetch(`${baseUrl}/api/v1/listings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sellerId: s2.id,
            title: 'Classic Brown Leather Loafers',
            categoryId: 'shoes',
            brand: 'Clarks',
            basePriceTzs: 125000,
            stockQty: 3,
            colors: ['brown'],
          }),
        })
      ).json()
    ).listing;

    const unrelatedProd = (
      await (
        await fetch(`${baseUrl}/api/v1/listings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sellerId: s2.id,
            title: 'Samsung 45W Fast Charger',
            categoryId: 'electronics',
            brand: 'Samsung',
            basePriceTzs: 45000,
            stockQty: 10,
          }),
        })
      ).json()
    ).listing;

    const recRes = await fetch(`${baseUrl}/api/v1/listings/${mainProd.id}/recommended`);
    assert.equal(recRes.status, 200);
    const rec = await recRes.json();

    assert.ok(rec.sameShop.some((r: { listing: { id: string } }) => r.listing.id === sameShopMatch.id));
    assert.ok(rec.otherShops.some((r: { listing: { id: string } }) => r.listing.id === otherShopMatch.id));
    assert.ok(
      !rec.recommended.some((r: { listing: { id: string } }) => r.listing.id === unrelatedProd.id),
      'Unrelated electronics must not appear in shoe recommendations',
    );
    assert.equal(
      rec.recommended[0].listing.sellerId,
      s1.id,
      'Priority 1 (same shop) must come before other shops',
    );
  });
});
