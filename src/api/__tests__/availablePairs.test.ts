import { beforeEach, describe, expect, it, vi } from 'vitest';

const available = vi.fn();
let token: string | null = null;
vi.mock('@/store/authStore', () => ({ currentScope: () => 'user', getSession: () => ({ accessToken: token }) }));
vi.mock('../migrationPairs', () => ({ migrationPairsService: { available: () => available() } }));

import { AVAILABLE_PAIRS_STALE_MS, getAvailablePairs, resetAvailablePairsCache } from '../availablePairs';

beforeEach(() => {
  token = null;
  available.mockReset();
  resetAvailablePairsCache();
  vi.useRealTimers();
});

describe('getAvailablePairs', () => {
  it('shares one request between concurrent callers', async () => {
    available.mockResolvedValue([{ id: 'a' }]);
    const [a, b] = await Promise.all([getAvailablePairs(), getAvailablePairs()]);
    expect(available).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
  });

  it('reuses the result inside the stale window, refetches after it', async () => {
    vi.useFakeTimers();
    available.mockResolvedValue([]);
    await getAvailablePairs();
    await getAvailablePairs();
    expect(available).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(AVAILABLE_PAIRS_STALE_MS + 1);
    await getAvailablePairs();
    expect(available).toHaveBeenCalledTimes(2);
  });

  it('does not cache a failure, and force bypasses the cache', async () => {
    available.mockRejectedValueOnce(new Error('down')).mockResolvedValue([]);
    await expect(getAvailablePairs()).rejects.toThrow('down');
    await getAvailablePairs();
    expect(available).toHaveBeenCalledTimes(2);
    await getAvailablePairs({ force: true });
    expect(available).toHaveBeenCalledTimes(3);
  });

  it('keeps a separate listing per sign-in: a restricted account never sees the guest list, or the reverse', async () => {
    available.mockResolvedValueOnce([{ id: 'all-1' }, { id: 'all-2' }]).mockResolvedValueOnce([{ id: 'only' }]);
    expect(await getAvailablePairs()).toHaveLength(2);
    token = 'restricted-user';
    expect(await getAvailablePairs()).toEqual([{ id: 'only' }]);
    expect(available).toHaveBeenCalledTimes(2);
    token = 'restricted-user';
    await getAvailablePairs();
    expect(available).toHaveBeenCalledTimes(2);
    token = null;
    available.mockResolvedValueOnce([{ id: 'all-1' }, { id: 'all-2' }]);
    expect(await getAvailablePairs()).toHaveLength(2);
    expect(available).toHaveBeenCalledTimes(3);
  });

  it('does not keep an answer that arrived after the sign-in changed', async () => {
    let resolve!: (v: unknown) => void;
    available.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
    const pending = getAvailablePairs();
    token = 'someone-else';
    resolve([{ id: 'guest-list' }]);
    await pending;
    available.mockResolvedValueOnce([{ id: 'theirs' }]);
    expect(await getAvailablePairs()).toEqual([{ id: 'theirs' }]);
  });
});
