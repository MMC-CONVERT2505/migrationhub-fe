import type { AnalyticsPair } from '@/types/api';
import { formatNumber, formatPercent } from '@/utils/format';
import { formatMinutes } from '@/utils/migrationTime';
import { RANGE_PRESETS, type DashboardFilter } from '@/utils/dashboardFilter';

export interface MetricRow {
  id: string;
  label: string;
  /** Bar length, 0-100. */
  share: number;
  value: string;
  detail?: string;
}

/** Success rate per pair, best first. Pairs with no migrations have no rate, so they are left out, not shown as 0%. */
export const successRateRows = (pairs: AnalyticsPair[]): MetricRow[] =>
  pairs
    .filter((p) => p.total > 0)
    .sort((a, b) => b.successRate - a.successRate || b.total - a.total)
    .map((p) => ({
      id: p.id,
      label: p.displayName,
      share: Math.min(100, Math.max(0, p.successRate)),
      value: formatPercent(p.successRate),
      detail: `${formatNumber(p.completed)} of ${formatNumber(p.total)}`,
    }));

/** Average processing time per pair, slowest first. Null means nothing has finished; 0 is a real time under a minute. */
export const processingTimeRows = (pairs: AnalyticsPair[]): MetricRow[] => {
  const timed = pairs.flatMap((p) => (p.processingMinutes == null ? [] : [{ p, minutes: p.processingMinutes }]));
  const max = Math.max(1, ...timed.map((t) => t.minutes));
  return timed
    .sort((a, b) => b.minutes - a.minutes)
    .map(({ p, minutes }) => ({ id: p.id, label: p.displayName, share: (minutes / max) * 100, value: formatMinutes(minutes) }));
};

/** The selected dates in words, for chart subtitles. */
export function rangeLabel({ preset, from, to }: Pick<DashboardFilter, 'preset' | 'from' | 'to'>): string {
  if (preset === 'all') return 'all time';
  if (preset === 'today') return 'today';
  if (preset === 'custom') return from === to ? from : `${from} to ${to}`;
  return `last ${RANGE_PRESETS.find((p) => p.key === preset)?.label}`;
}
