import { NativeModules, Platform } from 'react-native';
import type {
  InstagramConnection,
  InstagramMediaItem,
  Order,
  ProductListing,
  ProductRequest,
  SellerBusinessType,
  SellerOffer,
  SellerProfile,
  ServiceBooking,
  ServiceBookingStatus,
  ServiceLocationMode,
  ServicePricingModel,
} from '@itafute/shared';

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

function extractLanApiBase(uri?: string | null, port = 4000): string | null {
  if (!uri) return null;
  const match = uri.match(/^(?:https?|exp|exps):\/\/([^/:]+)/i) ?? uri.match(/^([0-9]+\.[0-9]+\.[0-9]+\.[0-9]+):/);
  const host = match?.[1];
  if (!host || host === 'localhost' || host === '127.0.0.1' || host.includes('exp.direct') || host.includes('ngrok')) {
    return null;
  }
  return `http://${host}:${port}`;
}

const PRODUCTION_API_URL = 'https://backend.itafute.app';

export function getApiBaseUrl(): string {
  const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/$/, '');
  if (configuredUrl && /^https:\/\//i.test(configuredUrl)) {
    return configuredUrl;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Constants = require('expo-constants')?.default;
    const hostUri: string | undefined =
      Constants?.expoConfig?.hostUri ??
      Constants?.manifest2?.extra?.expoGo?.debuggerHost ??
      Constants?.experienceUrl;
    const fromExpo = extractLanApiBase(hostUri, 4000);
    if (fromExpo) return fromExpo;
  } catch {
    // Fallback below
  }

  const scriptURL = (NativeModules as { SourceCode?: { scriptURL?: string } })?.SourceCode?.scriptURL;
  const fromScript = extractLanApiBase(scriptURL, 4000);
  if (fromScript) return fromScript;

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
  const timer = setTimeout(() => controller.abort(), timeoutMs);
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
    clearTimeout(timer);
  }
}

export const sellerApi = {
  registerSellerAccount(payload: {
    shopName: string;
    district: string;
    ward?: string;
    whatsappNumber: string;
    instagramHandle?: string;
    returnPolicy?: string;
    businessType?: SellerBusinessType;
    pin: string;
  }): Promise<{ seller: SellerProfile; token: string }> {
    return apiFetch('/api/v1/seller/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  loginSellerAccount(payload: {
    phone: string;
    pin: string;
  }): Promise<{ seller: SellerProfile; token: string }> {
    return apiFetch('/api/v1/seller/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listSellers(): Promise<{ sellers: SellerProfile[] }> {
    return apiFetch('/api/v1/sellers');
  },

  registerSeller(payload: {
    shopName: string;
    district: string;
    ward?: string;
    whatsappNumber: string;
    instagramHandle?: string;
    returnPolicy?: string;
    businessType?: SellerBusinessType;
  }): Promise<{ seller: SellerProfile }> {
    return apiFetch('/api/v1/sellers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateSeller(
    sellerId: string,
    patch: Partial<
      Pick<
        SellerProfile,
        'shopName' | 'district' | 'ward' | 'whatsappNumber' | 'instagramHandle' | 'returnPolicy' | 'businessType'
      >
    >,
  ): Promise<{ seller: SellerProfile }> {
    return apiFetch(`/api/v1/sellers/${encodeURIComponent(sellerId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  listSellerOffers(sellerId: string): Promise<{ sellerId: string; offers: SellerOffer[] }> {
    return apiFetch(`/api/v1/seller/${encodeURIComponent(sellerId)}/offers`);
  },

  confirmOrderPayment(orderId: string): Promise<{ order: Order }> {
    return apiFetch(`/api/v1/orders/${encodeURIComponent(orderId)}/pay`, { method: 'POST' });
  },

  analyzeProductPhoto(imageBase64: string): Promise<{
    aiPowered?: boolean;
    aiSummary?: string;
    detectedCategory?: string;
    brief?: {
      itemName: string;
      category: string;
      brand: string;
      visualDetails: string;
      priceMinTzs: number;
      priceMaxTzs: number;
    };
  }> {
    return apiFetch('/api/v1/search/image', {
      method: 'POST',
      body: JSON.stringify({ imageBase64 }),
    });
  },

  listSellerListings(sellerId: string): Promise<{ listings: ProductListing[] }> {
    return apiFetch(`/api/v1/listings?sellerId=${encodeURIComponent(sellerId)}`);
  },

  createListing(payload: {
    sellerId: string;
    title: string;
    brand?: string;
    categoryId: string;
    vertical?: 'product' | 'service';
    basePriceTzs: number;
    stockQty: number;
    deliveryFeeTzs: number;
    description: string;
    imageUrls?: string[];
    pricingModel?: ServicePricingModel;
    serviceDuration?: string;
    serviceLocationMode?: ServiceLocationMode;
    availabilityNote?: string;
  }): Promise<{ listing: ProductListing }> {
    return apiFetch('/api/v1/listings', {
      method: 'POST',
      body: JSON.stringify({ ...payload, status: 'active', source: 'manual' }),
    });
  },

  updateListing(
    listingId: string,
    patch: Partial<
      Pick<
        ProductListing,
        | 'title'
        | 'brand'
        | 'description'
        | 'categoryId'
        | 'vertical'
        | 'basePriceTzs'
        | 'stockQty'
        | 'deliveryFeeTzs'
        | 'imageUrls'
        | 'status'
        | 'pricingModel'
        | 'serviceDuration'
        | 'serviceLocationMode'
        | 'availabilityNote'
      >
    >,
  ): Promise<{ listing: ProductListing }> {
    return apiFetch(`/api/v1/listings/${encodeURIComponent(listingId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  deleteListing(listingId: string): Promise<{ deleted: string }> {
    return apiFetch(`/api/v1/listings/${encodeURIComponent(listingId)}`, { method: 'DELETE' });
  },

  listRequests(): Promise<{ requests: Omit<ProductRequest, 'customerId'>[] }> {
    return apiFetch('/api/v1/requests');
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
    return apiFetch(`/api/v1/requests/${encodeURIComponent(requestId)}/offers`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listInstagramDrafts(sellerId: string): Promise<{ drafts: ProductListing[] }> {
    return apiFetch(`/api/v1/seller/instagram/drafts?sellerId=${encodeURIComponent(sellerId)}`);
  },

  importInstagramCaption(payload: {
    sellerId: string;
    caption: string;
    imageUrl?: string;
  }): Promise<{ draft: ProductListing; aiPowered: boolean }> {
    return apiFetch('/api/v1/seller/instagram/import', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getInstagramStatus(sellerId: string): Promise<{
    connection: InstagramConnection | null;
    mediaItems: InstagramMediaItem[];
  }> {
    return apiFetch(`/api/v1/seller/instagram/status?sellerId=${encodeURIComponent(sellerId)}`);
  },

  connectInstagram(payload: {
    sellerId: string;
    igUsername?: string;
    accountType?: 'BUSINESS' | 'MEDIA_CREATOR';
  }): Promise<{
    connection: InstagramConnection;
    syncResult?: {
      createdDrafts: ProductListing[];
      newMediaCount: number;
      skippedDuplicates: number;
      copyrightRestrictedReels: number;
    } | null;
  }> {
    return apiFetch('/api/v1/seller/instagram/connect', {
      method: 'POST',
      body: JSON.stringify({ ...payload, autoSyncNow: true }),
    });
  },

  syncInstagram(sellerId: string): Promise<{
    connection: InstagramConnection;
    createdDrafts: ProductListing[];
    newMediaCount: number;
    skippedDuplicates: number;
    copyrightRestrictedReels: number;
  }> {
    return apiFetch('/api/v1/seller/instagram/sync', {
      method: 'POST',
      body: JSON.stringify({ sellerId }),
    });
  },

  disconnectInstagram(sellerId: string): Promise<{ connection: InstagramConnection }> {
    return apiFetch('/api/v1/seller/instagram/disconnect', {
      method: 'POST',
      body: JSON.stringify({ sellerId }),
    });
  },

  approveInstagramDraft(payload: {
    listingId: string;
    priceTzs: number;
    stockQty: number;
    colors?: string[];
    sizes?: string[];
  }): Promise<{ listing: ProductListing }> {
    return apiFetch('/api/v1/seller/instagram/approve', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  syncWebsiteCatalog(payload: {
    sellerId: string;
    storeUrl: string;
    limit?: number;
  }): Promise<{ platformDetected: string; importedCount: number; message: string }> {
    return apiFetch('/api/v1/seller/website/sync', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listOrders(): Promise<{ orders: Order[] }> {
    return apiFetch('/api/v1/orders');
  },

  advanceOrderDelivery(orderId: string): Promise<{ order: Order }> {
    return apiFetch(`/api/v1/orders/${encodeURIComponent(orderId)}/advance`, { method: 'PATCH' });
  },

  getSellerAnalytics(sellerId: string): Promise<SellerAnalyticsResponse> {
    return apiFetch(`/api/v1/seller/${encodeURIComponent(sellerId)}/analytics`);
  },

  listSellerBookings(sellerId: string): Promise<{ bookings: ServiceBooking[] }> {
    return apiFetch(`/api/v1/bookings?sellerId=${encodeURIComponent(sellerId)}`);
  },

  updateBookingStatus(
    bookingId: string,
    patch: {
      status?: ServiceBookingStatus;
      quotedPriceTzs?: number;
      preferredDate?: string;
      preferredTimeSlot?: string;
      providerNote?: string;
      actorRole?: 'seller';
    },
  ): Promise<{ booking: ServiceBooking }> {
    return apiFetch(`/api/v1/bookings/${encodeURIComponent(bookingId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ ...patch, actorRole: 'seller' }),
    });
  },
};
