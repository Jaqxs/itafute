export const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'https://backend.itafute.app';

export interface WebSeller {
  id: string;
  shopName: string;
  slug: string;
  district: string;
  ward?: string;
  instagramHandle?: string;
  whatsappNumber: string;
  verificationStatus: 'pending' | 'verified' | 'suspended';
  ratingAvg: number;
  returnPolicy?: string;
}

export interface WebListing {
  id: string;
  sellerId: string;
  categoryId: string;
  title: string;
  description: string;
  brand?: string;
  basePriceTzs: number;
  status: 'draft' | 'active' | 'paused';
  source: 'manual' | 'instagram' | 'ai_assisted';
  stockQty: number;
  deliveryFeeTzs?: number;
  imageUrls: string[];
  colors?: string[];
  sizes?: string[];
  mediaType?: 'image' | 'carousel' | 'reel' | 'video';
  videoUrl?: string;
  videoPermalink?: string;
  videoTimestampSec?: number;
  mediaCopyrightRestricted?: boolean;
  duplicateOfListingId?: string;
  isSponsored?: boolean;
}

export interface WebInstagramConnection {
  id: string;
  sellerId: string;
  igUserId: string;
  igUsername: string;
  accountType: 'BUSINESS' | 'MEDIA_CREATOR';
  authMode: 'instagram_login' | 'facebook_login' | 'sandbox';
  scopes: string[];
  syncStatus: 'connected' | 'syncing' | 'reconnect_required' | 'disconnected';
  autoSyncEnabled: boolean;
  webhookSubscribed: boolean;
  tokenExpiresAt: string;
  lastSyncAt?: string;
  syncedMediaCount: number;
  generatedDraftsCount: number;
  lastSyncSummary?: string;
}

export interface WebBuyerRequest {
  id: string;
  descriptionText: string;
  budgetMaxTzs?: number;
  district: string;
  deliveryRequired: boolean;
  status: 'open' | 'offered' | 'accepted' | 'expired';
  createdAt: string;
}

export interface WebOrder {
  id: string;
  listingId: string;
  listingTitle: string;
  sellerId: string;
  sellerName: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryDistrict: string;
  quantity: number;
  totalTzs: number;
  paymentMethod: string;
  paymentStatus: 'pending' | 'paid' | 'failed';
  status: 'pending_payment' | 'paid' | 'rider_assigned' | 'picked_up' | 'delivered';
  rider?: { fullName: string; plateNumber: string; phone: string };
  etaMinutes?: number;
  createdAt: string;
}

export interface WebRider {
  id: string;
  fullName: string;
  phone: string;
  plateNumber: string;
  district: string;
  ratingAvg: number;
  isOnline: boolean;
  verificationStatus: 'pending' | 'verified';
}

export interface WebAuditLog {
  id: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  createdAt: string;
}

export interface SellerAnalytics {
  sellerId: string;
  activeListings: number;
  draftListings: number;
  totalStockUnits: number;
  openBuyerRequests: number;
  offersSubmitted: number;
  offersAccepted: number;
  totalOrders: number;
  grossRevenueTzs: number;
}

export interface AdminOverview {
  kpis: {
    totalSellers: number;
    verifiedSellers: number;
    pendingSellers: number;
    activeListings: number;
    openRequests: number;
    totalOrders: number;
    gmvTzs: number;
    onlineRiders: number;
  };
  sellers: WebSeller[];
  riders: WebRider[];
  auditLogs: WebAuditLog[];
}

export async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return data as T;
}
