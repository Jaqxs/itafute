import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type {
  CampaignAnalyticsReport,
  CampaignCreatorInvite,
  CreatorAssignmentStatus,
  CreatorCampaign,
  CreatorCategory,
  CreatorDirectBooking,
  CreatorDirectBookingStatus,
  CreatorFollow,
  CreatorProfile,
  CreatorReview,
  CreatorServiceType,
  PaymentMethod,
} from '../../../packages/shared/src/types.ts';
import {
  auditLogs,
  campaignInvites,
  creatorAccounts,
  creatorBookings,
  creatorCampaigns,
  creatorConfig,
  creatorFollows,
  creatorReviews,
  creators,
  saveStore,
  sellers,
} from './store.ts';
import { notifyRecipient } from './notifications.ts';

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

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(
  process.env.ITAFUTE_DATA_DIR?.trim()
    ? path.join(process.env.ITAFUTE_DATA_DIR.trim(), 'uploads')
    : path.join(MODULE_DIR, '../data/uploads'),
);

const LEGACY_SAMPLE_CREATOR_IDS = new Set(['crt-1', 'crt-2', 'crt-3', 'crt-4', 'crt-5', 'crt-6']);
const LEGACY_SAMPLE_CAMPAIGN_IDS = new Set(['cmp-glotuch-1']);
const LEGACY_DEMO_AVATAR = 'https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?w=400';

/**
 * Removes legacy hardcoded sample creators/campaigns and clears the old
 * hardcoded demo avatar URL so only real creator photos appear.
 */
function purgeLegacySampleRecords(): void {
  let changed = false;
  for (let i = creators.length - 1; i >= 0; i -= 1) {
    if (LEGACY_SAMPLE_CREATOR_IDS.has(creators[i].id)) {
      creators.splice(i, 1);
      changed = true;
    } else if (creators[i].avatarUrl === LEGACY_DEMO_AVATAR) {
      creators[i].avatarUrl = '';
      changed = true;
    }
  }
  for (let i = creatorCampaigns.length - 1; i >= 0; i -= 1) {
    if (LEGACY_SAMPLE_CAMPAIGN_IDS.has(creatorCampaigns[i].id)) {
      creatorCampaigns.splice(i, 1);
      changed = true;
    }
  }
  for (let i = campaignInvites.length - 1; i >= 0; i -= 1) {
    if (
      LEGACY_SAMPLE_CAMPAIGN_IDS.has(campaignInvites[i].campaignId) ||
      LEGACY_SAMPLE_CREATOR_IDS.has(campaignInvites[i].creatorId)
    ) {
      campaignInvites.splice(i, 1);
      changed = true;
    }
  }
  if (changed) saveStore();
}

/**
 * Automatically unlocks & disburses scheduled creator payouts once their
 * published link has stayed live for the full agreed campaign duration
 * without an open dispute.
 */
function reconcileScheduledPayouts(): void {
  const nowMs = Date.now();
  let changed = false;
  for (const inv of campaignInvites) {
    if (
      inv.payoutStatus === 'scheduled' &&
      inv.eligibleForPayoutAt &&
      !inv.disputeReason &&
      inv.linkVerifiedActive !== false &&
      Date.parse(inv.eligibleForPayoutAt) <= nowMs
    ) {
      inv.payoutStatus = 'paid';
      inv.payoutRef = `TZ-AUTO-${Date.now().toString(36).toUpperCase()}`;
      inv.status = 'completed';
      inv.updatedAt = new Date().toISOString();
      const creator = creators.find((c) => c.id === inv.creatorId);
      if (creator) creator.completedCampaigns += 1;
      recordCreatorAudit('system', 'AUTO_DISBURSE_CREATOR_PAYOUT', 'campaign_invite', inv.id);
      changed = true;
    }
  }
  if (changed) saveStore();
}

function seedCreatorsIfEmpty(): void {
  purgeLegacySampleRecords();
  reconcileScheduledPayouts();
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
    !pathname.startsWith('/api/v1/creator-bookings') &&
    !pathname.startsWith('/api/v1/campaigns') &&
    !pathname.startsWith('/api/v1/admin/creators') &&
    !pathname.startsWith('/api/v1/media') &&
    !pathname.startsWith('/uploads/')
  ) {
    return false;
  }

  // Serve uploaded video / image files cleanly
  if (req.method === 'GET' && pathname.startsWith('/uploads/')) {
    const safeName = path.basename(pathname.slice('/uploads/'.length));
    const filePath = path.join(UPLOADS_DIR, safeName);
    if (!safeName || !fs.existsSync(filePath)) {
      sendJson(res, 404, { error: 'Media file not found' });
      return true;
    }
    const ext = path.extname(safeName).toLowerCase();
    const mimeMap: Record<string, string> = {
      '.mp4': 'video/mp4',
      '.mov': 'video/quicktime',
      '.webm': 'video/webm',
      '.m4v': 'video/x-m4v',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
    };
    const stat = fs.statSync(filePath);
    res.writeHead(200, {
      'Content-Type': mimeMap[ext] ?? 'application/octet-stream',
      'Content-Length': String(stat.size),
      'Accept-Ranges': 'bytes',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=31536000',
    });
    fs.createReadStream(filePath).pipe(res);
    return true;
  }

  // Direct Video / Image Upload (Phone Gallery -> ITAFUTE Studio)
  if (req.method === 'POST' && pathname === '/api/v1/media/upload') {
    const body = await readBody(req);
    const rawBase64 = String(body.base64Data ?? '').trim();
    const mimeType = String(body.mimeType ?? 'video/mp4').trim().toLowerCase();
    if (!rawBase64) {
      sendJson(res, 400, { error: 'base64Data is required' });
      return true;
    }
    const cleanBase64 = rawBase64.includes(',') ? rawBase64.split(',').pop() ?? '' : rawBase64;
    const buf = Buffer.from(cleanBase64, 'base64');
    if (buf.length === 0 || buf.length > 50 * 1024 * 1024) {
      sendJson(res, 400, { error: 'File must be between 1 byte and 50 MB' });
      return true;
    }
    const extMap: Record<string, string> = {
      'video/mp4': '.mp4',
      'video/quicktime': '.mov',
      'video/webm': '.webm',
      'image/jpeg': '.jpg',
      'image/jpg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
    };
    const ext = extMap[mimeType] ?? (mimeType.startsWith('video/') ? '.mp4' : '.jpg');
    const fileName = `media-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    fs.writeFileSync(path.join(UPLOADS_DIR, fileName), buf);
    const host = req.headers.host || 'backend.itafute.app';
    const proto = req.headers['x-forwarded-proto'] === 'https' || host.includes('itafute.app') ? 'https' : 'http';
    sendJson(res, 201, {
      url: `${proto}://${host}/uploads/${fileName}`,
      path: `/uploads/${fileName}`,
      mimeType,
      sizeBytes: buf.length,
    });
    return true;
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
      avatarUrl: String(body.avatarUrl ?? '').trim(),
      coverImageUrl: typeof body.coverImageUrl === 'string' && body.coverImageUrl.trim() ? body.coverImageUrl.trim() : undefined,
      location: String(body.location ?? 'Dar es Salaam').trim(),
      district: String(body.district ?? 'Kinondoni').trim(),
      instagramUrl: body.instagramUrl ? String(body.instagramUrl).trim() : undefined,
      tiktokUrl: body.tiktokUrl ? String(body.tiktokUrl).trim() : undefined,
      youtubeUrl: body.youtubeUrl ? String(body.youtubeUrl).trim() : undefined,
      twitterUrl: body.twitterUrl ? String(body.twitterUrl).trim() : undefined,
      facebookUrl: body.facebookUrl ? String(body.facebookUrl).trim() : undefined,
      whatsappNumber: body.whatsappNumber ? String(body.whatsappNumber).trim() : phoneNormalized,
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
      serviceRates:
        body.serviceRates && typeof body.serviceRates === 'object'
          ? (body.serviceRates as CreatorProfile['serviceRates'])
          : undefined,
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
      payoutAccountName: body.payoutAccountName ? String(body.payoutAccountName).trim() : displayName,
      payoutBankName: body.payoutBankName ? String(body.payoutBankName).trim() : undefined,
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
    if (typeof body.avatarUrl === 'string') {
      creator.avatarUrl = body.avatarUrl.trim();
      for (const inv of campaignInvites) {
        if (inv.creatorId === creator.id) {
          inv.creatorAvatarUrl = creator.avatarUrl;
        }
      }
    }
    if (typeof body.coverImageUrl === 'string') {
      creator.coverImageUrl = body.coverImageUrl.trim() || undefined;
    }
    if (body.serviceRates && typeof body.serviceRates === 'object') {
      creator.serviceRates = {
        ...(creator.serviceRates ?? {}),
        ...(body.serviceRates as CreatorProfile['serviceRates']),
      };
    }
    if (Array.isArray(body.portfolio)) creator.portfolio = body.portfolio as CreatorProfile['portfolio'];
    if (typeof body.location === 'string' && body.location.trim()) creator.location = body.location.trim();
    if (typeof body.district === 'string' && body.district.trim()) creator.district = body.district.trim();
    if (typeof body.instagramUrl === 'string') creator.instagramUrl = body.instagramUrl.trim() || undefined;
    if (typeof body.tiktokUrl === 'string') creator.tiktokUrl = body.tiktokUrl.trim() || undefined;
    if (typeof body.youtubeUrl === 'string') creator.youtubeUrl = body.youtubeUrl.trim() || undefined;
    if (typeof body.twitterUrl === 'string') creator.twitterUrl = body.twitterUrl.trim() || undefined;
    if (typeof body.facebookUrl === 'string') creator.facebookUrl = body.facebookUrl.trim() || undefined;
    if (typeof body.whatsappNumber === 'string') creator.whatsappNumber = body.whatsappNumber.trim() || undefined;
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
    if (typeof body.payoutAccountName === 'string') creator.payoutAccountName = body.payoutAccountName.trim() || undefined;
    if (typeof body.payoutBankName === 'string') creator.payoutBankName = body.payoutBankName.trim() || undefined;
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
      avatarUrl: String(body.avatarUrl ?? '').trim(),
      coverImageUrl: typeof body.coverImageUrl === 'string' && body.coverImageUrl.trim() ? body.coverImageUrl.trim() : undefined,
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
      serviceRates:
        body.serviceRates && typeof body.serviceRates === 'object'
          ? (body.serviceRates as CreatorProfile['serviceRates'])
          : undefined,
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
      endDate: String(
        body.endDate ??
          new Date(Date.now() + Math.max(1, Number(body.campaignDurationDays ?? 7)) * 86400000)
            .toISOString()
            .slice(0, 10),
      ),
      submissionDeadline: String(body.submissionDeadline ?? new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10)),
      campaignDurationDays: Math.max(0, Number(body.campaignDurationDays ?? 7)),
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
      notifyRecipient({
        recipientRole: 'creator',
        recipientId: c.id,
        recipientPhone: c.whatsappNumber,
        type: 'campaign_invite',
        title: `New Campaign Invite: ${campaign.title}`,
        body: `${campaign.sellerName} invited you for TZS ${(inv.proposedFeeTzs || 0).toLocaleString('en-US')}.`,
        entityId: campaign.id,
      });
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
    campaign.paymentProviderRef = `TZ-CAMP-${method.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-6)}`;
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
      notifyRecipient({
        recipientRole: 'creator',
        recipientId: c.id,
        recipientPhone: c.whatsappNumber,
        type: 'campaign_invite',
        title: `New Campaign Invite: ${campaign.title}`,
        body: `${campaign.sellerName} invited you for TZS ${(inv.proposedFeeTzs || 0).toLocaleString('en-US')}.`,
        entityId: campaign.id,
      });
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

  // Creator submits completed video + publication link & notes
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
    const submittedVideoUrl = String(body.submittedVideoUrl ?? '').trim();
    const publicationUrl = String(body.publicationUrl ?? '').trim();
    if (!submittedVideoUrl && !publicationUrl) {
      sendJson(res, 400, { error: 'Please upload a video or paste your campaign link before submitting.' });
      return true;
    }
    if (submittedVideoUrl) inv.submittedVideoUrl = submittedVideoUrl;
    if (publicationUrl) inv.publicationUrl = publicationUrl;
    if (!inv.submittedVideoUrl && publicationUrl) inv.submittedVideoUrl = publicationUrl;
    if (body.submittedThumbUrl) inv.submittedThumbUrl = String(body.submittedThumbUrl).trim();
    if (body.submissionNotes) inv.submissionNotes = String(body.submissionNotes).trim();
    inv.status = 'submitted_for_review';
    inv.updatedAt = new Date().toISOString();
    if (campaign.status === 'active') campaign.status = 'in_review';
    saveStore();
    notifyRecipient({
      recipientRole: 'seller',
      recipientId: campaign.sellerId,
      type: 'campaign_invite',
      title: `Video Submitted: ${inv.creatorHandle}`,
      body: `${inv.creatorName} submitted content for "${campaign.title}". Tap Creators to review.`,
      entityId: campaign.id,
    });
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
    const nowIso = new Date().toISOString();
    if (decision === 'approve' || decision === 'approved') {
      const durationDays = Math.max(0, campaign.campaignDurationDays ?? 7);
      inv.status = 'approved';
      inv.publishedAt = inv.publishedAt ?? nowIso;
      inv.linkVerifiedActive = true;
      inv.disputeReason = undefined;
      inv.revisionFeedback = undefined;
      if (durationDays === 0) {
        inv.eligibleForPayoutAt = nowIso;
        inv.payoutStatus = 'ready';
      } else {
        inv.eligibleForPayoutAt = new Date(Date.now() + durationDays * 86400000).toISOString();
        inv.payoutStatus = 'scheduled';
      }
      notifyRecipient({
        recipientRole: 'creator',
        recipientId: inv.creatorId,
        type: 'campaign_payout',
        title: `Submission Approved: ${campaign.title}`,
        body: `Your video for "${campaign.title}" was approved! Payout status: ${inv.payoutStatus}.`,
        entityId: campaign.id,
      });
    } else if (decision === 'revision' || decision === 'revision_requested') {
      inv.status = 'revision_requested';
      inv.revisionFeedback = String(body.feedback ?? 'Please adjust pacing and include required hashtags.').trim();
      notifyRecipient({
        recipientRole: 'creator',
        recipientId: inv.creatorId,
        type: 'campaign_invite',
        title: `Revision Requested: ${campaign.title}`,
        body: inv.revisionFeedback,
        entityId: campaign.id,
      });
    } else if (decision === 'published' || decision === 'completed') {
      inv.status = decision;
      if (body.publicationUrl) inv.publicationUrl = String(body.publicationUrl).trim();
      inv.payoutStatus = inv.payoutStatus === 'paid' ? 'paid' : 'ready';
    } else {
      sendJson(res, 400, { error: 'Invalid review decision' });
      return true;
    }
    inv.updatedAt = nowIso;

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

  // Flag deleted link / open dispute during campaign duration window (pauses auto-payout)
  const disputeMatch = pathname.match(/^\/api\/v1\/campaigns\/([^/]+)\/invites\/([^/]+)\/dispute$/);
  if (req.method === 'POST' && disputeMatch) {
    const inv = campaignInvites.find(
      (i) => i.campaignId === disputeMatch[1] && i.id === disputeMatch[2],
    );
    if (!inv) {
      sendJson(res, 404, { error: 'Invitation not found' });
      return true;
    }
    const body = await readBody(req);
    inv.linkVerifiedActive = false;
    inv.payoutStatus = 'held';
    inv.disputeReason = String(body.reason ?? 'Published link was removed before campaign duration ended.').trim();
    inv.updatedAt = new Date().toISOString();
    recordCreatorAudit('seller', 'DISPUTE_CREATOR_LINK', 'campaign_invite', inv.id);
    saveStore();
    sendJson(res, 200, { invite: inv });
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

  // -------------------------------------------------------------------------
  // 4. CREATOR SOCIAL: FOLLOW, WRITTEN REVIEWS & DIRECT IN-APP BOOKINGS
  // -------------------------------------------------------------------------
  const socialSummaryMatch = pathname.match(/^\/api\/v1\/creators\/([^/]+)\/social$/);
  if (req.method === 'GET' && socialSummaryMatch) {
    const creator = creators.find((c) => c.id === socialSummaryMatch[1]);
    if (!creator) {
      sendJson(res, 404, { error: 'Creator not found' });
      return true;
    }
    const followerKey = (url.searchParams.get('followerKey') ?? '').trim();
    const followers = creatorFollows.filter((f) => f.creatorId === creator.id);
    const reviews = creatorReviews
      .filter((r) => r.creatorId === creator.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const isFollowing = followerKey ? followers.some((f) => f.followerKey === followerKey) : false;
    creator.itafuteFollowersCount = followers.length;
    creator.reviewsCount = reviews.length;

    sendJson(res, 200, {
      itafuteFollowersCount: followers.length,
      isFollowing,
      reviewsCount: reviews.length,
      ratingAvg: creator.ratingAvg,
      reviews,
    });
    return true;
  }

  const followMatch = pathname.match(/^\/api\/v1\/creators\/([^/]+)\/follow$/);
  if (req.method === 'POST' && followMatch) {
    const creator = creators.find((c) => c.id === followMatch[1]);
    if (!creator) {
      sendJson(res, 404, { error: 'Creator not found' });
      return true;
    }
    const body = await readBody(req);
    const followerKey = String(body.followerKey ?? '').trim() || 'guest-default';
    const followerName = typeof body.followerName === 'string' ? body.followerName.trim() : undefined;

    const existingIdx = creatorFollows.findIndex(
      (f) => f.creatorId === creator.id && f.followerKey === followerKey,
    );
    let following = false;
    if (existingIdx >= 0) {
      creatorFollows.splice(existingIdx, 1);
      following = false;
    } else {
      const follow: CreatorFollow = {
        id: `flw-${Date.now().toString(36)}-${creatorFollows.length + 1}`,
        creatorId: creator.id,
        followerKey,
        followerName,
        createdAt: new Date().toISOString(),
      };
      creatorFollows.push(follow);
      following = true;
      notifyRecipient({
        recipientRole: 'creator',
        recipientId: creator.id,
        recipientPhone: creator.whatsappNumber,
        type: 'campaign_invite',
        title: 'New ITAFUTE Follower',
        body: `${followerName || 'An ITAFUTE user'} started following ${creator.handle}.`,
        entityId: creator.id,
      });
    }

    const count = creatorFollows.filter((f) => f.creatorId === creator.id).length;
    creator.itafuteFollowersCount = count;
    saveStore();
    sendJson(res, 200, { following, itafuteFollowersCount: count });
    return true;
  }

  const creatorReviewsMatch = pathname.match(/^\/api\/v1\/creators\/([^/]+)\/reviews$/);
  if (creatorReviewsMatch) {
    const creator = creators.find((c) => c.id === creatorReviewsMatch[1]);
    if (!creator) {
      sendJson(res, 404, { error: 'Creator not found' });
      return true;
    }

    if (req.method === 'GET') {
      const reviews = creatorReviews
        .filter((r) => r.creatorId === creator.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      sendJson(res, 200, {
        reviews,
        ratingAvg: creator.ratingAvg,
        reviewsCount: reviews.length,
      });
      return true;
    }

    if (req.method === 'POST') {
      const body = await readBody(req);
      const comment = String(body.comment ?? '').trim();
      if (!comment) {
        sendJson(res, 400, { error: 'Please write a short review comment.' });
        return true;
      }
      const rating = Math.min(5, Math.max(1, Math.round(Number(body.rating ?? 5))));
      const authorName = String(body.authorName ?? '').trim() || 'ITAFUTE User';
      const review: CreatorReview = {
        id: `crev-${Date.now().toString(36)}-${creatorReviews.length + 1}`,
        creatorId: creator.id,
        authorId: typeof body.authorId === 'string' ? body.authorId.trim() || undefined : undefined,
        authorName,
        authorPhone: typeof body.authorPhone === 'string' ? body.authorPhone.trim() || undefined : undefined,
        rating,
        comment,
        createdAt: new Date().toISOString(),
      };
      creatorReviews.push(review);

      const allReviews = creatorReviews.filter((r) => r.creatorId === creator.id);
      const avg = allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length;
      creator.ratingAvg = Number(avg.toFixed(1));
      creator.reviewsCount = allReviews.length;

      notifyRecipient({
        recipientRole: 'creator',
        recipientId: creator.id,
        recipientPhone: creator.whatsappNumber,
        type: 'campaign_invite',
        title: `New ${rating}★ Review`,
        body: `${authorName}: "${comment.slice(0, 90)}"`,
        entityId: creator.id,
      });
      saveStore();
      sendJson(res, 201, {
        review,
        ratingAvg: creator.ratingAvg,
        reviewsCount: creator.reviewsCount,
      });
      return true;
    }
  }

  const creatorBookingsForIdMatch = pathname.match(/^\/api\/v1\/creators\/([^/]+)\/bookings$/);
  if (creatorBookingsForIdMatch) {
    const creator = creators.find((c) => c.id === creatorBookingsForIdMatch[1]);
    if (!creator) {
      sendJson(res, 404, { error: 'Creator not found' });
      return true;
    }

    if (req.method === 'GET') {
      const bookings = creatorBookings
        .filter((b) => b.creatorId === creator.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      sendJson(res, 200, { bookings });
      return true;
    }

    if (req.method === 'POST') {
      const body = await readBody(req);
      const customerName = String(body.customerName ?? '').trim();
      const customerPhone = String(body.customerPhone ?? '').trim();
      const serviceTitle = String(body.serviceTitle ?? '').trim() || 'Creator Booking';
      const preferredDate = String(body.preferredDate ?? '').trim() || new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      const agreedPriceTzs = Math.max(0, Number(body.agreedPriceTzs ?? creator.startingPriceTzs ?? 0));

      if (!customerName || customerPhone.replace(/[^\d]/g, '').length < 9) {
        sendJson(res, 400, { error: 'Your name and a valid phone number are required to book this creator.' });
        return true;
      }

      const now = new Date().toISOString();
      const booking: CreatorDirectBooking = {
        id: `cbk-${101 + creatorBookings.length}`,
        creatorId: creator.id,
        creatorName: creator.displayName,
        creatorHandle: creator.handle,
        serviceTitle,
        agreedPriceTzs,
        customerId: typeof body.customerId === 'string' ? body.customerId.trim() || undefined : undefined,
        customerName,
        customerPhone,
        preferredDate,
        briefNotes: typeof body.briefNotes === 'string' ? body.briefNotes.trim() || undefined : undefined,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      };
      creatorBookings.unshift(booking);

      notifyRecipient({
        recipientRole: 'creator',
        recipientId: creator.id,
        recipientPhone: creator.whatsappNumber,
        type: 'booking_created',
        title: `New Booking: ${serviceTitle}`,
        body: `${customerName} requested ${serviceTitle} for ${preferredDate} on ITAFUTE.`,
        entityId: booking.id,
      });
      saveStore();
      sendJson(res, 201, { booking });
      return true;
    }
  }

  if (req.method === 'GET' && pathname === '/api/v1/creator-bookings') {
    const creatorId = url.searchParams.get('creatorId')?.trim();
    const customerId = url.searchParams.get('customerId')?.trim();
    const customerPhone = url.searchParams.get('customerPhone')?.trim();
    const normPhone = customerPhone ? normalizeTzPhone(customerPhone) : '';

    const filtered = creatorBookings.filter((b) => {
      if (creatorId && b.creatorId !== creatorId) return false;
      if (customerId || normPhone) {
        const byId = Boolean(customerId && b.customerId === customerId);
        const byPhone = Boolean(normPhone && normalizeTzPhone(b.customerPhone) === normPhone);
        return byId || byPhone;
      }
      return true;
    });
    sendJson(res, 200, { bookings: filtered });
    return true;
  }

  const patchCreatorBookingMatch = pathname.match(/^\/api\/v1\/creator-bookings\/([^/]+)$/);
  if (req.method === 'PATCH' && patchCreatorBookingMatch) {
    const booking = creatorBookings.find((b) => b.id === patchCreatorBookingMatch[1]);
    if (!booking) {
      sendJson(res, 404, { error: 'Creator booking not found' });
      return true;
    }
    const body = await readBody(req);
    const validStatuses: CreatorDirectBookingStatus[] = ['pending', 'confirmed', 'declined', 'completed', 'cancelled'];
    if (typeof body.status === 'string' && validStatuses.includes(body.status as CreatorDirectBookingStatus)) {
      booking.status = body.status as CreatorDirectBookingStatus;
    }
    if (typeof body.creatorNote === 'string') {
      booking.creatorNote = body.creatorNote.trim() || undefined;
    }
    booking.updatedAt = new Date().toISOString();

    if (body.actorRole === 'customer' && booking.status === 'cancelled') {
      const creator = creators.find((c) => c.id === booking.creatorId);
      notifyRecipient({
        recipientRole: 'creator',
        recipientId: booking.creatorId,
        recipientPhone: creator?.whatsappNumber,
        type: 'booking_updated',
        title: `Creator Booking Cancelled`,
        body: `${booking.customerName} cancelled the ${booking.serviceTitle} booking (${booking.preferredDate}).`,
        entityId: booking.id,
      });
    } else {
      notifyRecipient({
        recipientRole: 'customer',
        recipientId: booking.customerId || booking.customerPhone,
        recipientPhone: booking.customerPhone,
        type: 'booking_updated',
        title: `Creator Booking ${booking.status.toUpperCase()}`,
        body: `${booking.creatorName} updated your ${booking.serviceTitle} booking to ${booking.status}.`,
        entityId: booking.id,
      });
    }
    saveStore();
    sendJson(res, 200, { booking });
    return true;
  }

  return false;
}
