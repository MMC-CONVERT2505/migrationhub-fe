import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { usePermissions } from '@/hooks/usePermissions';
import { motion } from 'framer-motion';
import {
  ORDER_SOURCE_LABEL,
  orderSourceLabel,
  adminMigrationsService,
  type AdminMigrationListItem,
  type OperatorOption,
  type PairOption,
  ATTENTION_LABEL,
  runnerRoleLabel,
  isNamedRunner,
} from '@/api/adminMigrations';
import { ApiError } from '@/api/client';
import { statusMeta } from '@/constants/migrationStatus';
import { Pagination } from '@/components/admin/Pagination';
import { SearchableSelect, type SelectOption } from '@/components/admin/SearchableSelect';
import { clampSkip } from '@/utils/pagination';
import { groupFor, PAGE_SIZE, pageForSkip, patchListParams, readListFilters, type ListPatch, type MigrationTab } from '@/utils/migrationListFilters';
import { formatDuration, formatRecords, type RecordsTone } from '@/utils/migrationTime';

const COLUMNS = ['Migration', 'Customer', 'Order source', 'Migration runner', 'Status', 'Progress', 'Duration', 'Records', 'Created', ''];
const COLUMN_HINT: Record<string, string> = {
  Duration: 'Migration run time, start to completion',
  Records: 'Migrated / total records. Hover a cell for details.\n~ = estimated from the error log.',
};
const TONE_CLASS: Record<RecordsTone, string> = {
  danger: 'bg-red-50 text-red-700 ring-red-200',
  warning: 'bg-amber-50 text-amber-700 ring-amber-200',
  success: 'bg-green-50 text-green-700 ring-green-200',
};
import { DateRangeFilter, type DateSelection } from '@/components/admin/DateRangeFilter';
import { dashboardQuery, filterParams, readFilter } from '@/utils/dashboardFilter';

/** The server's cap: high enough to list the whole Operation Team without typing. */
const OPERATOR_LIMIT = 200;

const TABS: { key: MigrationTab; label: string; hint: string }[] = [
  { key: 'migrations', label: 'Migrations', hint: 'Running, partial success, completed and failed migrations' },
  { key: 'partial_success', label: 'Partial success', hint: 'Finished with some records not migrated' },
  { key: 'completed', label: 'Completed', hint: 'Completed, including those under review' },
  { key: 'running', label: 'Running', hint: 'Submitting, queued or running' },
  { key: 'failed', label: 'Failed', hint: 'Failed or cancelled' },
  { key: 'draft', label: 'Draft & other', hint: 'Not started yet: drafts, payment, sign-in and data count steps' },
];

const operatorToOption = (o: OperatorOption): SelectOption => ({ value: String(o.id), label: o.name, hint: o.email });
const pairToOption = (p: PairOption): SelectOption => ({
  value: p.id,
  label: p.displayName || `${p.source} → ${p.destination}`,
  hint: p.isActive ? null : 'Inactive',
});

const MigrationsPage: React.FC = () => {
  const { ownOnly } = usePermissions();
  const navigate = useNavigate();
  const location = useLocation();
  // The URL is the single source of truth for every filter and the page, so the list survives a
  // visit to a migration's details (browser Back or the page's own back link), a refresh and a shared link.
  const [params, setParams] = useSearchParams();
  const filters = readListFilters(params);
  const { tab, source, attention, skip, search: urlSearch } = filters;
  const update = useCallback(
    (patch: ListPatch) => setParams((prev) => patchListParams(prev, patch), { replace: true }),
    [setParams],
  );
  // Created-date filter, kept in the URL like the rest. The pair has its own control here.
  const date = readFilter(params);
  const dateError = dashboardQuery(date).error;
  const dateKey = new URLSearchParams(filterParams({ ...date, pairId: '' })).toString();
  const setDate = (next: DateSelection) => {
    setParams((prev) => {
      const out = patchListParams(prev, {});
      ['range', 'from', 'to'].forEach((key) => out.delete(key));
      Object.entries(filterParams({ ...next, pairId: '' })).forEach(([key, value]) => out.set(key, value));
      return out;
    }, { replace: true });
  };

  // The box keeps what is typed; the URL gets it after a pause, so each keystroke is not a request.
  const [search, setSearch] = useState(urlSearch);
  const lastWritten = useRef(urlSearch);
  useEffect(() => {
    const t = setTimeout(() => {
      const next = search.trim();
      if (next === lastWritten.current) return;
      lastWritten.current = next;
      update({ q: next });
    }, 350);
    return () => clearTimeout(t);
  }, [search, update]);
  // Browser Back/Forward or a link changed the URL under the box: follow it, but never fight typing.
  useEffect(() => {
    if (urlSearch === lastWritten.current) return;
    lastWritten.current = urlSearch;
    setSearch(urlSearch);
  }, [urlSearch]);

  // Runner (Operation Team member) and pair: the URL holds the id; the option supplies the label.
  // A picked option is remembered so the control still names it after the option lists change.
  const [picked, setPicked] = useState<Record<string, SelectOption>>({});
  const remember = (o: SelectOption | null) => { if (o) setPicked((prev) => ({ ...prev, [o.value]: o })); };
  const [operatorQuery, setOperatorQuery] = useState('');
  const [debouncedOperatorQuery, setDebouncedOperatorQuery] = useState('');
  const [operatorOptions, setOperatorOptions] = useState<SelectOption[]>([]);
  const [operatorsLoading, setOperatorsLoading] = useState(true);
  const [operatorsError, setOperatorsError] = useState('');
  const [operatorsReload, setOperatorsReload] = useState(0);
  const [pairOptions, setPairOptions] = useState<SelectOption[]>([]);
  const [pairsLoading, setPairsLoading] = useState(true);
  const [pairsError, setPairsError] = useState('');
  const [pairsReload, setPairsReload] = useState(0);
  const operator = filters.runnerId
    ? operatorOptions.find((o) => o.value === filters.runnerId) ?? picked[filters.runnerId] ?? { value: filters.runnerId, label: `Runner #${filters.runnerId}` }
    : null;
  const pair = filters.pairId
    ? pairOptions.find((o) => o.value === filters.pairId) ?? picked[filters.pairId] ?? { value: filters.pairId, label: 'Selected pair' }
    : null;

  const [rows, setRows] = useState<AdminMigrationListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedOperatorQuery(operatorQuery.trim()), 300);
    return () => clearTimeout(t);
  }, [operatorQuery]);

  // Operation Team options, searched on the server. Aborting drops out-of-order responses.
  useEffect(() => {
    const ctrl = new AbortController();
    setOperatorsLoading(true);
    setOperatorsError('');
    adminMigrationsService
      .operatorOptions({ search: debouncedOperatorQuery || undefined, take: OPERATOR_LIMIT }, ctrl.signal)
      .then((r) => { setOperatorOptions(r.map(operatorToOption)); setOperatorsLoading(false); })
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        setOperatorOptions([]);
        setOperatorsError(err instanceof ApiError ? err.message : 'Could not load the team.');
        setOperatorsLoading(false);
      });
    return () => ctrl.abort();
  }, [debouncedOperatorQuery, operatorsReload]);

  useEffect(() => {
    const ctrl = new AbortController();
    setPairsLoading(true);
    setPairsError('');
    adminMigrationsService
      .pairOptions(ctrl.signal)
      .then((r) => { setPairOptions(r.map(pairToOption)); setPairsLoading(false); })
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        setPairsError(err instanceof ApiError ? err.message : 'Could not load the pairs.');
        setPairsLoading(false);
      });
    return () => ctrl.abort();
  }, [pairsReload]);

  const hasFilters = date.preset !== 'all' || tab !== 'migrations' || source !== 'all' || !!urlSearch || !!search || !!operator || !!pair || !!attention;
  const clearFilters = () => { lastWritten.current = ''; setSearch(''); setParams({}, { replace: true }); };

  // Only the latest list request may write state: a slow earlier one must not overwrite newer filters.
  const latestLoad = useRef(0);
  const load = useCallback(async () => {
    const request = ++latestLoad.current;
    // Built here so "today" is right even if the page was left open past midnight.
    const { query: range } = dashboardQuery(readFilter(new URLSearchParams(dateKey)));
    if (!range) {
      // An unfinished custom range: show nothing rather than rows it doesn't describe.
      setRows([]);
      setTotal(0);
      setError('');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await adminMigrationsService.list({
        from: range.from,
        to: range.to,
        group: groupFor({ tab, attention }),
        orderSource: source === 'all' ? undefined : source,
        search: urlSearch || undefined,
        operatorId: filters.runnerId ? Number(filters.runnerId) : undefined,
        migrationPairId: filters.pairId,
        attention,
        skip,
        take: PAGE_SIZE,
      });
      if (request !== latestLoad.current) return;
      setRows(res.data);
      setTotal(res.total);
      // The list can shrink under us: never sit on a page past the end.
      const safeSkip = clampSkip(skip, res.total, PAGE_SIZE);
      if (safeSkip !== skip) update({ page: pageForSkip(safeSkip) });
    } catch (err) {
      if (request !== latestLoad.current) return;
      setRows([]);
      setTotal(0);
      setError(err instanceof ApiError ? err.message : 'Failed to load migrations.');
    } finally {
      if (request === latestLoad.current) setLoading(false);
    }
  }, [tab, source, skip, urlSearch, filters.runnerId, filters.pairId, attention, dateKey, update]);

  useEffect(() => { load(); }, [load]);


  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-text-primary tracking-tight">Migrations</h1>
        <p className="mt-1 text-sm text-text-secondary">
          Track every migration across the platform and drill into its progress and logs
        </p>
      </div>

      {error && (
        <div role="alert" className="mb-4 px-4 py-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2.5">
          <svg className="w-4 h-4 text-red-500 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
          </svg>
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}

      {/* No overflow-hidden: it would cut off the filter dropdowns when the table is short. */}
      <div className="bg-white border border-border rounded-xl shadow-card">
        {/* Toolbar */}
        <div className="px-5 py-4 border-b border-border bg-bg-light rounded-t-xl flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-text-primary">{tab === 'draft' ? 'Drafts and other statuses' : 'Migrations'}</h3>
            <p className="text-xs text-text-secondary mt-0.5">
              {total > 0 ? `${total} ${total === 1 ? 'migration' : 'migrations'}` : 'No migrations'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {attention && (
              <button
                onClick={() => update({ attention: undefined })}
                aria-label={`Remove filter: ${ATTENTION_LABEL[attention]}`}
                className="px-3 py-1 text-xs font-semibold rounded-full bg-amber-100 text-amber-800 hover:bg-amber-200 transition-colors"
              >
                Needs attention: {ATTENTION_LABEL[attention]} ✕
              </button>
            )}
            <div className="relative">
              <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-tertiary" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z" />
              </svg>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ID, name, email, entity"
                className="w-56 pl-8 pr-7 py-1.5 text-xs rounded-lg border border-border bg-white text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-text-secondary hover:text-text-primary"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>
            {!ownOnly && <SearchableSelect
              label="Migration runner"
              allLabel="All runners"
              searchPlaceholder="Search name or email"
              options={operatorOptions}
              selected={operator}
              onSelect={(o) => { remember(o); update({ runner: o?.value }); }}
              onSearch={setOperatorQuery}
              // Also "loading" while the typed text has not been sent yet: the listed names are still the old ones.
              loading={operatorsLoading || operatorQuery.trim() !== debouncedOperatorQuery}
              footnote={operatorOptions.length >= OPERATOR_LIMIT ? `Showing the first ${OPERATOR_LIMIT}. Search to find others.` : undefined}
              error={operatorsError}
              onRetry={() => setOperatorsReload((n) => n + 1)}
            />}
            <SearchableSelect
              label="Migration pair"
              allLabel="All pairs"
              searchPlaceholder="Search pair"
              options={pairOptions}
              selected={pair}
              onSelect={(o) => { remember(o); update({ pair: o?.value }); }}
              loading={pairsLoading}
              error={pairsError}
              onRetry={() => setPairsReload((n) => n + 1)}
            />
            <select
              value={source}
              onChange={(e) => update({ source: e.target.value })}
              aria-label="Filter by order source"
              className="px-2.5 py-1.5 text-xs rounded-lg border border-border bg-white text-text-primary focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            >
              <option value="all">All sources</option>
              <option value="MIGRATION_HUB">{ORDER_SOURCE_LABEL.MIGRATION_HUB}</option>
              <option value="APP_STORE">{ORDER_SOURCE_LABEL.APP_STORE}</option>
            </select>
            <div role="group" aria-label="Status" className="flex flex-wrap gap-2">
            {TABS.map((t) => {
              // An attention filter overrides the default tab, so that tab is not what is shown.
              const active = tab === t.key && !(attention && t.key === 'migrations');
              return (
              <button
                key={t.key}
                title={t.hint}
                aria-pressed={active}
                onClick={() => update(t.key === 'migrations' ? { tab: t.key, attention: undefined } : { tab: t.key })}
                className={`px-3 py-1 text-xs font-semibold rounded-full transition-colors ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'bg-bg-light text-text-secondary hover:text-text-primary border border-border'
                }`}
              >
                {t.label}
              </button>
              );
            })}
            </div>
            {hasFilters && (
              <button onClick={clearFilters} className="px-2 py-1 text-xs font-semibold text-blue-600 hover:underline">
                Clear filters
              </button>
            )}
          </div>
        </div>

        <div className="px-5 py-3 border-b border-border flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-text-secondary mr-1">Created</span>
          <DateRangeFilter value={date} onChange={setDate} label="Created date" />
          {dateError && <p role="alert" className="text-xs text-red-600">{dateError}</p>}
        </div>

        {/* Table */}
        <div className="admin-scroll">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                {COLUMNS.map((h) => (
                  <th
                    key={h}
                    title={COLUMN_HINT[h]}
                    className="text-left px-4 py-3 text-xs font-semibold text-text-secondary uppercase tracking-wide whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array(6).fill(null).map((_, i) => (
                  <tr key={i}>
                    {COLUMNS.map((__, j) => (
                      <td key={j} className="px-4 py-3"><div className="h-3 bg-bg-lighter rounded animate-pulse w-20" /></td>
                    ))}
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={COLUMNS.length} className="text-center py-10 text-sm text-text-secondary">
                    {dateError ? 'Complete the date range to see results' : urlSearch
                      ? `No migrations match “${urlSearch}”`
                      : hasFilters ? 'No migrations match the selected filters' : 'No migrations to show'}
                    {!dateError && !error && urlSearch && (
                      <button
                        onClick={() => update({ tab: tab === 'draft' ? 'migrations' : 'draft', attention: undefined })}
                        className="block mx-auto mt-2 text-xs font-semibold text-blue-600 hover:underline"
                      >
                        {tab === 'draft' ? 'Search in Migrations' : 'Search in Draft & other'}
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                rows.map((m) => {
                  const meta = statusMeta(m.status);
                  const records = formatRecords(m);
                  return (
                    <tr key={m.id} className="hover:bg-bg-light/50 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs text-text-secondary">#{m.id}</div>
                        <div className="font-medium text-text-primary">
                          {m.migrationPair.source.toUpperCase()} → {m.migrationPair.destination.toUpperCase()}
                        </div>
                      </td>
                      <td className="px-4 py-3 max-w-[200px]">
                        {m.customer.name || m.customer.email || m.customer.entityName ? (
                          <>
                            <div className="text-text-primary text-xs font-medium truncate" title={m.customer.name ?? ''}>
                              {m.customer.name ?? m.customer.email}
                            </div>
                            <div className="text-text-secondary text-[11px] truncate" title={[m.customer.entityName, m.customer.email].filter(Boolean).join(' · ')}>
                              {m.customer.name
                                ? [m.customer.entityName, m.customer.email].filter(Boolean).join(' · ')
                                : m.customer.entityName ?? ''}
                            </div>
                          </>
                        ) : (
                          <span className="text-text-secondary text-xs">Anonymous</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${
                            m.orderSource === 'APP_STORE'
                              ? 'bg-purple-50 text-purple-700'
                              : 'bg-gray-100 text-text-secondary'
                          }`}
                        >
                          {orderSourceLabel(m)}
                        </span>
                      </td>
                      <td className="px-4 py-3 max-w-[180px]">
                        {isNamedRunner(m.runner) ? (
                          <>
                            <div className="text-text-primary text-xs font-medium truncate" title={m.runner.name}>
                              {m.runner.name}
                            </div>
                            <div className="text-text-secondary text-[11px] truncate" title={m.runner.email ?? ''}>
                              {runnerRoleLabel(m.runner)}{m.runner.removed ? ' · removed' : ''}
                            </div>
                          </>
                        ) : (
                          <span className="text-text-secondary text-xs">Customer</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${meta.className}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 w-40">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 bg-bg-lighter rounded-full overflow-hidden min-w-[64px]">
                            <div className="h-full bg-blue-600 rounded-full transition-all" style={{ width: `${m.progress}%` }} />
                          </div>
                          <span className="text-xs text-text-secondary tabular-nums w-8 text-right">{m.progress}%</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-text-secondary whitespace-nowrap">
                        {formatDuration(m)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="inline-flex flex-col items-start gap-1 cursor-help" title={records.title}>
                          <span
                            className={`font-mono text-xs tabular-nums ${
                              records.main === '—' ? 'text-text-secondary' : 'font-semibold text-text-primary'
                            }`}
                          >
                            {records.main}
                          </span>
                          {records.badge && (
                            <span
                              className={`px-1.5 py-px rounded-full text-[10px] font-semibold leading-4 ring-1 ring-inset ${TONE_CLASS[records.badge.tone]}`}
                              aria-label={records.badge.label}
                            >
                              {records.badge.text}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-text-secondary whitespace-nowrap">
                        {new Date(m.createdAt).toLocaleString('en-AU', { dateStyle: 'short', timeStyle: 'short' })}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => navigate(`/admin/migrations/${m.id}`, { state: { from: location.search } })}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-border text-text-secondary hover:text-text-primary hover:border-border-medium transition-colors"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Rounds the footer's background to match the card. */}
        <div className="overflow-hidden rounded-b-xl">
          <Pagination skip={skip} size={PAGE_SIZE} total={total} noun="migrations" disabled={loading} onSkipChange={(next) => update({ page: pageForSkip(next) })} />
        </div>
      </div>
    </motion.div>
  );
};

export default MigrationsPage;
