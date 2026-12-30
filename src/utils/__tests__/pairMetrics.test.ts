import { describe, expect, it } from 'vitest';
import type { AnalyticsPair } from '@/types/api';
import { processingTimeRows, rangeLabel, successRateRows } from '../pairMetrics';

const pair = (id: string, o: Partial<AnalyticsPair>) => ({ id, displayName: id, total: 0, completed: 0, successRate: 0, processingMinutes: null, ...o }) as AnalyticsPair;

describe('successRateRows', () => {
  it('ranks by rate, then by volume, and leaves out pairs with no migrations', () => {
    const rows = successRateRows([
      pair('none', {}),
      pair('low', { total: 4, completed: 1, successRate: 25 }),
      pair('small', { total: 1, completed: 1, successRate: 100 }),
      pair('big', { total: 9, completed: 9, successRate: 100 }),
    ]);
    expect(rows.map((r) => r.id)).toEqual(['big', 'small', 'low']);
    expect(rows[2]).toMatchObject({ share: 25, detail: '1 of 4' });
  });

  it('keeps a real 0%', () => {
    expect(successRateRows([pair('a', { total: 3 })])).toHaveLength(1);
  });

  it('does not reorder the rows it was given', () => {
    const input = [pair('a', { total: 1, successRate: 10 }), pair('b', { total: 1, successRate: 90 })];
    successRateRows(input);
    expect(input.map((p) => p.id)).toEqual(['a', 'b']);
  });
});

describe('processingTimeRows', () => {
  it('ranks slowest first and leaves out pairs with no finished run', () => {
    const rows = processingTimeRows([pair('fast', { processingMinutes: 5 }), pair('none', {}), pair('slow', { processingMinutes: 20 })]);
    expect(rows.map((r) => [r.id, r.share, r.value])).toEqual([['slow', 100, '20 min'], ['fast', 25, '5 min']]);
  });

  it('keeps a run under a minute without dividing by zero', () => {
    expect(processingTimeRows([pair('a', { processingMinutes: 0 })])[0]).toMatchObject({ share: 0, value: '<1 min' });
  });

  it('treats a missing time from an older server as no data', () => {
    expect(processingTimeRows([pair('a', { processingMinutes: undefined })])).toEqual([]);
  });
});

describe('rangeLabel', () => {
  it('names each range', () => {
    const label = (preset: 'all' | 'today' | '7d' | 'custom', from = '', to = '') => rangeLabel({ preset, from, to });
    expect([label('all'), label('today'), label('7d')]).toEqual(['all time', 'today', 'last 7 days']);
    expect(label('custom', '2026-11-01', '2026-11-05')).toBe('2026-11-01 to 2026-11-05');
    expect(label('custom', '2026-11-01', '2026-11-01')).toBe('2026-11-01');
  });
});
