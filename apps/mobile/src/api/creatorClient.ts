import type {
  CampaignAnalyticsReport,
  CampaignCreatorInvite,
  CreatorCampaign,
  CreatorCategory,
  CreatorDirectBooking,
  CreatorDirectBookingStatus,
  CreatorPlatformConfig,
  CreatorProfile,
  CreatorReview,
  CreatorServiceType,
  PaymentMethod,
} from '@itafute/shared';
import { getApiBaseUrl } from './client';

export interface EnrichedCampaign {
  campaign: CreatorCampaign;
  invites: CampaignCreatorInvite[];
  analytics: CampaignAnalyticsReport;
}

export interface CreatorRecommendationItem {
  creator: CreatorProfile;
  matchScore: number;
  suggestedFeeTzs: number;
}

async function reqJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error ?? `Request failed (${res.status})`);
  }
  return data;
}

export const creatorApi = {
  listCreators(params?: {
    q?: string;
    category?: string;
    location?: string;
    minFollowers?: number;
    maxBudget?: number;
    verifiedOnly?: boolean;
    sort?: 'featured' | 'followers' | 'engagement' | 'price_asc';
  }): Promise<{ creators: CreatorProfile[]; count: number; config: CreatorPlatformConfig }> {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.category && params.category !== 'all') qs.set('category', params.category);
    if (params?.location && params.location !== 'all') qs.set('location', params.location);
    if (params?.minFollowers) qs.set('minFollowers', String(params.minFollowers));
    if (params?.maxBudget) qs.set('maxBudget', String(params.maxBudget));
    if (params?.verifiedOnly) qs.set('verifiedOnly', 'true');
    if (params?.sort) qs.set('sort', params.sort);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return reqJson(`/api/v1/creators${suffix}`);
  },

  registerCreator(payload: {
    displayName: string;
    handle: string;
    bio?: string;
    avatarUrl?: string;
    coverImageUrl?: string;
    location?: string;
    district?: string;
    instagramUrl?: string;
    tiktokUrl?: string;
    youtubeUrl?: string;
    followersCount?: number;
    engagementRate?: number;
    categories?: CreatorCategory[];
    servicesOffered?: CreatorServiceType[];
    startingPriceTzs?: number;
    sampleVideoUrl?: string;
    payoutMethod?: PaymentMethod | 'bank';
    payoutAccount?: string;
  }): Promise<{ creator: CreatorProfile }> {
    return reqJson('/api/v1/creators', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  recommendCreators(payload: {
    category: string;
    location: string;
    totalBudgetTzs: number;
    creatorsRequired: number;
  }): Promise<{
    recommended: CreatorRecommendationItem[];
    budgetBreakdown: {
      totalBudgetTzs: number;
      commissionRatePct: number;
      platformCommissionTzs: number;
      creatorsPoolTzs: number;
      avgBudgetPerCreator: number;
    };
  }> {
    return reqJson('/api/v1/creators/recommend', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listCampaigns(params?: { sellerId?: string; creatorId?: string }): Promise<{
    campaigns: EnrichedCampaign[];
    count: number;
    config: CreatorPlatformConfig;
  }> {
    const qs = new URLSearchParams();
    if (params?.sellerId) qs.set('sellerId', params.sellerId);
    if (params?.creatorId) qs.set('creatorId', params.creatorId);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return reqJson(`/api/v1/campaigns${suffix}`);
  },

  createCampaign(payload: {
    sellerId?: string;
    sellerName?: string;
    title: string;
    productOrService?: string;
    category: CreatorCategory;
    objective?: string;
    briefText: string;
    referenceVideoUrl?: string;
    referenceThumbUrl?: string;
    referenceImages?: string[];
    keyInstructions?: string[];
    requiredHashtags?: string[];
    requiredDurationSec?: string;
    campaignDurationDays?: number;
    deliverables?: CreatorServiceType[];
    targetLocation?: string;
    creatorsRequired: number;
    totalBudgetTzs: number;
    creatorIds?: string[];
  }): Promise<{ campaign: CreatorCampaign; invites: CampaignCreatorInvite[] }> {
    return reqJson('/api/v1/campaigns', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  uploadMedia(payload: {
    base64Data: string;
    mimeType: string;
  }): Promise<{ url: string; path: string; mimeType: string; sizeBytes: number }> {
    return reqJson('/api/v1/media/upload', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  disputeInvite(
    campaignId: string,
    inviteId: string,
    reason: string,
  ): Promise<{ invite: CampaignCreatorInvite }> {
    return reqJson(`/api/v1/campaigns/${campaignId}/invites/${inviteId}/dispute`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  payCampaign(campaignId: string, paymentMethod: PaymentMethod): Promise<{ campaign: CreatorCampaign }> {
    return reqJson(`/api/v1/campaigns/${campaignId}/pay`, {
      method: 'POST',
      body: JSON.stringify({ paymentMethod }),
    });
  },

  respondToInvite(
    campaignId: string,
    inviteId: string,
    payload: { action: 'accept' | 'decline' | 'negotiate'; negotiatedFeeTzs?: number },
  ): Promise<{ invite: CampaignCreatorInvite }> {
    return reqJson(`/api/v1/campaigns/${campaignId}/invites/${inviteId}/respond`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  submitDeliverable(
    campaignId: string,
    inviteId: string,
    payload: { submittedVideoUrl: string; publicationUrl?: string; submissionNotes?: string },
  ): Promise<{ invite: CampaignCreatorInvite; campaign: CreatorCampaign }> {
    return reqJson(`/api/v1/campaigns/${campaignId}/invites/${inviteId}/submit`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  reviewSubmission(
    campaignId: string,
    inviteId: string,
    payload: { decision: 'approve' | 'revision' | 'published'; feedback?: string },
  ): Promise<{ invite: CampaignCreatorInvite; campaign: CreatorCampaign }> {
    return reqJson(`/api/v1/campaigns/${campaignId}/invites/${inviteId}/review`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  releasePayout(campaignId: string, inviteId: string): Promise<{ invite: CampaignCreatorInvite }> {
    return reqJson(`/api/v1/campaigns/${campaignId}/invites/${inviteId}/payout`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  registerCreatorAccount(payload: {
    displayName: string;
    handle: string;
    phone: string;
    pin: string;
    avatarUrl?: string;
    coverImageUrl?: string;
    location?: string;
    district?: string;
    followersCount?: number;
    startingPriceTzs?: number;
    categories?: CreatorCategory[];
    bio?: string;
    instagramUrl?: string;
    tiktokUrl?: string;
    youtubeUrl?: string;
    twitterUrl?: string;
    facebookUrl?: string;
    whatsappNumber?: string;
    payoutMethod?: PaymentMethod | 'bank';
    payoutAccount?: string;
    payoutAccountName?: string;
    payoutBankName?: string;
  }): Promise<{ creator: CreatorProfile; token: string }> {
    return reqJson('/api/v1/creator/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  loginCreatorAccount(payload: {
    phone: string;
    pin: string;
  }): Promise<{ creator: CreatorProfile; token: string }> {
    return reqJson('/api/v1/creator/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateCreatorProfile(
    creatorId: string,
    payload: Partial<
      Pick<
        CreatorProfile,
        | 'displayName'
        | 'bio'
        | 'avatarUrl'
        | 'coverImageUrl'
        | 'portfolio'
        | 'location'
        | 'district'
        | 'instagramUrl'
        | 'tiktokUrl'
        | 'youtubeUrl'
        | 'twitterUrl'
        | 'facebookUrl'
        | 'whatsappNumber'
        | 'sampleVideoUrl'
        | 'startingPriceTzs'
        | 'serviceRates'
        | 'followersCount'
        | 'availability'
        | 'payoutMethod'
        | 'payoutAccount'
        | 'payoutAccountName'
        | 'payoutBankName'
        | 'categories'
        | 'servicesOffered'
      >
    >,
  ): Promise<{ creator: CreatorProfile }> {
    return reqJson(`/api/v1/creators/${creatorId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  getCreatorDashboard(creatorId: string): Promise<{
    creator: CreatorProfile;
    config: CreatorPlatformConfig;
    assignments: Array<{ invite: CampaignCreatorInvite; campaign: CreatorCampaign }>;
    openOpportunities: CreatorCampaign[];
    wallet: {
      pendingAllocationTzs: number;
      readyForPayoutTzs: number;
      totalPaidTzs: number;
    };
    insights: {
      totalViews: number;
      totalLikes: number;
      totalComments: number;
      totalShares: number;
      completedCampaigns: number;
      engagementRate: number;
    };
  }> {
    return reqJson(`/api/v1/creators/${creatorId}/dashboard`);
  },

  applyToCampaign(
    campaignId: string,
    creatorId: string,
    proposedFeeTzs?: number,
  ): Promise<{ invitations: CampaignCreatorInvite[] }> {
    return reqJson(`/api/v1/campaigns/${campaignId}/invite`, {
      method: 'POST',
      body: JSON.stringify({ invitations: [{ creatorId, proposedFeeTzs }] }),
    });
  },

  getCreatorSocial(creatorId: string, followerKey?: string): Promise<{
    itafuteFollowersCount: number;
    isFollowing: boolean;
    reviewsCount: number;
    ratingAvg: number;
    reviews: CreatorReview[];
  }> {
    const qs = followerKey ? `?followerKey=${encodeURIComponent(followerKey)}` : '';
    return reqJson(`/api/v1/creators/${encodeURIComponent(creatorId)}/social${qs}`);
  },

  toggleFollowCreator(
    creatorId: string,
    payload: { followerKey: string; followerName?: string },
  ): Promise<{ following: boolean; itafuteFollowersCount: number }> {
    return reqJson(`/api/v1/creators/${encodeURIComponent(creatorId)}/follow`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getCreatorReviews(creatorId: string): Promise<{
    reviews: CreatorReview[];
    ratingAvg: number;
    reviewsCount: number;
  }> {
    return reqJson(`/api/v1/creators/${encodeURIComponent(creatorId)}/reviews`);
  },

  submitCreatorReview(
    creatorId: string,
    payload: {
      authorId?: string;
      authorName: string;
      authorPhone?: string;
      rating: number;
      comment: string;
    },
  ): Promise<{ review: CreatorReview; ratingAvg: number; reviewsCount: number }> {
    return reqJson(`/api/v1/creators/${encodeURIComponent(creatorId)}/reviews`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  createCreatorBooking(
    creatorId: string,
    payload: {
      serviceTitle: string;
      agreedPriceTzs: number;
      customerId?: string;
      customerName: string;
      customerPhone: string;
      preferredDate: string;
      briefNotes?: string;
    },
  ): Promise<{ booking: CreatorDirectBooking }> {
    return reqJson(`/api/v1/creators/${encodeURIComponent(creatorId)}/bookings`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listCreatorBookings(params?: {
    creatorId?: string;
    customerId?: string;
    customerPhone?: string;
  }): Promise<{ bookings: CreatorDirectBooking[] }> {
    const qs = new URLSearchParams();
    if (params?.creatorId) qs.set('creatorId', params.creatorId);
    if (params?.customerId) qs.set('customerId', params.customerId);
    if (params?.customerPhone) qs.set('customerPhone', params.customerPhone);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return reqJson(`/api/v1/creator-bookings${suffix}`);
  },

  updateCreatorBooking(
    bookingId: string,
    patch: {
      status?: CreatorDirectBookingStatus;
      creatorNote?: string;
      actorRole?: 'customer' | 'creator';
    },
  ): Promise<{ booking: CreatorDirectBooking }> {
    return reqJson(`/api/v1/creator-bookings/${encodeURIComponent(bookingId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },
};
