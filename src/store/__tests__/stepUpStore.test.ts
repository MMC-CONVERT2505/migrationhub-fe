import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../authStore';
import { clearStepUp, getStepUpToken, needsStepUp, setStepUp, subscribeStepUp } from '../stepUpStore';

const signIn = (accessToken: string | null) =>
  useAuthStore.setState((s) => ({ admin: { ...s.admin, accessToken } }));

describe('step-up unlock', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    signIn('access-1');
  });
  afterEach(() => {
    clearStepUp();
    vi.useRealTimers();
  });

  it('holds the token until it expires, then locks and tells listeners', () => {
    const seen = vi.fn();
    const off = subscribeStepUp(seen);
    setStepUp('t1', Date.now() + 60_000);
    expect(getStepUpToken()).toBe('t1');
    vi.advanceTimersByTime(59_999);
    expect(getStepUpToken()).toBe('t1');
    vi.advanceTimersByTime(1);
    expect(getStepUpToken()).toBeNull();
    expect(seen).toHaveBeenCalledTimes(2);
    off();
  });
  it('is not carried over to another login or after signing out', () => {
    setStepUp('t1', Date.now() + 60_000);
    signIn('access-2');
    expect(getStepUpToken()).toBeNull();
    signIn(null);
    expect(getStepUpToken()).toBeNull();
  });
  it('refuses an already expired or unreadable expiry, and needs a login', () => {
    setStepUp('t1', Date.now() - 1);
    expect(getStepUpToken()).toBeNull();
    setStepUp('t1', 'not a date');
    expect(getStepUpToken()).toBeNull();
    signIn(null);
    setStepUp('t1', Date.now() + 60_000);
    signIn('access-1');
    expect(getStepUpToken()).toBeNull();
  });
  it('accepts the ISO expiry the API returns; a new unlock replaces the old timer', () => {
    setStepUp('t1', new Date(Date.now() + 10_000).toISOString());
    setStepUp('t2', Date.now() + 60_000);
    vi.advanceTimersByTime(20_000);
    expect(getStepUpToken()).toBe('t2');
  });
});

describe('needsStepUp', () => {
  it('only for the cleaner APIs', () => {
    for (const u of ['/admin/migration-cleaner/search', '/admin/help-request-cleaner/history', '/admin/migration-cleaner'])
      expect(needsStepUp(u)).toBe(true);
    for (const u of ['/admin/migrations', '/admin/migration-cleaner-evil/x', '/auth/step-up', undefined])
      expect(needsStepUp(u)).toBe(false);
  });
});
