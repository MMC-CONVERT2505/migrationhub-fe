import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ApiError } from '@/api/client';
import {
  useCasesService,
  type UseCase,
  type UseCaseModuleDetail,
  type UseCaseModuleSummary,
  type UseCasePair,
  type UseCaseStatus,
} from '@/api/useCases';
import { usePermissions } from '@/hooks/usePermissions';
import { Modal } from '@/components/admin/Modal';
import {
  ModuleDialog,
  STATUS_LABEL,
  STATUS_STYLE,
  StatusOptions,
  UseCaseDialog,
  fieldClass,
} from '@/components/admin/UseCaseForms';

const message = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

const Badge: React.FC<{ label: string; status: UseCaseStatus }> = ({ label, status }) => (
  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${STATUS_STYLE[status]}`}>
    {label}: {STATUS_LABEL[status]}
  </span>
);

const smallButton = 'px-2.5 py-1 text-xs font-medium border border-border rounded-md text-text-secondary hover:bg-bg-light';

const Progress: React.FC<{ done: number; total: number }> = ({ done, total }) => (
  <span className="block h-1.5 rounded-full bg-gray-200 overflow-hidden" aria-hidden="true">
    <span className="block h-full bg-green-500" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
  </span>
);

const Stat: React.FC<{ label: string; value: React.ReactNode; tone?: string }> = ({ label, value, tone = 'text-text-primary' }) => (
  <div className="flex items-baseline gap-1.5 whitespace-nowrap">
    <span className={`text-lg font-bold ${tone}`}>{value}</span>
    <span className="text-xs text-text-secondary">{label}</span>
  </div>
);

type Dialog =
  | { kind: 'module'; edit: boolean }
  | { kind: 'case'; useCase?: UseCase }
  | { kind: 'delete-case'; useCase: UseCase }
  | { kind: 'delete-module' }
  | null;

/** The pairs a universal case lives in (each with its own status), and a way to give another pair its own row. */
const UniversalPairs: React.FC<{ useCase: UseCase; pairs: UseCasePair[]; canWrite: boolean; onChanged: () => void }> = ({ useCase, pairs, canWrite, onChanged }) => {
  const [rows, setRows] = useState<Awaited<ReturnType<typeof useCasesService.universalRows>> | null>(null);
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const loadRows = () => useCasesService.universalRows(useCase.id).then(setRows).catch((e) => setErr(message(e, 'Could not load the pairs.')));
  const free = pairs.filter((p) => !rows?.some((r) => r.pairId === p.id));
  const adopt = async () => {
    if (!target || busy) return;
    setBusy(true);
    setErr('');
    try {
      await useCasesService.adopt(useCase.id, target);
      setTarget('');
      await loadRows();
      onChanged();
    } catch (e) {
      setErr(message(e, 'Could not add to that pair.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className="mt-2 text-xs text-text-secondary" onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && !rows && void loadRows()}>
      <summary className="cursor-pointer font-semibold text-indigo-700">Universal: pairs using this case</summary>
      {rows && (
        <ul className="mt-1 space-y-0.5">
          {rows.map((r) => (
            <li key={r.id}>{r.pair} · {r.module} · <span className="font-semibold">{r.status}</span></li>
          ))}
        </ul>
      )}
      {canWrite && rows && free.length > 0 && (
        <div className="mt-2 flex items-center gap-2">
          <select aria-label="Pair to add" value={target} onChange={(e) => setTarget(e.target.value)} className="px-2 py-1 border border-border rounded-lg bg-white text-xs">
            <option value="">Add to another pair…</option>
            {free.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}
          </select>
          <button type="button" disabled={!target || busy} onClick={adopt} className="px-2.5 py-1 font-semibold rounded-lg border border-border bg-white hover:bg-bg-light disabled:opacity-50">
            {busy ? 'Adding…' : 'Add'}
          </button>
        </div>
      )}
      {err && <p role="alert" className="mt-1 text-red-600">{err}</p>}
    </details>
  );
};

const UseCasesPage: React.FC = () => {
  const { can } = usePermissions();
  const canWrite = can('use-case.write');
  const canDelete = can('use-case.delete');

  // Pair and module live in the URL, so a module can be linked and survives a reload.
  const [params, setParams] = useSearchParams();
  const pairId = params.get('pair') ?? '';
  const moduleId = params.get('module') ?? '';

  const [pairs, setPairs] = useState<UseCasePair[]>([]);
  const [modules, setModules] = useState<UseCaseModuleSummary[]>([]);
  const [detail, setDetail] = useState<UseCaseModuleDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);

  const [moduleSearch, setModuleSearch] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [criticalOnly, setCriticalOnly] = useState(false);
  const [kindFilter, setKindFilter] = useState<'' | 'Data' | 'Tech' | 'Universal'>('');
  const [showDeleted, setShowDeleted] = useState(false);

  // Only the newest request may fill the panel: fast clicking must not show an older module.
  const latest = useRef(0);

  const loadPairs = useCallback(async () => {
    try {
      const list = await useCasesService.pairs();
      setPairs(list);
      if (!list.length) setLoading(false);
    } catch (err) {
      setError(message(err, 'Failed to load migration pairs.'));
      setLoading(false);
    }
  }, []);

  // Choose a default only when the URL names no known pair; rewriting a good URL would loop.
  useEffect(() => {
    if (!pairs.length || pairs.some((p) => p.id === pairId)) return;
    const first = pairs.find((p) => p.moduleCount > 0) ?? pairs[0];
    setParams({ pair: first.id }, { replace: true });
  }, [pairs, pairId, setParams]);

  // Read at call time, so a reload started before a selection changed can't show the old one.
  const view = useRef({ pairId, moduleId, showDeleted });
  view.current = { pairId, moduleId, showDeleted };

  const load = useCallback(async () => {
    const { pairId, moduleId, showDeleted } = view.current;
    if (!pairId) return;
    const request = ++latest.current;
    try {
      const list = await useCasesService.modules(pairId);
      const selected = list.find((m) => m.id === moduleId) ?? list[0];
      const next = selected ? await useCasesService.module(selected.id, showDeleted) : null;
      if (request !== latest.current) return;
      setModules(list);
      setDetail(next);
    } catch (err) {
      if (request === latest.current) setError(message(err, 'Failed to load use cases.'));
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, []);

  useEffect(() => { void loadPairs(); }, [loadPairs]);
  useEffect(() => { void load(); }, [load, pairId, moduleId, showDeleted]);

  /** Run a change, then reload so counts and timestamps are current; a 409 therefore shows the newer data. */
  const act = async (action: () => Promise<unknown>, fallback: string) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(message(err, fallback));
    } finally {
      await load();
      setBusy(false);
    }
  };

  const select = (module: string) => { setError(''); setStatusFilter(''); setParams({ pair: pairId, module }); };

  const visibleModules = modules.filter((m) => m.name.toLowerCase().includes(moduleSearch.trim().toLowerCase()));

  const choosePair = (id: string) => {
    setLoading(true);
    setError('');
    setDetail(null);
    setModules([]);
    setModuleSearch('');
    setSearch('');
    setStatusFilter('');
    setParams({ pair: id });
  };

  const totals = modules.reduce(
    (sum, m) => ({
      total: sum.total + m.total,
      done: sum.done + m.done,
      bugs: sum.bugs + m.bugs,
      critical: sum.critical + m.openCritical,
    }),
    { total: 0, done: 0, bugs: 0, critical: 0 },
  );

  // One button per status present in this module, with its count.
  const statusCounts = useMemo(() => {
    const counts = new Map<UseCaseStatus, number>();
    (detail?.useCases ?? []).forEach((c) => {
      if (!c.deletedAt) counts.set(c.status, (counts.get(c.status) ?? 0) + 1);
    });
    return counts;
  }, [detail]);
  const liveCount = (detail?.useCases ?? []).filter((c) => !c.deletedAt).length;

  const pairOption = (p: UseCasePair) => (
    <option key={p.id} value={p.id}>
      {p.displayName}
      {p.environment !== 'PRODUCTION' ? ` (${p.environment})` : ''}
    </option>
  );

  const sections = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = (detail?.useCases ?? []).filter(
      (c) =>
        (!statusFilter || c.status === statusFilter) &&
        (!criticalOnly || c.isCritical) &&
        (!kindFilter || (kindFilter === 'Universal' ? !!c.isUniversal : c.errorType === kindFilter)) &&
        (!q || [c.reference, c.scenario, c.solution, c.exampleRef, c.comments].join(' ').toLowerCase().includes(q)),
    );
    const grouped = new Map<string, UseCase[]>();
    rows.forEach((c) => grouped.set(c.section ?? '', [...(grouped.get(c.section ?? '') ?? []), c]));
    return [...grouped.entries()];
  }, [detail, search, statusFilter, criticalOnly, kindFilter]);

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
      <div className="text-center mb-4">
        <h1 className="text-2xl font-bold text-text-primary tracking-tight">Use Cases</h1>
        <p className="mt-1 text-sm text-text-secondary">Choose a migration pair, then a module, to see its cases and edge cases</p>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3 mb-6 px-5 py-3 bg-white border-2 border-blue-600 rounded-2xl shadow-card">
        <label className="flex items-center gap-3 flex-1 min-w-[20rem] max-w-md">
          <span className="shrink-0 text-sm font-semibold text-text-primary">Migration pair</span>
          <select
            aria-label="Migration pair"
            className={`${fieldClass} min-w-0 font-semibold cursor-pointer`}
            value={pairId}
            onChange={(e) => choosePair(e.target.value)}
          >
            <optgroup label="Pairs with use cases">{pairs.filter((p) => p.moduleCount).map(pairOption)}</optgroup>
            <optgroup label="No use cases yet">{pairs.filter((p) => !p.moduleCount).map(pairOption)}</optgroup>
          </select>
        </label>
        {!loading && totals.total > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            <Stat label="Modules" value={modules.length} />
            <Stat label="Use cases" value={totals.total} />
            <div className="flex items-center gap-2">
              <Stat label="Done" value={`${Math.round((totals.done / totals.total) * 100)}%`} tone="text-green-700" />
              <span className="w-24"><Progress done={totals.done} total={totals.total} /></span>
            </div>
            <Stat label="Bugs" value={totals.bugs} tone={totals.bugs ? 'text-red-600' : undefined} />
            <Stat label="Critical open" value={totals.critical} tone={totals.critical ? 'text-amber-700' : undefined} />
          </div>
        )}
      </div>

      {error && (
        <div role="alert" className="mb-4 px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>
      )}

      {loading ? (
        <p className="text-sm text-text-secondary">Loading…</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[18rem_1fr] items-start">
          <div className="bg-white border border-border rounded-xl shadow-card p-3 space-y-2">
            <h3 className="text-sm font-semibold text-text-primary">Pick a module</h3>
            <input className={fieldClass} placeholder="Search modules" aria-label="Search modules" value={moduleSearch} onChange={(e) => setModuleSearch(e.target.value)} />
            {canWrite && pairId && (
              <button type="button" className="w-full px-3 py-2 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700" onClick={() => setDialog({ kind: 'module', edit: false })}>
                Add module
              </button>
            )}
            <ul className="max-h-[65vh] overflow-y-auto space-y-0.5">
              {visibleModules.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => select(m.id)}
                    aria-current={detail?.id === m.id}
                    className={`w-full text-left px-3 py-2 rounded-lg border-l-4 ${detail?.id === m.id ? 'bg-blue-50 border-blue-600' : 'border-transparent hover:bg-bg-light'}`}
                  >
                    <span className="block text-sm font-medium text-text-primary">{m.name}</span>
                    {m.total > 0 && <span className="block my-1"><Progress done={m.done} total={m.total} /></span>}
                    <span className="block text-xs text-text-secondary">
                      {m.total ? `${m.done}/${m.total} done` : 'No use cases'}
                      {m.bugs > 0 && <span className="text-red-600"> · {m.bugs} bug</span>}
                      {m.openCritical > 0 && <span className="text-amber-700"> · {m.openCritical} critical open</span>}
                    </span>
                  </button>
                </li>
              ))}
              {!visibleModules.length && <li className="px-3 py-4 text-sm text-text-secondary">No modules found.</li>}
            </ul>
          </div>

          {detail ? (
            <div className="space-y-3 min-w-0">
              <div className="bg-white border border-border rounded-xl shadow-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold text-text-primary">{detail.name}</h2>
                  <div className="flex gap-2">
                    {canWrite && <button type="button" className={smallButton} onClick={() => setDialog({ kind: 'module', edit: true })}>Edit module</button>}
                    {canDelete && <button type="button" className={smallButton} onClick={() => setDialog({ kind: 'delete-module' })}>Delete module</button>}
                    {canWrite && (
                      <button type="button" className="px-3 py-1 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700" onClick={() => setDialog({ kind: 'case' })}>
                        Add use case
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 mt-2">
                  <Badge label="Development" status={detail.devStatus} />
                  <Badge label="UAT" status={detail.uatStatus} />
                </div>
                {detail.notes && <p className="mt-2 text-sm text-text-secondary whitespace-pre-line">{detail.notes}</p>}
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-text-primary">Review use cases</h3>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by status">
                  {[{ value: '', label: 'All', count: liveCount }, ...[...statusCounts].map(([value, count]) => ({ value: value as string, label: STATUS_LABEL[value], count }))].map((f) => (
                    <button
                      key={f.value || 'all'}
                      type="button"
                      aria-pressed={statusFilter === f.value}
                      onClick={() => setStatusFilter(f.value)}
                      className={`px-3 py-1.5 rounded-full text-sm font-medium border ${statusFilter === f.value ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-border text-text-secondary hover:bg-bg-light'}`}
                    >
                      {f.label} ({f.count})
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex-1 min-w-[12rem]">
                    <input className={fieldClass} placeholder="Search use cases" aria-label="Search use cases" value={search} onChange={(e) => setSearch(e.target.value)} />
                  </div>
                  <select
                    aria-label="Filter by error kind"
                    value={kindFilter}
                    onChange={(e) => setKindFilter(e.target.value as typeof kindFilter)}
                    className="px-2 py-1.5 border border-border rounded-lg bg-white text-sm text-text-secondary"
                  >
                    <option value="">All kinds</option>
                    <option value="Data">Data errors</option>
                    <option value="Tech">Tech errors</option>
                    <option value="Universal">Universal</option>
                  </select>
                  <label className="flex items-center gap-1.5 text-sm text-text-secondary">
                    <input type="checkbox" checked={criticalOnly} onChange={(e) => setCriticalOnly(e.target.checked)} /> Critical only
                  </label>
                  <label className="flex items-center gap-1.5 text-sm text-text-secondary">
                    <input type="checkbox" checked={showDeleted} onChange={(e) => setShowDeleted(e.target.checked)} /> Show deleted
                  </label>
                </div>
              </div>

              {!sections.length && (
                <p className="bg-white border border-border rounded-xl p-6 text-sm text-text-secondary">
                  {detail.useCases.length ? 'No use cases match these filters.' : 'No use cases yet for this module.'}
                </p>
              )}

              {sections.map(([section, rows]) => (
                <section key={section || 'general'} className="space-y-2">
                  {section && <h3 className="text-xs font-bold uppercase tracking-wide text-text-secondary">{section}</h3>}
                  {rows.map((c) => (
                    <article key={c.id} className={`bg-white border rounded-xl shadow-card p-4 ${c.isCritical ? 'border-amber-300' : 'border-border'} ${c.deletedAt ? 'opacity-60' : ''}`}>
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-sm font-medium text-text-primary break-words min-w-0">
                          {c.reference && <span className="text-text-secondary mr-2">{c.reference}</span>}
                          {c.scenario}
                        </p>
                        {c.isCritical && <span className="shrink-0 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700">Critical</span>}
                      </div>
                      {(c.errorType || c.isUniversal || c.functionId || c.fieldPath) && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                          {c.errorType && <span className={`px-2 py-0.5 rounded-full font-semibold ${c.errorType === 'Data' ? 'bg-purple-50 text-purple-700' : 'bg-slate-100 text-slate-700'}`}>{c.errorType} error</span>}
                          {c.isUniversal && <span className="px-2 py-0.5 rounded-full font-semibold bg-indigo-50 text-indigo-700">Universal</span>}
                          {c.functionId && <span className="px-2 py-0.5 rounded-full bg-bg-light font-mono text-text-secondary">{c.functionId}</span>}
                          {c.fieldPath && <span className="px-2 py-0.5 rounded-full bg-blue-50 font-mono text-blue-700">{c.fieldPath}</span>}
                        </div>
                      )}
                      {c.isUniversal && !c.deletedAt && <UniversalPairs useCase={c} pairs={pairs} canWrite={canWrite} onChanged={() => void load()} />}
                      {c.solution && <p className="mt-2 text-sm text-text-secondary break-words"><span className="font-semibold">Solution: </span>{c.solution}</p>}
                      {c.exampleRef && <p className="mt-1 text-xs text-text-secondary break-words">Examples: {c.exampleRef}</p>}
                      {c.comments && <p className="mt-1 text-xs text-text-secondary break-words">Comments: {c.comments}</p>}
                      {!!c._count?.reports && (
                        <details className="mt-2 text-xs text-text-secondary">
                          <summary className="cursor-pointer font-semibold text-blue-700">
                            Reported by tool {c._count.reports} {c._count.reports === 1 ? 'time' : 'times'}
                          </summary>
                          <ul className="mt-1 space-y-1">
                            {c.reports?.map((r) => (
                              <li key={r.id} className="break-words">
                                {new Date(r.createdAt).toLocaleString()}
                                {r.migrationId && (
                                  <>
                                    {' · '}
                                    <Link className="underline" to={`/admin/migrations/${r.migrationId}`}>Migration {r.migrationId}</Link>
                                  </>
                                )}
                                {r.errorMessage && <span className={`block ${r.isError ? 'text-red-700' : ''}`}>{r.errorMessage}</span>}
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                      <div className="flex flex-wrap items-center gap-2 mt-3">
                        {canWrite && !c.deletedAt ? (
                          <select
                            aria-label="Status"
                            className={`px-2 py-1 rounded-md text-xs font-semibold border-0 ${STATUS_STYLE[c.status]}`}
                            value={c.status}
                            disabled={busy}
                            onChange={(e) => void act(() => useCasesService.updateCase(c.id, { status: e.target.value as UseCaseStatus, expectedUpdatedAt: c.updatedAt }), 'Could not change the status.')}
                          >
                            <StatusOptions />
                          </select>
                        ) : (
                          <Badge label="Status" status={c.status} />
                        )}
                        <span className="flex-1" />
                        {c.deletedAt ? (
                          canDelete && <button type="button" className={smallButton} disabled={busy} onClick={() => void act(() => useCasesService.restoreCase(c.id), 'Could not restore.')}>Restore</button>
                        ) : (
                          <>
                            {canWrite && <button type="button" className={smallButton} onClick={() => setDialog({ kind: 'case', useCase: c })}>Edit</button>}
                            {canDelete && <button type="button" className={smallButton} onClick={() => setDialog({ kind: 'delete-case', useCase: c })}>Delete</button>}
                          </>
                        )}
                      </div>
                    </article>
                  ))}
                </section>
              ))}
            </div>
          ) : (
            <p className="bg-white border border-border rounded-xl p-6 text-sm text-text-secondary">
              This pair has no modules yet. Add one to start tracking its use cases.
            </p>
          )}
        </div>
      )}

      {dialog?.kind === 'module' && (
        <ModuleDialog
          module={dialog.edit ? detail ?? undefined : undefined}
          onClose={() => { setDialog(null); void load(); }}
          onSave={async (data) => {
            if (dialog.edit && detail) {
              await useCasesService.updateModule(detail.id, { ...data, expectedUpdatedAt: detail.updatedAt });
            } else {
              const created = await useCasesService.createModule({ ...data, migrationPairId: pairId });
              select(created.id);
              void loadPairs();
            }
          }}
        />
      )}

      {dialog?.kind === 'case' && detail && (
        <UseCaseDialog
          useCase={dialog.useCase}
          onClose={() => { setDialog(null); void load(); }}
          onSave={async (data) => {
            if (dialog.useCase) {
              await useCasesService.updateCase(dialog.useCase.id, { ...data, expectedUpdatedAt: dialog.useCase.updatedAt });
            } else {
              await useCasesService.createCase(detail.id, data);
            }
          }}
        />
      )}

      {(dialog?.kind === 'delete-case' || dialog?.kind === 'delete-module') && detail && (
        <Modal title={dialog.kind === 'delete-case' ? 'Delete use case' : 'Delete module'} onClose={() => setDialog(null)} locked={busy}>
          <p className="text-sm text-text-secondary mb-4">
            {dialog.kind === 'delete-case'
              ? 'The use case is hidden. You can bring it back with "Show deleted".'
              : `Delete the module "${detail.name}"? This is permanent and is only allowed once it has no use cases.`}
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" className="px-4 py-2 text-sm border border-border rounded-lg" onClick={() => setDialog(null)} disabled={busy}>Cancel</button>
            <button
              type="button"
              disabled={busy}
              className="px-4 py-2 text-sm font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-60"
              onClick={async () => {
                const target = dialog;
                await act(async () => {
                  if (target.kind === 'delete-case') return useCasesService.deleteCase(target.useCase.id);
                  await useCasesService.deleteModule(detail.id);
                  setParams({ pair: pairId });
                  await loadPairs();
                }, 'Could not delete.');
                setDialog(null);
              }}
            >
              Delete
            </button>
          </div>
        </Modal>
      )}
    </motion.div>
  );
};

export default UseCasesPage;
