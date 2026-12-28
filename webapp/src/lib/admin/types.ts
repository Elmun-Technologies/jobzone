/** Camel-cased shapes the admin data layer returns (mapped from RPC jsonb). */

/** One daily bucket of a time series: ISO date + value. */
export interface SeriesPoint {
  d: string;
  n: number;
}

export interface DashboardTotals {
  seekers: number;
  employers: number;
  companies: number;
  companiesVerified: number;
  workersVerified: number;
  jobsOpen: number;
  jobsTotal: number;
  applications: number;
  devices: number;
  telegramLinked: number;
}

export interface DashboardFinance {
  revenueTotal: number;
  walletLiability: number;
  pendingTopups: number;
  pendingTopupSum: number;
}

/** Return shape of the `admin_dashboard_stats` RPC (0037). */
export interface DashboardStats {
  totals: DashboardTotals;
  series: {
    signups: SeriesPoint[];
    jobs: SeriesPoint[];
    applications: SeriesPoint[];
    revenue: SeriesPoint[];
    topups: SeriesPoint[];
  };
  /** application_status_history status -> distinct applications reaching it. */
  funnel: Record<string, number>;
  topCategories: { name: string; n: number }[];
  topCities: { city: string; n: number }[];
  finance: DashboardFinance;
}

/** Ordered funnel stages (mirrors the applications status CHECK, 0003). */
export const FUNNEL_STAGES = [
  "submitted",
  "viewed",
  "shortlisted",
  "interview",
  "offer",
  "hired",
] as const;

/**
 * Paged admin list. `null` means the privileged read layer is unavailable
 * (SUPABASE_SERVICE_ROLE_KEY missing) — pages show a config hint, not an
 * empty list.
 */
export type AdminList<T> = { rows: T[]; hasNext: boolean } | null;

export interface AdminUserRow {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  city: string | null;
  role: string;
  createdAt: string;
  suspendedAt: string | null;
  workerVerifiedAt: string | null;
  isAdmin: boolean;
}

export interface AdminCompanyRow {
  id: string;
  name: string;
  headquarters: string | null;
  isVerified: boolean;
  blockedAt: string | null;
  createdAt: string;
}

export interface AdminJobRow {
  id: string;
  title: string;
  companyName: string;
  city: string | null;
  status: string;
  applicantsCount: number;
  blockedAt: string | null;
  createdAt: string;
}

export interface AdminReviewRow {
  id: string;
  /** company_reviews -> company name; worker_reviews -> worker name. */
  subject: string;
  authorName: string;
  rating: number;
  body: string | null;
  hiddenAt: string | null;
  createdAt: string;
}

export interface AdminCategoryRow {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  sortOrder: number;
  isActive: boolean;
  bannerUrl: string | null;
}

/** category+region -> Telegram channel mapping (0058); region null = catch-all. */
export interface AdminTelegramChannelRow {
  id: string;
  /** null = every trade: the main channel, or a region channel (0101). */
  categoryId: string | null;
  categoryName: string;
  region: string | null;
  chatId: string;
  title: string | null;
  isActive: boolean;
  createdAt: string;
  /** Registered itself when the bot was made its admin; not placed yet (0108). */
  pending: boolean;
  /** Public @username without the @, as Telegram reported it. */
  username: string | null;
  /** The bot's standing in the channel: administrator, left, kicked… */
  botStatus: string | null;
  botStatusAt: string | null;
  lang: "uz" | "ru";
  /** Carries the work paid by the day or the shift, of every trade (0164). */
  daily: boolean;
}

/** What was posted to a live channel and what is still owed to it (0161). */
export interface AdminChannelDelivery {
  sent: number;
  sentToday: number;
  queued: number;
  failed: number;
  lastSentAt: string | null;
  error: string | null;
}

/** What `telegram-setup` reports about the bot (0108). */
export interface AdminTelegramBotStatus {
  /** false: TELEGRAM_BOT_TOKEN is not set on the server. */
  configured: boolean;
  tokenValid: boolean;
  botUsername: string | null;
  botName: string | null;
  webhookConnected: boolean;
  webhookTarget: string | null;
  pendingUpdates: number;
  lastError: string | null;
  lastErrorAt: string | null;
  error: string | null;
}

export interface AdminImportSourceRow {
  id: string;
  kind: "telegram" | "rss" | "web";
  handle: string;
  title: string | null;
  defaultRegion: string | null;
  categoryName: string | null;
  autoPublish: boolean;
  isActive: boolean;
  intervalMinutes: number;
  lastRunAt: string | null;
  lastFound: number;
  lastError: string | null;
}

/** An imported vacancy waiting for review (status draft, 0110). */
export interface AdminImportedJobRow {
  id: string;
  title: string;
  companyName: string;
  place: string;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string;
  description: string;
  sourceName: string | null;
  sourceUrl: string;
  createdAt: string;
}

export interface AdminImportStats {
  new: number;
  imported: number;
  not_vacancy: number;
  duplicate: number;
  failed: number;
  /** Closed unread: older than the import's age limit (0124). */
  stale: number;
}

export interface AdminImportFailedRow {
  id: string;
  source: string;
  url: string | null;
  reason: string;
  text: string;
}

export interface AdminWalletTxRow {
  id: string;
  companyName: string;
  kind: string;
  amountUzs: number;
  status: string;
  description: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface AdminOrderRow {
  id: string;
  companyName: string;
  productCode: string;
  amountUzs: number;
  status: string;
  createdAt: string;
  paidAt: string | null;
}

export interface AdminProductRow {
  code: string;
  name: string;
  kind: string;
  priceUzs: number;
  durationDays: number | null;
  isActive: boolean;
  sortOrder: number;
}

export interface AdminPlanRow {
  code: string;
  audience: "seeker" | "employer";
  /** 0 = the free plan of that audience. */
  rank: number;
  name: string;
  priceUzs: number;
  durationDays: number;
  trialDays: number;
  entitlements: Record<string, boolean | number>;
  isActive: boolean;
}

export interface AdminPromoRow {
  code: string;
  percentOff: number;
  audience: "seeker" | "employer" | null;
  planCode: string | null;
  maxRedemptions: number | null;
  validUntil: string | null;
  isActive: boolean;
  isPublic: boolean;
  note: string | null;
  /** Paid orders that used the code. */
  uses: number;
}

export interface AdminSubscriptionRow {
  id: string;
  userName: string;
  userContact: string | null;
  planCode: string;
  startsAt: string;
  endsAt: string;
  source: string;
  cancelledAt: string | null;
}

export interface AdminAuditRow {
  id: number;
  actorName: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  meta: Record<string, unknown>;
  createdAt: string;
}
