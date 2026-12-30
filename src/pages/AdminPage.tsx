import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { MigrationTable } from '@/components/admin/MigrationTable';
import { ActivityFeed } from '@/components/admin/ActivityFeed';
import { DashboardFilters } from '@/components/admin/DashboardFilters';
import { PairMetricChart } from '@/components/admin/PairMetricChart';
import { BarChart } from '@/components/admin/Charts';
import type { SelectOption } from '@/components/admin/SearchableSelect';
import { analyticsService } from '@/api/admin';
import { adminMigrationsService } from '@/api/adminMigrations';
import { dashboardQuery, filterParams, readFilter, type DashboardFilter } from '@/utils/dashboardFilter';
import { outcomesFromPairs } from '@/utils/outcomes';
import { processingTimeRows, rangeLabel, successRateRows } from '@/utils/pairMetrics';
import type { ActivityItem, AnalyticsPair } from '@/types/api';

const ACTIVITY_KEY = 'mmc.admin.activityOpen';

const readActivityOpen = () => {
  try { return localStorage.getItem(ACTIVITY_KEY) !== '0'; } catch { return true; }
};

interface Stats {
  /** The filter these numbers belong to: numbers for another filter are never shown. */
  key: string;
  pairs: AnalyticsPair[] | null;
}

const NO_STATS: Stats = { key: '', pairs: null };

const AdminDashboard: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const filter = readFilter(params);
  const { error: filterError } = dashboardQuery(filter);
  const filterKey = new URLSearchParams(filterParams(filter)).toString();
  const setFilter = (next: DashboardFilter) => setParams(filterParams(next), { replace: true });

  const [stats, setStats] = useState<Stats>(NO_STATS);
  const [failed, setFailed] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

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

  // Every chart and the table come from the pair rows, refreshed every 30 s.
  useEffect(() => {
    if (filterError) return;
    let stale = false;
    const key = filterKey;
    setFailed(false);
    const load = () => {
      // Rebuilt each time so "today" moves on past midnight.
      const { query } = dashboardQuery(readFilter(new URLSearchParams(key)));
      if (!query) return;
      analyticsService.getPairs(query).then(
        ({ pairs }) => {
          if (stale) return;
          setStats({ key, pairs });
          setFailed(false);
          setLastUpdated(new Date());
        },
        () => { if (!stale) setFailed(true); },
      );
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

  const { pairs } = stats.key === filterKey ? stats : NO_STATS;
  const failing = (failed && !filterError) || activityFailed;
  const loading = !pairs;
  const outcomes = pairs ? outcomesFromPairs(pairs) : null;
  const period = rangeLabel(filter);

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

      {filterError ? null : failed && !pairs ? (
        <div role="alert" className="mb-5 px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          Could not load the migration numbers. Trying again every 30 seconds.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
            <PairMetricChart
              title="Migration Success Rate"
              subtitle={`Completed out of all migrations created, ${period}`}
              rows={successRateRows(pairs ?? [])}
              loading={loading}
              emptyText="No migrations were created for this selection."
            />
            <PairMetricChart
              title="Migration Processing Time"
              subtitle={`Average time from start to completion, migrations created ${period}`}
              rows={processingTimeRows(pairs ?? [])}
              loading={loading}
              emptyText="No migrations have finished for this selection."
            />
          </div>
          <div className="mb-5">
            <MigrationTable pairs={pairs ?? []} loading={loading} />
          </div>
          <div className="mb-5">
            <BarChart outcomes={outcomes} loading={loading} />
          </div>
        </>
      )}

      <ActivityFeed items={activity} loading={activityLoading} open={activityOpen} onToggle={toggleActivity} />
    </motion.div>
  );
};

export default AdminDashboard;
