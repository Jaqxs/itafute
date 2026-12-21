import type { DiscoveryListingItem } from '../../../packages/shared/src/types.ts';

/**
 * ITAFUTE Diversity & User-Taste Ranking Engine
 *
 * Solves two classic marketplace problems on Home / Explore:
 *  1. Prevents monotonous clusters (e.g. 8 products from the same shop or same category in a row)
 *  2. Adapts ordering to each shopper's live taste (tapped categories, recent searches, viewed items, district)
 *
 * Uses a greedy Maximal Marginal Relevance (MMR)-style selector:
 *  effectiveScore = baseTasteScore - consecutiveShopPenalty - shopFrequencyPenalty - consecutiveCategoryPenalty - titleSimilarityPenalty
 */

export interface UserTasteProfile {
  district?: string;
  recentCategories?: string[]; // ordered most recent first
  recentQueries?: string[];    // ordered most recent first
  recentBrands?: string[];
  maxPerShop?: number;         // hard cap per shop in the returned slice
  limit?: number;
}

function tokenizeTitle(title: string): Set<string> {
  return new Set(
    title
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 2),
  );
}

function titleOverlap(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const tok of a) {
    if (b.has(tok)) shared += 1;
  }
  const union = new Set([...a, ...b]).size;
  return union > 0 ? shared / union : 0;
}

export function computeTasteScore(item: DiscoveryListingItem, taste: UserTasteProfile): number {
  const { listing, seller } = item;
  let score = 40;

  // 1. Visual & listing quality baseline
  if (listing.imageUrls.length > 0) score += 16;
  if (listing.imageUrls.length >= 2) score += 4;
  if (listing.basePriceTzs > 0) score += 8;
  if (seller.verificationStatus === 'verified') score += 8;
  score += Math.min(10, (seller.ratingAvg || 4.5) * 2);
  if (typeof listing.trendingScore === 'number') {
    score += Math.min(14, listing.trendingScore * 0.14);
  }

  // 2. Category taste affinity (most recently browsed category gets strongest boost)
  const catLower = listing.categoryId.toLowerCase();
  const recentCats = (taste.recentCategories ?? []).map((c) => c.toLowerCase());
  const catIdx = recentCats.indexOf(catLower);
  if (catIdx >= 0) {
    score += Math.max(12, 32 - catIdx * 6);
  }

  // 3. Query / keyword / brand taste affinity
  const hay = `${listing.title} ${listing.description} ${listing.brand ?? ''} ${catLower}`.toLowerCase();
  const recentQueries = (taste.recentQueries ?? []).map((q) => q.toLowerCase()).filter((q) => q.length > 2);
  for (let i = 0; i < recentQueries.length; i += 1) {
    const q = recentQueries[i];
    const words = q.split(/\s+/).filter((w) => w.length > 2);
    const hit = hay.includes(q) || words.some((w) => hay.includes(w));
    if (hit) {
      score += Math.max(10, 26 - i * 5);
      break;
    }
  }

  const recentBrands = (taste.recentBrands ?? []).map((b) => b.toLowerCase()).filter(Boolean);
  if (listing.brand && recentBrands.includes(listing.brand.toLowerCase())) {
    score += 14;
  }

  // 4. Local district proximity boost
  if (taste.district && seller.district.toLowerCase() === taste.district.toLowerCase()) {
    score += 14;
  }

  return score;
}

/**
 * Diversifies and ranks a pool of listings so:
 *  - No two consecutive products come from the same shop (whenever alternatives exist)
 *  - No single shop dominates the feed (capped by maxPerShop)
 *  - Categories rotate cleanly across Fashion, Shoes, Bags, Beauty, Electronics, Home
 *  - Near-duplicate titles are spaced apart or suppressed
 *  - Products matching the user's taste rise naturally to the top
 */
export function rankAndDiversifyFeed(
  items: DiscoveryListingItem[],
  taste: UserTasteProfile = {},
): DiscoveryListingItem[] {
  if (items.length <= 1) return [...items];

  const limit = taste.limit ?? items.length;
  const maxPerShop = taste.maxPerShop ?? Math.max(2, Math.ceil(limit / 6));

  const remaining = items.map((item) => ({
    item,
    baseScore: computeTasteScore(item, taste),
    tokens: tokenizeTitle(item.listing.title),
    shopKey: item.seller.id || item.seller.shopName.toLowerCase(),
    catKey: item.listing.categoryId.toLowerCase() || 'general',
  }));

  const selected: typeof remaining = [];
  const shopCounts = new Map<string, number>();
  const catCounts = new Map<string, number>();

  while (remaining.length > 0 && selected.length < limit) {
    const prev1 = selected[selected.length - 1];
    const prev2 = selected[selected.length - 2];

    let bestIdx = -1;
    let bestEffective = -Infinity;

    for (let i = 0; i < remaining.length; i += 1) {
      const cand = remaining[i];
      const shopCount = shopCounts.get(cand.shopKey) ?? 0;
      const catCount = catCounts.get(cand.catKey) ?? 0;

      // Enforce hard per-shop cap unless only capped shops remain
      let penalty = 0;
      if (shopCount >= maxPerShop) {
        penalty += 120;
      }

      // Strongly penalize back-to-back items from the same shop
      if (prev1 && prev1.shopKey === cand.shopKey) {
        penalty += 65;
      } else if (prev2 && prev2.shopKey === cand.shopKey) {
        penalty += 28;
      }

      // Graduated shop frequency penalty so all shops get fair visibility
      penalty += shopCount * 16;

      // Rotate categories so user sees rich variety across scrolls
      if (prev1 && prev1.catKey === cand.catKey) {
        penalty += 38;
      } else if (prev2 && prev2.catKey === cand.catKey) {
        penalty += 14;
      }
      penalty += catCount * 7;

      // Penalize near-identical product titles back-to-back
      if (prev1 && titleOverlap(prev1.tokens, cand.tokens) >= 0.6) {
        penalty += 55;
      }

      const effective = cand.baseScore - penalty;
      if (effective > bestEffective) {
        bestEffective = effective;
        bestIdx = i;
      }
    }

    if (bestIdx < 0) break;
    const [chosen] = remaining.splice(bestIdx, 1);
    selected.push(chosen);
    shopCounts.set(chosen.shopKey, (shopCounts.get(chosen.shopKey) ?? 0) + 1);
    catCounts.set(chosen.catKey, (catCounts.get(chosen.catKey) ?? 0) + 1);
  }

  return selected.map((s) => s.item);
}
