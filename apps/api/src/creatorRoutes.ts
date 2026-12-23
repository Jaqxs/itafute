import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type {
  CampaignAnalyticsReport,
  CampaignCreatorInvite,
  CreatorAssignmentStatus,
  CreatorCampaign,
  CreatorCategory,
  CreatorProfile,
  CreatorServiceType,
  PaymentMethod,
} from '../../../packages/shared/src/types.ts';
import {
  auditLogs,
  campaignInvites,
  creatorAccounts,
  creatorCampaigns,
  creatorConfig,
  creators,
  saveStore,
  sellers,
} from './store.ts';

function normalizeTzPhone(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, '');
  if (digits.startsWith('255') && digits.length >= 12) return `+${digits.slice(0, 12)}`;
  if (digits.startsWith('0') && digits.length >= 10) return `+255${digits.slice(1, 10)}`;
  if (digits.length === 9) return `+255${digits}`;
  return digits ? `+${digits}` : '';
}

function hashCreatorPin(pin: string, salt: string): string {
  return crypto.scryptSync(pin, salt, 32).toString('hex');
}

function verifyCreatorPin(pin: string, salt: string, expectedHex: string): boolean {
  const actual = Buffer.from(hashCreatorPin(pin, salt), 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function seedCreatorsIfEmpty(): void {
  if (creators.length > 0) return;

  const now = new Date().toISOString();
  const seededCreators: CreatorProfile[] = [
    {
      id: 'crt-1',
      displayName: 'Zara Mbwana',
      handle: '@beautybyzara',
      bio: 'Dar es Salaam beauty & skincare storyteller. Clean routines, product demos & honest reviews.',
      avatarUrl: 'https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?w=400',
      location: 'Dar es Salaam',
      district: 'Kinondoni',
      instagramUrl: 'https://instagram.com/beautybyzara',
      tiktokUrl: 'https://tiktok.com/@beautybyzara',
      followersCount: 128000,
      engagementRate: 5.8,
      statsSource: 'verified_api',
      audienceDemographics: '81% Women · 18–34 · Dar es Salaam & Arusha',
      verificationStatus: 'verified',
      categories: ['beauty', 'lifestyle'],
      servicesOffered: ['reel', 'tiktok', 'story', 'review'],
      startingPriceTzs: 200000,
      availability: 'available',
      sampleVideoUrl: 'https://www.instagram.com/reel/sample-zara',
      portfolio: [
        { id: 'p-1', kind: 'video', thumbnailUrl: 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?w=400', durationSec: 32 },
        { id: 'p-2', kind: 'image', thumbnailUrl: 'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?w=400' },
        { id: 'p-3', kind: 'image', thumbnailUrl: 'https://images.unsplash.com/photo-1512496015851-a90fb38ba796?w=400' },
      ],
      previousCollaborations: ['Masaki Glow', 'Zuri Cosmetics TZ', 'Kariakoo Beauty Hub'],
      isFeatured: true,
      subscriptionTier: 'pro',
      ratingAvg: 4.9,
      completedCampaigns: 18,
      payoutMethod: 'mpesa',
      payoutAccount: '+255754100201',
      createdAt: now,
    },
    {
      id: 'crt-2',
      displayName: 'Kelvin Mushi',
      handle: '@stylish_tz',
      bio: 'Menswear, street fashion & footwear creator in Dar es Salaam. Crisp Reels & lookbooks.',
      avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400',
      location: 'Dar es Salaam',
      district: 'Ilala',
      instagramUrl: 'https://instagram.com/stylish_tz',
      tiktokUrl: 'https://tiktok.com/@stylish_tz',
      followersCount: 75000,
      engagementRate: 4.9,
      statsSource: 'verified_api',
      audienceDemographics: '64% Men · 20–38 · Tanzania',
      verificationStatus: 'verified',
      categories: ['fashion', 'lifestyle'],
      servicesOffered: ['reel', 'tiktok', 'photoshoot', 'event'],
      startingPriceTzs: 180000,
      availability: 'available',
      sampleVideoUrl: 'https://www.instagram.com/reel/sample-kelvin',
      portfolio: [
        { id: 'p-4', kind: 'video', thumbnailUrl: 'https://images.unsplash.com/photo-1490578474895-699cd4e2cf59?w=400', durationSec: 28 },
        { id: 'p-5', kind: 'image', thumbnailUrl: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=400' },
        { id: 'p-6', kind: 'image', thumbnailUrl: 'https://images.unsplash.com/photo-1548036328-c9fa89d128fa?w=400' },
      ],
      previousCollaborations: ['Glotuch Fashion', 'Sinza Kicks', 'Zuri Bags TZ'],
      isFeatured: true,
      subscriptionTier: 'pro',
      ratingAvg: 4.8,
      completedCampaigns: 14,
      payoutMethod: 'tigopesa',
      payoutAccount: '+255713200302',
      createdAt: now,
    },
    {
      id: 'crt-3',
      displayName: 'Nana Kessy',
      handle: '@stylewithnana',
      bio: 'Fashion & lifestyle creator sharing everyday Dar outfits, bags & boutique finds.',
      avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400',
      location: 'Dar es Salaam',
      district: 'Kinondoni',
      instagramUrl: 'https://instagram.com/stylewithnana',
      tiktokUrl: 'https://tiktok.com/@stylewithnana',
      followersCount: 112000,
      engagementRate: 6.1,
      statsSource: 'verified_api',
      audienceDemographics: '85% Women · 18–35 · Dar es Salaam',
      verificationStatus: 'verified',
      categories: ['fashion', 'lifestyle'],
      servicesOffered: ['reel', 'tiktok', 'story', 'photoshoot'],
      startingPriceTzs: 170000,
      availability: 'available',
      sampleVideoUrl: 'https://www.instagram.com/reel/sample-nana',
      portfolio: [
        { id: 'p-7', kind: 'video', thumbnailUrl: 'https://images.unsplash.com/photo-1483985988355-763728e1935b?w=400', durationSec: 40 },
        { id: 'p-8', kind: 'image', thumbnailUrl: 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=400' },
        { id: 'p-9', kind: 'image', thumbnailUrl: 'https://images.unsplash.com/photo-1584917865442-de89df76afd3?w=400' },
      ],
      previousCollaborations: ['Mikocheni Couture', 'Glotuch Fashion'],
      isFeatured: true,
      subscriptionTier: 'pro',
      ratingAvg: 4.9,
      completedCampaigns: 21,
      payoutMethod: 'mpesa',
      payoutAccount: '+255755300403',
      createdAt: now,
    },
    {
      id: 'crt-4',
      displayName: 'Amina Bakari',
      handle: '@lookbyamina',
      bio: 'Modest fashion, accessories & everyday style tips across Tanzania.',
      avatarUrl: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=400',
      location: 'Dar es Salaam',
      district: 'Ubungo',
      instagramUrl: 'https://instagram.com/lookbyamina',
      tiktokUrl: 'https://tiktok.com/@lookbyamina',
      followersCount: 64000,
      engagementRate: 5.4,
      statsSource: 'verified_api',
      audienceDemographics: '88% Women · 20–36 · Tanzania',
      verificationStatus: 'verified',
      categories: ['fashion', 'beauty'],
      servicesOffered: ['reel', 'tiktok', 'story', 'review'],
      startingPriceTzs: 180000,
      availability: 'available',
      portfolio: [
        { id: 'p-10', kind: 'video', thumbnailUrl: 'https://images.unsplash.com/photo-1496747611176-843222e1e57c?w=400', durationSec: 25 },
        { id: 'p-11', kind: 'image', thumbnailUrl: 'https://images.unsplash.com/photo-1487412720507-e7ab37603c6f?w=400' },
        { id: 'p-12', kind: 'image', thumbnailUrl: 'https://images.unsplash.com/photo-1469334031218-e382a71b716b?w=400' },
      ],
      previousCollaborations: ['Kariakoo Boutique', 'Zuri Bags TZ'],
      isFeatured: false,
      subscriptionTier: 'free',
      ratingAvg: 4.8,
      completedCampaigns: 9,
      payoutMethod: 'airtel_money',
      payoutAccount: '+255784400504',
      createdAt: now,
    },
    {
      id: 'crt-5',
      displayName: 'Josephat Mallya',
      handle: '@dressedbyjoe',
      bio: 'Smart casual, watches & corporate style creator based in Masaki.',
      avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400',
      location: 'Dar es Salaam',
      district: 'Kinondoni',
      instagramUrl: 'https://instagram.com/dressedbyjoe',
      followersCount: 52000,
      engagementRate: 4.6,
      statsSource: 'self_reported',
      audienceDemographics: '60% Men · 22–40 · Dar es Salaam',
      verificationStatus: 'verified',
      categories: ['fashion', 'travel'],
      servicesOffered: ['reel', 'photoshoot', 'event'],
      startingPriceTzs: 170000,
      availability: 'available',
      portfolio: [
        { id: 'p-13', kind: 'image', thumbnailUrl: 'https://images.unsplash.com/photo-1507679799987-c73779587ccf?w=400' },
        { id: 'p-14', kind: 'image', thumbnailUrl: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=400' },
        { id: 'p-15', kind: 'image', thumbnailUrl: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=400' },
      ],
      previousCollaborations: ['Glotuch Fashion', 'Dar Watch Co'],
      isFeatured: false,
      subscriptionTier: 'free',
      ratingAvg: 4.7,
      completedCampaigns: 7,
      payoutMethod: 'mpesa',
      payoutAccount: '+255754500605',
      createdAt: now,
    },
    {
      id: 'crt-6',
      displayName: 'Baraka Tech TZ',
      handle: '@techmtaani',
      bio: 'Gadget unboxings, laptops, phones & real-world tech reviews in Swahili & English.',
      avatarUrl: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=400',
      location: 'Dar es Salaam',
      district: 'Ilala',
      instagramUrl: 'https://instagram.com/techmtaani',
      tiktokUrl: 'https://tiktok.com/@techmtaani',
      youtubeUrl: 'https://youtube.com/@techmtaani',
      followersCount: 89000,
      engagementRate: 6.4,
      statsSource: 'verified_api',
      audienceDemographics: '74% Men · 18–35 · Tanzania & Kenya',
      verificationStatus: 'verified',
      categories: ['technology', 'lifestyle'],
      servicesOffered: ['reel', 'tiktok', 'review'],
      startingPriceTzs: 220000,
      availability: 'available',
      portfolio: [
        { id: 'p-16', kind: 'video', thumbnailUrl: 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=400', durationSec: 45 },
        { id: 'p-17', kind: 'image', thumbnailUrl: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=400' },
        { id: 'p-18', kind: 'image', thumbnailUrl: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=400' },
      ],
      previousCollaborations: ['Dar Tech Hub', 'Kariakoo Laptops'],
      isFeatured: true,
      subscriptionTier: 'pro',
      ratingAvg: 4.9,
      completedCampaigns: 16,
      payoutMethod: 'mpesa',
      payoutAccount: '+255754600706',
      createdAt: now,
    },
  ];
  creators.push(...seededCreators);

  if (creatorCampaigns.length === 0) {
    const sampleCamp: CreatorCampaign = {
      id: 'cmp-glotuch-1',
      sellerId: sellers[0]?.id ?? 'sel-1',
      sellerName: sellers[0]?.shopName ?? 'Glotuch Fashion',
      title: 'Glotuch Fashion Launch',
      productOrService: 'New Season Fashion & Leather Bag Collection',
      category: 'fashion',
      objective: 'Drive awareness and Dar es Salaam store orders for our new collection',
      briefText:
        'I need 5 creators to promote our new fashion collection. Please see the sample video and talking points below. Use your own natural style and words.',
      referenceVideoUrl: 'https://www.instagram.com/reel/glotuch-ref',
      referenceThumbUrl: 'https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?w=500',
      referenceVideoDurationSec: 32,
      referenceImages: [
        'https://images.unsplash.com/photo-1584917865442-de89df76afd3?w=400',
      ],
      talkingPoints: [
        'Introduce the collection naturally in your own voice',
        'Highlight stitching quality and same-day Dar delivery via ITAFUTE',
      ],
      keyInstructions: [
        'Create a natural and engaging video (Reel/TikTok)',
        'Show and talk about the collection',
        'Use your own style and words',
        'Duration: 15–60 seconds',
        'Post on Instagram and/or TikTok',
        'Use hashtag: #GlotuchStyle #ITAFUTE',
      ],
      wordsToAvoid: ['cheap', 'fake', 'replica'],
      requiredHashtags: ['#GlotuchStyle', '#ITAFUTE'],
      requiredDurationSec: '15–60 seconds',
      deliverables: ['reel', 'tiktok'],
      targetLocation: 'Dar es Salaam',
      targetAudience: 'Fashion-forward shoppers aged 18–35 in Tanzania',
      creatorsRequired: 5,
      totalBudgetTzs: 1000000,
      commissionRatePct: 10,
      platformCommissionTzs: 100000,
      creatorsPoolTzs: 900000,
      paymentStatus: 'paid',
      paymentMethod: 'mpesa',
      paymentProviderRef: 'TZ-CMP-GLOTUCH01',
      status: 'in_review',
      startDate: '2026-12-17',
      endDate: '2026-12-31',
      submissionDeadline: '2026-12-28',
      isSponsored: false,
      createdAt: now,
      updatedAt: now,
    };
    creatorCampaigns.push(sampleCamp);

    const sampleInvites: CampaignCreatorInvite[] = [
      {
        id: 'inv-1',
        campaignId: sampleCamp.id,
        creatorId: 'crt-1',
        creatorHandle: '@beautybyzara',
        creatorName: 'Zara Mbwana',
        creatorAvatarUrl: seededCreators[0].avatarUrl,
        proposedFeeTzs: 200000,
        status: 'approved',
        submittedVideoUrl: 'https://www.instagram.com/reel/zara-glotuch',
        submittedThumbUrl: seededCreators[0].portfolio[0].thumbnailUrl,
        publicationUrl: 'https://www.instagram.com/reel/zara-glotuch',
        payoutStatus: 'ready',
        metrics: { views: 48200, likes: 3420, comments: 214, shares: 188, clicks: 610, leads: 74, conversions: 19, source: 'verified_api' },
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'inv-2',
        campaignId: sampleCamp.id,
        creatorId: 'crt-2',
        creatorHandle: '@stylish_tz',
        creatorName: 'Kelvin Mushi',
        creatorAvatarUrl: seededCreators[1].avatarUrl,
        proposedFeeTzs: 180000,
        status: 'approved',
        submittedVideoUrl: 'https://www.instagram.com/reel/kelvin-glotuch',
        submittedThumbUrl: seededCreators[1].portfolio[0].thumbnailUrl,
        publicationUrl: 'https://www.instagram.com/reel/kelvin-glotuch',
        payoutStatus: 'paid',
        payoutRef: 'TZ-PAYOUT-KELVIN02',
        metrics: { views: 31500, likes: 1940, comments: 112, shares: 95, clicks: 410, leads: 51, conversions: 14, source: 'verified_api' },
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'inv-3',
        campaignId: sampleCamp.id,
        creatorId: 'crt-4',
        creatorHandle: '@lookbyamina',
        creatorName: 'Amina Bakari',
        creatorAvatarUrl: seededCreators[3].avatarUrl,
        proposedFeeTzs: 180000,
        status: 'submitted_for_review',
        submittedVideoUrl: 'https://www.tiktok.com/@lookbyamina/video/glotuch',
        submittedThumbUrl: seededCreators[3].portfolio[0].thumbnailUrl,
        submissionNotes: 'Filmed in natural daylight, highlighted the leather clasp and Dar delivery.',
        payoutStatus: 'pending',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'inv-4',
        campaignId: sampleCamp.id,
        creatorId: 'crt-5',
        creatorHandle: '@dressedbyjoe',
        creatorName: 'Josephat Mallya',
        creatorAvatarUrl: seededCreators[4].avatarUrl,
        proposedFeeTzs: 170000,
        status: 'approved',
        submittedVideoUrl: 'https://www.instagram.com/reel/joe-glotuch',
        submittedThumbUrl: seededCreators[4].portfolio[0].thumbnailUrl,
        payoutStatus: 'ready',
        metrics: { views: 19800, likes: 1120, comments: 64, shares: 47, clicks: 225, leads: 28, conversions: 8, source: 'self_reported' },
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'inv-5',
        campaignId: sampleCamp.id,
        creatorId: 'crt-3',
        creatorHandle: '@stylewithnana',
        creatorName: 'Nana Kessy',
        creatorAvatarUrl: seededCreators[2].avatarUrl,
        proposedFeeTzs: 170000,
        status: 'invitation_pending',
        payoutStatus: 'pending',
        createdAt: now,
        updatedAt: now,
      },
    ];
    campaignInvites.push(...sampleInvites);
  }
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(JSON.stringify(payload));
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function recordCreatorAudit(actorId: string, action: string, entityType: string, entityId: string): void {
  auditLogs.unshift({
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    actorId,
    action,
    entityType,
    entityId,
    createdAt: new Date().toISOString(),
  });
}

function computeCampaignAnalytics(campaign: CreatorCampaign): CampaignAnalyticsReport {
  const invites = campaignInvites.filter((i) => i.campaignId === campaign.id);
  const recruited = invites.filter((i) => i.status !== 'declined').length;
  const submitted = invites.filter((i) =>
    ['submitted_for_review', 'revision_requested', 'approved', 'published', 'completed'].includes(i.status),
  ).length;
  const approved = invites.filter((i) => ['approved', 'published', 'completed'].includes(i.status)).length;

  let totalViews = 0;
  let totalLikes = 0;
  let totalComments = 0;
  let totalShares = 0;
  let totalClicks = 0;
  let totalLeads = 0;
  let totalConversions = 0;
  let verifiedMetricsCount = 0;
  let selfReportedMetricsCount = 0;

  for (const inv of invites) {
    if (!inv.metrics) continue;
    totalViews += inv.metrics.views;
    totalLikes += inv.metrics.likes;
    totalComments += inv.metrics.comments;
    totalShares += inv.metrics.shares;
    totalClicks += inv.metrics.clicks;
    totalLeads += inv.metrics.leads;
    totalConversions += inv.metrics.conversions;
    if (inv.metrics.source === 'verified_api') verifiedMetricsCount += 1;
    else selfReportedMetricsCount += 1;
  }

  const totalEngagements = totalLikes + totalComments + totalShares;
  const avgEngagementRate = totalViews > 0 ? Number(((totalEngagements / totalViews) * 100).toFixed(2)) : 0;
  const costPerCreatorTzs = recruited > 0 ? Math.round(campaign.creatorsPoolTzs / recruited) : 0;
  const costPerThousandViewsTzs = totalViews > 0 ? Math.round((campaign.totalBudgetTzs / totalViews) * 1000) : 0;

  return {
    campaignId: campaign.id,
    creatorsRecruited: recruited,
    videosSubmitted: submitted,
    videosApproved: approved,
    totalViews,
    totalLikes,
    totalComments,
    totalShares,
    avgEngagementRate,
    totalClicks,
    totalLeads,
    totalConversions,
    totalExpenditureTzs: campaign.totalBudgetTzs,
    platformCommissionTzs: campaign.platformCommissionTzs,
    costPerCreatorTzs,
    costPerThousandViewsTzs,
    verifiedMetricsCount,
    selfReportedMetricsCount,
  };
}

/**
 * Modular route handler for ITAFUTE Creator Marketplace & Creator Studio.
 * Returns true if the request path was handled, false otherwise.
 */
export async function handleCreatorRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<boolean> {
  const pathname = url.pathname;
  if (
    !pathname.startsWith('/api/v1/creators') &&
    !pathname.startsWith('/api/v1/creator/auth') &&
    !pathname.startsWith('/api/v1/campaigns') &&
    !pathname.startsWith('/api/v1/admin/creators')
  ) {
    return false;
  }

  seedCreatorsIfEmpty();

  // -------------------------------------------------------------------------
  // 0. CREATOR PHONE + PIN AUTHENTICATION (Persistent across sessions)
  // -------------------------------------------------------------------------
  if (req.method === 'POST' && pathname === '/api/v1/creator/auth/register') {
    const body = await readBody(req);
    const displayName = String(body.displayName ?? '').trim();
    const rawHandle = String(body.handle ?? '').trim().replace(/^@+/, '');
    const phoneNormalized = normalizeTzPhone(String(body.phone ?? ''));
    const pin = String(body.pin ?? '').trim();

    if (!displayName || !rawHandle || phoneNormalized.length < 10 || pin.length < 4) {
      sendJson(res, 400, {
        error: 'displayName, handle, valid Tanzanian phone, and 4+ digit PIN are required',
      });
      return true;
    }

    const handle = `@${rawHandle.toLowerCase().replace(/[^a-z0-9._]/g, '')}`;
    if (creatorAccounts.some((a) => a.phoneNormalized === phoneNormalized)) {
      sendJson(res, 409, { error: 'A creator account with this phone number already exists. Please sign in.' });
      return true;
    }
    if (creators.some((c) => c.handle.toLowerCase() === handle.toLowerCase())) {
      sendJson(res, 409, { error: 'This social handle is already registered. Choose another handle.' });
      return true;
    }

    const now = new Date().toISOString();
    const newCreator: CreatorProfile = {
      id: `crt-${Date.now()}`,
      displayName,
      handle,
      bio: String(body.bio ?? '').trim() || 'Tanzanian content creator on ITAFUTE.',
      avatarUrl:
        String(body.avatarUrl ?? '').trim() ||
        'https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?w=400',
      location: String(body.location ?? 'Dar es Salaam').trim(),
      district: String(body.district ?? 'Kinondoni').trim(),
      instagramUrl: body.instagramUrl ? String(body.instagramUrl).trim() : undefined,
      tiktokUrl: body.tiktokUrl ? String(body.tiktokUrl).trim() : undefined,
      youtubeUrl: body.youtubeUrl ? String(body.youtubeUrl).trim() : undefined,
      followersCount: Math.max(0, Number(body.followersCount ?? 0)),
      engagementRate: Math.max(0, Number(body.engagementRate ?? 4.8)),
      statsSource: 'self_reported',
      audienceDemographics: body.audienceDemographics ? String(body.audienceDemographics).trim() : undefined,
      verificationStatus: 'pending',
      categories: Array.isArray(body.categories) && body.categories.length > 0
        ? (body.categories as CreatorCategory[])
        : ['fashion', 'lifestyle'],
      servicesOffered: Array.isArray(body.servicesOffered) && body.servicesOffered.length > 0
        ? (body.servicesOffered as CreatorServiceType[])
        : ['reel', 'tiktok', 'story'],
      startingPriceTzs: Math.max(10000, Number(body.startingPriceTzs ?? 150000)),
      availability: 'available',
      sampleVideoUrl: body.sampleVideoUrl ? String(body.sampleVideoUrl).trim() : undefined,
      portfolio: [],
      previousCollaborations: [],
      isFeatured: false,
      subscriptionTier: 'free',
      ratingAvg: 5.0,
      completedCampaigns: 0,
      payoutMethod: (body.payoutMethod as PaymentMethod | 'bank') ?? 'mpesa',
      payoutAccount: String(body.payoutAccount ?? phoneNormalized).trim(),
      createdAt: now,
    };

    const salt = crypto.randomBytes(16).toString('hex');
    const account = {
      id: `crt-acc-${Date.now()}`,
      creatorId: newCreator.id,
      phoneNormalized,
      pinSalt: salt,
      pinHash: hashCreatorPin(pin, salt),
      createdAt: now,
    };

    creators.unshift(newCreator);
    creatorAccounts.unshift(account);
    saveStore();

    const token = crypto.randomBytes(24).toString('hex');
    sendJson(res, 201, { creator: newCreator, token });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/v1/creator/auth/login') {
    const body = await readBody(req);
    const phoneNormalized = normalizeTzPhone(String(body.phone ?? ''));
    const pin = String(body.pin ?? '').trim();
    if (!phoneNormalized || !pin) {
      sendJson(res, 400, { error: 'Phone number and PIN are required' });
      return true;
    }

    const account = creatorAccounts.find((a) => a.phoneNormalized === phoneNormalized);
    if (!account || !verifyCreatorPin(pin, account.pinSalt, account.pinHash)) {
      sendJson(res, 401, { error: 'Invalid phone number or PIN' });
      return true;
    }

    const creator = creators.find((c) => c.id === account.creatorId);
    if (!creator) {
      sendJson(res, 404, { error: 'Creator profile not found' });
      return true;
    }

    const token = crypto.randomBytes(24).toString('hex');
    sendJson(res, 200, { creator, token });
    return true;
  }

  // Creator Profile Update (Portfolio, Availability, Pricing, Socials, Payout Account)
  const patchCreatorMatch = pathname.match(/^\/api\/v1\/creators\/([^/]+)$/);
  if (req.method === 'PATCH' && patchCreatorMatch) {
    const creator = creators.find((c) => c.id === patchCreatorMatch[1]);
    if (!creator) {
      sendJson(res, 404, { error: 'Creator not found' });
      return true;
    }
    const body = await readBody(req);
    if (typeof body.displayName === 'string' && body.displayName.trim()) creator.displayName = body.displayName.trim();
    if (typeof body.bio === 'string') creator.bio = body.bio.trim();
    if (typeof body.location === 'string' && body.location.trim()) creator.location = body.location.trim();
    if (typeof body.district === 'string' && body.district.trim()) creator.district = body.district.trim();
    if (typeof body.instagramUrl === 'string') creator.instagramUrl = body.instagramUrl.trim() || undefined;
    if (typeof body.tiktokUrl === 'string') creator.tiktokUrl = body.tiktokUrl.trim() || undefined;
    if (typeof body.youtubeUrl === 'string') creator.youtubeUrl = body.youtubeUrl.trim() || undefined;
    if (typeof body.sampleVideoUrl === 'string') creator.sampleVideoUrl = body.sampleVideoUrl.trim() || undefined;
    if (typeof body.startingPriceTzs === 'number' && body.startingPriceTzs >= 10000) {
      creator.startingPriceTzs = body.startingPriceTzs;
    }
    if (typeof body.followersCount === 'number' && body.followersCount >= 0) {
      creator.followersCount = body.followersCount;
    }
    if (body.availability === 'available' || body.availability === 'busy') {
      creator.availability = body.availability;
    }
    if (body.payoutMethod) creator.payoutMethod = body.payoutMethod as CreatorProfile['payoutMethod'];
    if (typeof body.payoutAccount === 'string') creator.payoutAccount = body.payoutAccount.trim() || undefined;
    if (Array.isArray(body.categories) && body.categories.length > 0) {
      creator.categories = body.categories as CreatorCategory[];
    }
    if (Array.isArray(body.servicesOffered) && body.servicesOffered.length > 0) {
      creator.servicesOffered = body.servicesOffered as CreatorServiceType[];
    }
    saveStore();
    sendJson(res, 200, { creator });
    return true;
  }

  // Personalized Creator Dashboard (Invites, Jobs, Wallet & Performance Insights)
  const creatorDashMatch = pathname.match(/^\/api\/v1\/creators\/([^/]+)\/dashboard$/);
  if (req.method === 'GET' && creatorDashMatch) {
    const creator = creators.find((c) => c.id === creatorDashMatch[1]);
    if (!creator) {
      sendJson(res, 404, { error: 'Creator not found' });
      return true;
    }
    const myInvites = campaignInvites
      .filter((i) => i.creatorId === creator.id)
      .map((inv) => ({
        invite: inv,
        campaign: creatorCampaigns.find((c) => c.id === inv.campaignId) ?? null,
      }))
      .filter((x): x is { invite: CampaignCreatorInvite; campaign: CreatorCampaign } => Boolean(x.campaign));

    // Open active funded campaigns the creator hasn't been invited to yet
    const invitedCampIds = new Set(myInvites.map((x) => x.campaign.id));
    const openOpportunities = creatorCampaigns.filter(
      (c) => c.paymentStatus === 'paid' && c.status !== 'completed' && !invitedCampIds.has(c.id),
    );

    let pendingAllocationTzs = 0;
    let readyForPayoutTzs = 0;
    let totalPaidTzs = 0;
    let totalViews = 0;
    let totalLikes = 0;
    let totalComments = 0;
    let totalShares = 0;

    for (const { invite } of myInvites) {
      const fee = invite.negotiatedFeeTzs ?? invite.proposedFeeTzs;
      if (invite.payoutStatus === 'paid') totalPaidTzs += fee;
      else if (invite.payoutStatus === 'ready') readyForPayoutTzs += fee;
      else if (invite.status !== 'declined') pendingAllocationTzs += fee;

      if (invite.metrics) {
        totalViews += invite.metrics.views;
        totalLikes += invite.metrics.likes;
        totalComments += invite.metrics.comments;
        totalShares += invite.metrics.shares;
      }
    }

    sendJson(res, 200, {
      creator,
      config: creatorConfig,
      assignments: myInvites,
      openOpportunities,
      wallet: {
        pendingAllocationTzs,
        readyForPayoutTzs,
        totalPaidTzs,
      },
      insights: {
        totalViews,
        totalLikes,
        totalComments,
        totalShares,
        completedCampaigns: creator.completedCampaigns,
        engagementRate: creator.engagementRate,
      },
    });
    return true;
  }

  // -------------------------------------------------------------------------
  // 1. DISCOVER & REGISTER CREATORS
  // -------------------------------------------------------------------------
  if (req.method === 'GET' && pathname === '/api/v1/creators') {
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
    const category = (url.searchParams.get('category') ?? '').trim().toLowerCase();
    const location = (url.searchParams.get('location') ?? '').trim().toLowerCase();
    const minFollowers = Number(url.searchParams.get('minFollowers') ?? 0);
    const maxBudget = Number(url.searchParams.get('maxBudget') ?? 0);
    const verifiedOnly = url.searchParams.get('verifiedOnly') === 'true';
    const sort = url.searchParams.get('sort') ?? 'featured';

    let list = creators.filter((c) => c.verificationStatus !== 'suspended');

    if (q) {
      list = list.filter((c) => {
        const hay = `${c.displayName} ${c.handle} ${c.bio} ${c.location} ${c.district} ${c.categories.join(' ')}`.toLowerCase();
        return hay.includes(q);
      });
    }
    if (category && category !== 'all') {
      list = list.filter((c) => c.categories.includes(category as CreatorCategory));
    }
    if (location && location !== 'all') {
      list = list.filter(
        (c) =>
          c.location.toLowerCase().includes(location) || c.district.toLowerCase().includes(location),
      );
    }
    if (minFollowers > 0) {
      list = list.filter((c) => c.followersCount >= minFollowers);
    }
    if (maxBudget > 0) {
      list = list.filter((c) => c.startingPriceTzs <= maxBudget);
    }
    if (verifiedOnly) {
      list = list.filter((c) => c.verificationStatus === 'verified');
    }

    list = [...list].sort((a, b) => {
      if (sort === 'followers') return b.followersCount - a.followersCount;
      if (sort === 'engagement') return b.engagementRate - a.engagementRate;
      if (sort === 'price_asc') return a.startingPriceTzs - b.startingPriceTzs;
      // Default: featured first, then verified, then engagement * followers blend
      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
      if ((a.verificationStatus === 'verified') !== (b.verificationStatus === 'verified')) {
        return a.verificationStatus === 'verified' ? -1 : 1;
      }
      return b.engagementRate * Math.log10(b.followersCount + 10) - a.engagementRate * Math.log10(a.followersCount + 10);
    });

    sendJson(res, 200, { creators: list, count: list.length, config: creatorConfig });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/v1/creators') {
    const body = await readBody(req);
    const displayName = String(body.displayName ?? '').trim();
    const rawHandle = String(body.handle ?? '').trim().replace(/^@+/, '');
    if (!displayName || !rawHandle) {
      sendJson(res, 400, { error: 'displayName and handle are required' });
      return true;
    }
    const handle = `@${rawHandle.toLowerCase().replace(/[^a-z0-9._]/g, '')}`;
    const existing = creators.find((c) => c.handle.toLowerCase() === handle.toLowerCase());
    if (existing) {
      sendJson(res, 409, { error: 'A creator with this handle already exists' });
      return true;
    }

    const now = new Date().toISOString();
    const newCreator: CreatorProfile = {
      id: `crt-${Date.now()}`,
      displayName,
      handle,
      bio: String(body.bio ?? '').trim() || 'Tanzanian content creator on ITAFUTE.',
      avatarUrl:
        String(body.avatarUrl ?? '').trim() ||
        'https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?w=400',
      location: String(body.location ?? 'Dar es Salaam').trim(),
      district: String(body.district ?? 'Kinondoni').trim(),
      instagramUrl: body.instagramUrl ? String(body.instagramUrl).trim() : undefined,
      tiktokUrl: body.tiktokUrl ? String(body.tiktokUrl).trim() : undefined,
      youtubeUrl: body.youtubeUrl ? String(body.youtubeUrl).trim() : undefined,
      followersCount: Math.max(0, Number(body.followersCount ?? 0)),
      engagementRate: Math.max(0, Number(body.engagementRate ?? 4.5)),
      statsSource: 'self_reported',
      audienceDemographics: body.audienceDemographics ? String(body.audienceDemographics).trim() : undefined,
      verificationStatus: 'pending',
      categories: Array.isArray(body.categories) && body.categories.length > 0
        ? (body.categories as CreatorCategory[])
        : ['lifestyle'],
      servicesOffered: Array.isArray(body.servicesOffered) && body.servicesOffered.length > 0
        ? (body.servicesOffered as CreatorServiceType[])
        : ['reel', 'tiktok', 'story'],
      startingPriceTzs: Math.max(10000, Number(body.startingPriceTzs ?? 150000)),
      availability: 'available',
      sampleVideoUrl: body.sampleVideoUrl ? String(body.sampleVideoUrl).trim() : undefined,
      portfolio: Array.isArray(body.portfolio)
        ? (body.portfolio as CreatorProfile['portfolio'])
        : [],
      previousCollaborations: Array.isArray(body.previousCollaborations)
        ? (body.previousCollaborations as string[])
        : [],
      isFeatured: false,
      subscriptionTier: 'free',
      ratingAvg: 5.0,
      completedCampaigns: 0,
      payoutMethod: (body.payoutMethod as PaymentMethod | 'bank') ?? 'mpesa',
      payoutAccount: body.payoutAccount ? String(body.payoutAccount).trim() : undefined,
      createdAt: now,
    };

    creators.unshift(newCreator);
    saveStore();
    sendJson(res, 201, { creator: newCreator });
    return true;
  }

  // AI / Algorithmic Creator Recommendation Engine
  if (req.method === 'POST' && pathname === '/api/v1/creators/recommend') {
    const body = await readBody(req);
    const category = String(body.category ?? 'fashion').toLowerCase();
    const location = String(body.location ?? 'Dar es Salaam').toLowerCase();
    const totalBudgetTzs = Math.max(50000, Number(body.totalBudgetTzs ?? 1000000));
    const creatorsRequired = Math.max(1, Math.min(20, Number(body.creatorsRequired ?? 5)));
    const commissionPct = creatorConfig.defaultCommissionPct;
    const creatorsPoolTzs = Math.round(totalBudgetTzs * ((100 - commissionPct) / 100));
    const avgBudgetPerCreator = Math.round(creatorsPoolTzs / creatorsRequired);

    const scored = creators
      .filter((c) => c.verificationStatus !== 'suspended' && c.availability === 'available')
      .map((c) => {
        let score = 30;
        if (c.categories.includes(category as CreatorCategory)) score += 35;
        if (c.location.toLowerCase().includes(location) || c.district.toLowerCase().includes(location)) score += 18;
        if (c.verificationStatus === 'verified') score += 15;
        if (c.statsSource === 'verified_api') score += 10;
        if (c.isFeatured) score += 8;
        if (c.startingPriceTzs <= avgBudgetPerCreator * 1.25) score += 15;
        score += Math.min(18, c.engagementRate * 2.5);
        return { creator: c, matchScore: Math.round(score) };
      })
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, creatorsRequired);

    const allocations = scored.map((item) => ({
      ...item,
      suggestedFeeTzs: Math.min(
        Math.max(item.creator.startingPriceTzs, Math.round(avgBudgetPerCreator * 0.85)),
        Math.round(avgBudgetPerCreator * 1.15),
      ),
    }));

    sendJson(res, 200, {
      recommended: allocations,
      budgetBreakdown: {
        totalBudgetTzs,
        commissionRatePct: commissionPct,
        platformCommissionTzs: totalBudgetTzs - creatorsPoolTzs,
        creatorsPoolTzs,
        avgBudgetPerCreator,
      },
    });
    return true;
  }

  // -------------------------------------------------------------------------
  // 2. CAMPAIGNS & CREATOR STUDIO VIDEO BRIEFS
  // -------------------------------------------------------------------------
  if (req.method === 'GET' && pathname === '/api/v1/campaigns') {
    const sellerId = url.searchParams.get('sellerId');
    const creatorId = url.searchParams.get('creatorId');

    let list = [...creatorCampaigns];
    if (sellerId) {
      list = list.filter((c) => c.sellerId === sellerId);
    }
    if (creatorId) {
      const invitedCampIds = new Set(
        campaignInvites.filter((i) => i.creatorId === creatorId).map((i) => i.campaignId),
      );
      list = list.filter((c) => invitedCampIds.has(c.id));
    }

    const enriched = list.map((camp) => ({
      campaign: camp,
      invites: campaignInvites.filter((i) => i.campaignId === camp.id),
      analytics: computeCampaignAnalytics(camp),
    }));

    sendJson(res, 200, { campaigns: enriched, count: enriched.length, config: creatorConfig });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/v1/campaigns') {
    const body = await readBody(req);
    const title = String(body.title ?? '').trim();
    const briefText = String(body.briefText ?? '').trim();
    const totalBudgetTzs = Number(body.totalBudgetTzs ?? 0);
    if (!title || !briefText || totalBudgetTzs < 50000) {
      sendJson(res, 400, { error: 'title, briefText, and totalBudgetTzs (>= 50,000) are required' });
      return true;
    }

    const sellerId = String(body.sellerId ?? sellers[0]?.id ?? 'sel-1');
    const seller = sellers.find((s) => s.id === sellerId);
    const commissionRatePct = creatorConfig.defaultCommissionPct;
    const platformCommissionTzs = Math.round((totalBudgetTzs * commissionRatePct) / 100);
    const creatorsPoolTzs = totalBudgetTzs - platformCommissionTzs;
    const now = new Date().toISOString();

    const campaign: CreatorCampaign = {
      id: `cmp-${Date.now()}`,
      sellerId,
      sellerName: String(body.sellerName ?? seller?.shopName ?? 'ITAFUTE Shop'),
      title,
      productOrService: String(body.productOrService ?? title).trim(),
      category: (body.category as CreatorCategory) ?? 'fashion',
      objective: String(body.objective ?? 'Brand awareness and product sales').trim(),
      briefText,
      referenceVideoUrl: body.referenceVideoUrl ? String(body.referenceVideoUrl).trim() : undefined,
      referenceThumbUrl: body.referenceThumbUrl
        ? String(body.referenceThumbUrl).trim()
        : 'https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?w=500',
      referenceVideoDurationSec: body.referenceVideoDurationSec
        ? Number(body.referenceVideoDurationSec)
        : 30,
      referenceImages: Array.isArray(body.referenceImages) ? (body.referenceImages as string[]) : [],
      talkingPoints: Array.isArray(body.talkingPoints) ? (body.talkingPoints as string[]) : [],
      keyInstructions: Array.isArray(body.keyInstructions) && body.keyInstructions.length > 0
        ? (body.keyInstructions as string[])
        : [
            'Create a natural and engaging video (Reel/TikTok)',
            'Use your own style and words',
            'Duration: 15–60 seconds',
          ],
      wordsToAvoid: Array.isArray(body.wordsToAvoid) ? (body.wordsToAvoid as string[]) : [],
      requiredHashtags: Array.isArray(body.requiredHashtags) ? (body.requiredHashtags as string[]) : ['#ITAFUTE'],
      requiredDurationSec: String(body.requiredDurationSec ?? '15–60 seconds'),
      deliverables: Array.isArray(body.deliverables) && body.deliverables.length > 0
        ? (body.deliverables as CreatorServiceType[])
        : ['reel', 'tiktok'],
      targetLocation: String(body.targetLocation ?? 'Dar es Salaam'),
      targetAudience: String(body.targetAudience ?? 'Shoppers across Tanzania'),
      creatorsRequired: Math.max(1, Number(body.creatorsRequired ?? 5)),
      totalBudgetTzs,
      commissionRatePct,
      platformCommissionTzs,
      creatorsPoolTzs,
      paymentStatus: 'unpaid',
      status: 'awaiting_payment',
      startDate: String(body.startDate ?? now.slice(0, 10)),
      endDate: String(body.endDate ?? new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)),
      submissionDeadline: String(body.submissionDeadline ?? new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10)),
      isSponsored: Boolean(body.isSponsored),
      createdAt: now,
      updatedAt: now,
    };

    creatorCampaigns.unshift(campaign);

    // Optionally attach initially selected creator IDs
    const selectedCreatorIds = Array.isArray(body.creatorIds) ? (body.creatorIds as string[]) : [];
    const perCreatorFee =
      selectedCreatorIds.length > 0 ? Math.floor(creatorsPoolTzs / selectedCreatorIds.length) : 0;
    const createdInvites: CampaignCreatorInvite[] = [];
    for (const cid of selectedCreatorIds) {
      const c = creators.find((item) => item.id === cid);
      if (!c) continue;
      const inv: CampaignCreatorInvite = {
        id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        campaignId: campaign.id,
        creatorId: c.id,
        creatorHandle: c.handle,
        creatorName: c.displayName,
        creatorAvatarUrl: c.avatarUrl,
        proposedFeeTzs: perCreatorFee || c.startingPriceTzs,
        status: 'invitation_pending',
        payoutStatus: 'pending',
        createdAt: now,
        updatedAt: now,
      };
      campaignInvites.push(inv);
      createdInvites.push(inv);
    }

    saveStore();
    sendJson(res, 201, { campaign, invites: createdInvites });
    return true;
  }

  // Campaign Funding (ITAFUTE-Controlled Payment before campaign proceeds)
  const payMatch = pathname.match(/^\/api\/v1\/campaigns\/([^/]+)\/pay$/);
  if (req.method === 'POST' && payMatch) {
    const campaign = creatorCampaigns.find((c) => c.id === payMatch[1]);
    if (!campaign) {
      sendJson(res, 404, { error: 'Campaign not found' });
      return true;
    }
    const body = await readBody(req);
    const method = (body.paymentMethod as PaymentMethod) ?? 'mpesa';
    campaign.paymentMethod = method;
    campaign.paymentStatus = 'paid';
    campaign.paymentProviderRef = `TZ-CMP-${method.slice(0, 3).toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;
    campaign.status = 'active';
    campaign.updatedAt = new Date().toISOString();
    saveStore();
    sendJson(res, 200, { campaign });
    return true;
  }

  // Invite creators to a campaign
  const inviteMatch = pathname.match(/^\/api\/v1\/campaigns\/([^/]+)\/invite$/);
  if (req.method === 'POST' && inviteMatch) {
    const campaign = creatorCampaigns.find((c) => c.id === inviteMatch[1]);
    if (!campaign) {
      sendJson(res, 404, { error: 'Campaign not found' });
      return true;
    }
    const body = await readBody(req);
    const entries = Array.isArray(body.invitations)
      ? (body.invitations as Array<{ creatorId: string; proposedFeeTzs?: number }>)
      : [];
    const now = new Date().toISOString();
    const added: CampaignCreatorInvite[] = [];
    for (const entry of entries) {
      const c = creators.find((item) => item.id === entry.creatorId);
      if (!c) continue;
      if (campaignInvites.some((i) => i.campaignId === campaign.id && i.creatorId === c.id)) continue;
      const inv: CampaignCreatorInvite = {
        id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        campaignId: campaign.id,
        creatorId: c.id,
        creatorHandle: c.handle,
        creatorName: c.displayName,
        creatorAvatarUrl: c.avatarUrl,
        proposedFeeTzs: Number(entry.proposedFeeTzs ?? c.startingPriceTzs),
        status: 'invitation_pending',
        payoutStatus: 'pending',
        createdAt: now,
        updatedAt: now,
      };
      campaignInvites.push(inv);
      added.push(inv);
    }
    saveStore();
    sendJson(res, 201, { invitations: added });
    return true;
  }

  // Creator responds to invitation (accept / decline / negotiate)
  const respondMatch = pathname.match(/^\/api\/v1\/campaigns\/([^/]+)\/invites\/([^/]+)\/respond$/);
  if (req.method === 'PATCH' && respondMatch) {
    const inv = campaignInvites.find(
      (i) => i.campaignId === respondMatch[1] && i.id === respondMatch[2],
    );
    if (!inv) {
      sendJson(res, 404, { error: 'Invitation not found' });
      return true;
    }
    const body = await readBody(req);
    const action = String(body.action ?? '').toLowerCase();
    if (action === 'accept') {
      inv.status = 'in_production';
    } else if (action === 'decline') {
      inv.status = 'declined';
    } else if (action === 'negotiate' && Number(body.negotiatedFeeTzs) > 0) {
      inv.negotiatedFeeTzs = Number(body.negotiatedFeeTzs);
      inv.status = 'invitation_pending';
    } else {
      sendJson(res, 400, { error: 'action must be accept, decline, or negotiate' });
      return true;
    }
    inv.updatedAt = new Date().toISOString();
    saveStore();
    sendJson(res, 200, { invite: inv });
    return true;
  }

  // Creator submits completed video + optional publication link & metrics
  const submitMatch = pathname.match(/^\/api\/v1\/campaigns\/([^/]+)\/invites\/([^/]+)\/submit$/);
  if (req.method === 'POST' && submitMatch) {
    const campaign = creatorCampaigns.find((c) => c.id === submitMatch[1]);
    const inv = campaignInvites.find(
      (i) => i.campaignId === submitMatch[1] && i.id === submitMatch[2],
    );
    if (!campaign || !inv) {
      sendJson(res, 404, { error: 'Campaign or invitation not found' });
      return true;
    }
    const body = await readBody(req);
    inv.submittedVideoUrl = String(body.submittedVideoUrl ?? '').trim() || 'https://itafute.app/studio/submission.mp4';
    if (body.submittedThumbUrl) inv.submittedThumbUrl = String(body.submittedThumbUrl).trim();
    if (body.submissionNotes) inv.submissionNotes = String(body.submissionNotes).trim();
    if (body.publicationUrl) inv.publicationUrl = String(body.publicationUrl).trim();
    inv.status = 'submitted_for_review';
    inv.updatedAt = new Date().toISOString();
    if (campaign.status === 'active') campaign.status = 'in_review';
    saveStore();
    sendJson(res, 200, { invite: inv, campaign });
    return true;
  }

  // Business reviews creator submission (approve / request_revision / published)
  const reviewMatch = pathname.match(/^\/api\/v1\/campaigns\/([^/]+)\/invites\/([^/]+)\/review$/);
  if (req.method === 'PATCH' && reviewMatch) {
    const campaign = creatorCampaigns.find((c) => c.id === reviewMatch[1]);
    const inv = campaignInvites.find(
      (i) => i.campaignId === reviewMatch[1] && i.id === reviewMatch[2],
    );
    if (!campaign || !inv) {
      sendJson(res, 404, { error: 'Campaign or invitation not found' });
      return true;
    }
    const body = await readBody(req);
    const decision = String(body.decision ?? '').toLowerCase() as CreatorAssignmentStatus | 'approve' | 'revision';
    if (decision === 'approve' || decision === 'approved') {
      inv.status = 'approved';
      inv.payoutStatus = 'ready';
      inv.revisionFeedback = undefined;
    } else if (decision === 'revision' || decision === 'revision_requested') {
      inv.status = 'revision_requested';
      inv.revisionFeedback = String(body.feedback ?? 'Please adjust pacing and include required hashtags.').trim();
    } else if (decision === 'published' || decision === 'completed') {
      inv.status = decision;
      if (body.publicationUrl) inv.publicationUrl = String(body.publicationUrl).trim();
      inv.payoutStatus = inv.payoutStatus === 'paid' ? 'paid' : 'ready';
    } else {
      sendJson(res, 400, { error: 'Invalid review decision' });
      return true;
    }
    inv.updatedAt = new Date().toISOString();

    // Auto-complete campaign if all active invites are approved/completed
    const activeInvites = campaignInvites.filter(
      (i) => i.campaignId === campaign.id && i.status !== 'declined',
    );
    if (
      activeInvites.length > 0 &&
      activeInvites.every((i) => ['approved', 'published', 'completed'].includes(i.status))
    ) {
      campaign.status = 'completed';
    }
    saveStore();
    sendJson(res, 200, { invite: inv, campaign });
    return true;
  }

  // Release Creator Payout (ITAFUTE-controlled payout after approval)
  const payoutMatch = pathname.match(/^\/api\/v1\/campaigns\/([^/]+)\/invites\/([^/]+)\/payout$/);
  if (req.method === 'POST' && payoutMatch) {
    const campaign = creatorCampaigns.find((c) => c.id === payoutMatch[1]);
    const inv = campaignInvites.find(
      (i) => i.campaignId === payoutMatch[1] && i.id === payoutMatch[2],
    );
    if (!campaign || !inv) {
      sendJson(res, 404, { error: 'Campaign or invitation not found' });
      return true;
    }
    if (campaign.paymentStatus !== 'paid') {
      sendJson(res, 400, { error: 'Campaign must be funded before releasing creator payouts' });
      return true;
    }
    if (!['approved', 'published', 'completed'].includes(inv.status)) {
      sendJson(res, 400, { error: 'Deliverable must be approved before releasing payout' });
      return true;
    }
    inv.payoutStatus = 'paid';
    inv.payoutRef = `TZ-PAYOUT-${Date.now().toString(36).toUpperCase()}`;
    inv.status = 'completed';
    inv.updatedAt = new Date().toISOString();
    const creator = creators.find((c) => c.id === inv.creatorId);
    if (creator) creator.completedCampaigns += 1;
    recordCreatorAudit('admin-1', 'RELEASE_CREATOR_PAYOUT', 'campaign_invite', inv.id);
    saveStore();
    sendJson(res, 200, { invite: inv });
    return true;
  }

  // Campaign Analytics Report
  const analyticsMatch = pathname.match(/^\/api\/v1\/campaigns\/([^/]+)\/analytics$/);
  if (req.method === 'GET' && analyticsMatch) {
    const campaign = creatorCampaigns.find((c) => c.id === analyticsMatch[1]);
    if (!campaign) {
      sendJson(res, 404, { error: 'Campaign not found' });
      return true;
    }
    sendJson(res, 200, {
      analytics: computeCampaignAnalytics(campaign),
      campaign,
      invites: campaignInvites.filter((i) => i.campaignId === campaign.id),
    });
    return true;
  }

  // -------------------------------------------------------------------------
  // 3. ADMIN CREATOR MARKETPLACE CONTROLS
  // -------------------------------------------------------------------------
  if (req.method === 'GET' && pathname === '/api/v1/admin/creators/overview') {
    const fundedCampaigns = creatorCampaigns.filter((c) => c.paymentStatus === 'paid');
    const totalCampaignVolumeTzs = fundedCampaigns.reduce((sum, c) => sum + c.totalBudgetTzs, 0);
    const totalCommissionRevenueTzs = fundedCampaigns.reduce((sum, c) => sum + c.platformCommissionTzs, 0);
    const pendingPayouts = campaignInvites.filter((i) => i.payoutStatus === 'ready');

    sendJson(res, 200, {
      kpis: {
        totalCreators: creators.length,
        verifiedCreators: creators.filter((c) => c.verificationStatus === 'verified').length,
        featuredCreators: creators.filter((c) => c.isFeatured).length,
        totalCampaigns: creatorCampaigns.length,
        fundedCampaigns: fundedCampaigns.length,
        totalCampaignVolumeTzs,
        totalCommissionRevenueTzs,
        readyPayoutsCount: pendingPayouts.length,
      },
      config: creatorConfig,
      creators,
      campaigns: creatorCampaigns.map((c) => ({
        ...c,
        invites: campaignInvites.filter((i) => i.campaignId === c.id),
      })),
    });
    return true;
  }

  const adminVerifyMatch = pathname.match(/^\/api\/v1\/admin\/creators\/([^/]+)\/verify$/);
  if (req.method === 'PATCH' && adminVerifyMatch) {
    const creator = creators.find((c) => c.id === adminVerifyMatch[1]);
    if (!creator) {
      sendJson(res, 404, { error: 'Creator not found' });
      return true;
    }
    const body = await readBody(req);
    if (body.verificationStatus) {
      creator.verificationStatus = body.verificationStatus as CreatorProfile['verificationStatus'];
    } else {
      creator.verificationStatus = 'verified';
    }
    if (typeof body.isFeatured === 'boolean') {
      creator.isFeatured = body.isFeatured;
    }
    if (body.statsSource === 'verified_api' || body.statsSource === 'self_reported') {
      creator.statsSource = body.statsSource;
    }
    recordCreatorAudit('admin-1', 'UPDATE_CREATOR_STATUS', 'creator', creator.id);
    saveStore();
    sendJson(res, 200, { creator });
    return true;
  }

  if (req.method === 'PATCH' && pathname === '/api/v1/admin/creators/config') {
    const body = await readBody(req);
    if (typeof body.defaultCommissionPct === 'number' && body.defaultCommissionPct >= 0 && body.defaultCommissionPct <= 40) {
      creatorConfig.defaultCommissionPct = body.defaultCommissionPct;
    }
    if (typeof body.featuredCreatorWeeklyTzs === 'number') {
      creatorConfig.featuredCreatorWeeklyTzs = Math.max(0, body.featuredCreatorWeeklyTzs);
    }
    if (typeof body.creatorProMonthlyTzs === 'number') {
      creatorConfig.creatorProMonthlyTzs = Math.max(0, body.creatorProMonthlyTzs);
    }
    if (typeof body.businessProMonthlyTzs === 'number') {
      creatorConfig.businessProMonthlyTzs = Math.max(0, body.businessProMonthlyTzs);
    }
    if (typeof body.sponsoredCampaignTzs === 'number') {
      creatorConfig.sponsoredCampaignTzs = Math.max(0, body.sponsoredCampaignTzs);
    }
    recordCreatorAudit('admin-1', 'UPDATE_CREATOR_CONFIG', 'config', 'creator-platform');
    saveStore();
    sendJson(res, 200, { config: creatorConfig });
    return true;
  }

  return false;
}
