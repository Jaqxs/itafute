import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  AppNotification,
  CampaignCreatorInvite,
  CreatorCampaign,
  CreatorDirectBooking,
  CreatorFollow,
  CreatorPlatformConfig,
  CreatorProfile,
  CreatorReview,
  CustomerProfile,
  InstagramConnection,
  InstagramMediaItem,
  NewProfessionRequest,
  Order,
  OrderDispute,
  ProblemToProfessionRule,
  ProductListing,
  ProductRequest,
  ProviderReview,
  PushDeviceRegistration,
  RefundReserveState,
  ReportedProviderListing,
  RiderProfile,
  SellerOffer,
  SellerProfile,
  ServiceBooking,
  ServiceMainCategory,
  ServiceProfession,
  ShopFollow,
} from '../../../packages/shared/src/types.ts';
import {
  INITIAL_PROBLEM_TO_PROFESSION_RULES,
  INITIAL_SERVICE_MAIN_CATEGORIES,
  INITIAL_SERVICE_PROFESSIONS,
} from './serviceDirectorySeed.ts';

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
  creatorFollows: CreatorFollow[];
  creatorReviews: CreatorReview[];
  creatorBookings: CreatorDirectBooking[];
  creatorConfig: CreatorPlatformConfig;
  customers: CustomerProfile[];
  customerAccounts: CustomerAccount[];
  serviceBookings: ServiceBooking[];
  notifications: AppNotification[];
  pushDevices: PushDeviceRegistration[];
  orderDisputes: OrderDispute[];
  refundReserve: RefundReserveState;
  serviceMainCategories: ServiceMainCategory[];
  serviceProfessions: ServiceProfession[];
  problemRules: ProblemToProfessionRule[];
  professionRequests: NewProfessionRequest[];
  providerReviews: ProviderReview[];
  reportedProviders: ReportedProviderListing[];
  shopFollows: ShopFollow[];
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
export const creatorFollows: CreatorFollow[] = [];
export const creatorReviews: CreatorReview[] = [];
export const creatorBookings: CreatorDirectBooking[] = [];
export const customers: CustomerProfile[] = [];
export const customerAccounts: CustomerAccount[] = [];
export const serviceBookings: ServiceBooking[] = [];
export const notifications: AppNotification[] = [];
export const pushDevices: PushDeviceRegistration[] = [];
export const orderDisputes: OrderDispute[] = [];
export const serviceMainCategories: ServiceMainCategory[] = INITIAL_SERVICE_MAIN_CATEGORIES.map((c) => ({ ...c }));
export const serviceProfessions: ServiceProfession[] = INITIAL_SERVICE_PROFESSIONS.map((p) => ({
  ...p,
  aliases: [...p.aliases],
  keywords: [...p.keywords],
  problemPhrases: [...p.problemPhrases],
}));
export const problemRules: ProblemToProfessionRule[] = INITIAL_PROBLEM_TO_PROFESSION_RULES.map((r) => ({
  ...r,
  professionIds: [...r.professionIds],
}));
export const professionRequests: NewProfessionRequest[] = [];
export const providerReviews: ProviderReview[] = [];
export const reportedProviders: ReportedProviderListing[] = [];
export const shopFollows: ShopFollow[] = [];
export const refundReserve: RefundReserveState = {
  balanceTzs: 2_000_000,
  totalFundedTzs: 2_000_000,
  totalDisbursedTzs: 0,
  transactions: [
    {
      id: 'rsv-init',
      kind: 'top_up',
      amountTzs: 2_000_000,
      note: 'Initial separately funded ITAFUTE Buyer Protection Reserve (segregated from seller payouts & customer funds)',
      createdAt: new Date().toISOString(),
    },
  ],
};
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
  creatorFollows.splice(0, creatorFollows.length, ...(parsed.creatorFollows ?? []));
  creatorReviews.splice(0, creatorReviews.length, ...(parsed.creatorReviews ?? []));
  creatorBookings.splice(0, creatorBookings.length, ...(parsed.creatorBookings ?? []));
  customers.splice(0, customers.length, ...(parsed.customers ?? []));
  customerAccounts.splice(0, customerAccounts.length, ...(parsed.customerAccounts ?? []));
  serviceBookings.splice(0, serviceBookings.length, ...(parsed.serviceBookings ?? []));
  notifications.splice(0, notifications.length, ...(parsed.notifications ?? []));
  pushDevices.splice(0, pushDevices.length, ...(parsed.pushDevices ?? []));
  orderDisputes.splice(0, orderDisputes.length, ...(parsed.orderDisputes ?? []));
  if (parsed.serviceMainCategories && parsed.serviceMainCategories.length > 0) {
    const byId = new Map<string, ServiceMainCategory>();
    for (const seedCat of INITIAL_SERVICE_MAIN_CATEGORIES) byId.set(seedCat.id, { ...seedCat });
    for (const savedCat of parsed.serviceMainCategories) byId.set(savedCat.id, savedCat);
    serviceMainCategories.splice(0, serviceMainCategories.length, ...Array.from(byId.values()).sort((a, b) => a.sortOrder - b.sortOrder));
  }
  if (parsed.serviceProfessions && parsed.serviceProfessions.length > 0) {
    const byId = new Map<string, ServiceProfession>();
    for (const seedProf of INITIAL_SERVICE_PROFESSIONS) {
      byId.set(seedProf.id, {
        ...seedProf,
        aliases: [...seedProf.aliases],
        keywords: [...seedProf.keywords],
        problemPhrases: [...seedProf.problemPhrases],
      });
    }
    for (const savedProf of parsed.serviceProfessions) byId.set(savedProf.id, savedProf);
    serviceProfessions.splice(0, serviceProfessions.length, ...Array.from(byId.values()));
  }
  if (parsed.problemRules && parsed.problemRules.length > 0) {
    const byId = new Map<string, ProblemToProfessionRule>();
    for (const seedRule of INITIAL_PROBLEM_TO_PROFESSION_RULES) byId.set(seedRule.id, { ...seedRule });
    for (const savedRule of parsed.problemRules) byId.set(savedRule.id, savedRule);
    problemRules.splice(0, problemRules.length, ...Array.from(byId.values()));
  }
  professionRequests.splice(0, professionRequests.length, ...(parsed.professionRequests ?? []));
  providerReviews.splice(0, providerReviews.length, ...(parsed.providerReviews ?? []));
  reportedProviders.splice(0, reportedProviders.length, ...(parsed.reportedProviders ?? []));
  shopFollows.splice(0, shopFollows.length, ...(parsed.shopFollows ?? []));
  if (parsed.refundReserve) {
    refundReserve.balanceTzs = parsed.refundReserve.balanceTzs ?? 0;
    refundReserve.totalFundedTzs = parsed.refundReserve.totalFundedTzs ?? 0;
    refundReserve.totalDisbursedTzs = parsed.refundReserve.totalDisbursedTzs ?? 0;
    refundReserve.transactions = parsed.refundReserve.transactions ?? [];
  }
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
    creatorFollows,
    creatorReviews,
    creatorBookings,
    creatorConfig,
    customers,
    customerAccounts,
    serviceBookings,
    notifications,
    pushDevices,
    orderDisputes,
    refundReserve,
    serviceMainCategories,
    serviceProfessions,
    problemRules,
    professionRequests,
    providerReviews,
    reportedProviders,
    shopFollows,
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
  creatorFollows.length = 0;
  creatorReviews.length = 0;
  creatorBookings.length = 0;
  creatorConfig.defaultCommissionPct = 10;
  creatorConfig.featuredCreatorWeeklyTzs = 75000;
  creatorConfig.creatorProMonthlyTzs = 45000;
  creatorConfig.businessProMonthlyTzs = 120000;
  creatorConfig.sponsoredCampaignTzs = 150000;
  customers.length = 0;
  customerAccounts.length = 0;
  serviceBookings.length = 0;
  notifications.length = 0;
  pushDevices.length = 0;
  orderDisputes.length = 0;
  serviceMainCategories.splice(
    0,
    serviceMainCategories.length,
    ...INITIAL_SERVICE_MAIN_CATEGORIES.map((c) => ({ ...c })),
  );
  serviceProfessions.splice(
    0,
    serviceProfessions.length,
    ...INITIAL_SERVICE_PROFESSIONS.map((p) => ({
      ...p,
      aliases: [...p.aliases],
      keywords: [...p.keywords],
      problemPhrases: [...p.problemPhrases],
    })),
  );
  problemRules.splice(
    0,
    problemRules.length,
    ...INITIAL_PROBLEM_TO_PROFESSION_RULES.map((r) => ({
      ...r,
      professionIds: [...r.professionIds],
    })),
  );
  professionRequests.length = 0;
  providerReviews.length = 0;
  reportedProviders.length = 0;
  shopFollows.length = 0;
  refundReserve.balanceTzs = 2_000_000;
  refundReserve.totalFundedTzs = 2_000_000;
  refundReserve.totalDisbursedTzs = 0;
  refundReserve.transactions = [
    {
      id: 'rsv-init',
      kind: 'top_up',
      amountTzs: 2_000_000,
      note: 'Initial separately funded ITAFUTE Buyer Protection Reserve (segregated from seller payouts & customer funds)',
      createdAt: new Date().toISOString(),
    },
  ];
}

loadStore();
