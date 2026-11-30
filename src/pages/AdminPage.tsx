import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { KPICards } from '@/components/admin/KPICards';
import { MigrationTable } from '@/components/admin/MigrationTable';
import { ActivityFeed } from '@/components/admin/ActivityFeed';
import { DashboardFilters } from '@/components/admin/DashboardFilters';
import { NeedsAttention } from '@/components/admin/NeedsAttention';
import { TrendChart } from '@/components/admin/TrendChart';
import { BarChart, DonutChart } from '@/components/admin/Charts';
import type { SelectOption } from '@/components/admin/SearchableSelect';
import { analyticsService } from '@/api/admin';
import { adminMigrationsService } from '@/api/adminMigrations';
import { dashboardQuery, filterParams, readFilter, type DashboardFilter } from '@/utils/dashboardFilter';
import { outcomesFromPairs } from '@/utils/outcomes';
import type { ActivityItem, AnalyticsAttention, AnalyticsPair, AnalyticsSummary, AnalyticsTrend } from '@/types/api';

const ACTIVITY_KEY = 'mmc.admin.activityOpen';

const readActivityOpen = () => {
  try { return localStorage.getItem(ACTIVITY_KEY) !== '0'; } catch { return true; }
};

interface Stats {
  /** The filter these numbers belong to: numbers for another filter are never shown. */
  key: string;
  summary: AnalyticsSummary | null;
  pairs: AnalyticsPair[] | null;
  trend: AnalyticsTrend | null;
}

const NO_STATS: Stats = { key: '', summary: null, pairs: null, trend: null };
const NO_FAILURES = { numbers: false, trend: false };

const AdminDashboard: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const filter = readFilter(params);
  const { error: filterError } = dashboardQuery(filter);
  const filterKey = new URLSearchParams(filterParams(filter)).toString();
  const setFilter = (next: DashboardFilter) => setParams(filterParams(next), { replace: true });

  const [stats, setStats] = useState<Stats>(NO_STATS);
  const [failed, setFailed] = useState(NO_FAILURES);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const [attention, setAttention] = useState<{ pairId: string; data: AnalyticsAttention } | null>(null);
  const [attentionFailed, setAttentionFailed] = useState(false);

  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [activityLoading, setActivityLoading] = useState(true);
  const [activityFailed, setActivityFailed] = useState(false);
  const [activityOpen, setActivityOpen] = useState(readActivityOpen);

  const [pairOptions, setPairOptions] = useState<SelectOption[]>([]);
  const [pairsLoading, setPairsLoading] = useState(true);
  const [pairsError, setPairsError] = useState('');
  const [pairsReload, setPairsReload] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    setPairsLoading(true);
    setPairsError('');
    adminMigrationsService
      .pairOptions(ctrl.signal)
      .then((r) => {
        setPairOptions(r.map((p) => ({ value: p.id, label: p.displayName || `${p.source} → ${p.destination}`, hint: p.isActive ? null : 'Inactive' })));
        setPairsLoading(false);
      })
      .catch(() => {
        if (ctrl.signal.aborted) return;
        setPairsError('Could not load the pairs.');
        setPairsLoading(false);
      });
    return () => ctrl.abort();
  }, [pairsReload]);

  // The backlog depends on the pair only, so an unfinished date range never hides it.
  useEffect(() => {
    let stale = false;
    const pairId = filter.pairId;
    setAttentionFailed(false);
    const load = () =>
      analyticsService.getAttention(pairId || undefined).then(
        (data) => { if (!stale) { setAttention({ pairId, data }); setAttentionFailed(false); } },
        () => { if (!stale) setAttentionFailed(true); },
      );
    load();
    const timer = setInterval(load, 30_000);
    return () => { stale = true; clearInterval(timer); };
  }, [filter.pairId]);

  // KPIs, table and trend refresh every 30 s. Each part fails on its own.
  useEffect(() => {
    if (filterError) return;
    let stale = false;
    const key = filterKey;
    setFailed(NO_FAILURES);
    const load = () => {
      // Rebuilt each time so "today" moves on past midnight.
      const { query } = dashboardQuery(readFilter(new URLSearchParams(key)));
      if (!query) return;
      const apply = (part: keyof typeof NO_FAILURES, request: Promise<Partial<Stats>>) =>
        request.then(
          (data) => {
            if (stale) return;
            setStats((s) => ({ ...(s.key === key ? s : NO_STATS), ...data, key }));
            setFailed((f) => ({ ...f, [part]: false }));
            if (part === 'numbers') setLastUpdated(new Date());
          },
          () => { if (!stale) setFailed((f) => ({ ...f, [part]: true })); },
        );
      apply('numbers', Promise.all([analyticsService.getSummary(query), analyticsService.getPairs(query)])
        .then(([summary, pairs]) => ({ summary, pairs: pairs.pairs })));
      apply('trend', analyticsService.getTrend(query).then((trend) => ({ trend })));
    };
    load();
    const timer = setInterval(load, 30_000);
    return () => { stale = true; clearInterval(timer); };
  }, [filterKey, filterError]);

  // Activity refreshes every 10 s, only while it is on screen.
  useEffect(() => {
    if (!activityOpen) { setActivityFailed(false); return; }
    const load = () =>
      analyticsService.getActivity(20).then(
        (r) => { setActivity(r.items); setActivityFailed(false); },
        () => setActivityFailed(true),
      ).finally(() => setActivityLoading(false));
    load();
    const timer = setInterval(load, 10_000);
    return () => clearInterval(timer);
  }, [activityOpen]);

  const toggleActivity = () => {
    const next = !activityOpen;
    setActivityOpen(next);
    try { localStorage.setItem(ACTIVITY_KEY, next ? '1' : '0'); } catch { /* private window */ }
  };

  const current = stats.key === filterKey ? stats : NO_STATS;
  const failing = failed.numbers || failed.trend || attentionFailed || activityFailed;
  const loadingNumbers = !current.summary && !failed.numbers && !filterError;
  const outcomes = current.pairs ? outcomesFromPairs(current.pairs) : null;

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
      <div className="flex items-start justify-between mb-4">
        <div>
          <h1 className="text-2xl font-bold text-text-primary tracking-tight">Migration Dashboard</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Overview of migration activity
            {lastUpdated && ` · Updated ${lastUpdated.toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`}
          </p>
        </div>
        {failing ? (
          <div role="status" className="flex items-center gap-1.5 text-xs font-medium text-amber-700 mt-1">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 inline-block" />
            Refresh failing, data may be out of date. Retrying…
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-xs font-medium text-green-600 mt-1">
            <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse inline-block" />
            Live
          </div>
        )}
      </div>

      <DashboardFilters
        filter={filter}
        onChange={setFilter}
        pairs={pairOptions}
        pairsLoading={pairsLoading}
        pairsError={pairsError}
        onRetryPairs={() => setPairsReload((n) => n + 1)}
        error={filterError}
      />

      <NeedsAttention data={attention?.pairId === filter.pairId ? attention.data : null} failed={attentionFailed} pairId={filter.pairId} />

      {!filterError && (
        <>
          <KPICards data={current.summary} loading={loadingNumbers} />
          <TrendChart trend={current.trend} failed={failed.trend} />
          <div className="mb-5">
            <MigrationTable pairs={current.pairs ?? []} loading={loadingNumbers} />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
            <BarChart outcomes={outcomes} loading={loadingNumbers} />
            <DonutChart outcomes={outcomes} loading={loadingNumbers} />
          </div>
        </>
      )}

      <ActivityFeed items={activity} loading={activityLoading} open={activityOpen} onToggle={toggleActivity} />
    </motion.div>
  );
};

export default AdminDashboard;
