import { apiClient } from './client';
import type {
  JourneyStage,
  JourneyStageKey,
  JourneyStageState,
} from '@/types/api';
import type {
  KarbonMigrationView,
  KarbonWorkItemSummary,
} from './adminKarbon';

export type { JourneyStage, JourneyStageKey, JourneyStageState };

export type MigrationStatus =
  | 'DRAFT' | 'PAYMENT_PENDING' | 'PAYMENT_FAILED'
  | 'SOURCE_AUTH_PENDING' | 'SOURCE_AUTH_AWAITING' | 'SOURCE_AUTH_COMPLETED'
  | 'DESTINATION_AUTH_PENDING' | 'DESTINATION_AUTH_AWAITING' | 'DESTINATION_AUTH_COMPLETED'
  | 'DATA_COUNT_PENDING' | 'DATA_COUNT_READY' | 'SUBMITTING' | 'QUEUED' | 'RUNNING'
  | 'PARTIAL_SUCCESS' | 'UNDER_REVIEW' | 'COMPLETED' | 'FAILED' | 'CANCELLED';

/** `migrations` is every status that started or ended; `draft` is all the others. */
export type MigrationStatusGroup = 'migrations' | 'partial_success' | 'completed_only' | 'running' | 'failed' | 'draft';

interface PairLogo { image: string; name: string }

export type OrderSource = 'MIGRATION_HUB' | 'APP_STORE';

/** Payment gateways as people read them; "AppStore" is the stored value for payments a migration tool collected. */
export const gatewayLabel = (gateway: string | null | undefined): string =>
  gateway === 'AppStore' ? 'Collected by migration tool' : (gateway ?? '—');

export const ORDER_SOURCE_LABEL: Record<OrderSource, string> = {
  MIGRATION_HUB: 'MigrationHub',
  // The stored value only says a tool reported the order, not where the customer placed it.
  APP_STORE: 'Migration tool',
};

export type OrderChannel = 'xero_app_store' | 'website' | 'direct';
const CHANNEL_LABEL: Record<OrderChannel, string> = {
  xero_app_store: 'Xero App Store',
  website: 'Tool · Website',
  direct: 'Tool · Direct',
};

/** What to call an order's source: the declared channel when the tool sent one. */
export const orderSourceLabel = (m: { orderSource: OrderSource; externalDetails?: { channel?: string } | null }): string =>
  (m.orderSource === 'APP_STORE' && CHANNEL_LABEL[m.externalDetails?.channel as OrderChannel]) ||
  (ORDER_SOURCE_LABEL[m.orderSource] ?? 'MigrationHub');

export interface AdminMigrationPair {
  source: string;
  destination: string;
  displayName: string;
  /** Returned by the detail endpoint only. */
  isFree?: boolean;
  sourceLogo?: PairLogo | null;
  destinationLogo?: PairLogo | null;
}

// Normalized "who is this migration for", computed server-side (inquiry-first,
// falling back to the account). Use this everywhere customer identity is shown.
export interface MigrationCustomer {
  name: string | null;
  email: string | null;
  phone: string | null;
  entityName: string | null;
  country: string | null;
}

/** Who ran the migration: an Operation Team member, a Developer (both signed in), or otherwise a Customer (end user or guest). */
export interface MigrationRunner {
  type: 'CUSTOMER' | 'OP_TEAM' | 'DEVELOPER';
  id: number | null;
  name: string;
  email: string | null;
  /** Role held when the migration was created (e.g. OP_TEAM); null for customers. */
  role?: string | null;
  /** The operator's account no longer exists; name/email are the creation-time snapshot. */
  removed: boolean;
}

const RUNNER_ROLE_LABEL: Record<string, string> = { OP_TEAM: 'Operation Team', DEVELOPER: 'Developer' };

/** Readable role of the person who ran a migration (role is stored as the role code). */
export const runnerRoleLabel = (r: Pick<MigrationRunner, 'type' | 'role'>): string =>
  RUNNER_ROLE_LABEL[r.type] ?? (r.role && RUNNER_ROLE_LABEL[r.role]) ?? 'Customer';

/** Whether a named person (Operation Team member or Developer) ran it, rather than a customer. */
export const isNamedRunner = (r?: Pick<MigrationRunner, 'type'> | null): boolean =>
  r?.type === 'OP_TEAM' || r?.type === 'DEVELOPER';

export interface AdminMigrationListItem {
  id: string;
  status: MigrationStatus;
  progress: number;
  currentCategory: string | null;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  isQaPassed: boolean | null;
  migrationPair: AdminMigrationPair;
  user: { email: string | null; firstname: string; lastname: string } | null;
  customer: MigrationCustomer;
  runner: MigrationRunner;
  /** Where the order was placed: the MigrationHub itself, or the Xero App Store (run by the migration tool). */
  orderSource: OrderSource;
  /** An Operation Team member started this paid migration without payment. */
  paymentWaived: boolean;
  /** What a Xero App Store tool said it sold (years, matched plan…); null for hub orders. */
  externalDetails?: { years?: number | null; isInception?: boolean; channel?: string } | null;
  plan: { name: string } | null;
  /** Total years when the order extends the plan's history (customer-paid or Operation Team); null = the plan's own. */
  yearsOverride?: number | null;
  /** Records found in the source; null when no count was reported. */
  dataCount?: { totalRecords: number; categories: Record<string, number> | null } | null;
  /** Outcome counts the tool sent with its final event; null when it did not report them. */
  migratedRecords?: number | null;
  failedRecords?: number | null;
  /** Fallback from the error log: distinct failed records, and errors not tied to a record. */
  errorLogFailures?: { records: number; otherErrors: number } | null;
  /** Karbon mirror state — null when the integration has never run for this row. */
  karbonWorkItem: KarbonWorkItemSummary | null;
}

export interface AdminMigrationLog {
  id: string;
  level: string; // ActivityStatus: SUCCESS | INFO | WARNING | FAILED
  message: string;
  category: string | null;
  service: string | null;
  createdAt: string;
}

export interface AdminMigrationWebhookEvent {
  eventType: string;
  status: string;
  receivedAt: string;
  failureReason: string | null;
}

export interface AdminMigrationConnector {
  id: string;
  side: 'SOURCE' | 'DESTINATION';
  platform: string;
  tenantName: string | null;
  status: string;
  connectedAt: string | null;
}

export interface AdminMigrationInquiry {
  id: number;
  name: string;
  email: string;
  phone: string;
  country: string;
  entityName: string;
  financialYearEnd: string;
  /** Null when the customer was never asked — the row predates the question, or the pair doesn't ask it. */
  addOnsConfirmed: boolean | null;
  trackingInventory: boolean | null;
}

export type PaymentStatus = 'Pending' | 'Success' | 'Failed' | 'Cancelled';

export interface AdminMigrationPayment {
  id: number;
  status: PaymentStatus;
  /** Decimal string, 2 places. */
  amount: string;
  currency: string;
  /** Who took the payment: Razorpay for hub checkouts, AppStore for Xero App Store orders. */
  gateway: string;
  /** The gateway's own payment / transaction id, once one exists. */
  transactionId: string | null;
  reference: string | null;
  isSettled: boolean;
  settledOn: string | null;
  customerName: string | null;
  customerEmail: string | null;
  company: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminMigrationDetail extends AdminMigrationListItem {
  remoteJobId: string | null;
  failedCategory: string | null;
  qaReviewedAt: string | null;
  qaReviewedBy: number | null;
  connectors: AdminMigrationConnector[];
  logs: AdminMigrationLog[];
  webhookEvents: AdminMigrationWebhookEvent[];
  journey: JourneyStage[];
  inquiry: AdminMigrationInquiry | null;
  /** The payment ledger entry; null when none was recorded (free pair, or not paid yet). */
  payment: AdminMigrationPayment | null;
  /** Expected-vs-actual Karbon Work Item state, computed server-side. */
  karbon: KarbonMigrationView;
}

export interface AdminMigrationListResponse {
  data: AdminMigrationListItem[];
  total: number;
  skip: number;
  take: number;
}

export interface ListAdminMigrationsParams {
  /** Created-date window as ISO instants; `to` is exclusive. Send both or neither. */
  from?: string;
  to?: string;
  group?: MigrationStatusGroup;
  orderSource?: OrderSource;
  /** Only migrations created by this Operation Team member (user id). */
  operatorId?: number;
  /** Only migrations of this migration pair. */
  migrationPairId?: string;
  /** Only migrations needing this kind of attention (the dashboard's counts). */
  attention?: MigrationAttention;
  search?: string;
  skip?: number;
  take?: number;
}

export const ATTENTION_LABEL = {
  failed: 'Failed',
  stuck: 'Stuck',
  qa_pending: 'Waiting for QA',
  karbon_failed: 'Karbon sync errors',
} as const;
export type MigrationAttention = keyof typeof ATTENTION_LABEL;

export interface OperatorOption { id: number; name: string; email: string | null }
export interface PairOption {
  id: string;
  source: string;
  destination: string;
  displayName: string;
  isActive: boolean;
}

export const adminMigrationsService = {
  list: (params?: ListAdminMigrationsParams) =>
    apiClient
      .get<AdminMigrationListResponse>('/admin/migrations', { params })
      .then((r) => r.data),

  operatorOptions: (params: { search?: string; take?: number }, signal?: AbortSignal) =>
    apiClient
      .get<OperatorOption[]>('/admin/migrations/filter-options/operators', { params, signal })
      .then((r) => r.data),

  pairOptions: (signal?: AbortSignal) =>
    apiClient
      .get<PairOption[]>('/admin/migrations/filter-options/pairs', { signal })
      .then((r) => r.data),

  getById: (id: string) =>
    apiClient
      .get<AdminMigrationDetail>(`/admin/migrations/${id}`)
      .then((r) => r.data),

  setQa: (id: string, isQaPassed: boolean) =>
    apiClient
      .patch<AdminMigrationDetail>(`/admin/migrations/${id}/qa`, { isQaPassed })
      .then((r) => r.data),
};
