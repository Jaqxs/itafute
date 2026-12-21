import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  InstagramConnection,
  InstagramMediaItem,
  Order,
  ProductListing,
  ProductRequest,
  RiderProfile,
  SellerOffer,
  SellerProfile,
} from '../../../packages/shared/src/types.ts';

export interface AuditLogEntry {
  id: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  createdAt: string;
}

export interface SellerAccount {
  id: string;
  sellerId: string;
  phoneNormalized: string;
  pinSalt: string;
  pinHash: string;
  createdAt: string;
}

interface PersistedState {
  sellers: SellerProfile[];
  sellerAccounts: SellerAccount[];
  listings: ProductListing[];
  productRequests: ProductRequest[];
  sellerOffers: SellerOffer[];
  riders: RiderProfile[];
  orders: Order[];
  auditLogs: AuditLogEntry[];
  instagramConnections: InstagramConnection[];
  instagramMediaItems: InstagramMediaItem[];
}

const dir = path.dirname(fileURLToPath(import.meta.url));
const dbPath = path.resolve(dir, '../data/db.json');

export const sellers: SellerProfile[] = [];
export const sellerAccounts: SellerAccount[] = [];
export const listings: ProductListing[] = [];
export const productRequests: ProductRequest[] = [];
export const sellerOffers: SellerOffer[] = [];
export const riders: RiderProfile[] = [];
export const orders: Order[] = [];
export const auditLogs: AuditLogEntry[] = [];
export const instagramConnections: InstagramConnection[] = [];
export const instagramMediaItems: InstagramMediaItem[] = [];

function isMemoryOnly(): boolean {
  return process.env.ITAFUTE_IN_MEMORY === '1' || process.env.NODE_ENV === 'test';
}

export function loadStore(): void {
  if (isMemoryOnly()) return;
  try {
    if (!fs.existsSync(dbPath)) return;
    const raw = fs.readFileSync(dbPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    sellers.splice(0, sellers.length, ...(parsed.sellers ?? []));
    sellerAccounts.splice(0, sellerAccounts.length, ...(parsed.sellerAccounts ?? []));
    listings.splice(0, listings.length, ...(parsed.listings ?? []));
    productRequests.splice(0, productRequests.length, ...(parsed.productRequests ?? []));
    sellerOffers.splice(0, sellerOffers.length, ...(parsed.sellerOffers ?? []));
    riders.splice(0, riders.length, ...(parsed.riders ?? []));
    orders.splice(0, orders.length, ...(parsed.orders ?? []));
    auditLogs.splice(0, auditLogs.length, ...(parsed.auditLogs ?? []));
    instagramConnections.splice(0, instagramConnections.length, ...(parsed.instagramConnections ?? []));
    instagramMediaItems.splice(0, instagramMediaItems.length, ...(parsed.instagramMediaItems ?? []));
  } catch {
    // Start clean if file is unreadable
  }
}

export function saveStore(): void {
  if (isMemoryOnly()) return;
  try {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const payload: PersistedState = {
      sellers,
      sellerAccounts,
      listings,
      productRequests,
      sellerOffers,
      riders,
      orders,
      auditLogs,
      instagramConnections,
      instagramMediaItems,
    };
    fs.writeFileSync(dbPath, JSON.stringify(payload, null, 2), 'utf8');
  } catch {
    // Ignore disk write errors
  }
}

export function resetStore(): void {
  sellers.length = 0;
  sellerAccounts.length = 0;
  listings.length = 0;
  productRequests.length = 0;
  sellerOffers.length = 0;
  riders.length = 0;
  orders.length = 0;
  auditLogs.length = 0;
  instagramConnections.length = 0;
  instagramMediaItems.length = 0;
}

loadStore();
