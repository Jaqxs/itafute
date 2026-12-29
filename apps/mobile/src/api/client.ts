import { NativeModules, Platform } from 'react-native';
import type {
  AppNotification,
  CreatorProfile,
  CustomerProfile,
  DeliverySchedulePreset,
  DirectoryProfessionalResult,
  DiscoveryFeedResponse,
  HiiParsedQuery,
  InstagramMediaItem,
  Order,
  OrderDeliveryMethod,
  OrderDispute,
  OrderDisputeReason,
  PaymentMethod,
  ProblemToProfessionRule,
  ProductListing,
  ProductRequest,
  ProviderReview,
  PushDeviceRegistration,
  ReportedProviderListing,
  SellerOffer,
  SellerProfile,
  ServiceBooking,
  ServiceBookingStatus,
  ServiceLocationMode,
  ServiceMainCategory,
  ServiceProfession,
  VisualMatchResult,
} from '@itafute/shared';
import { extractApiBaseFromScriptUrl } from '../utils/format';

export interface ListingWithSeller {
  listing: ProductListing & {
    sourceUrl?: string;
    sourcePlatform?: string;
    sourceLabel?: string;
    condition?: string;
    photosCount?: number;
    specsSummary?: string[];
    authenticityScore?: number;
    trustSignals?: string[];
    priceDeltaPct?: number;
    dealLabel?: 'great_deal' | 'fair_price' | 'above_market' | 'verify_price';
    matchTier?: 'exact' | 'close';
    aiMatchScore?: number;
    aiMatchReason?: string;
  };
  seller: SellerProfile;
}

export interface SocialSearchLink {
  platform: 'instagram' | 'facebook' | 'tiktok';
  label: string;
  subtitle?: string;
  url: string;
  handle?: string;
}

export interface PriceSummary {
  lowestTzs: number;
  highestTzs: number;
  vendorCount: number;
  averageAuthenticity?: number;
}

export interface SearchResponse {
  count: number;
  results: ListingWithSeller[];
  sourcesSearched?: string[];
  socialLinks?: SocialSearchLink[];
}

export interface MarketHubAdvice {
  area: string;
  district: string;
  why: string;
}

export interface RequestDraftSuggestion {
  descriptionText: string;
  suggestedBudgetTzs: number;
  suggestedDistrict: string;
}

export interface HiiStructuredBrief {
  language: 'en' | 'sw';
  vertical?: 'product' | 'service';
  intent: 'buy_now' | 'compare_prices' | 'browse' | 'availability_check';
  itemName: string;
  productSummary?: string;
  category: string;
  color: string;
  material: string;
  brand: string;
  district: string;
  ward: string;
  maxPriceTzs: number;
  priceMinTzs: number;
  priceMaxTzs: number;
  budgetVerdict: 'within_market' | 'below_market' | 'above_market' | 'no_budget';
  budgetNote: string;
  howToAccess?: string[];
  marketHubs: MarketHubAdvice[];
  qualityChecks: string[];
  keywords: string[];
  matchedListingIds: string[];
  requestDraft: RequestDraftSuggestion;
}

export interface VisionStructuredBrief {
  itemName: string;
  category: string;
  color: string;
  material: string;
  brand: string;
  visualDetails: string;
  priceMinTzs: number;
  priceMaxTzs: number;
  marketHubs: MarketHubAdvice[];
  qualityChecks: string[];
  keywords: string[];
  matchedListingIds: string[];
  requestDraft: RequestDraftSuggestion;
}

export interface HiiQueryResponse {
  parsed: HiiParsedQuery;
  brief?: HiiStructuredBrief;
  assistantMessage?: string;
  aiPowered?: boolean;
  matches: ListingWithSeller[];
  priceSummary?: PriceSummary;
  sourcesSearched?: string[];
  socialLinks?: SocialSearchLink[];
  suggestProductRequest: boolean;
}

export interface ImageSearchResponse {
  results: VisualMatchResult[];
  brief?: VisionStructuredBrief;
  aiPowered?: boolean;
  aiSummary?: string;
  detectedCategory?: string;
  sourcesSearched?: string[];
  socialLinks?: SocialSearchLink[];
}

export interface CompareResponse {
  canonicalGroupId: string;
  offers: ListingWithSeller[];
}

export interface RequestsResponse {
  requests: Omit<ProductRequest, 'customerId'>[];
}

export interface RequestOffersResponse {
  requestId: string;
  offers: SellerOffer[];
}

export interface PaymentStatusResponse {
  phase: number;
  configured: boolean;
  provider?: string;
  methods?: PaymentMethod[];
  message: string;
}

export interface OrdersResponse {
  orders: Order[];
}

export interface SellerAnalyticsResponse {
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

let customApiBaseUrl: string | null = null;

export function setCustomApiBaseUrl(url: string | null): void {
  const cleaned = url?.trim().replace(/\/$/, '') ?? '';
  customApiBaseUrl = cleaned || null;
}

const PRODUCTION_API_URL = 'https://backend.itafute.app';

export function getApiBaseUrl(): string {
  if (customApiBaseUrl) {
    return customApiBaseUrl;
  }

  const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/$/, '');
  if (configuredUrl && /^https:\/\//i.test(configuredUrl)) {
    return configuredUrl;
  }

  // Prefer Expo Go / Metro's live LAN host IP so Wi-Fi DHCP IP changes never go stale
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Constants = require('expo-constants')?.default;
    const hostUri: string | undefined =
      Constants?.expoConfig?.hostUri ??
      Constants?.manifest2?.extra?.expoGo?.debuggerHost ??
      Constants?.experienceUrl;
    const detectedFromExpo = extractApiBaseFromScriptUrl(hostUri, 4000);
    if (detectedFromExpo) {
      return detectedFromExpo;
    }
  } catch {
    // Fallback below
  }

  // Fallback to React Native SourceCode.scriptURL
  const scriptURL = (NativeModules as { SourceCode?: { scriptURL?: string } })?.SourceCode?.scriptURL;
  const detected = extractApiBaseFromScriptUrl(scriptURL, 4000);
  if (detected) {
    return detected;
  }

  if (configuredUrl) {
    return configuredUrl;
  }

  return typeof __DEV__ !== 'undefined' && __DEV__
    ? Platform.OS === 'android'
      ? 'http://10.0.2.2:4000'
      : 'http://localhost:4000'
    : PRODUCTION_API_URL;
}

async function apiFetch<T>(path: string, init?: RequestInit, timeoutMs = 25000): Promise<T> {
  const url = `${getApiBaseUrl()}${path}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(errText || `HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timeoutId);
  }
}

export const itafuteApi = {
  checkHealth(): Promise<{ status: string; service: string; phase: number }> {
    return apiFetch('/api/v1/health');
  },

  searchListings(params: {
    q?: string;
    district?: string;
    category?: string;
    vertical?: 'product' | 'service';
    maxPrice?: number;
    sort?: 'recommended' | 'price_asc' | 'price_desc';
    recentCategories?: string[];
    recentQueries?: string[];
    recentBrands?: string[];
    registeredOnly?: boolean;
  }): Promise<SearchResponse> {
    const query = new URLSearchParams();
    if (params.q?.trim()) query.set('q', params.q.trim());
    if (params.district) query.set('district', params.district);
    if (params.category) query.set('category', params.category);
    if (params.vertical) query.set('vertical', params.vertical);
    if (params.maxPrice && params.maxPrice > 0) query.set('maxPrice', String(params.maxPrice));
    if (params.sort) query.set('sort', params.sort);
    if (params.registeredOnly) query.set('registeredOnly', 'true');
    if (params.recentCategories?.length) query.set('recentCategories', params.recentCategories.join(','));
    if (params.recentQueries?.length) query.set('recentQueries', params.recentQueries.join(','));
    if (params.recentBrands?.length) query.set('recentBrands', params.recentBrands.join(','));
    const qs = query.toString();
    return apiFetch<SearchResponse>(`/api/v1/search${qs ? `?${qs}` : ''}`);
  },

  getDiscoveryFeed(params?: {
    district?: string;
    recentCategories?: string[];
    recentQueries?: string[];
    recentBrands?: string[];
    followerKey?: string;
    followedShopIds?: string[];
  }): Promise<DiscoveryFeedResponse> {
    const query = new URLSearchParams();
    if (params?.district) query.set('district', params.district);
    if (params?.recentCategories?.length) query.set('recentCategories', params.recentCategories.join(','));
    if (params?.recentQueries?.length) query.set('recentQueries', params.recentQueries.join(','));
    if (params?.recentBrands?.length) query.set('recentBrands', params.recentBrands.join(','));
    if (params?.followerKey) query.set('followerKey', params.followerKey);
    if (params?.followedShopIds?.length) query.set('followedShopIds', params.followedShopIds.join(','));
    const qs = query.toString();
    return apiFetch<DiscoveryFeedResponse>(`/api/v1/discovery/feed${qs ? `?${qs}` : ''}`);
  },

  queryHii(query: string): Promise<HiiQueryResponse> {
    return apiFetch<HiiQueryResponse>('/api/v1/hii/query', {
      method: 'POST',
      body: JSON.stringify({ query }),
    });
  },

  searchByImage(payload: {
    categoryHint?: string;
    imageUri?: string;
    imageBase64?: string;
  }): Promise<ImageSearchResponse> {
    return apiFetch<ImageSearchResponse>('/api/v1/search/image', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  comparePrices(canonicalGroupId: string): Promise<CompareResponse> {
    return apiFetch<CompareResponse>(`/api/v1/compare/${encodeURIComponent(canonicalGroupId)}`);
  },

  getRecommendedProducts(
    listingId: string,
    params?: {
      title?: string;
      categoryId?: string;
      sellerId?: string;
      brand?: string;
      basePriceTzs?: number;
    },
  ): Promise<{
    sameShop: ListingWithSeller[];
    otherShops: ListingWithSeller[];
    recommended: ListingWithSeller[];
  }> {
    const q = new URLSearchParams();
    if (params?.title) q.set('title', params.title);
    if (params?.categoryId) q.set('categoryId', params.categoryId);
    if (params?.sellerId) q.set('sellerId', params.sellerId);
    if (params?.brand) q.set('brand', params.brand);
    if (params?.basePriceTzs) q.set('basePriceTzs', String(params.basePriceTzs));
    const qs = q.toString();
    return apiFetch(`/api/v1/listings/${encodeURIComponent(listingId)}/recommended${qs ? `?${qs}` : ''}`);
  },

  listRequests(): Promise<RequestsResponse> {
    return apiFetch<RequestsResponse>('/api/v1/requests');
  },

  createRequest(payload: {
    customerId?: string;
    customerPhone?: string;
    descriptionText: string;
    budgetMaxTzs?: number;
    district: string;
    deliveryRequired: boolean;
    referenceImageUrl?: string;
  }): Promise<{ request: ProductRequest }> {
    return apiFetch<{ request: ProductRequest }>('/api/v1/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listRequestOffers(requestId: string): Promise<RequestOffersResponse> {
    return apiFetch<RequestOffersResponse>(`/api/v1/requests/${encodeURIComponent(requestId)}/offers`);
  },

  acceptRequestOffer(
    requestId: string,
    offerId: string,
  ): Promise<{ offer: SellerOffer; request?: ProductRequest }> {
    return apiFetch<{ offer: SellerOffer; request?: ProductRequest }>(
      `/api/v1/requests/${encodeURIComponent(requestId)}/offers/${encodeURIComponent(offerId)}/accept`,
      { method: 'PATCH' },
    );
  },

  getPaymentStatus(): Promise<PaymentStatusResponse> {
    return apiFetch<PaymentStatusResponse>('/api/v1/payments/status');
  },

  listOrders(params?: { customerId?: string; customerPhone?: string }): Promise<OrdersResponse> {
    const q = new URLSearchParams();
    if (params?.customerId) q.set('customerId', params.customerId);
    if (params?.customerPhone) q.set('customerPhone', params.customerPhone);
    const qs = q.toString();
    return apiFetch<OrdersResponse>(`/api/v1/orders${qs ? `?${qs}` : ''}`);
  },

  createOrder(payload: {
    listingId: string;
    quantity: number;
    customerId?: string;
    customerName?: string;
    customerPhone: string;
    deliveryAddress: string;
    deliveryDistrict: string;
    deliveryMethod?: OrderDeliveryMethod;
    deliverySchedulePreset?: DeliverySchedulePreset;
    requestedDeliveryDate?: string;
    paymentMethod: PaymentMethod;
  }): Promise<{ order: Order; payment: { providerRef: string; status: string } }> {
    return apiFetch<{ order: Order; payment: { providerRef: string; status: string } }>('/api/v1/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  createCartOrders(payload: {
    items: Array<{ listingId: string; quantity: number }>;
    customerId?: string;
    customerName?: string;
    customerPhone: string;
    deliveryAddress: string;
    deliveryDistrict: string;
    deliveryMethod?: OrderDeliveryMethod;
    deliverySchedulePreset?: DeliverySchedulePreset;
    requestedDeliveryDate?: string;
    paymentMethod: PaymentMethod;
  }): Promise<{
    orders: Order[];
    grandTotalTzs: number;
    payment: { providerRef: string; status: string };
  }> {
    return apiFetch('/api/v1/orders/cart', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  confirmBatchOrderPayments(orderIds: string[]): Promise<{ orders: Order[] }> {
    return apiFetch<{ orders: Order[] }>('/api/v1/orders/pay-batch', {
      method: 'POST',
      body: JSON.stringify({ orderIds }),
    });
  },

  confirmOrderPayment(orderId: string): Promise<{ order: Order }> {
    return apiFetch<{ order: Order }>(`/api/v1/orders/${encodeURIComponent(orderId)}/pay`, {
      method: 'POST',
    });
  },

  confirmOrderReceipt(orderId: string): Promise<{ order: Order }> {
    return apiFetch<{ order: Order }>(`/api/v1/orders/${encodeURIComponent(orderId)}/confirm-receipt`, {
      method: 'POST',
    });
  },

  openOrderDispute(
    orderId: string,
    payload: {
      reason: OrderDisputeReason;
      buyerExplanation: string;
      buyerEvidenceUrls?: string[];
    },
  ): Promise<{ dispute: OrderDispute; order: Order }> {
    return apiFetch<{ dispute: OrderDispute; order: Order }>(
      `/api/v1/orders/${encodeURIComponent(orderId)}/dispute`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  listOrderDisputes(params?: {
    customerId?: string;
    customerPhone?: string;
    orderId?: string;
  }): Promise<{ disputes: OrderDispute[] }> {
    const q = new URLSearchParams();
    if (params?.customerId) q.set('customerId', params.customerId);
    if (params?.customerPhone) q.set('customerPhone', params.customerPhone);
    if (params?.orderId) q.set('orderId', params.orderId);
    const qs = q.toString();
    return apiFetch<{ disputes: OrderDispute[] }>(`/api/v1/disputes${qs ? `?${qs}` : ''}`);
  },

  uploadEvidenceMedia(payload: {
    base64Data: string;
    mimeType: string;
  }): Promise<{ url: string; path: string }> {
    return apiFetch<{ url: string; path: string }>('/api/v1/media/upload', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  advanceOrderDelivery(orderId: string): Promise<{ order: Order }> {
    return apiFetch<{ order: Order }>(`/api/v1/orders/${encodeURIComponent(orderId)}/advance`, {
      method: 'PATCH',
    });
  },

  // Phase 3: Mobile Seller App APIs
  listSellers(): Promise<{ sellers: SellerProfile[] }> {
    return apiFetch<{ sellers: SellerProfile[] }>('/api/v1/sellers');
  },

  registerSeller(payload: {
    shopName: string;
    district: string;
    ward?: string;
    whatsappNumber: string;
    instagramHandle?: string;
    returnPolicy?: string;
  }): Promise<{ seller: SellerProfile }> {
    return apiFetch<{ seller: SellerProfile }>('/api/v1/sellers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listSellerListings(sellerId: string): Promise<{ listings: ProductListing[] }> {
    return apiFetch<{ listings: ProductListing[] }>(
      `/api/v1/listings?sellerId=${encodeURIComponent(sellerId)}`,
    );
  },

  createListing(payload: {
    sellerId: string;
    title: string;
    brand?: string;
    categoryId: string;
    basePriceTzs: number;
    stockQty: number;
    deliveryFeeTzs: number;
    description: string;
    imageUrls?: string[];
  }): Promise<{ listing: ProductListing }> {
    return apiFetch<{ listing: ProductListing }>('/api/v1/listings', {
      method: 'POST',
      body: JSON.stringify({ ...payload, status: 'active', source: 'manual' }),
    });
  },

  updateListing(
    listingId: string,
    patch: Partial<Pick<ProductListing, 'title' | 'basePriceTzs' | 'stockQty' | 'status'>>,
  ): Promise<{ listing: ProductListing }> {
    return apiFetch<{ listing: ProductListing }>(`/api/v1/listings/${encodeURIComponent(listingId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  deleteListing(listingId: string): Promise<{ deleted: string }> {
    return apiFetch<{ deleted: string }>(`/api/v1/listings/${encodeURIComponent(listingId)}`, {
      method: 'DELETE',
    });
  },

  submitRequestOffer(
    requestId: string,
    payload: {
      sellerId: string;
      offeredPriceTzs: number;
      deliveryFeeTzs: number;
      etaMinutes: number;
    },
  ): Promise<{ offer: SellerOffer }> {
    return apiFetch<{ offer: SellerOffer }>(
      `/api/v1/requests/${encodeURIComponent(requestId)}/offers`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  listInstagramDrafts(sellerId: string): Promise<{ drafts: ProductListing[] }> {
    return apiFetch<{ drafts: ProductListing[] }>(
      `/api/v1/seller/instagram/drafts?sellerId=${encodeURIComponent(sellerId)}`,
    );
  },

  importInstagramCaption(payload: {
    sellerId: string;
    caption: string;
    imageUrl?: string;
  }): Promise<{ draft: ProductListing; aiPowered: boolean }> {
    return apiFetch<{ draft: ProductListing; aiPowered: boolean }>('/api/v1/seller/instagram/import', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  approveInstagramDraft(payload: {
    listingId: string;
    priceTzs: number;
    stockQty: number;
  }): Promise<{ listing: ProductListing }> {
    return apiFetch<{ listing: ProductListing }>('/api/v1/seller/instagram/approve', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  syncWebsiteCatalog(payload: {
    sellerId: string;
    storeUrl: string;
    limit?: number;
  }): Promise<{ platformDetected: string; importedCount: number; message: string }> {
    return apiFetch<{ platformDetected: string; importedCount: number; message: string }>(
      '/api/v1/seller/website/sync',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  getSellerAnalytics(sellerId: string): Promise<SellerAnalyticsResponse> {
    return apiFetch<SellerAnalyticsResponse>(
      `/api/v1/seller/${encodeURIComponent(sellerId)}/analytics`,
    );
  },

  // Customer Account Auth & Profile
  registerCustomerAccount(payload: {
    fullName: string;
    phone: string;
    district?: string;
    ward?: string;
    defaultAddress?: string;
    pin: string;
  }): Promise<{ customer: CustomerProfile; token: string }> {
    return apiFetch('/api/v1/customer/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  loginCustomerAccount(payload: {
    phone: string;
    pin: string;
  }): Promise<{ customer: CustomerProfile; token: string }> {
    return apiFetch('/api/v1/customer/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateCustomerProfile(
    customerId: string,
    patch: Partial<Pick<CustomerProfile, 'fullName' | 'district' | 'ward' | 'defaultAddress'>>,
  ): Promise<{ customer: CustomerProfile }> {
    return apiFetch(`/api/v1/customers/${encodeURIComponent(customerId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  // In-App Service Bookings
  listServiceBookings(params?: {
    customerId?: string;
    customerPhone?: string;
    sellerId?: string;
  }): Promise<{ bookings: ServiceBooking[] }> {
    const q = new URLSearchParams();
    if (params?.customerId) q.set('customerId', params.customerId);
    if (params?.customerPhone) q.set('customerPhone', params.customerPhone);
    if (params?.sellerId) q.set('sellerId', params.sellerId);
    const qs = q.toString();
    return apiFetch(`/api/v1/bookings${qs ? `?${qs}` : ''}`);
  },

  createServiceBooking(payload: {
    listingId: string;
    serviceTitle?: string;
    categoryId?: string;
    sellerId?: string;
    sellerName?: string;
    sellerPhone?: string;
    customerId?: string;
    customerName: string;
    customerPhone: string;
    preferredDate: string;
    preferredTimeSlot: string;
    locationMode?: ServiceLocationMode;
    serviceAddress?: string;
    district?: string;
    notes?: string;
    agreedPriceTzs?: number;
  }): Promise<{ booking: ServiceBooking }> {
    return apiFetch('/api/v1/bookings', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateServiceBooking(
    bookingId: string,
    patch: {
      status?: ServiceBookingStatus;
      quotedPriceTzs?: number;
      preferredDate?: string;
      preferredTimeSlot?: string;
      providerNote?: string;
      actorRole?: 'customer' | 'seller';
    },
  ): Promise<{ booking: ServiceBooking }> {
    return apiFetch(`/api/v1/bookings/${encodeURIComponent(bookingId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  payServiceBooking(
    bookingId: string,
    payload: { paymentMethod?: PaymentMethod; customerPhone?: string },
  ): Promise<{ booking: ServiceBooking; payment: { providerRef: string; status: string } }> {
    return apiFetch(`/api/v1/bookings/${encodeURIComponent(bookingId)}/pay`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Real-Time Notifications & Expo Push Registration
  listNotifications(params: {
    role: 'customer' | 'seller' | 'creator';
    userId?: string;
    phone?: string;
  }): Promise<{ notifications: AppNotification[]; unreadCount: number }> {
    const q = new URLSearchParams({ role: params.role });
    if (params.userId) q.set('userId', params.userId);
    if (params.phone) q.set('phone', params.phone);
    return apiFetch(`/api/v1/notifications?${q.toString()}`);
  },

  markAllNotificationsRead(payload: {
    role: 'customer' | 'seller' | 'creator';
    userId?: string;
    phone?: string;
  }): Promise<{ updated: number }> {
    return apiFetch('/api/v1/notifications/read-all', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  markNotificationRead(notificationId: string): Promise<{ updated: number }> {
    return apiFetch(`/api/v1/notifications/${encodeURIComponent(notificationId)}/read`, {
      method: 'PATCH',
    });
  },

  registerPushToken(payload: {
    token: string;
    role: 'customer' | 'seller' | 'creator';
    userId: string;
    phone?: string;
    platform?: 'ios' | 'android' | 'web';
  }): Promise<{ device: PushDeviceRegistration }> {
    return apiFetch('/api/v1/push/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Services & Professionals Dynamic Directory
  getServiceDirectory(): Promise<{
    mainCategories: ServiceMainCategory[];
    professions: ServiceProfession[];
    problemRules: ProblemToProfessionRule[];
  }> {
    return apiFetch('/api/v1/services/directory');
  },

  searchProfessionals(params: {
    q?: string;
    mainCategoryId?: string;
    professionId?: string;
    region?: string;
    district?: string;
    ward?: string;
    scope?: 'near_me' | 'ward' | 'district' | 'region' | 'nationwide';
  }): Promise<{
    count: number;
    matchedProblemOrProfession: boolean;
    matchedMainCategories: Array<{ id: string; nameEn: string; nameSw: string }>;
    matchedProfessions: Array<{ id: string; mainCategoryId: string; nameEn: string; nameSw: string }>;
    professionals: DirectoryProfessionalResult[];
  }> {
    const q = new URLSearchParams();
    if (params.q?.trim()) q.set('q', params.q.trim());
    if (params.mainCategoryId) q.set('mainCategoryId', params.mainCategoryId);
    if (params.professionId) q.set('professionId', params.professionId);
    if (params.region?.trim()) q.set('region', params.region.trim());
    if (params.district?.trim()) q.set('district', params.district.trim());
    if (params.ward?.trim()) q.set('ward', params.ward.trim());
    if (params.scope) q.set('scope', params.scope);
    const qs = q.toString();
    return apiFetch(`/api/v1/services/professionals${qs ? `?${qs}` : ''}`);
  },

  getProviderProfile(sellerId: string): Promise<{
    seller: SellerProfile;
    mainCategories: ServiceMainCategory[];
    professions: ServiceProfession[];
    listings: ProductListing[];
    reviews: ProviderReview[];
    requiresHealthcareVerification: boolean;
  }> {
    return apiFetch(`/api/v1/services/providers/${encodeURIComponent(sellerId)}`);
  },

  submitProviderReview(
    sellerId: string,
    payload: { customerName?: string; customerPhone?: string; rating: number; comment: string },
  ): Promise<{ review: ProviderReview; ratingAvg: number; reviewsCount: number }> {
    return apiFetch(`/api/v1/services/providers/${encodeURIComponent(sellerId)}/reviews`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  reportProvider(
    sellerId: string,
    payload: { listingId?: string; reporterPhone?: string; reason: string },
  ): Promise<{ report: ReportedProviderListing }> {
    return apiFetch(`/api/v1/services/providers/${encodeURIComponent(sellerId)}/report`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getSellerStorefront(
    sellerId: string,
    followerKey?: string,
  ): Promise<{
    seller: SellerProfile;
    products: ProductListing[];
    services: ProductListing[];
    featuredProducts?: ProductListing[];
    categories?: Array<{ id: string; count: number }>;
    reviews?: ProviderReview[];
    reels?: InstagramMediaItem[];
    isFollowing?: boolean;
    totalListings: number;
    stats?: {
      totalProducts: number;
      totalServices: number;
      totalOrdersCompleted: number;
      followersCount: number;
      reviewsCount: number;
      ratingAvg: number;
      categoriesCount: number;
    };
  }> {
    const qs = followerKey ? `?followerKey=${encodeURIComponent(followerKey)}` : '';
    return apiFetch(`/api/v1/sellers/${encodeURIComponent(sellerId)}/storefront${qs}`);
  },

  toggleFollowShop(
    sellerId: string,
    payload: { followerKey: string; followerName?: string },
  ): Promise<{ following: boolean; followersCount: number }> {
    return apiFetch(`/api/v1/sellers/${encodeURIComponent(sellerId)}/follow`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getFollowing(params: {
    followerKey?: string;
    customerId?: string;
  }): Promise<{
    creators: CreatorProfile[];
    shops: SellerProfile[];
    creatorIds: string[];
    shopIds: string[];
  }> {
    const q = new URLSearchParams();
    if (params.followerKey) q.set('followerKey', params.followerKey);
    if (params.customerId) q.set('customerId', params.customerId);
    const qs = q.toString();
    return apiFetch(`/api/v1/following${qs ? `?${qs}` : ''}`);
  },

  syncGuestFollowing(payload: {
    guestFollowerKey: string;
    customerId: string;
    customerName?: string;
  }): Promise<{ migratedCreators: number; migratedShops: number }> {
    return apiFetch('/api/v1/following/sync', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
