import { ATTENTION_LABEL, type MigrationAttention, type MigrationStatusGroup, type OrderSource } from '@/api/adminMigrations';

export const PAGE_SIZE = 20;
export const SEARCH_MAX = 100;
/** Longest list query string accepted back from navigation state. */
const RETURN_MAX = 600;

export type MigrationTab = 'migrations' | 'partial_success' | 'completed' | 'running' | 'failed' | 'draft';
/** The server's group for each tab. Its own `completed` also counts partial success. */
const TAB_GROUP: Record<MigrationTab, MigrationStatusGroup> = {
  migrations: 'migrations',
  partial_success: 'partial_success',
  completed: 'completed_only',
  running: 'running',
  failed: 'failed',
  draft: 'draft',
};
const TABS = Object.keys(TAB_GROUP) as MigrationTab[];
const SOURCES: readonly OrderSource[] = ['MIGRATION_HUB', 'APP_STORE'];

export interface MigrationListFilters {
  tab: MigrationTab;
  source: OrderSource | 'all';
  search: string;
  /** Operation Team member id, when valid. */
  runnerId?: string;
  pairId?: string;
  attention?: MigrationAttention;
  /** Offset into the list. */
  skip: number;
}

const positiveInt = (raw: string | null): number | undefined =>
  raw && /^\d{1,9}$/.test(raw) ? Number(raw) : undefined;

/** Reads the list's filters from a query string. Anything missing or invalid falls back to "no filter". */
export function readListFilters(params: URLSearchParams): MigrationListFilters {
  const tab = params.get('tab') as MigrationTab;
  const source = params.get('source') as OrderSource;
  const attention = params.get('attention') ?? '';
  const runner = positiveInt(params.get('runner'));
  const page = positiveInt(params.get('page'));
  return {
    tab: TABS.includes(tab) ? tab : 'migrations',
    source: SOURCES.includes(source) ? source : 'all',
    search: (params.get('q') ?? '').trim().slice(0, SEARCH_MAX),
    runnerId: runner ? String(runner) : undefined,
    pairId: params.get('pair')?.trim().slice(0, 64) || undefined,
    attention: attention in ATTENTION_LABEL ? (attention as MigrationAttention) : undefined,
    skip: page && page > 1 ? (page - 1) * PAGE_SIZE : 0,
  };
}

/**
 * The status group to ask for. An attention filter picks its own statuses (a stuck migration may still be
 * counting data), so the default tab must not narrow it.
 */
export const groupFor = ({ tab, attention }: Pick<MigrationListFilters, 'tab' | 'attention'>): MigrationStatusGroup | undefined =>
  attention && tab === 'migrations' ? undefined : TAB_GROUP[tab];

/** A change to the query string: a string sets the key, `undefined` removes it. */
export type ListPatch = Partial<Record<'tab' | 'source' | 'q' | 'runner' | 'pair' | 'attention' | 'page', string | undefined>>;

const DEFAULTS: ListPatch = { tab: 'migrations', source: 'all' };

/**
 * The query string after a patch. Defaults are left out to keep URLs short, unrelated keys
 * (the date range) are kept, and the page goes back to the first unless the patch sets it:
 * a changed filter describes a different list.
 */
export function patchListParams(current: URLSearchParams, patch: ListPatch): URLSearchParams {
  const next = new URLSearchParams(current);
  const changed: ListPatch = 'page' in patch ? patch : { ...patch, page: undefined };
  for (const [key, value] of Object.entries(changed) as [keyof ListPatch, string | undefined][]) {
    if (value === undefined || value === '' || value === DEFAULTS[key]) next.delete(key);
    else next.set(key, value);
  }
  if (next.get('page') === '1') next.delete('page');
  return next;
}

/** 1-based page number for a list offset. */
export const pageForSkip = (skip: number): string | undefined => (skip > 0 ? String(Math.floor(skip / PAGE_SIZE) + 1) : undefined);

/** Every key the list owns, including the date range it shares with the dashboard. */
const OWNED_KEYS = ['tab', 'source', 'q', 'runner', 'pair', 'attention', 'page', 'range', 'from', 'to'];

/**
 * The query string the details page hands back to the list. It comes from navigation state, so it
 * is only trusted for the list's own keys, with bounded length, and never as a path or URL.
 */
export function safeReturnSearch(value: unknown): string {
  if (typeof value !== 'string' || value.length > RETURN_MAX || !value.startsWith('?')) return '';
  const incoming = new URLSearchParams(value);
  const kept = new URLSearchParams();
  incoming.forEach((v, key) => {
    if (OWNED_KEYS.includes(key) && !kept.has(key) && v.length <= RETURN_MAX) kept.set(key, v);
  });
  const text = kept.toString();
  return text ? `?${text}` : '';
}
