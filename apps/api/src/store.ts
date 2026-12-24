import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  AppNotification,
  CampaignCreatorInvite,
  CreatorCampaign,
  CreatorPlatformConfig,
  CreatorProfile,
  CustomerProfile,
  InstagramConnection,
  InstagramMediaItem,
  Order,
  ProductListing,
  ProductRequest,
  PushDeviceRegistration,
  RiderProfile,
  SellerOffer,
  SellerProfile,
  ServiceBooking,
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

export interface CreatorAccount {
  id: string;
  creatorId: string;
  phoneNormalized: string;
  pinSalt: string;
  pinHash: string;
  createdAt: string;
}

export interface CustomerAccount {
  id: string;
  customerId: string;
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
  creators: CreatorProfile[];
  creatorAccounts: CreatorAccount[];
  creatorCampaigns: CreatorCampaign[];
  campaignInvites: CampaignCreatorInvite[];
  creatorConfig: CreatorPlatformConfig;
  customers: CustomerProfile[];
  customerAccounts: CustomerAccount[];
  serviceBookings: ServiceBooking[];
  notifications: AppNotification[];
  pushDevices: PushDeviceRegistration[];
}

const dir = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.ITAFUTE_DATA_DIR?.trim()
  ? path.resolve(process.env.ITAFUTE_DATA_DIR.trim())
  : path.resolve(dir, '../data');
const dbPath = path.join(dataDir, 'db.json');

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
export const creators: CreatorProfile[] = [];
export const creatorAccounts: CreatorAccount[] = [];
export const creatorCampaigns: CreatorCampaign[] = [];
export const campaignInvites: CampaignCreatorInvite[] = [];
export const customers: CustomerProfile[] = [];
export const customerAccounts: CustomerAccount[] = [];
export const serviceBookings: ServiceBooking[] = [];
export const notifications: AppNotification[] = [];
export const pushDevices: PushDeviceRegistration[] = [];
export const creatorConfig: CreatorPlatformConfig = {
  defaultCommissionPct: 10,
  featuredCreatorWeeklyTzs: 75000,
  creatorProMonthlyTzs: 45000,
  businessProMonthlyTzs: 120000,
  sponsoredCampaignTzs: 150000,
};

type PgPoolLike = {
  query: (text: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>;
};

let pgPool: PgPoolLike | null = null;
let pgWriteQueue: Promise<void> = Promise.resolve();
let storageMode: 'postgres' | 'disk' | 'memory' = 'disk';
let lastStorageError: string | null = null;

export function getStoreHealth(): {
  mode: 'postgres' | 'disk' | 'memory';
  error: string | null;
  sellersCount: number;
  creatorsCount: number;
  customersCount: number;
  listingsCount: number;
  bookingsCount: number;
} {
  return {
    mode: storageMode,
    error: lastStorageError,
    sellersCount: sellers.length,
    creatorsCount: creators.length,
    customersCount: customers.length,
    listingsCount: listings.length,
    bookingsCount: serviceBookings.length,
  };
}

/**
 * Safely URL-encodes raw '@' characters inside a PostgreSQL password
 * (e.g. postgresql://user:Jackson@2024@host:5432/db -> Jackson%402024)
 * so pg Pool never fails to parse Dokploy DATABASE_URLs.
 */
function sanitizeDatabaseUrl(rawUrl: string): string {
  const match = rawUrl.match(/^(postgres(?:ql)?:\/\/)([^:]+):(.+)@([^/@]+(?::\d+)?\/.*)$/i);
  if (!match) return rawUrl;
  const [, proto, user, pass, hostAndDb] = match;
  if (pass.includes('@')) {
    return `${proto}${user}:${pass.replace(/@/g, '%40')}@${hostAndDb}`;
  }
  return rawUrl;
}

function isMemoryOnly(): boolean {
  return process.env.ITAFUTE_IN_MEMORY === '1' || process.env.NODE_ENV === 'test';
}

function hydrateState(parsed: Partial<PersistedState>): void {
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
  creators.splice(0, creators.length, ...(parsed.creators ?? []));
  creatorAccounts.splice(0, creatorAccounts.length, ...(parsed.creatorAccounts ?? []));
  creatorCampaigns.splice(0, creatorCampaigns.length, ...(parsed.creatorCampaigns ?? []));
  campaignInvites.splice(0, campaignInvites.length, ...(parsed.campaignInvites ?? []));
  customers.splice(0, customers.length, ...(parsed.customers ?? []));
  customerAccounts.splice(0, customerAccounts.length, ...(parsed.customerAccounts ?? []));
  serviceBookings.splice(0, serviceBookings.length, ...(parsed.serviceBookings ?? []));
  notifications.splice(0, notifications.length, ...(parsed.notifications ?? []));
  pushDevices.splice(0, pushDevices.length, ...(parsed.pushDevices ?? []));
  if (parsed.creatorConfig) {
    Object.assign(creatorConfig, parsed.creatorConfig);
  }
}

function snapshotState(): PersistedState {
  return {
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
    creators,
    creatorAccounts,
    creatorCampaigns,
    campaignInvites,
    creatorConfig,
    customers,
    customerAccounts,
    serviceBookings,
    notifications,
    pushDevices,
  };
}

export function loadStore(): void {
  if (isMemoryOnly()) return;
  try {
    if (!fs.existsSync(dbPath)) return;
    const raw = fs.readFileSync(dbPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    hydrateState(parsed);
  } catch {
    // Start clean if file is unreadable
  }
}

/**
 * Initializes persistent storage on server boot.
 * Uses PostgreSQL (DATABASE_URL) when configured for full persistence across
 * container redeploys, and falls back cleanly to atomic disk persistence (db.json).
 */
export async function initStore(): Promise<void> {
  if (isMemoryOnly()) {
    storageMode = 'memory';
    return;
  }
  const rawDbUrl = process.env.DATABASE_URL?.trim();
  if (!rawDbUrl) {
    storageMode = 'disk';
    lastStorageError = 'DATABASE_URL not set';
    loadStore();
    console.log(`[ITAFUTE Store] Using disk persistence at ${dbPath} (${sellers.length} sellers, ${sellerAccounts.length} accounts)`);
    return;
  }

  const dbUrl = sanitizeDatabaseUrl(rawDbUrl);

  try {
    const pgMod = (await import('pg')) as { default?: { Pool: new (cfg: unknown) => PgPoolLike }; Pool?: new (cfg: unknown) => PgPoolLike };
    const PoolCtor = pgMod.Pool ?? pgMod.default?.Pool;
    if (!PoolCtor) throw new Error('pg Pool constructor not found');
    const useSsl = /[?&](?:sslmode=require|ssl=true)/i.test(dbUrl) || process.env.PGSSLMODE === 'require';
    const pool = new PoolCtor({
      connectionString: dbUrl,
      ssl: useSsl ? { rejectUnauthorized: false } : false,
    });
    await pool.query(`
      CREATE TABLE IF NOT EXISTS itafute_app_state (
        id TEXT PRIMARY KEY,
        state_json JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    const res = await pool.query(`SELECT state_json FROM itafute_app_state WHERE id = 'primary' LIMIT 1`);
    pgPool = pool;
    storageMode = 'postgres';
    lastStorageError = null;
    if (res.rows[0]?.state_json) {
      hydrateState(res.rows[0].state_json as Partial<PersistedState>);
      console.log(`[ITAFUTE Store] Loaded PostgreSQL state (${sellers.length} sellers, ${creators.length} creators, ${listings.length} listings)`);
    } else {
      loadStore();
      saveStore();
      console.log('[ITAFUTE Store] Initialized new PostgreSQL state table');
    }
  } catch (err) {
    storageMode = 'disk';
    lastStorageError = err instanceof Error ? err.message : String(err);
    console.warn(
      `[ITAFUTE Store] PostgreSQL unavailable (${lastStorageError}), falling back to ${dbPath}`,
    );
    loadStore();
  }
}

export function saveStore(): void {
  if (isMemoryOnly()) return;
  const payload = snapshotState();
  const serialized = JSON.stringify(payload, null, 2);

  // 1. Atomic disk write (db.json.tmp -> db.json)
  try {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const tmpPath = `${dbPath}.tmp`;
    fs.writeFileSync(tmpPath, serialized, 'utf8');
    fs.renameSync(tmpPath, dbPath);
  } catch {
    // Ignore disk write errors
  }

  // 2. Durable PostgreSQL write when DATABASE_URL is connected
  if (pgPool) {
    const pool = pgPool;
    pgWriteQueue = pgWriteQueue
      .then(() =>
        pool.query(
          `INSERT INTO itafute_app_state (id, state_json, updated_at)
           VALUES ('primary', $1::jsonb, NOW())
           ON CONFLICT (id) DO UPDATE SET state_json = EXCLUDED.state_json, updated_at = NOW()`,
          [serialized],
        ),
      )
      .then(() => undefined)
      .catch((err) => {
        console.warn('[ITAFUTE Store] PostgreSQL save error:', err instanceof Error ? err.message : String(err));
      });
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
  creators.length = 0;
  creatorAccounts.length = 0;
  creatorCampaigns.length = 0;
  campaignInvites.length = 0;
  creatorConfig.defaultCommissionPct = 10;
  creatorConfig.featuredCreatorWeeklyTzs = 75000;
  creatorConfig.creatorProMonthlyTzs = 45000;
  creatorConfig.businessProMonthlyTzs = 120000;
  creatorConfig.sponsoredCampaignTzs = 150000;
}

loadStore();
