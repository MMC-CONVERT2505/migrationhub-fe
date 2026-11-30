import type { AnalyticsOutcomes, AnalyticsPair } from '@/types/api';

const rate = (completed: number, total: number) => (total ? Math.round((completed / total) * 1000) / 10 : 0);

/** The two outcome charts, built from the (already filtered) pair rows so they always match the table. */
export function outcomesFromPairs(pairs: AnalyticsPair[]): AnalyticsOutcomes {
  const sum = (key: 'completed' | 'inProgress' | 'pending' | 'failed') => pairs.reduce((n, p) => n + p[key], 0);
  const completed = sum('completed');
  const inProgress = sum('inProgress');
  const pending = sum('pending');
  const failed = sum('failed');
  const total = completed + inProgress + pending + failed;
  return {
    completed,
    inProgress,
    pending,
    failed,
    total,
    successRate: rate(completed, total),
    byPair: pairs
      .map(({ id, displayName, source, destination, completed: done, total: all }) => ({ id, displayName, source, destination, completed: done, successRate: rate(done, all) }))
      .sort((a, b) => b.completed - a.completed),
  };
}
