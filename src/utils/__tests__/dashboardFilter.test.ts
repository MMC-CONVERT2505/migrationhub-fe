import { describe, expect, it } from 'vitest';
import { dashboardQuery, filterParams, readFilter } from '../dashboardFilter';

const now = new Date(2026, 10, 30, 15, 0);
const at = (d: number, m = 10) => new Date(2026, m, d).toISOString();
const base = { preset: 'all' as const, from: '', to: '', pairId: '' };

describe('dashboard filter', () => {
  it('sends no dates for all time', () => {
    expect(dashboardQuery(base, now, 'UTC').query).toEqual({ tz: 'UTC' });
  });

  it('covers whole local days, ending after today', () => {
    expect(dashboardQuery({ ...base, preset: 'today' }, now, 'UTC').query).toMatchObject({ from: at(30), to: at(1, 11) });
    expect(dashboardQuery({ ...base, preset: '7d', pairId: 'p1' }, now, 'UTC').query).toMatchObject({ from: at(24), to: at(1, 11), pairId: 'p1' });
  });

  it('includes the whole To day of a custom range', () => {
    expect(dashboardQuery({ ...base, preset: 'custom', from: '2026-11-01', to: '2026-11-01' }, now, 'UTC').query)
      .toMatchObject({ from: at(1), to: at(2) });
  });

  it('refuses incomplete, reversed, impossible and future custom ranges', () => {
    const err = (from: string, to: string) => dashboardQuery({ ...base, preset: 'custom', from, to }, now).error;
    expect(err('2026-11-01', '')).toBeTruthy();
    expect(err('2026-11-10', '2026-11-01')).toBeTruthy();
    expect(err('2026-02-30', '2026-11-01')).toBeTruthy();
    expect(err('2026-11-01', '2026-12-01')).toBeTruthy();
  });

  it('round-trips through the URL and ignores unknown presets', () => {
    const f = { preset: 'custom' as const, from: '2026-11-01', to: '2026-11-05', pairId: 'p1' };
    expect(readFilter(new URLSearchParams(filterParams(f)))).toEqual(f);
    expect(readFilter(new URLSearchParams('range=bogus')).preset).toBe('all');
  });
});
