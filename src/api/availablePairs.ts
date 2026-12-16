import { currentScope, getSession } from '@/store/authStore';
import { migrationPairsService } from './migrationPairs';

type Listing = Awaited<ReturnType<typeof migrationPairsService.available>>;

/** The catalogue changes rarely; the server also caches it for a minute. */
export const AVAILABLE_PAIRS_STALE_MS = 60_000;

let cached: { at: number; key: string; data: Listing } | null = null;
let inflight: { key: string; request: Promise<Listing> } | null = null;

/** The listing depends on who asks (a role can limit an account to chosen tools), so it is kept per sign-in. */
const viewerKey = (): string => getSession(currentScope()).accessToken ?? '';

/**
 * The public pair listing, fetched once and shared: concurrent callers join one request, and callers within
 * the stale window reuse the last result. Failures are never cached. `force` skips the cache (retry buttons).
 */
export function getAvailablePairs(opts: { force?: boolean } = {}): Promise<Listing> {
  const key = viewerKey();
  if (!opts.force && cached && cached.key === key && Date.now() - cached.at < AVAILABLE_PAIRS_STALE_MS) {
    return Promise.resolve(cached.data);
  }
  if (inflight && inflight.key === key) return inflight.request;
  const request: Promise<Listing> = migrationPairsService
    .available()
    .then((data) => {
      // Signed in or out while this was loading: the answer is for someone else now, so it is not kept.
      if (viewerKey() === key) cached = { at: Date.now(), key, data };
      return data;
    })
    .finally(() => {
      if (inflight?.request === request) inflight = null;
    });
  inflight = { key, request };
  return request;
}

/** Test hook: forget everything cached. */
export function resetAvailablePairsCache(): void {
  cached = null;
  inflight = null;
}
