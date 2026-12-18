import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { useCasesService, type UseCasePair } from '@/api/useCases';
import {
  DECISION_LABEL,
  FUNCTION_LABEL,
  SCOPE_LABEL,
  TECH_LABEL,
  libraryService,
  type LibraryDecision,
  type LibraryDetail,
  type LibraryList,
  type LibraryMeta,
  type LibraryQuery,
  type LibraryScope,
  type LibraryTech,
  type LibraryUseCase,
} from '@/api/useCaseLibrary';
import { usePermissions } from '@/hooks/usePermissions';
import { Modal } from '@/components/admin/Modal';
import { DetailPanel, pairState } from '@/components/admin/UseCaseLibrary/DetailPanel';
import { ClassificationFields, emptyForm, fieldClass, toInput, validateForm, type ClassForm } from '@/components/admin/UseCaseLibrary/classification';

const msg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);
const PAGE_SIZE = 50;
const smallSelect = 'px-2 py-1 text-xs border border-border rounded-md bg-white max-w-[10.5rem] disabled:opacity-60 disabled:cursor-not-allowed';

type Dialog = { kind: 'new' } | { kind: 'detail'; id: string } | { kind: 'edit'; useCase: LibraryUseCase } | { kind: 'delete'; useCase: LibraryUseCase } | null;

const SCOPE_STYLE: Record<LibraryScope, string> = { Universal: 'bg-purple-50 text-purple-700', Transaction: 'bg-blue-50 text-blue-700', Field: 'bg-orange-50 text-orange-700' };
const Pill: React.FC<{ className: string; children: React.ReactNode }> = ({ className, children }) => (
  <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${className}`}>{children}</span>
);

const Stat: React.FC<{ label: string; value: number; tone: string }> = ({ label, value, tone }) => (
  <div className="bg-white border border-border rounded-xl px-4 py-3">
    <div className={`text-2xl font-bold ${tone}`}>{value.toLocaleString()}</div>
    <div className="text-xs text-text-secondary">{label}</div>
  </div>
);

/** New / edit form. Editing sends the version it loaded, so a newer edit by someone else is a 409, not silently lost. */
const CaseDialog: React.FC<{
  existing?: LibraryUseCase;
  meta: LibraryMeta | null;
  pairId: string;
  onClose: () => void;
  onSaved: () => void;
}> = ({ existing, meta, pairId, onClose, onSaved }) => {
  const [form, setForm] = useState<ClassForm>(() =>
    existing
      ? emptyForm({
          scope: existing.scope,
          transactionType: existing.transactionType ?? '',
          function: existing.function ?? 'Push',
          fieldName: existing.fieldName ?? '',
          title: existing.title,
          solution: existing.solution,
        })
      : emptyForm(),
  );
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const errors = validateForm(form);

  const save = async () => {
    setTouched(true);
    if (Object.keys(errors).length || saving) return;
    setSaving(true);
    setError('');
    try {
      const input = toInput(form);
      if (existing) {
        await libraryService.update(existing.id, {
          scope: input.scope,
          transactionType: input.transactionType ?? null,
          function: input.function ?? null,
          fieldName: input.fieldName ?? null,
          title: form.title.trim(),
          solution: form.solution.trim(),
          expectedUpdatedAt: existing.updatedAt,
        });
      } else {
        await libraryService.create({ ...input, title: form.title.trim(), solution: form.solution.trim(), pairId });
      }
      onSaved();
      onClose();
    } catch (e) {
      setError(msg(e, 'Could not save.'));
      setSaving(false);
    }
  };

  return (
    <Modal title={existing ? 'Edit use case' : 'New use case'} onClose={onClose} size="lg" locked={saving}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <ClassificationFields form={form} errors={touched ? errors : {}} meta={meta} disabled={saving} onChange={(p) => setForm((f) => ({ ...f, ...p }))} />
        {!existing && <p className="text-xs text-text-secondary">Saving marks this use case “To be handled” for the selected pair. Other pairs stay not decided.</p>}
        {error && <div role="alert" className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving} className="px-4 py-2 text-sm font-medium text-text-secondary border border-border rounded-lg hover:bg-bg-light">Cancel</button>
          <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60">{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
};

const UseCaseLibraryPage: React.FC = () => {
  const { can } = usePermissions();
  const canWrite = can('use-case.write');
  const canDecide = can('use-case.decide');
  const canTech = can('use-case.tech');
  const canDelete = can('use-case.delete');

  const [params, setParams] = useSearchParams();
  const [pairs, setPairs] = useState<UseCasePair[]>([]);
  const [meta, setMeta] = useState<LibraryMeta | null>(null);
  const [data, setData] = useState<LibraryList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<Dialog>(null);
  const [search, setSearch] = useState(params.get('q') ?? '');
  const reqId = useRef(0);

  const pairId = params.get('pair') ?? pairs[0]?.id ?? '';
  const q: LibraryQuery = useMemo(
    () => ({
      pairId,
      scope: (params.get('scope') as LibraryScope) || undefined,
      transactionType: params.get('txn') || undefined,
      function: (params.get('fn') as LibraryQuery['function']) || undefined,
      decision: params.get('decision') || undefined,
      techStatus: (params.get('tech') as LibraryTech) || undefined,
      q: params.get('q') || undefined,
      includeDeleted: params.get('deleted') === '1' || undefined,
      sort: (params.get('sort') as LibraryQuery['sort']) || (params.get('grp') === '1' ? 'transactionType' : undefined),
      dir: (params.get('dir') as 'asc' | 'desc') || undefined,
      page: Number(params.get('page')) || 1,
      pageSize: PAGE_SIZE,
    }),
    [params, pairId],
  );
  const qKey = JSON.stringify(q);

  const patch = useCallback(
    (changes: Record<string, string | undefined>, keepPage = false) =>
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(changes)) (v ? next.set(k, v) : next.delete(k));
        if (!keepPage) next.delete('page');
        return next;
      }, { replace: true }),
    [setParams],
  );

  useEffect(() => {
    useCasesService.pairs().then(setPairs).catch((e) => setError(msg(e, 'Could not load pairs.')));
    libraryService.meta().then(setMeta).catch(() => undefined);
  }, []);

  // Typing waits a moment, so each keystroke does not become a request.
  useEffect(() => {
    const t = setTimeout(() => search.trim() !== (params.get('q') ?? '') && patch({ q: search.trim() || undefined }), 300);
    return () => clearTimeout(t);
  }, [search, params, patch]);

  const load = useCallback(async () => {
    if (!pairId) return;
    const id = ++reqId.current;
    setLoading(true);
    setError('');
    try {
      const res = await libraryService.list(JSON.parse(qKey) as LibraryQuery);
      if (id !== reqId.current) return;
      setData(res);
      // A selection never outlives the rows it points at.
      setSelected((s) => new Set([...s].filter((x) => res.items.some((i) => i.id === x))));
    } catch (e) {
      if (id === reqId.current) setError(msg(e, 'Could not load use cases.'));
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [qKey, pairId]);

  useEffect(() => { void load(); return () => { reqId.current++; }; }, [load]);

  const flash = (kind: 'ok' | 'error', text: string) => setNotice({ kind, text });
  const withBusy = async (id: string, fn: () => Promise<void>) => {
    if (busy.has(id)) return;
    setBusy((b) => new Set(b).add(id));
    try { await fn(); } finally { setBusy((b) => { const n = new Set(b); n.delete(id); return n; }); }
  };
  const failure = async (e: unknown, fallback: string) => {
    flash('error', e instanceof ApiError && e.statusCode === 409 ? `${e.message}` : msg(e, fallback));
    await load(); // show what is true now
  };

  const changeDecision = (u: LibraryUseCase, value: string) =>
    withBusy(u.id, async () => {
      try {
        await libraryService.setDecision(u.id, pairId, (value || null) as LibraryDecision | null, u.pairStatus?.updatedAt);
        flash('ok', value === 'ToBeHandled' ? 'Sent to tech as Not implemented' : 'Decision saved');
        await load();
      } catch (e) { await failure(e, 'Could not save the decision.'); }
    });

  const fieldsOf = (t: string) => meta?.fields[t] ?? meta?.fields._generic ?? [];
  const changeField = (u: LibraryUseCase, value: string) =>
    withBusy(u.id, async () => {
      try {
        await libraryService.update(u.id, { fieldName: value || null, expectedUpdatedAt: u.updatedAt });
        flash('ok', 'Field updated');
        await load();
      } catch (e) { await failure(e, 'Could not update the field.'); }
    });

  const changeTech = (u: LibraryUseCase, value: LibraryTech) =>
    withBusy(u.id, async () => {
      try {
        await libraryService.setTech(u.id, pairId, value, u.pairStatus?.updatedAt);
        flash('ok', 'Tech status saved');
        await load();
      } catch (e) { await failure(e, 'Could not save the tech status.'); }
    });

  const bulk = async (field: 'decision' | 'tech', value: string) => {
    if (!value && field === 'tech') return;
    const ids = [...selected];
    try {
      const res = await libraryService.bulk(field, pairId, ids, value || null);
      const skipped = res.items.filter((i) => i.result === 'skipped');
      const done = res.items.length - skipped.length;
      flash(skipped.length ? 'error' : 'ok', skipped.length ? `${done} updated. ${skipped.length} skipped: ${[...new Set(skipped.map((s) => s.reason))].join('; ')}` : `${done} updated`);
      setSelected(new Set());
      await load();
    } catch (e) { await failure(e, 'Bulk update failed. Nothing was changed.'); }
  };

  const items = data?.items ?? [];
  const sortBy = (key: NonNullable<LibraryQuery['sort']>) =>
    patch({ sort: key, dir: q.sort === key && q.dir !== 'desc' ? 'desc' : 'asc' }, true);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const page = q.page ?? 1;
  const typeLabel = (k: string | null) => (k ? (meta?.transactionTypes.find((t) => t.key === k)?.label ?? k) : null);
  const anyFilter = ['scope', 'txn', 'fn', 'decision', 'tech', 'q', 'deleted', 'grp'].some((k) => params.get(k));
  const th = (label: string, key?: NonNullable<LibraryQuery['sort']>) => (
    <th scope="col" className="px-3 py-2 text-left text-xs font-medium text-text-secondary whitespace-nowrap" aria-sort={key && q.sort === key ? (q.dir === 'desc' ? 'descending' : 'ascending') : undefined}>
      {key ? <button type="button" onClick={() => sortBy(key)} className="hover:text-text-primary">{label}{q.sort === key ? (q.dir === 'desc' ? ' ↓' : ' ↑') : ''}</button> : label}
    </th>
  );

  const cov = data?.coverage;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-text-primary">Use cases</h1>
          <p className="text-xs text-text-secondary">Universal library. Decisions are set per pair. <Link to="/admin/use-cases/tracker" className="text-blue-600 hover:underline">Open the module tracker</Link></p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Pair" className={`${fieldClass} !w-auto`} value={pairId} onChange={(e) => { setSelected(new Set()); patch({ pair: e.target.value }); }}>
            {pairs.map((p) => <option key={p.id} value={p.id}>{p.displayName} · {pairState(p)}</option>)}
          </select>
          {canWrite && <button type="button" onClick={() => setDialog({ kind: 'new' })} className="px-3 py-2 text-sm font-semibold text-white bg-orange-600 rounded-lg hover:bg-orange-700">+ New use case</button>}
        </div>
      </div>

      {cov && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
          <Stat label="Not decided" value={cov.notDecided} tone="text-amber-600" />
          <Stat label="Not applicable" value={cov.notApplicable} tone="text-text-secondary" />
          <Stat label="To be handled" value={cov.toBeHandled} tone="text-blue-600" />
          <Stat label="Not implemented yet" value={cov.notImplemented} tone="text-red-600" />
          <Stat label="Implemented" value={cov.implemented} tone="text-green-600" />
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <input aria-label="Search" placeholder="Search use case, field or solution" maxLength={100} value={search} onChange={(e) => setSearch(e.target.value)} className={`${fieldClass} flex-1 min-w-[14rem] !w-auto`} />
        <select aria-label="Scope" className={`${fieldClass} !w-auto`} value={params.get('scope') ?? ''} onChange={(e) => patch({ scope: e.target.value })}>
          <option value="">All scopes</option>{Object.entries(SCOPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select aria-label="Transaction type" className={`${fieldClass} !w-auto`} value={params.get('txn') ?? ''} onChange={(e) => patch({ txn: e.target.value })}>
          <option value="">All transaction types</option>{meta?.transactionTypes.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
        </select>
        <select aria-label="Function" className={`${fieldClass} !w-auto`} value={params.get('fn') ?? ''} onChange={(e) => patch({ fn: e.target.value })}>
          <option value="">Push and pull</option>{Object.entries(FUNCTION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select aria-label="Accountant decision" className={`${fieldClass} !w-auto`} value={params.get('decision') ?? ''} onChange={(e) => patch({ decision: e.target.value })}>
          <option value="">Any decision</option><option value="none">Not decided</option>{Object.entries(DECISION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select aria-label="Tech status" className={`${fieldClass} !w-auto`} value={params.get('tech') ?? ''} onChange={(e) => patch({ tech: e.target.value })}>
          <option value="">Any tech status</option>{Object.entries(TECH_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <label className="flex items-center gap-1.5 text-xs text-text-secondary">
          <input type="checkbox" checked={params.get('grp') === '1'} onChange={(e) => patch({ grp: e.target.checked ? '1' : undefined })} /> Group by transaction type
        </label>
        {canDelete && (
          <label className="flex items-center gap-1.5 text-xs text-text-secondary">
            <input type="checkbox" checked={params.get('deleted') === '1'} onChange={(e) => patch({ deleted: e.target.checked ? '1' : undefined })} /> Show deleted
          </label>
        )}
        {anyFilter && <button type="button" onClick={() => { setSearch(''); setParams(pairId ? { pair: pairId } : {}, { replace: true }); }} className="px-3 py-2 text-sm border border-border rounded-lg hover:bg-bg-light">Clear filters</button>}
      </div>

      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 bg-orange-50 text-orange-800 rounded-lg px-3 py-2 text-sm">
          <span>{selected.size} selected</span>
          {canDecide && (
            <select aria-label="Bulk decision" className={smallSelect} value="" onChange={(e) => e.target.value && void bulk('decision', e.target.value === 'none' ? '' : e.target.value)}>
              <option value="">Set decision…</option><option value="none">Not decided</option>{Object.entries(DECISION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          )}
          {canTech && (
            <select aria-label="Bulk tech status" className={smallSelect} value="" onChange={(e) => e.target.value && void bulk('tech', e.target.value)}>
              <option value="">Set tech status…</option>{Object.entries(TECH_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          )}
          <button type="button" onClick={() => setSelected(new Set())} className="underline">Clear selection</button>
        </div>
      )}

      {notice && (
        <div role={notice.kind === 'error' ? 'alert' : 'status'} className={`flex justify-between gap-3 px-3 py-2 rounded-lg text-sm border ${notice.kind === 'error' ? 'bg-red-50 border-red-200 text-red-700' : 'bg-green-50 border-green-200 text-green-700'}`}>
          <span>{notice.text}</span><button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">✕</button>
        </div>
      )}
      {error && (
        <div role="alert" className="flex justify-between gap-2 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          <span>{error}</span><button type="button" onClick={() => void load()} className="font-semibold underline">Retry</button>
        </div>
      )}

      <div className="bg-white border border-border rounded-xl overflow-x-auto" aria-busy={loading}>
        <table className="w-full min-w-[1100px] text-sm">
          <thead className="bg-bg-light">
            <tr>
              <th className="px-3 py-2 w-8"><input type="checkbox" aria-label="Select all" checked={items.length > 0 && items.every((i) => selected.has(i.id))} onChange={(e) => setSelected(e.target.checked ? new Set(items.filter((i) => !i.deletedAt).map((i) => i.id)) : new Set())} /></th>
              {th('Use case', 'title')}{th('Scope', 'scope')}{th('Transaction type', 'transactionType')}{th('Function', 'function')}{th('Field')}{th('Solution')}
              {th('Accountant decision')}{th('Tech status')}
            </tr>
          </thead>
          <tbody>
            {items.map((u, idx) => {
              const s = u.pairStatus;
              const grouped = params.get('grp') === '1';
              const header = grouped && (idx === 0 || items[idx - 1].transactionType !== u.transactionType);
              const groupName = typeLabel(u.transactionType) ?? 'Universal';
              const rowBusy = busy.has(u.id);
              const deleted = !!u.deletedAt;
              return (
                <React.Fragment key={u.id}>
                {header && <tr className="bg-bg-light"><td colSpan={9} className="px-3 py-1.5 text-xs font-semibold">{groupName} · {items.filter((i) => i.transactionType === u.transactionType).length}</td></tr>}
                <tr className={`border-t border-border align-top ${deleted ? 'opacity-60' : ''}`}>
                  <td className="px-3 py-2"><input type="checkbox" disabled={deleted} aria-label={`Select ${u.title}`} checked={selected.has(u.id)} onChange={(e) => setSelected((p) => { const n = new Set(p); e.target.checked ? n.add(u.id) : n.delete(u.id); return n; })} /></td>
                  <td className="px-3 py-2 max-w-[16rem]">
                    <button type="button" onClick={() => setDialog({ kind: 'detail', id: u.id })} className="font-medium text-left hover:text-orange-600">{u.title}</button>
                    {deleted && <Pill className="ml-2 bg-gray-100 text-gray-600">Deleted</Pill>}
                    {u.sourceCount > 0 && <span className="block text-[11px] text-text-secondary">{u.sourceCount} logged error{u.sourceCount === 1 ? '' : 's'}</span>}
                  </td>
                  <td className="px-3 py-2"><Pill className={SCOPE_STYLE[u.scope]}>{SCOPE_LABEL[u.scope]}</Pill></td>
                  <td className="px-3 py-2">{typeLabel(u.transactionType) ?? <span className="text-xs text-text-secondary">Any</span>}</td>
                  <td className="px-3 py-2">{u.function ? FUNCTION_LABEL[u.function] : <span className="text-xs text-text-secondary">Any</span>}</td>
                  <td className="px-3 py-2">
                    {u.transactionType ? (
                      <select aria-label={`Field for ${u.title}`} className={smallSelect} disabled={!canWrite || deleted || rowBusy} value={u.fieldName ?? ''} onChange={(e) => void changeField(u, e.target.value)}>
                        {u.scope !== 'Field' && <option value="">All fields</option>}
                        {u.fieldName && !fieldsOf(u.transactionType).includes(u.fieldName) && <option value={u.fieldName}>{u.fieldName}</option>}
                        {fieldsOf(u.transactionType).map((f) => <option key={f} value={f}>{f}</option>)}
                      </select>
                    ) : <span className="text-xs text-text-secondary">Any</span>}
                  </td>
                  <td className="px-3 py-2 max-w-[19rem] text-xs text-text-secondary">{u.solution}</td>
                  <td className="px-3 py-2">
                    <select aria-label={`Decision for ${u.title}`} className={smallSelect} disabled={!canDecide || deleted || rowBusy} value={s?.decision ?? ''} onChange={(e) => void changeDecision(u, e.target.value)}>
                      <option value="">Not decided</option>{Object.entries(DECISION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </td>
                  <td className="px-3 py-2">
                    {s?.decision === 'ToBeHandled' ? (
                      <select aria-label={`Tech status for ${u.title}`} className={smallSelect} disabled={!canTech || deleted || rowBusy} value={s.techStatus ?? 'NotImplemented'} onChange={(e) => void changeTech(u, e.target.value as LibraryTech)}>
                        {Object.entries(TECH_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    ) : <span className="text-xs text-text-secondary">Not needed</span>}
                    {canDelete && (deleted
                      ? <button type="button" className="block mt-1 text-[11px] text-blue-600 underline" onClick={() => void libraryService.restore(u.id).then(() => { flash('ok', 'Restored'); return load(); }).catch((e) => failure(e, 'Could not restore.'))}>Restore</button>
                      : <button type="button" className="block mt-1 text-[11px] text-red-600 underline" onClick={() => setDialog({ kind: 'delete', useCase: u })}>Delete</button>)}
                  </td>
                </tr>
                </React.Fragment>
              );
            })}
            {!loading && !error && items.length === 0 && (
              <tr><td colSpan={9} className="px-3 py-10 text-center text-sm text-text-secondary">No use cases match these filters. Clear them, or add one from a migration’s error log.</td></tr>
            )}
            {loading && items.length === 0 && <tr><td colSpan={9} role="status" className="px-3 py-10 text-center text-sm text-text-secondary">Loading…</td></tr>}
          </tbody>
        </table>
      </div>

      {data && data.total > data.pageSize && (
        <div className="flex items-center justify-between text-xs text-text-secondary">
          <span>{data.total.toLocaleString()} use cases · page {page} of {pages}</span>
          <div className="flex gap-2">
            <button type="button" disabled={page <= 1} onClick={() => patch({ page: String(page - 1) }, true)} className="px-3 py-1.5 border border-border rounded-lg disabled:opacity-50">Previous</button>
            <button type="button" disabled={page >= pages} onClick={() => patch({ page: String(page + 1) }, true)} className="px-3 py-1.5 border border-border rounded-lg disabled:opacity-50">Next</button>
          </div>
        </div>
      )}

      {dialog?.kind === 'detail' && (
        <DetailPanel id={dialog.id} pairs={pairs} meta={meta} can={{ write: canWrite, decide: canDecide, tech: canTech }}
          onClose={() => setDialog(null)} onChanged={() => void load()}
          onEdit={(d: LibraryDetail) => setDialog({ kind: 'edit', useCase: { ...d, sourceCount: d._count.sources, pairStatus: null } })} />
      )}
      {dialog?.kind === 'new' && <CaseDialog meta={meta} pairId={pairId} onClose={() => setDialog(null)} onSaved={() => { flash('ok', 'Added to use cases'); void load(); }} />}
      {dialog?.kind === 'edit' && <CaseDialog existing={dialog.useCase} meta={meta} pairId={pairId} onClose={() => { setDialog(null); }} onSaved={() => { flash('ok', 'Use case updated'); void load(); }} />}
      {dialog?.kind === 'delete' && (
        <Modal title="Delete use case" onClose={() => setDialog(null)}>
          <p className="text-sm text-text-secondary">“{dialog.useCase.title}” is hidden for every pair. Decisions are kept, and you can restore it later.</p>
          <div className="flex justify-end gap-2 mt-4">
            <button type="button" onClick={() => setDialog(null)} className="px-4 py-2 text-sm border border-border rounded-lg">Cancel</button>
            <button type="button" className="px-4 py-2 text-sm font-semibold text-white bg-red-600 rounded-lg" onClick={() => { const u = dialog.useCase; setDialog(null); void libraryService.remove(u.id).then(() => { flash('ok', 'Deleted'); return load(); }).catch((e) => failure(e, 'Could not delete.')); }}>Delete</button>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default UseCaseLibraryPage;
