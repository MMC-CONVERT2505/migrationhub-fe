import { isoDay, parseIsoDay } from './dateRange';

export const RANGE_PRESETS = [
  { key: 'all', label: 'All time' },
  { key: 'today', label: 'Today' },
  { key: '7d', label: '7 days' },
  { key: '30d', label: '30 days' },
  { key: '90d', label: '90 days' },
  { key: 'custom', label: 'Custom' },
] as const;
export type RangePreset = (typeof RANGE_PRESETS)[number]['key'];

export interface DashboardFilter {
  preset: RangePreset;
  /** YYYY-MM-DD, custom only. */
  from: string;
  to: string;
  pairId: string;
}

export interface DashboardQuery {
  from?: string;
  to?: string;
  pairId?: string;
  tz?: string;
}

const DAYS: Partial<Record<RangePreset, number>> = { today: 1, '7d': 7, '30d': 30, '90d': 90 };

export function readFilter(params: URLSearchParams): DashboardFilter {
  const raw = params.get('range');
  return {
    preset: RANGE_PRESETS.some((p) => p.key === raw) ? (raw as RangePreset) : 'all',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    pairId: params.get('pair') ?? '',
  };
}

export function filterParams(f: DashboardFilter): Record<string, string> {
  return {
    ...(f.preset !== 'all' && { range: f.preset }),
    ...(f.preset === 'custom' && f.from && { from: f.from }),
    ...(f.preset === 'custom' && f.to && { to: f.to }),
    ...(f.pairId && { pair: f.pairId }),
  };
}

/** Local midnight of a YYYY-MM-DD, `plus` days later (calendar arithmetic, so DST days stay whole). */
const localMidnight = (d: Date, plus = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + plus);

/** What to ask the server for, in the viewer's own calendar days; `to` is exclusive. */
export function dashboardQuery(
  f: DashboardFilter,
  now: Date = new Date(),
  tz: string = Intl.DateTimeFormat().resolvedOptions().timeZone,
): { query: DashboardQuery; error?: undefined } | { query?: undefined; error: string } {
  const base: DashboardQuery = { ...(f.pairId && { pairId: f.pairId }), ...(tz && { tz }) };
  const range = (from: Date, to: Date) => ({ query: { ...base, from: from.toISOString(), to: to.toISOString() } });

  const days = DAYS[f.preset];
  if (days) return range(localMidnight(now, 1 - days), localMidnight(now, 1));
  if (f.preset !== 'custom') return { query: base };

  if (!f.from || !f.to) return { error: 'Select both a From and a To date.' };
  const from = parseIsoDay(f.from);
  const to = parseIsoDay(f.to);
  if (!from || !to) return { error: 'Enter valid dates.' };
  if (from > to) return { error: 'To date must not be before the From date.' };
  if (f.to > isoDay(now)) return { error: 'To date cannot be in the future.' };
  const local = (d: Date, plus = 0) => new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + plus);
  return range(local(from), local(to, 1));
}
