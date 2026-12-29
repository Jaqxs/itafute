import type { IncomingMessage, ServerResponse } from 'node:http';
import type {
  DirectoryProfessionalResult,
  LocationRelevanceTier,
  NewProfessionRequest,
  ProblemToProfessionRule,
  ProductListing,
  ProviderReview,
  ReportedProviderListing,
  SellerCoverageScope,
  SellerProfile,
  SellerWorkLocationType,
  ServiceMainCategory,
  ServiceProfession,
} from '../../../packages/shared/src/types.ts';
import { isOpenAiEnabled } from './ai.ts';
import { notifyRecipient } from './notifications.ts';
import {
  auditLogs,
  listings,
  problemRules,
  professionRequests,
  providerReviews,
  reportedProviders,
  saveStore,
  sellers,
  serviceMainCategories,
  serviceProfessions,
} from './store.ts';

const STOP_WORDS = new Set([
  'i', 'my', 'me', 'is', 'are', 'am', 'was', 'the', 'a', 'an', 'to', 'for', 'of', 'in', 'on', 'at',
  'need', 'needs', 'want', 'looking', 'someone', 'who', 'can', 'help', 'fix', 'repair', 'keeps',
  'going', 'not', 'working', 'with', 'and', 'or', 'please', 'near',
  'nahitaji', 'nataka', 'natafuta', 'mtu', 'wa', 'ya', 'za', 'kwa', 'kwenye', 'yangu', 'wangu',
  'sana', 'mara', 'kila',
]);

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  });
  res.end(JSON.stringify(body));
}

async function readBody<T = Record<string, unknown>>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? (JSON.parse(raw) as T) : ({} as T);
}

function recordDirAudit(actorId: string, action: string, entityType: string, entityId: string): void {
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

export function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/won't/g, 'wont')
    .replace(/doesn't/g, 'doesnt')
    .replace(/isn't/g, 'isnt')
    .replace(/can't/g, 'cant')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeMeaningful(raw: string): string[] {
  return normalizeText(raw)
    .split(' ')
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

export interface MatchedProfessionDiagnosis {
  isProblemOrProfessionMatch: boolean;
  matchedProfessions: ServiceProfession[];
  matchedMainCategories: ServiceMainCategory[];
  matchedRuleExample?: string;
}

/**
 * Matches natural-language customer problems ("My iPhone screen is broken", "My sink is leaking")
 * as well as English, Swahili, and common Tanzanian fundi aliases ("fundi rangi", "mchoraji nyumba", "kinyozi")
 * to official central ServiceProfession IDs from the dynamic database.
 */
export function matchQueryToProfessions(rawQuery: string): MatchedProfessionDiagnosis {
  const norm = normalizeText(rawQuery);
  if (!norm) {
    return {
      isProblemOrProfessionMatch: false,
      matchedProfessions: [],
      matchedMainCategories: [],
    };
  }

  const queryTokens = tokenizeMeaningful(rawQuery);
  const scores = new Map<string, number>();
  let matchedRuleExample: string | undefined;

  const activeProfessions = serviceProfessions.filter((p) => p.isActive);
  const activeMainCats = serviceMainCategories.filter((c) => c.isActive);

  // 1. Score explicit Problem-to-Profession rules
  for (const rule of problemRules) {
    const ruleTokens = tokenizeMeaningful(rule.problemPattern);
    if (ruleTokens.length === 0) continue;
    let hits = 0;
    for (const qt of queryTokens) {
      if (ruleTokens.some((rt) => rt === qt || (qt.length >= 4 && (rt.startsWith(qt) || qt.startsWith(rt))))) {
        hits += 1;
      }
    }
    if (hits >= 2 || (hits === 1 && queryTokens.length === 1 && ruleTokens.includes(queryTokens[0]))) {
      const ruleScore = 55 + hits * 18;
      if (!matchedRuleExample) matchedRuleExample = rule.exampleEn;
      rule.professionIds.forEach((pid, idx) => {
        const rankBonus = Math.max(0, 14 - idx * 5);
        scores.set(pid, Math.max(scores.get(pid) ?? 0, ruleScore + rankBonus));
      });
    }
  }

  // 2. Score every active profession by official En/Sw name, Tanzanian aliases, keywords, and problem phrases
  for (const prof of activeProfessions) {
    let best = scores.get(prof.id) ?? 0;

    const exactNames = [prof.nameEn, prof.nameSw, ...prof.aliases].map(normalizeText).filter(Boolean);
    for (const alias of exactNames) {
      if (norm === alias || norm.includes(alias)) {
        best = Math.max(best, 105 + Math.min(15, alias.length));
      } else {
        // Singular/plural stem tolerance (e.g. "painter" <-> "painters", "plumber" <-> "plumbers")
        const singularAlias = alias.replace(/s$/, '');
        const singularNorm = norm.replace(/s$/, '');
        if (singularAlias.length >= 4 && (singularNorm === singularAlias || norm.includes(singularAlias))) {
          best = Math.max(best, 100);
        }
      }
    }

    for (const phrase of prof.problemPhrases) {
      const normPhrase = normalizeText(phrase);
      if (!normPhrase) continue;
      if (norm.includes(normPhrase)) {
        best = Math.max(best, 102);
      } else {
        const phraseTokens = tokenizeMeaningful(normPhrase);
        const overlap = phraseTokens.filter((pt) =>
          queryTokens.some((qt) => qt === pt || (qt.length >= 4 && (pt.startsWith(qt) || qt.startsWith(pt)))),
        ).length;
        if (phraseTokens.length >= 2 && overlap >= Math.min(2, phraseTokens.length)) {
          best = Math.max(best, 72 + overlap * 12);
        }
      }
    }

    // Token overlap across profession name + aliases + keywords
    if (queryTokens.length > 0) {
      const poolTokens = tokenizeMeaningful(
        `${prof.nameEn} ${prof.nameSw} ${prof.aliases.join(' ')} ${prof.keywords.join(' ')}`,
      );
      let tokenHits = 0;
      for (const qt of queryTokens) {
        if (poolTokens.some((pt) => pt === qt || (qt.length >= 4 && (pt.startsWith(qt) || qt.startsWith(pt))))) {
          tokenHits += 1;
        }
      }
      if (tokenHits > 0) {
        const ratio = tokenHits / queryTokens.length;
        if (tokenHits >= 2 || ratio >= 0.5) {
          best = Math.max(best, Math.round(48 + tokenHits * 18 + ratio * 15));
        }
      }
    }

    if (best >= 58) {
      scores.set(prof.id, best);
    }
  }

  const rankedProfessions = Array.from(scores.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([pid]) => activeProfessions.find((p) => p.id === pid))
    .filter((p): p is ServiceProfession => Boolean(p));

  const mainCatIds = new Set(rankedProfessions.map((p) => p.mainCategoryId));
  const matchedMainCategories = activeMainCats.filter((c) => mainCatIds.has(c.id));

  return {
    isProblemOrProfessionMatch: rankedProfessions.length > 0,
    matchedProfessions: rankedProfessions,
    matchedMainCategories,
    matchedRuleExample,
  };
}

/**
 * Optional Gemini fallback when deterministic rules don't match an unusual natural-language problem.
 * Strictly maps to existing database professionIds — NEVER invents providers.
 */
async function matchQueryWithOptionalAI(rawQuery: string): Promise<MatchedProfessionDiagnosis> {
  const deterministic = matchQueryToProfessions(rawQuery);
  if (deterministic.isProblemOrProfessionMatch || !isOpenAiEnabled() || rawQuery.trim().length < 5) {
    return deterministic;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return deterministic;

  try {
    const activeProfs = serviceProfessions.filter((p) => p.isActive);
    const catalogCompact = activeProfs.map((p) => `${p.id}:${p.nameEn}/${p.nameSw}`).join('\n');
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Given this customer problem or service request in Tanzania: "${rawQuery}"\nReturn JSON {"professionIds": ["id1", "id2"]} selecting up to 3 matching IDs ONLY from this list (or [] if it is a physical product purchase and not a service):\n${catalogCompact}`,
                },
              ],
            },
          ],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
        }),
        signal: AbortSignal.timeout(4500),
      },
    );
    if (!resp.ok) return deterministic;
    const data = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const txt = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const parsed = JSON.parse(txt) as { professionIds?: string[] };
    const matchedProfessions = (parsed.professionIds ?? [])
      .map((id) => activeProfs.find((p) => p.id === id))
      .filter((p): p is ServiceProfession => Boolean(p));

    if (matchedProfessions.length === 0) return deterministic;
    const catSet = new Set(matchedProfessions.map((p) => p.mainCategoryId));
    return {
      isProblemOrProfessionMatch: true,
      matchedProfessions,
      matchedMainCategories: serviceMainCategories.filter((c) => c.isActive && catSet.has(c.id)),
    };
  } catch {
    return deterministic;
  }
}

export function computeProviderLocationRelevance(
  seller: SellerProfile,
  filter: {
    ward?: string;
    district?: string;
    region?: string;
    scope?: 'near_me' | 'ward' | 'district' | 'region' | 'nationwide';
  },
): { tier: LocationRelevanceTier; scoreBonus: number; label: string; passesStrictScope: boolean } {
  const fWard = normalizeText(filter.ward ?? '');
  const fDistrict = normalizeText(filter.district ?? '');
  const fRegion = normalizeText(filter.region ?? '');
  const scope = filter.scope ?? 'near_me';

  const sellerWard = normalizeText(seller.ward ?? '');
  const sellerDistrict = normalizeText(seller.districtName ?? seller.district ?? '');
  const sellerRegion = normalizeText(seller.region ?? seller.district ?? '');
  const coveredAreas = (seller.areasCovered ?? []).map(normalizeText).filter(Boolean);
  const travels =
    seller.workLocationType === 'travels_to_customer' ||
    seller.workLocationType === 'both' ||
    seller.workLocationType === 'project_based' ||
    seller.workLocationType === 'by_appointment';

  // 1. Ward or explicit Areas Covered match (e.g. customer in Kawe -> plumbers based in Kawe OR covering Kawe first!)
  if (fWard) {
    const exactWard = Boolean(sellerWard && (sellerWard === fWard || sellerWard.includes(fWard)));
    const inCovered = coveredAreas.some((area) => area === fWard || area.includes(fWard) || fWard.includes(area));
    if (exactWard || inCovered) {
      return {
        tier: 'ward_or_covered_area',
        scoreBonus: exactWard ? 65 : 58,
        label: exactWard ? `Based in ${seller.ward}` : `Covers ${filter.ward}`,
        passesStrictScope: true,
      };
    }
  }

  // 2. Same District match (or fWard matched against seller's district/covered area)
  if (fDistrict) {
    const sameDist =
      (sellerDistrict && (sellerDistrict === fDistrict || sellerDistrict.includes(fDistrict))) ||
      coveredAreas.some((area) => area === fDistrict || area.includes(fDistrict));
    if (sameDist) {
      return {
        tier: 'same_district',
        scoreBonus: travels ? 42 : 36,
        label: `Serves ${seller.districtName || seller.district}`,
        passesStrictScope: scope !== 'ward' || (travels && seller.coverageScope !== 'ward'),
      };
    }
  }

  // 3. Same Region match
  if (fRegion) {
    const sameReg =
      (sellerRegion && (sellerRegion === fRegion || sellerRegion.includes(fRegion))) ||
      (sellerDistrict && sellerDistrict === fRegion);
    if (sameReg) {
      return {
        tier: 'same_region',
        scoreBonus: travels ? 25 : 20,
        label: `${seller.ward ? `${seller.ward}, ` : ''}${seller.region || seller.district}`,
        passesStrictScope: scope === 'near_me' || scope === 'region' || scope === 'nationwide',
      };
    }
  }

  // 4. Nationwide / Across Tanzania
  const isNationwide = seller.coverageScope === 'nationwide';
  return {
    tier: 'nationwide',
    scoreBonus: isNationwide ? 14 : 6,
    label: `${seller.ward ? `${seller.ward}, ` : ''}${seller.region || seller.district}`,
    passesStrictScope:
      (!fWard && !fDistrict && !fRegion) ||
      scope === 'near_me' ||
      scope === 'nationwide' ||
      isNationwide,
  };
}

/**
 * Ensures every registered Service Provider with selected professionIds has an active
 * service listing in `listings` so they are also bookable & searchable on Explore.
 */
export function syncServiceProviderDirectoryListing(seller: SellerProfile): void {
  if (seller.businessType !== 'service') return;
  const profs = (seller.professionIds ?? [])
    .map((id) => serviceProfessions.find((p) => p.id === id))
    .filter((p): p is ServiceProfession => Boolean(p));
  if (profs.length === 0) return;

  const primary = profs[0];
  const allNames = profs.map((p) => p.nameEn).join(' · ');
  const existingAuto = listings.find(
    (l) => l.sellerId === seller.id && l.id === `lst-prof-${seller.id}`,
  );
  const descParts = [
    seller.bio?.trim() || `${allNames} services by ${seller.shopName}.`,
    seller.areasCovered?.length ? `Areas covered: ${seller.areasCovered.join(', ')}.` : '',
  ].filter(Boolean);

  if (existingAuto) {
    existingAuto.title = `${seller.shopName} — ${allNames}`;
    existingAuto.categoryId = primary.mainCategoryId;
    existingAuto.basePriceTzs = seller.startingPriceTzs ?? existingAuto.basePriceTzs ?? 0;
    existingAuto.description = descParts.join(' ');
    existingAuto.status = seller.availabilityStatus === 'busy' ? 'out_of_stock' : 'active';
    if (seller.portfolioImageUrls?.length) {
      existingAuto.imageUrls = [...seller.portfolioImageUrls];
    } else if (seller.avatarUrl) {
      existingAuto.imageUrls = [seller.avatarUrl];
    }
    return;
  }

  // Only create automatic directory service card if seller doesn't already have manual listings
  const hasManual = listings.some((l) => l.sellerId === seller.id);
  if (!hasManual) {
    const autoListing: ProductListing = {
      id: `lst-prof-${seller.id}`,
      sellerId: seller.id,
      categoryId: primary.mainCategoryId,
      vertical: 'service',
      title: `${seller.shopName} — ${allNames}`,
      description: descParts.join(' '),
      basePriceTzs: seller.startingPriceTzs ?? 0,
      pricingModel: seller.startingPriceTzs ? 'starting_from' : 'starting_from',
      serviceLocationMode:
        seller.workLocationType === 'fixed_location'
          ? 'in_studio'
          : seller.workLocationType === 'by_appointment'
            ? 'by_appointment'
            : seller.workLocationType === 'project_based'
              ? 'project_based'
              : seller.workLocationType === 'online_remote'
                ? 'online'
                : 'mobile_home',
      availabilityNote: seller.availabilityHours || 'Mon–Sat, 8:00 AM – 6:00 PM',
      status: seller.availabilityStatus === 'busy' ? 'out_of_stock' : 'active',
      source: 'manual',
      colors: [],
      sizes: [],
      stockQty: 1,
      imageUrls: seller.portfolioImageUrls?.length
        ? [...seller.portfolioImageUrls]
        : seller.avatarUrl
          ? [seller.avatarUrl]
          : [],
      deliveryFeeTzs: 0,
    };
    listings.push(autoListing);
  }
}

export function applySellerProfileFields(
  target: SellerProfile,
  body: Partial<SellerProfile>,
): void {
  if (typeof body.region === 'string' && body.region.trim()) target.region = body.region.trim();
  if (typeof body.districtName === 'string') target.districtName = body.districtName.trim() || undefined;
  if (typeof body.ward === 'string') target.ward = body.ward.trim() || undefined;
  if (Array.isArray(body.areasCovered)) {
    target.areasCovered = body.areasCovered.map((a) => String(a).trim()).filter(Boolean);
  }
  if (body.coverageScope && ['ward', 'district', 'region', 'nationwide'].includes(body.coverageScope)) {
    target.coverageScope = body.coverageScope as SellerCoverageScope;
  }
  if (
    body.workLocationType &&
    [
      'fixed_location',
      'travels_to_customer',
      'both',
      'by_appointment',
      'project_based',
      'online_remote',
    ].includes(body.workLocationType)
  ) {
    target.workLocationType = body.workLocationType as SellerWorkLocationType;
  }
  if (Array.isArray(body.professionIds)) {
    const validIds = body.professionIds
      .map((id) => String(id).trim())
      .filter((id) => serviceProfessions.some((p) => p.id === id && p.isActive));
    target.professionIds = [...new Set(validIds)];
    const derivedMainCats = new Set<string>(target.mainCategoryIds ?? []);
    for (const pid of target.professionIds) {
      const p = serviceProfessions.find((x) => x.id === pid);
      if (p) derivedMainCats.add(p.mainCategoryId);
    }
    target.mainCategoryIds = Array.from(derivedMainCats);
  } else if (Array.isArray(body.mainCategoryIds)) {
    target.mainCategoryIds = [...new Set(body.mainCategoryIds.map((c) => String(c).trim()).filter(Boolean))];
  }
  if (Array.isArray(body.additionalServices)) {
    target.additionalServices = body.additionalServices.map((s) => String(s).trim()).filter(Boolean);
  }
  if (typeof body.avatarUrl === 'string') target.avatarUrl = body.avatarUrl.trim() || undefined;
  if (typeof body.coverImageUrl === 'string') target.coverImageUrl = body.coverImageUrl.trim() || undefined;
  if (typeof body.bio === 'string') target.bio = body.bio.trim() || undefined;
  if (typeof body.phone === 'string') target.phone = body.phone.trim() || undefined;
  if (typeof body.startingPriceTzs === 'number' && body.startingPriceTzs >= 0) {
    target.startingPriceTzs = body.startingPriceTzs || undefined;
  }
  if (body.availabilityStatus === 'available' || body.availabilityStatus === 'busy') {
    target.availabilityStatus = body.availabilityStatus;
  }
  if (typeof body.availabilityHours === 'string') {
    target.availabilityHours = body.availabilityHours.trim() || undefined;
  }
  if (typeof body.yearsExperience === 'number' && Number.isFinite(body.yearsExperience) && body.yearsExperience >= 0) {
    target.yearsExperience = Math.round(body.yearsExperience) || undefined;
  }
  if (Array.isArray(body.notableClients)) {
    target.notableClients = body.notableClients.map((c) => String(c).trim()).filter(Boolean);
  }
  if (Array.isArray(body.portfolioImageUrls)) {
    target.portfolioImageUrls = body.portfolioImageUrls.map((u) => String(u).trim()).filter(Boolean);
  }
  if (typeof body.credentialLicenseNumber === 'string') {
    target.credentialLicenseNumber = body.credentialLicenseNumber.trim() || undefined;
  }

  syncServiceProviderDirectoryListing(target);
}

export async function searchRegisteredProfessionals(params: {
  q?: string;
  mainCategoryId?: string;
  professionId?: string;
  region?: string;
  district?: string;
  ward?: string;
  scope?: 'near_me' | 'ward' | 'district' | 'region' | 'nationwide';
}): Promise<{
  diagnosis: MatchedProfessionDiagnosis;
  professionals: DirectoryProfessionalResult[];
}> {
  const rawQ = (params.q ?? '').trim();
  const diagnosis = rawQ ? await matchQueryWithOptionalAI(rawQ) : {
    isProblemOrProfessionMatch: false,
    matchedProfessions: [],
    matchedMainCategories: [],
  };

  // Detect embedded location token inside free-text query (e.g. "plumber in Kawe" or "fundi bomba Kawe")
  let effectiveWard = params.ward?.trim() || '';
  if (!effectiveWard && rawQ) {
    const qTokens = tokenizeMeaningful(rawQ);
    for (const s of sellers) {
      if (s.id.startsWith('idx-')) continue;
      const candidateAreas = [s.ward, ...(s.areasCovered ?? [])].filter(Boolean) as string[];
      for (const area of candidateAreas) {
        const normArea = normalizeText(area);
        if (normArea.length >= 3 && qTokens.includes(normArea)) {
          effectiveWard = area;
          break;
        }
      }
      if (effectiveWard) break;
    }
  }

  const matchedProfIdOrder = diagnosis.matchedProfessions.map((p) => p.id);
  const normQ = normalizeText(rawQ);

  // Strictly ONLY real registered professionals in the ITAFUTE database (never invented or external scraped stores)
  const candidates = sellers.filter(
    (s) =>
      !s.id.startsWith('idx-') &&
      s.verificationStatus !== 'suspended' &&
      (s.businessType === 'service' || (s.professionIds && s.professionIds.length > 0)),
  );

  const results: DirectoryProfessionalResult[] = [];

  for (const seller of candidates) {
    const sellerProfIds = seller.professionIds ?? [];
    const sellerProfs = sellerProfIds
      .map((id) => serviceProfessions.find((p) => p.id === id))
      .filter((p): p is ServiceProfession => Boolean(p));

    const sellerMainCatIds = new Set<string>([
      ...(seller.mainCategoryIds ?? []),
      ...sellerProfs.map((p) => p.mainCategoryId),
    ]);

    if (params.mainCategoryId && !sellerMainCatIds.has(params.mainCategoryId)) {
      continue;
    }
    if (params.professionId && !sellerProfIds.includes(params.professionId)) {
      continue;
    }

    // Regulated Health & Wellness warning/check: if healthcare profession & suspended, already excluded above
    let profScore = 0;
    if (rawQ) {
      const rankIdx = matchedProfIdOrder.findIndex((id) => sellerProfIds.includes(id));
      if (rankIdx >= 0) {
        profScore = 100 - rankIdx * 8;
      } else {
        // Check seller's bio, shopName, additionalServices, or manual service listings
        const sellerListingsText = listings
          .filter((l) => l.sellerId === seller.id && l.status === 'active')
          .map((l) => `${l.title} ${l.description}`)
          .join(' ');
        const hay = normalizeText(
          `${seller.shopName} ${seller.bio ?? ''} ${(seller.additionalServices ?? []).join(' ')} ${sellerProfs.map((p) => `${p.nameEn} ${p.nameSw} ${p.aliases.join(' ')}`).join(' ')} ${sellerListingsText}`,
        );
        const qTokens = tokenizeMeaningful(rawQ).filter(
          (t) => !effectiveWard || t !== normalizeText(effectiveWard),
        );
        const tokenHits = qTokens.filter((t) => hay.includes(t)).length;
        if (hay.includes(normQ) || (qTokens.length > 0 && tokenHits === qTokens.length)) {
          profScore = 76;
        } else if (tokenHits > 0 && diagnosis.matchedMainCategories.some((c) => sellerMainCatIds.has(c.id))) {
          profScore = 62;
        }
      }

      if (profScore === 0) continue;
    } else {
      profScore = 70;
    }

    const loc = computeProviderLocationRelevance(seller, {
      ward: effectiveWard || undefined,
      district: params.district,
      region: params.region,
      scope: params.scope,
    });
    if (!loc.passesStrictScope) continue;

    const verifiedBonus = seller.verificationStatus === 'verified' ? 12 : 0;
    const credBonus = seller.credentialVerified ? 8 : 0;
    const availBonus = seller.availabilityStatus === 'busy' ? -10 : 5;
    const revCount = providerReviews.filter((r) => r.sellerId === seller.id).length;

    const resolvedMainCats = Array.from(sellerMainCatIds)
      .map((cid) => serviceMainCategories.find((c) => c.id === cid))
      .filter((c): c is ServiceMainCategory => Boolean(c))
      .map((c) => ({ id: c.id, nameEn: c.nameEn, nameSw: c.nameSw }));

    results.push({
      seller: {
        ...seller,
        reviewsCount: revCount,
      },
      mainCategories: resolvedMainCats,
      professions: sellerProfs.map((p) => ({
        id: p.id,
        mainCategoryId: p.mainCategoryId,
        nameEn: p.nameEn,
        nameSw: p.nameSw,
      })),
      locationTier: loc.tier,
      locationMatchLabel: loc.label,
      relevanceScore: profScore + loc.scoreBonus + verifiedBonus + credBonus + availBonus + seller.ratingAvg,
      reviewsCount: revCount,
    });
  }

  const tierRank: Record<LocationRelevanceTier, number> = {
    ward_or_covered_area: 0,
    same_district: 1,
    same_region: 2,
    nationwide: 3,
  };

  results.sort((a, b) => {
    // When customer specified a location (ward/district/region), prioritize location tier first among strong matches
    if (effectiveWard || params.ward || params.district || params.region) {
      const tDiff = tierRank[a.locationTier] - tierRank[b.locationTier];
      if (tDiff !== 0) return tDiff;
    }
    return b.relevanceScore - a.relevanceScore;
  });

  return {
    diagnosis,
    professionals: results,
  };
}

export async function handleServiceDirectoryRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<boolean> {
  const path = url.pathname;

  // -------------------------------------------------------------------------
  // 1. PUBLIC DYNAMIC DIRECTORY (Categories A-M, Professions, Problem Examples)
  // -------------------------------------------------------------------------
  if (req.method === 'GET' && path === '/api/v1/services/directory') {
    const includeInactive = url.searchParams.get('includeInactive') === 'true';
    const cats = serviceMainCategories
      .filter((c) => includeInactive || c.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const profs = serviceProfessions.filter((p) => includeInactive || p.isActive);

    sendJson(res, 200, {
      mainCategories: cats,
      professions: profs,
      problemRules,
    });
    return true;
  }

  // -------------------------------------------------------------------------
  // 2. SEARCH REGISTERED PROFESSIONALS (BY PROBLEM, ALIAS, CATEGORY & LOCATION)
  // -------------------------------------------------------------------------
  if (req.method === 'GET' && path === '/api/v1/services/professionals') {
    const q = url.searchParams.get('q') ?? undefined;
    const mainCategoryId = url.searchParams.get('mainCategoryId') ?? undefined;
    const professionId = url.searchParams.get('professionId') ?? undefined;
    const region = url.searchParams.get('region') ?? undefined;
    const district = url.searchParams.get('district') ?? undefined;
    const ward = url.searchParams.get('ward') ?? undefined;
    const rawScope = url.searchParams.get('scope') ?? 'near_me';
    const scope = (['near_me', 'ward', 'district', 'region', 'nationwide'].includes(rawScope)
      ? rawScope
      : 'near_me') as 'near_me' | 'ward' | 'district' | 'region' | 'nationwide';

    const { diagnosis, professionals } = await searchRegisteredProfessionals({
      q,
      mainCategoryId,
      professionId,
      region,
      district,
      ward,
      scope,
    });

    sendJson(res, 200, {
      count: professionals.length,
      matchedProblemOrProfession: diagnosis.isProblemOrProfessionMatch,
      matchedMainCategories: diagnosis.matchedMainCategories.map((c) => ({
        id: c.id,
        nameEn: c.nameEn,
        nameSw: c.nameSw,
      })),
      matchedProfessions: diagnosis.matchedProfessions.map((p) => ({
        id: p.id,
        mainCategoryId: p.mainCategoryId,
        nameEn: p.nameEn,
        nameSw: p.nameSw,
      })),
      professionals,
    });
    return true;
  }

  // -------------------------------------------------------------------------
  // 3. FULL SERVICE PROVIDER PROFILE, CUSTOMER REVIEWS & REPORT LISTING
  // -------------------------------------------------------------------------
  const providerMatch = path.match(/^\/api\/v1\/services\/providers\/([^/]+)$/);
  if (req.method === 'GET' && providerMatch) {
    const seller = sellers.find((s) => s.id === providerMatch[1]);
    if (!seller) {
      sendJson(res, 404, { error: 'Service provider not found' });
      return true;
    }
    const sellerProfs = (seller.professionIds ?? [])
      .map((id) => serviceProfessions.find((p) => p.id === id))
      .filter((p): p is ServiceProfession => Boolean(p));
    const catIds = new Set([
      ...(seller.mainCategoryIds ?? []),
      ...sellerProfs.map((p) => p.mainCategoryId),
    ]);
    const mainCategories = Array.from(catIds)
      .map((id) => serviceMainCategories.find((c) => c.id === id))
      .filter((c): c is ServiceMainCategory => Boolean(c));
    const serviceListings = listings.filter((l) => l.sellerId === seller.id && l.status === 'active');
    const reviews = providerReviews
      .filter((r) => r.sellerId === seller.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const requiresHealthcareVerification =
      mainCategories.some((c) => c.requiresCredentialVerification) ||
      sellerProfs.some((p) => p.requiresCredentialVerification);

    sendJson(res, 200, {
      seller: { ...seller, reviewsCount: reviews.length },
      mainCategories,
      professions: sellerProfs,
      listings: serviceListings,
      reviews,
      requiresHealthcareVerification,
    });
    return true;
  }

  const reviewMatch = path.match(/^\/api\/v1\/services\/providers\/([^/]+)\/reviews$/);
  if (req.method === 'POST' && reviewMatch) {
    const seller = sellers.find((s) => s.id === reviewMatch[1]);
    if (!seller) {
      sendJson(res, 404, { error: 'Service provider not found' });
      return true;
    }
    const body = await readBody<{
      customerName?: string;
      customerPhone?: string;
      rating?: number;
      comment?: string;
    }>(req);

    const rating = Math.min(5, Math.max(1, Math.round(Number(body.rating ?? 5))));
    const comment = body.comment?.trim();
    if (!comment) {
      sendJson(res, 400, { error: 'Review comment is required' });
      return true;
    }

    const review: ProviderReview = {
      id: `rev-${Date.now().toString(36)}-${providerReviews.length + 1}`,
      sellerId: seller.id,
      customerName: body.customerName?.trim() || 'ITAFUTE Customer',
      customerPhone: body.customerPhone?.trim() || undefined,
      rating,
      comment,
      createdAt: new Date().toISOString(),
    };
    providerReviews.push(review);

    const allReviews = providerReviews.filter((r) => r.sellerId === seller.id);
    const avg = allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length;
    seller.ratingAvg = Number(avg.toFixed(1));
    seller.reviewsCount = allReviews.length;
    saveStore();

    sendJson(res, 201, { review, ratingAvg: seller.ratingAvg, reviewsCount: seller.reviewsCount });
    return true;
  }

  const reportMatch = path.match(/^\/api\/v1\/services\/providers\/([^/]+)\/report$/);
  if (req.method === 'POST' && reportMatch) {
    const seller = sellers.find((s) => s.id === reportMatch[1]);
    if (!seller) {
      sendJson(res, 404, { error: 'Provider not found' });
      return true;
    }
    const body = await readBody<{ listingId?: string; reporterPhone?: string; reason?: string }>(req);
    if (!body.reason?.trim()) {
      sendJson(res, 400, { error: 'Report reason is required' });
      return true;
    }
    const report: ReportedProviderListing = {
      id: `rep-${101 + reportedProviders.length}`,
      sellerId: seller.id,
      sellerName: seller.shopName,
      listingId: body.listingId?.trim() || undefined,
      reporterPhone: body.reporterPhone?.trim() || undefined,
      reason: body.reason.trim(),
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    reportedProviders.push(report);
    recordDirAudit(body.reporterPhone || 'customer', 'REPORT_SERVICE_PROVIDER', 'seller', seller.id);
    sendJson(res, 201, { report });
    return true;
  }

  // -------------------------------------------------------------------------
  // 4. "MY PROFESSION ISN'T LISTED" — NEW CATEGORY / PROFESSION REQUESTS
  // -------------------------------------------------------------------------
  if (req.method === 'POST' && path === '/api/v1/services/category-requests') {
    const body = await readBody<{
      sellerId?: string;
      requesterName?: string;
      requesterPhone?: string;
      professionName?: string;
      description?: string;
      suggestedMainCategoryId?: string;
    }>(req);

    const professionName = body.professionName?.trim();
    const description = body.description?.trim();
    if (!professionName || !description) {
      sendJson(res, 400, { error: 'Profession name and description of the service are required' });
      return true;
    }

    const now = new Date().toISOString();
    const created: NewProfessionRequest = {
      id: `creq-${101 + professionRequests.length}`,
      sellerId: body.sellerId?.trim() || undefined,
      requesterName: body.requesterName?.trim() || undefined,
      requesterPhone: body.requesterPhone?.trim() || undefined,
      professionName,
      description,
      suggestedMainCategoryId: body.suggestedMainCategoryId?.trim() || 'cat-other',
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };
    professionRequests.push(created);
    recordDirAudit(created.sellerId || 'provider', 'REQUEST_NEW_PROFESSION', 'profession_request', created.id);
    sendJson(res, 201, { request: created });
    return true;
  }

  // -------------------------------------------------------------------------
  // 5. ADMIN DYNAMIC CATEGORY, PROFESSION, ALIAS & REQUEST MANAGEMENT
  // -------------------------------------------------------------------------
  if (req.method === 'GET' && path === '/api/v1/admin/services/overview') {
    const serviceProviders = sellers.filter(
      (s) => !s.id.startsWith('idx-') && (s.businessType === 'service' || (s.professionIds?.length ?? 0) > 0),
    );
    sendJson(res, 200, {
      mainCategories: serviceMainCategories,
      professions: serviceProfessions,
      problemRules,
      professionRequests: [...professionRequests].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      reportedProviders: [...reportedProviders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      serviceProviders,
    });
    return true;
  }

  // Admin: Add new Main Category dynamically without code change
  if (req.method === 'POST' && path === '/api/v1/admin/services/categories') {
    const body = await readBody<{
      code?: string;
      nameEn?: string;
      nameSw?: string;
      iconName?: string;
      requiresCredentialVerification?: boolean;
    }>(req);
    if (!body.nameEn?.trim()) {
      sendJson(res, 400, { error: 'nameEn is required' });
      return true;
    }
    const slug = body.nameEn.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const id = `cat-${slug}-${serviceMainCategories.length + 1}`;
    const cat: ServiceMainCategory = {
      id,
      code: body.code?.trim().toUpperCase() || String.fromCharCode(65 + (serviceMainCategories.length % 26)),
      nameEn: body.nameEn.trim(),
      nameSw: body.nameSw?.trim() || body.nameEn.trim(),
      iconName: body.iconName?.trim() || 'briefcase-outline',
      requiresCredentialVerification: Boolean(body.requiresCredentialVerification),
      sortOrder: serviceMainCategories.length + 1,
      isActive: true,
    };
    serviceMainCategories.push(cat);
    recordDirAudit('admin-1', 'CREATE_SERVICE_MAIN_CATEGORY', 'service_category', cat.id);
    sendJson(res, 201, { category: cat });
    return true;
  }

  const patchCatMatch = path.match(/^\/api\/v1\/admin\/services\/categories\/([^/]+)$/);
  if (req.method === 'PATCH' && patchCatMatch) {
    const cat = serviceMainCategories.find((c) => c.id === patchCatMatch[1]);
    if (!cat) {
      sendJson(res, 404, { error: 'Main category not found' });
      return true;
    }
    const body = await readBody<Partial<ServiceMainCategory>>(req);
    if (typeof body.nameEn === 'string' && body.nameEn.trim()) cat.nameEn = body.nameEn.trim();
    if (typeof body.nameSw === 'string' && body.nameSw.trim()) cat.nameSw = body.nameSw.trim();
    if (typeof body.isActive === 'boolean') cat.isActive = body.isActive;
    if (typeof body.requiresCredentialVerification === 'boolean') {
      cat.requiresCredentialVerification = body.requiresCredentialVerification;
    }
    recordDirAudit('admin-1', 'UPDATE_SERVICE_MAIN_CATEGORY', 'service_category', cat.id);
    sendJson(res, 200, { category: cat });
    return true;
  }

  // Admin: Add new Subcategory / Profession dynamically
  if (req.method === 'POST' && path === '/api/v1/admin/services/professions') {
    const body = await readBody<{
      mainCategoryId?: string;
      nameEn?: string;
      nameSw?: string;
      aliases?: string[];
      keywords?: string[];
      problemPhrases?: string[];
      requiresCredentialVerification?: boolean;
    }>(req);
    if (!body.mainCategoryId || !body.nameEn?.trim()) {
      sendJson(res, 400, { error: 'mainCategoryId and nameEn are required' });
      return true;
    }
    const slug = body.nameEn.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const prof: ServiceProfession = {
      id: `prof-${slug}-${serviceProfessions.length + 1}`,
      mainCategoryId: body.mainCategoryId,
      nameEn: body.nameEn.trim(),
      nameSw: body.nameSw?.trim() || body.nameEn.trim(),
      aliases: Array.isArray(body.aliases) ? body.aliases.map((a) => String(a).trim()).filter(Boolean) : [],
      keywords: Array.isArray(body.keywords) ? body.keywords.map((k) => String(k).trim()).filter(Boolean) : [],
      problemPhrases: Array.isArray(body.problemPhrases)
        ? body.problemPhrases.map((x) => String(x).trim()).filter(Boolean)
        : [],
      requiresCredentialVerification: Boolean(body.requiresCredentialVerification),
      isActive: true,
    };
    serviceProfessions.push(prof);
    recordDirAudit('admin-1', 'CREATE_SERVICE_PROFESSION', 'service_profession', prof.id);
    sendJson(res, 201, { profession: prof });
    return true;
  }

  const patchProfMatch = path.match(/^\/api\/v1\/admin\/services\/professions\/([^/]+)$/);
  if (req.method === 'PATCH' && patchProfMatch) {
    const prof = serviceProfessions.find((p) => p.id === patchProfMatch[1]);
    if (!prof) {
      sendJson(res, 404, { error: 'Profession not found' });
      return true;
    }
    const body = await readBody<Partial<ServiceProfession>>(req);
    if (typeof body.nameEn === 'string' && body.nameEn.trim()) prof.nameEn = body.nameEn.trim();
    if (typeof body.nameSw === 'string' && body.nameSw.trim()) prof.nameSw = body.nameSw.trim();
    if (typeof body.mainCategoryId === 'string' && body.mainCategoryId.trim()) {
      prof.mainCategoryId = body.mainCategoryId.trim();
    }
    if (Array.isArray(body.aliases)) prof.aliases = body.aliases.map((a) => String(a).trim()).filter(Boolean);
    if (Array.isArray(body.keywords)) prof.keywords = body.keywords.map((k) => String(k).trim()).filter(Boolean);
    if (Array.isArray(body.problemPhrases)) {
      prof.problemPhrases = body.problemPhrases.map((x) => String(x).trim()).filter(Boolean);
    }
    if (typeof body.isActive === 'boolean') prof.isActive = body.isActive;
    recordDirAudit('admin-1', 'UPDATE_SERVICE_PROFESSION', 'service_profession', prof.id);
    sendJson(res, 200, { profession: prof });
    return true;
  }

  // Admin: Add Problem-to-Profession matching rule
  if (req.method === 'POST' && path === '/api/v1/admin/services/problem-rules') {
    const body = await readBody<{
      problemPattern?: string;
      exampleEn?: string;
      exampleSw?: string;
      mainCategoryId?: string;
      professionIds?: string[];
    }>(req);
    if (!body.problemPattern?.trim() || !Array.isArray(body.professionIds) || body.professionIds.length === 0) {
      sendJson(res, 400, { error: 'problemPattern and professionIds are required' });
      return true;
    }
    const firstProf = serviceProfessions.find((p) => p.id === body.professionIds![0]);
    const rule: ProblemToProfessionRule = {
      id: `prb-custom-${problemRules.length + 1}`,
      problemPattern: body.problemPattern.trim(),
      exampleEn: body.exampleEn?.trim() || body.problemPattern.trim(),
      exampleSw: body.exampleSw?.trim() || body.problemPattern.trim(),
      mainCategoryId: body.mainCategoryId || firstProf?.mainCategoryId || 'cat-other',
      professionIds: body.professionIds,
    };
    problemRules.push(rule);
    recordDirAudit('admin-1', 'CREATE_PROBLEM_MATCH_RULE', 'problem_rule', rule.id);
    sendJson(res, 201, { rule });
    return true;
  }

  // Admin: Decide on "My profession isn't listed" request
  // Actions: approve_new | create_main_and_approve | link_existing | reject
  const decideReqMatch = path.match(/^\/api\/v1\/admin\/services\/requests\/([^/]+)\/decide$/);
  if (req.method === 'POST' && decideReqMatch) {
    const reqItem = professionRequests.find((r) => r.id === decideReqMatch[1]);
    if (!reqItem) {
      sendJson(res, 404, { error: 'Profession request not found' });
      return true;
    }
    const body = await readBody<{
      action?: 'approve_new' | 'create_main_and_approve' | 'link_existing' | 'reject';
      correctedNameEn?: string;
      nameSw?: string;
      mainCategoryId?: string;
      newMainCategoryNameEn?: string;
      newMainCategoryNameSw?: string;
      existingProfessionId?: string;
      aliases?: string[];
      adminNotes?: string;
    }>(req);

    const now = new Date().toISOString();
    reqItem.adminNotes = body.adminNotes?.trim() || undefined;
    reqItem.updatedAt = now;

    if (body.action === 'reject') {
      reqItem.status = 'rejected';
      recordDirAudit('admin-1', 'REJECT_PROFESSION_REQUEST', 'profession_request', reqItem.id);
      sendJson(res, 200, { request: reqItem });
      return true;
    }

    if (body.action === 'link_existing') {
      const existing = serviceProfessions.find((p) => p.id === body.existingProfessionId);
      if (!existing) {
        sendJson(res, 404, { error: 'Target existing profession not found' });
        return true;
      }
      // Merge requested duplicate spelling as an official searchable alias on the existing central ID!
      const newAlias = reqItem.professionName.trim().toLowerCase();
      if (!existing.aliases.map((a) => a.toLowerCase()).includes(newAlias)) {
        existing.aliases.push(reqItem.professionName.trim());
      }
      reqItem.status = 'linked_existing';
      reqItem.linkedProfessionId = existing.id;

      if (reqItem.sellerId) {
        const seller = sellers.find((s) => s.id === reqItem.sellerId);
        if (seller) {
          applySellerProfileFields(seller, {
            professionIds: [...new Set([...(seller.professionIds ?? []), existing.id])],
          });
          notifyRecipient({
            recipientRole: 'seller',
            recipientId: seller.id,
            recipientPhone: seller.whatsappNumber,
            type: 'order_update',
            title: `Profession Linked: ${existing.nameEn}`,
            body: `Your request "${reqItem.professionName}" was linked to "${existing.nameEn}" and added to your profile.`,
            entityId: existing.id,
          });
        }
      }

      recordDirAudit('admin-1', 'LINK_DUPLICATE_PROFESSION_ALIAS', 'service_profession', existing.id);
      sendJson(res, 200, { request: reqItem, profession: existing });
      return true;
    }

    // approve_new OR create_main_and_approve
    let targetMainCatId = body.mainCategoryId || reqItem.suggestedMainCategoryId || 'cat-other';
    if (body.action === 'create_main_and_approve' && body.newMainCategoryNameEn?.trim()) {
      const cSlug = body.newMainCategoryNameEn.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const newCat: ServiceMainCategory = {
        id: `cat-${cSlug}-${serviceMainCategories.length + 1}`,
        code: String.fromCharCode(65 + (serviceMainCategories.length % 26)),
        nameEn: body.newMainCategoryNameEn.trim(),
        nameSw: body.newMainCategoryNameSw?.trim() || body.newMainCategoryNameEn.trim(),
        iconName: 'briefcase-outline',
        sortOrder: serviceMainCategories.length + 1,
        isActive: true,
      };
      serviceMainCategories.push(newCat);
      targetMainCatId = newCat.id;
    }

    const finalNameEn = body.correctedNameEn?.trim() || reqItem.professionName.trim();
    const pSlug = finalNameEn.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const createdProf: ServiceProfession = {
      id: `prof-${pSlug}-${serviceProfessions.length + 1}`,
      mainCategoryId: targetMainCatId,
      nameEn: finalNameEn,
      nameSw: body.nameSw?.trim() || finalNameEn,
      aliases: [
        ...(finalNameEn.toLowerCase() !== reqItem.professionName.toLowerCase() ? [reqItem.professionName] : []),
        ...(body.aliases ?? []),
      ],
      keywords: tokenizeMeaningful(`${finalNameEn} ${reqItem.description}`),
      problemPhrases: [],
      isActive: true,
    };
    serviceProfessions.push(createdProf);
    reqItem.status = 'approved';
    reqItem.approvedProfessionId = createdProf.id;

    if (reqItem.sellerId) {
      const seller = sellers.find((s) => s.id === reqItem.sellerId);
      if (seller) {
        applySellerProfileFields(seller, {
          professionIds: [...new Set([...(seller.professionIds ?? []), createdProf.id])],
        });
        notifyRecipient({
          recipientRole: 'seller',
          recipientId: seller.id,
          recipientPhone: seller.whatsappNumber,
          type: 'order_update',
          title: `Profession Approved: ${createdProf.nameEn}`,
          body: `"${createdProf.nameEn}" is now live in the ITAFUTE Directory and attached to your profile.`,
          entityId: createdProf.id,
        });
      }
    }

    recordDirAudit('admin-1', 'APPROVE_NEW_PROFESSION', 'service_profession', createdProf.id);
    sendJson(res, 201, { request: reqItem, profession: createdProf });
    return true;
  }

  // Admin: Verify Regulated Healthcare / Professional Credentials
  const credVerifyMatch = path.match(/^\/api\/v1\/admin\/sellers\/([^/]+)\/credentials$/);
  if (req.method === 'PATCH' && credVerifyMatch) {
    const seller = sellers.find((s) => s.id === credVerifyMatch[1]);
    if (!seller) {
      sendJson(res, 404, { error: 'Seller not found' });
      return true;
    }
    const body = await readBody<{ credentialVerified?: boolean; verificationStatus?: SellerProfile['verificationStatus'] }>(req);
    if (typeof body.credentialVerified === 'boolean') {
      seller.credentialVerified = body.credentialVerified;
    }
    if (body.verificationStatus && ['pending', 'verified', 'suspended'].includes(body.verificationStatus)) {
      seller.verificationStatus = body.verificationStatus;
    }
    recordDirAudit('admin-1', 'VERIFY_PROVIDER_CREDENTIALS', 'seller', seller.id);
    sendJson(res, 200, { seller });
    return true;
  }

  // Admin: Resolve Reported Provider Listing
  const resolveReportMatch = path.match(/^\/api\/v1\/admin\/services\/reports\/([^/]+)$/);
  if (req.method === 'PATCH' && resolveReportMatch) {
    const rep = reportedProviders.find((r) => r.id === resolveReportMatch[1]);
    if (!rep) {
      sendJson(res, 404, { error: 'Report not found' });
      return true;
    }
    const body = await readBody<{ status?: 'resolved' | 'dismissed'; suspendSeller?: boolean }>(req);
    if (body.status) rep.status = body.status;
    if (body.suspendSeller) {
      const seller = sellers.find((s) => s.id === rep.sellerId);
      if (seller) seller.verificationStatus = 'suspended';
    }
    recordDirAudit('admin-1', 'RESOLVE_REPORTED_PROVIDER', 'provider_report', rep.id);
    sendJson(res, 200, { report: rep });
    return true;
  }

  return false;
}
