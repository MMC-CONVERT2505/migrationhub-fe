import { describe, expect, it } from 'vitest';
import type { AnalyticsPair } from '@/types/api';
import { outcomesFromPairs } from '../outcomes';

const pair = (id: string, completed: number, failed: number, total = completed + failed) =>
  ({ id, displayName: id, source: 'xero', destination: 'qbo', total, completed, inProgress: 0, pending: 0, failed }) as AnalyticsPair;

describe('outcomesFromPairs', () => {
  it('adds up the pairs and ranks them by completed', () => {
    const o = outcomesFromPairs([pair('a', 1, 1), pair('b', 3, 0)]);
    expect(o).toMatchObject({ completed: 4, failed: 1, total: 5, successRate: 80 });
    expect(o.byPair.map((p) => [p.id, p.successRate])).toEqual([['b', 100], ['a', 50]]);
  });

  it('is all zero with nothing to count', () => {
    expect(outcomesFromPairs([pair('a', 0, 0)])).toMatchObject({ total: 0, successRate: 0 });
    expect(outcomesFromPairs([]).byPair).toEqual([]);
  });
});
