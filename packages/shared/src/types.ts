export type LanguageCode = 'en' | 'sw';
export type UserRole = 'customer' | 'seller' | 'rider' | 'admin';
export type VerticalType = 'product' | 'rental' | 'food' | 'service';
export type VerificationStatus = 'pending' | 'verified' | 'suspended';

export interface SellerProfile {
  id: string;
  shopName: string;
  slug: string;
  district: string;
  ward?: string;
  instagramHandle?: string;
  whatsappNumber: string;
  verificationStatus: VerificationStatus;
  ratingAvg: number;
  returnPolicy?: string;
}

export type MediaKind = 'image' | 'carousel' | 'reel' | 'video';

export interface ProductListing {
  id: string;
  sellerId: string;
  categoryId: string;
  vertical: VerticalType;
  title: string;
  description: string;
  brand?: string;
  basePriceTzs: number;
  discountPriceTzs?: number;
  canonicalGroupId?: string;
  status: 'draft' | 'active' | 'out_of_stock' | 'archived';
  source: 'manual' | 'csv' | 'instagram' | 'ai_assisted';
  colors: string[];
  sizes: string[];
  stockQty: number;
  imageUrls: string[];
  deliveryFeeTzs?: number;
  // Instagram Reels / Video & AI Catalogue fields
  mediaType?: MediaKind;
  videoUrl?: string;
  videoThumbnailUrl?: string;
  videoPermalink?: string;
  videoTimestampSec?: number;
  instagramMediaId?: string;
  mediaCopyrightRestricted?: boolean;
  // Discovery Feed & Deduplication metadata
  isSponsored?: boolean;
  sponsorLabel?: string;
  trendingScore?: number;
  publishedAt?: string;
  duplicateOfListingId?: string;
  aiConfidence?: number;
}

export interface InstagramConnection {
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
  connectedAt: string;
  syncedMediaCount: number;
  generatedDraftsCount: number;
  lastSyncSummary?: string;
}

export interface InstagramMediaItem {
  id: string;
  sellerId: string;
  igMediaId: string;
  mediaType: 'IMAGE' | 'VIDEO' | 'CAROUSEL_ALBUM';
  mediaProductType: 'FEED' | 'REELS';
  caption: string;
  mediaUrl?: string;
  thumbnailUrl?: string;
  permalink: string;
  timestamp: string;
  copyrightRestricted: boolean;
  aiProcessedAt?: string;
  extractedListingIds: string[];
}

export interface DiscoveryListingItem {
  listing: ProductListing;
  seller: SellerProfile;
}

export interface DiscoveryVideoItem {
  mediaId: string;
  seller: SellerProfile;
  videoUrl?: string;
  thumbnailUrl: string;
  permalink?: string;
  caption: string;
  mediaProductType: 'REELS' | 'FEED';
  copyrightRestricted: boolean;
  products: ProductListing[];
}

export interface DiscoveryFeedResponse {
  videosAndReels: DiscoveryVideoItem[];
  newFromConnectedShops: DiscoveryListingItem[];
  trendingProducts: DiscoveryListingItem[];
  categorySpotlights: {
    fashion: DiscoveryListingItem[];
    beauty: DiscoveryListingItem[];
    electronics: DiscoveryListingItem[];
    home: DiscoveryListingItem[];
  };
  personalizedForYou: DiscoveryListingItem[];
  sponsoredProducts: DiscoveryListingItem[];
  meta: {
    totalActiveListings: number;
    connectedShopsCount: number;
    videoListingsCount: number;
    generatedAt: string;
  };
}

export interface VisualMatchResult {
  listing: ProductListing;
  seller: SellerProfile;
  matchType: 'verified_identical' | 'visually_similar';
  similarityScore: number;
}

export interface HiiParsedQuery {
  rawQuery: string;
  category?: string;
  keywords: string[];
  color?: string;
  material?: string;
  maxPriceTzs?: number;
  district?: string;
}

export interface ProductRequest {
  id: string;
  customerId: string;
  categoryId?: string;
  descriptionText: string;
  referenceImageUrl?: string;
  budgetMaxTzs?: number;
  deliveryRequired: boolean;
  district: string;
  status: 'open' | 'matched' | 'accepted' | 'expired' | 'cancelled';
  createdAt: string;
}

export interface SellerOffer {
  id: string;
  requestId: string;
  sellerId: string;
  sellerName: string;
  offeredPriceTzs: number;
  deliveryFeeTzs: number;
  etaMinutes: number;
  stockConfirmed: boolean;
  photoUrls: string[];
  status: 'pending' | 'accepted' | 'rejected';
}

export type PaymentMethod = 'mpesa' | 'tigopesa' | 'airtel_money' | 'card';
export type PaymentStatus = 'pending' | 'paid' | 'failed';
export type OrderStatus =
  | 'pending_payment'
  | 'paid'
  | 'rider_assigned'
  | 'picked_up'
  | 'delivered'
  | 'cancelled';

export interface RiderProfile {
  id: string;
  fullName: string;
  phone: string;
  plateNumber: string;
  district: string;
  ratingAvg: number;
  isOnline: boolean;
  verificationStatus: VerificationStatus;
}

export interface Order {
  id: string;
  listingId: string;
  listingTitle: string;
  sellerId: string;
  sellerName: string;
  sellerDistrict: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryDistrict: string;
  quantity: number;
  itemPriceTzs: number;
  deliveryFeeTzs: number;
  totalTzs: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  providerRef: string;
  status: OrderStatus;
  rider?: RiderProfile;
  etaMinutes?: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * Phase 2 Payment / Transaction API Adapter Interface.
 * Kept decoupled so AzamPay, Selcom, or DPO can be plugged in later.
 */
export interface PaymentInitInput {
  orderId: string;
  amountTzs: number;
  customerPhone: string;
  method: PaymentMethod;
}

export interface PaymentGatewayAdapter {
  readonly providerName: string;
  initiatePayment(input: PaymentInitInput): Promise<{ providerRef: string; status: 'pending' | 'failed' }>;
  verifyWebhookSignature(payload: string, signature: string): boolean;
}
