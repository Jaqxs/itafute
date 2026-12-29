export type LanguageCode = 'en' | 'sw';
export type UserRole = 'customer' | 'seller' | 'creator' | 'rider' | 'admin';
export type VerticalType = 'product' | 'rental' | 'food' | 'service';
export type VerificationStatus = 'pending' | 'verified' | 'suspended';

export type SellerBusinessType = 'product' | 'service';
export type ServicePricingModel = 'fixed' | 'starting_from' | 'hourly' | 'daily';
export type ServiceLocationMode =
  | 'in_studio'
  | 'mobile_home'
  | 'online'
  | 'by_appointment'
  | 'project_based';

export interface ShopWorker {
  id: string;
  name: string;
  phone?: string;
  roleLabel?: string;
}

export type SellerCoverageScope = 'ward' | 'district' | 'region' | 'nationwide';
export type SellerWorkLocationType =
  | 'fixed_location'
  | 'travels_to_customer'
  | 'both'
  | 'by_appointment'
  | 'project_based'
  | 'online_remote';

export interface SellerProfile {
  id: string;
  shopName: string;
  slug: string;
  businessType?: SellerBusinessType;
  region?: string; // e.g. Dar es Salaam
  district: string; // Region or District (kept backwards-compatible)
  districtName?: string; // Specific municipal district e.g. Kinondoni, Ilala, Arusha CC
  ward?: string; // Ward or neighbourhood e.g. Kawe, Mikocheni, Kariakoo
  areasCovered?: string[]; // e.g. ["Kawe", "Mikocheni", "Mbezi Beach"]
  coverageScope?: SellerCoverageScope;
  workLocationType?: SellerWorkLocationType;
  mainCategoryIds?: string[];
  professionIds?: string[]; // Multiple professions under one account
  additionalServices?: string[];
  avatarUrl?: string; // Profile photo or business logo
  coverImageUrl?: string; // Wide storefront cover photo
  bio?: string; // Description of services & experience
  phone?: string;
  instagramHandle?: string;
  whatsappNumber: string;
  startingPriceTzs?: number;
  availabilityStatus?: 'available' | 'busy';
  availabilityHours?: string;
  yearsExperience?: number;
  notableClients?: string[];
  portfolioImageUrls?: string[];
  verificationStatus: VerificationStatus;
  credentialLicenseNumber?: string; // Regulated healthcare / professional license #
  credentialVerified?: boolean;
  ratingAvg: number;
  reviewsCount?: number;
  itafuteFollowersCount?: number;
  returnPolicy?: string;
  workers?: ShopWorker[];
}

export interface ShopFollow {
  id: string;
  sellerId: string;
  followerKey: string;
  followerName?: string;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// ITAFUTE SERVICES & PROFESSIONALS DYNAMIC DIRECTORY
// ---------------------------------------------------------------------------

export interface ServiceMainCategory {
  id: string;
  code: string; // e.g. "A", "B", ... "M"
  nameEn: string;
  nameSw: string;
  iconName?: string;
  requiresCredentialVerification?: boolean;
  sortOrder: number;
  isActive: boolean;
}

export interface ServiceProfession {
  id: string;
  mainCategoryId: string;
  nameEn: string;
  nameSw: string;
  aliases: string[]; // English, Swahili & common Tanzanian names (e.g. "fundi rangi", "mchoraji nyumba")
  keywords: string[];
  problemPhrases: string[]; // e.g. "iphone screen broken", "sink is leaking"
  requiresCredentialVerification?: boolean;
  isActive: boolean;
}

export interface ProblemToProfessionRule {
  id: string;
  problemPattern: string; // Searchable symptom/problem keywords or phrase
  exampleEn: string;
  exampleSw: string;
  mainCategoryId: string;
  professionIds: string[];
}

export type ProfessionRequestStatus =
  | 'pending'
  | 'approved'
  | 'linked_existing'
  | 'rejected';

export interface NewProfessionRequest {
  id: string;
  sellerId?: string;
  requesterName?: string;
  requesterPhone?: string;
  professionName: string;
  description: string;
  suggestedMainCategoryId: string;
  status: ProfessionRequestStatus;
  approvedProfessionId?: string;
  linkedProfessionId?: string;
  adminNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderReview {
  id: string;
  sellerId: string;
  customerName: string;
  customerPhone?: string;
  rating: number; // 1..5
  comment: string;
  createdAt: string;
}

export interface ReportedProviderListing {
  id: string;
  sellerId: string;
  sellerName: string;
  listingId?: string;
  reporterPhone?: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: string;
}

export type LocationRelevanceTier =
  | 'ward_or_covered_area'
  | 'same_district'
  | 'same_region'
  | 'nationwide';

export interface DirectoryProfessionalResult {
  seller: SellerProfile;
  mainCategories: Array<{ id: string; nameEn: string; nameSw: string }>;
  professions: Array<{ id: string; mainCategoryId: string; nameEn: string; nameSw: string }>;
  locationTier: LocationRelevanceTier;
  locationMatchLabel: string;
  relevanceScore: number;
  reviewsCount: number;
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
  // Service-specific booking & pricing fields (when vertical === 'service')
  pricingModel?: ServicePricingModel;
  serviceDuration?: string;
  serviceLocationMode?: ServiceLocationMode;
  availabilityNote?: string;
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
  customerPhone?: string;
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
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';

export type OrderFulfillmentStatus =
  | 'new_order'
  | 'accepted'
  | 'preparing'
  | 'ready_for_pickup'
  | 'dispatched'
  | 'delivered'
  | 'completed'
  | 'disputed'
  | 'cancelled';

export type OrderStatus =
  | 'pending_payment'
  | 'paid'
  | 'rider_assigned'
  | 'picked_up'
  | 'delivered'
  | 'cancelled'
  | OrderFulfillmentStatus;

export type OrderDeliveryMethod = 'boda' | 'bus_upcountry' | 'shop_pickup';
export type DeliverySchedulePreset = 'asap' | 'later_today' | 'tomorrow' | 'custom_date';
export type OrderPayoutStatus =
  | 'awaiting_payment'
  | 'held_in_escrow'
  | 'paused_dispute'
  | 'released'
  | 'refunded';

export interface BusParcelDetails {
  transportCompany: string;
  receiptImageUrl?: string;
  trackingNumber?: string;
  expectedArrivalDate?: string; // YYYY-MM-DD
  collectionPointInfo?: string;
  dispatchedAt: string;
}

export type OrderDisputeReason =
  | 'wrong_product'
  | 'damaged_product'
  | 'missing_items'
  | 'not_as_described'
  | 'not_received';

export type OrderDisputeStatus =
  | 'open'
  | 'seller_responded'
  | 'additional_evidence_requested'
  | 'resolved_refund_buyer'
  | 'resolved_partial_refund'
  | 'resolved_release_seller';

export interface OrderDispute {
  id: string;
  orderId: string;
  listingTitle: string;
  orderTotalTzs: number;
  sellerId: string;
  sellerName: string;
  customerId?: string;
  customerName?: string;
  customerPhone: string;
  reason: OrderDisputeReason;
  buyerExplanation: string;
  buyerEvidenceUrls: string[];
  sellerResponse?: string;
  sellerEvidenceUrls?: string[];
  sellerRespondedAt?: string;
  adminEvidenceRequestNote?: string;
  status: OrderDisputeStatus;
  resolutionDecision?: 'refund_buyer' | 'partial_refund' | 'release_seller';
  refundAmountTzs?: number;
  refundFundingSource?: 'escrow_hold' | 'platform_refund_reserve';
  resolutionNotes?: string;
  resolvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RefundReserveTransaction {
  id: string;
  kind: 'top_up' | 'platform_fee_allocation' | 'dispute_refund_payout';
  amountTzs: number;
  orderId?: string;
  disputeId?: string;
  note: string;
  createdAt: string;
}

export interface RefundReserveState {
  balanceTzs: number;
  totalFundedTzs: number;
  totalDisbursedTzs: number;
  transactions: RefundReserveTransaction[];
}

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

export interface OrderLineItem {
  listingId: string;
  title: string;
  quantity: number;
  unitPriceTzs: number;
  lineTotalTzs: number;
  imageUrl?: string;
}

export interface Order {
  id: string;
  listingId: string;
  listingTitle: string;
  items?: OrderLineItem[];
  sellerId: string;
  sellerName: string;
  sellerDistrict: string;
  customerId?: string;
  customerName?: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryDistrict: string;
  deliveryMethod?: OrderDeliveryMethod;
  deliverySchedulePreset?: DeliverySchedulePreset;
  requestedDeliveryDate?: string; // YYYY-MM-DD
  requestedDeliveryLabel?: string;
  quantity: number;
  itemPriceTzs: number;
  deliveryFeeTzs: number;
  totalTzs: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  payoutStatus?: OrderPayoutStatus;
  providerRef: string;
  status: OrderStatus;
  fulfillmentStatus?: OrderFulfillmentStatus;
  assignedWorker?: ShopWorker;
  rider?: RiderProfile;
  etaMinutes?: number;
  preDispatchPhotoUrls?: string[]; // Optional pre-dispatch photos
  readyForPickupAt?: string;
  riderCollectedAt?: string;
  riderDeliveredAt?: string;
  busParcel?: BusParcelDetails;
  deliveredAt?: string;
  autoCompleteEligibleAt?: string;
  sellerReminderSentAt?: string;
  buyerReminderSentAt?: string;
  buyerConfirmedAt?: string;
  autoCompleted?: boolean;
  disputeId?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Phase 2 Payment / Transaction API Adapter Interface.
 * Allows plugging in AzamPay, Selcom, DPO, or Direct Mobile Money (M-Pesa / Tigo Pesa / Airtel Money).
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

// ---------------------------------------------------------------------------
// ITAFUTE CREATOR MARKETPLACE & CREATOR STUDIO
// ---------------------------------------------------------------------------

export type CreatorCategory =
  | 'fashion'
  | 'beauty'
  | 'lifestyle'
  | 'food'
  | 'travel'
  | 'technology'
  | 'parenting'
  | 'fitness';

export type CreatorServiceType =
  | 'reel'
  | 'tiktok'
  | 'story'
  | 'review'
  | 'photoshoot'
  | 'event';

export type StatsVerificationSource = 'verified_api' | 'self_reported';

export interface CreatorPortfolioItem {
  id: string;
  kind: 'video' | 'image';
  thumbnailUrl: string;
  mediaUrl?: string;
  caption?: string;
  durationSec?: number;
}

export interface CreatorServiceRates {
  reel?: number;
  story?: number;
  photoshoot?: number;
  review?: number;
  event?: number;
  package?: number;
}

export interface CreatorProfile {
  id: string;
  displayName: string;
  handle: string; // e.g. @beautybyzara
  bio: string;
  avatarUrl: string;
  coverImageUrl?: string;
  location: string; // e.g. Dar es Salaam (Region / Mkoa)
  district: string; // Legacy alias for region/area
  instagramUrl?: string;
  tiktokUrl?: string;
  youtubeUrl?: string;
  twitterUrl?: string;
  facebookUrl?: string;
  whatsappNumber?: string;
  followersCount: number;
  engagementRate: number; // percentage e.g. 5.8
  statsSource: StatsVerificationSource;
  audienceDemographics?: string; // e.g. "78% Women, 18-34, Tanzania"
  verificationStatus: VerificationStatus;
  categories: CreatorCategory[];
  servicesOffered: CreatorServiceType[];
  startingPriceTzs: number;
  serviceRates?: CreatorServiceRates;
  availability: 'available' | 'busy';
  sampleVideoUrl?: string;
  portfolio: CreatorPortfolioItem[];
  previousCollaborations: string[];
  isFeatured: boolean;
  subscriptionTier: 'free' | 'pro';
  ratingAvg: number;
  reviewsCount?: number;
  itafuteFollowersCount?: number;
  completedCampaigns: number;
  payoutMethod?: PaymentMethod | 'bank';
  payoutAccount?: string;
  payoutAccountName?: string; // Registered name on Mobile Money or Bank account
  payoutBankName?: string; // e.g. CRDB, NMB, NBC when payoutMethod === 'bank'
  createdAt: string;
}

export interface CreatorFollow {
  id: string;
  creatorId: string;
  followerKey: string; // customerId, sellerId, phone, or device/session key
  followerName?: string;
  createdAt: string;
}

export interface CreatorReview {
  id: string;
  creatorId: string;
  authorId?: string;
  authorName: string;
  authorPhone?: string;
  rating: number; // 1..5
  comment: string;
  createdAt: string;
}

export type CreatorDirectBookingStatus =
  | 'pending'
  | 'confirmed'
  | 'declined'
  | 'completed'
  | 'cancelled';

export interface CreatorDirectBooking {
  id: string;
  creatorId: string;
  creatorName: string;
  creatorHandle: string;
  serviceTitle: string;
  agreedPriceTzs: number;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  preferredDate: string; // YYYY-MM-DD
  briefNotes?: string;
  status: CreatorDirectBookingStatus;
  creatorNote?: string;
  createdAt: string;
  updatedAt: string;
}

export type CampaignStatus =
  | 'draft'
  | 'awaiting_payment'
  | 'active'
  | 'in_review'
  | 'completed'
  | 'cancelled'
  | 'disputed';

export type CreatorAssignmentStatus =
  | 'invitation_pending'
  | 'accepted'
  | 'declined'
  | 'in_production'
  | 'submitted_for_review'
  | 'revision_requested'
  | 'approved'
  | 'published'
  | 'completed';

export interface CreatorCampaign {
  id: string;
  sellerId: string;
  sellerName: string;
  title: string;
  productOrService: string;
  category: CreatorCategory;
  objective: string;
  briefText: string;
  // Creator Studio — Video Brief
  referenceVideoUrl?: string;
  referenceThumbUrl?: string;
  referenceVideoDurationSec?: number;
  referenceImages: string[];
  talkingPoints: string[];
  keyInstructions: string[];
  wordsToAvoid: string[];
  requiredHashtags: string[];
  requiredDurationSec?: string; // e.g. "15-60 seconds"
  deliverables: CreatorServiceType[];
  targetLocation: string;
  targetAudience: string;
  creatorsRequired: number;
  // ITAFUTE-Controlled Payments
  totalBudgetTzs: number;
  commissionRatePct: number;
  platformCommissionTzs: number;
  creatorsPoolTzs: number;
  paymentStatus: 'unpaid' | 'paid' | 'refunded';
  paymentMethod?: PaymentMethod;
  paymentProviderRef?: string;
  status: CampaignStatus;
  startDate: string;
  endDate: string;
  submissionDeadline: string;
  campaignDurationDays?: number; // Number of days creator's published link must remain live before auto-payout
  isSponsored?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignMetrics {
  views: number;
  likes: number;
  comments: number;
  shares: number;
  clicks: number;
  leads: number;
  conversions: number;
  source: StatsVerificationSource;
}

export interface CampaignCreatorInvite {
  id: string;
  campaignId: string;
  creatorId: string;
  creatorHandle: string;
  creatorName: string;
  creatorAvatarUrl: string;
  proposedFeeTzs: number;
  negotiatedFeeTzs?: number;
  status: CreatorAssignmentStatus;
  submittedVideoUrl?: string;
  submittedThumbUrl?: string;
  submissionNotes?: string;
  publicationUrl?: string;
  revisionFeedback?: string;
  payoutStatus: 'pending' | 'scheduled' | 'ready' | 'paid' | 'held';
  payoutRef?: string;
  publishedAt?: string;
  eligibleForPayoutAt?: string;
  linkVerifiedActive?: boolean;
  disputeReason?: string;
  metrics?: CampaignMetrics;
  createdAt: string;
  updatedAt: string;
}

export interface CreatorPlatformConfig {
  defaultCommissionPct: number; // e.g. 10
  featuredCreatorWeeklyTzs: number; // e.g. 75000
  creatorProMonthlyTzs: number; // e.g. 45000
  businessProMonthlyTzs: number; // e.g. 120000
  sponsoredCampaignTzs: number; // e.g. 150000
}

export interface CampaignAnalyticsReport {
  campaignId: string;
  creatorsRecruited: number;
  videosSubmitted: number;
  videosApproved: number;
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  totalShares: number;
  avgEngagementRate: number;
  totalClicks: number;
  totalLeads: number;
  totalConversions: number;
  totalExpenditureTzs: number;
  platformCommissionTzs: number;
  costPerCreatorTzs: number;
  costPerThousandViewsTzs: number;
  verifiedMetricsCount: number;
  selfReportedMetricsCount: number;
}

export interface CustomerProfile {
  id: string;
  fullName: string;
  phone: string;
  district: string;
  ward?: string;
  defaultAddress?: string;
  createdAt: string;
}

export type ServiceBookingStatus =
  | 'pending'
  | 'confirmed'
  | 'rescheduled'
  | 'completed'
  | 'cancelled';

export interface ServiceBooking {
  id: string;
  listingId: string;
  serviceTitle: string;
  categoryId: string;
  sellerId: string;
  sellerName: string;
  sellerPhone: string;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  preferredDate: string;
  preferredTimeSlot: string;
  locationMode: ServiceLocationMode;
  serviceAddress?: string;
  district: string;
  notes?: string;
  agreedPriceTzs: number;
  quotedPriceTzs?: number;
  paymentMethod?: PaymentMethod;
  paymentStatus: PaymentStatus;
  providerRef?: string;
  status: ServiceBookingStatus;
  providerNote?: string;
  createdAt: string;
  updatedAt: string;
}

export type NotificationType =
  | 'offer_received'
  | 'offer_accepted'
  | 'order_update'
  | 'delivery_reminder'
  | 'worker_assigned'
  | 'rider_assigned'
  | 'buyer_confirm_receipt'
  | 'dispute_update'
  | 'booking_created'
  | 'booking_updated'
  | 'campaign_invite'
  | 'campaign_payout';

export interface AppNotification {
  id: string;
  recipientRole: 'customer' | 'seller' | 'creator' | 'rider' | 'worker';
  recipientId: string;
  recipientPhoneNormalized?: string;
  type: NotificationType;
  title: string;
  body: string;
  entityId?: string;
  read: boolean;
  createdAt: string;
}

export interface PushDeviceRegistration {
  token: string;
  role: 'customer' | 'seller' | 'creator' | 'rider' | 'worker';
  userId: string;
  phoneNormalized?: string;
  platform: 'ios' | 'android' | 'web';
  updatedAt: string;
}
