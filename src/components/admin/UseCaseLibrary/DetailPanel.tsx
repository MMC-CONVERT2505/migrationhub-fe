import React, { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/api/client';
import type { UseCasePair } from '@/api/useCases';
import {
  DECISION_LABEL, FUNCTION_LABEL, ORIGIN_LABEL, SCOPE_LABEL, TECH_LABEL, libraryService,
  type LibraryDecision, type LibraryDetail, type LibraryMeta, type LibraryTech, type Origin, type PairStatusWithPair,
} from '@/api/useCaseLibrary';
import { Modal } from '@/components/admin/Modal';
import { fieldClass } from './classification';

const msg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);
const sel = 'px-2 py-1 text-xs border border-border rounded-md bg-white max-w-[11rem] disabled:opacity-60 disabled:cursor-not-allowed';

export const pairState = (p: UseCasePair): string =>
  p.isActive === false ? 'Inactive' : p.isMaintenance ? 'Maintenance' : 'Live';

/** "Added from" lines: each tool whose migration errors were added, then how it was created when that was not from an error. */
export const originLines = (o: Origin): string[] => {
  const lines = (o.errorPairs ?? []).map((p) => `${ORIGIN_LABEL.MigrationError} · ${p.displayName}`);
  const created = `${ORIGIN_LABEL[o.kind]}${o.pair ? ` · ${o.pair.displayName}` : ''}`;
  if (!lines.includes(created) && !(o.kind === 'MigrationError' && lines.length)) lines.push(created);
  return lines;
};

export const OriginList: React.FC<{ origin: Origin; className?: string }> = ({ origin, className = '' }) => (
  <span className={className}>
    {originLines(origin).map((l, i) => (
      <span key={l} className={`block ${i > 0 ? 'text-text-secondary' : ''}`}>{l}</span>
    ))}
  </span>
);

type Can = { write: boolean; decide: boolean; tech: boolean; restore?: boolean };

/** One pair the use case was added to: its decision, tech status and own solution. */
const PairRow: React.FC<{
  s: PairStatusWithPair;
  label: string;
  librarySolution: string;
  can: Can;
  disabled: boolean;
  act: (key: string, fn: () => Promise<unknown>, ok: string) => Promise<void>;
  useCaseId: string;
}> = ({ s, label, librarySolution, can, disabled, act, useCaseId }) => {
  const [text, setText] = useState(s.solution ?? '');
  const [confirmRemove, setConfirmRemove] = useState(false);
  useEffect(() => { setText(s.solution ?? ''); }, [s.solution]);
  const changed = text.trim() !== (s.solution ?? '');
  return (
    <div className="border border-border rounded-lg p-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-sm flex-1 min-w-[10rem]">{label}</span>
        <select aria-label={`Decision for ${s.pair.displayName}`} className={sel} disabled={!can.decide || disabled} value={s.decision}
          onChange={(e) => void act(`d${s.pairId}`, () => libraryService.setDecision(useCaseId, s.pairId, e.target.value as LibraryDecision, s.updatedAt), 'Decision saved')}>
          {Object.entries(DECISION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {s.decision === 'ToBeHandled' ? (
          <select aria-label={`Tech status for ${s.pair.displayName}`} className={sel} disabled={!can.tech || disabled} value={s.techStatus ?? 'NotImplemented'}
            onChange={(e) => void act(`t${s.pairId}`, () => libraryService.setTech(useCaseId, s.pairId, e.target.value as LibraryTech, s.updatedAt), 'Tech status saved')}>
            {Object.entries(TECH_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        ) : <span className="text-xs text-text-secondary">Tech: not needed</span>}
        {can.decide && (confirmRemove ? (
          <span className="flex items-center gap-1 text-xs">
            <button type="button" disabled={disabled} className="font-semibold text-red-600 underline"
              onClick={() => void act(`r${s.pairId}`, () => libraryService.setDecision(useCaseId, s.pairId, null, s.updatedAt), 'Removed from the pair')}>Confirm remove</button>
            <button type="button" className="underline text-text-secondary" onClick={() => setConfirmRemove(false)}>Cancel</button>
          </span>
        ) : (
          <button type="button" disabled={disabled} className="text-xs text-red-600 underline" onClick={() => setConfirmRemove(true)}>Remove from pair</button>
        ))}
      </div>
      {confirmRemove && <p className="text-[11px] text-red-700">Removing drops this pair’s decision, tech status and solution. The use case stays in the global list.</p>}
      <label className="block">
        <span className="block mb-1 text-[11px] font-semibold text-text-secondary">Solution for this pair</span>
        <textarea className={fieldClass} rows={3} maxLength={8000} value={text} disabled={!can.write || disabled}
          placeholder={`Empty: uses the library solution — ${librarySolution.slice(0, 120)}${librarySolution.length > 120 ? '…' : ''}`}
          onChange={(e) => setText(e.target.value)} />
      </label>
      {can.write && (
        <div className="flex gap-2">
          <button type="button" disabled={disabled || !changed}
            onClick={() => void act(`s${s.pairId}`, () => libraryService.setPairSolution(useCaseId, s.pairId, text.trim() || null, s.updatedAt), text.trim() ? 'Pair solution saved' : 'Pair now uses the library solution')}
            className="px-3 py-1 text-xs font-semibold text-white bg-blue-600 rounded-lg disabled:opacity-50">Save pair solution</button>
          {s.solution && (
            <button type="button" disabled={disabled}
              onClick={() => void act(`s${s.pairId}`, () => libraryService.setPairSolution(useCaseId, s.pairId, null, s.updatedAt), 'Pair now uses the library solution')}
              className="px-3 py-1 text-xs border border-border rounded-lg hover:bg-bg-light">Use library solution</button>
          )}
        </div>
      )}
    </div>
  );
};

/** The library solution, where the case came from, and every pair it was added to (each with its own decision and solution). */
export const DetailPanel: React.FC<{
  id: string;
  pairs: UseCasePair[];
  meta: LibraryMeta | null;
  can: Can;
  onClose: () => void;
  onChanged: () => void;
  onEdit: (d: LibraryDetail) => void;
}> = ({ id, pairs, meta, can, onClose, onChanged, onEdit }) => {
  const [d, setD] = useState<LibraryDetail | null>(null);
  const [solution, setSolution] = useState('');
  const [addPair, setAddPair] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await libraryService.get(id);
      setD(res);
      setSolution((s) => (s === '' || !d ? res.solution : s));
    } catch (e) { setError(msg(e, 'Could not load the use case.')); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    if (busy) return;
    setBusy(key); setError(''); setNotice('');
    try { await fn(); setNotice(ok); onChanged(); } catch (e) { setError(msg(e, 'Could not save.')); }
    finally { setBusy(''); await load(); }
  };

  const typeLabel = d?.transactionType ? (meta?.transactionTypes.find((t) => t.key === d.transactionType)?.label ?? d.transactionType) : null;
  const deleted = !!d?.deletedAt;
  const labelOf = (pairId: string, fallback: string) => {
    const p = pairs.find((x) => x.id === pairId);
    return p ? `${p.displayName} · ${pairState(p)}` : fallback;
  };
  const free = d ? pairs.filter((p) => !d.pairStatuses.some((s) => s.pairId === p.id)) : [];
  return (
    <Modal title={d?.title ?? 'Use case'} onClose={onClose} size="xl" locked={!!busy}>
      {!d ? (
        error ? <p role="alert" className="text-sm text-red-700">{error}</p> : <p role="status" className="text-sm text-text-secondary">Loading…</p>
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-text-secondary">
            {SCOPE_LABEL[d.scope]}{typeLabel ? ` · ${typeLabel}` : ''}{d.function ? ` · ${FUNCTION_LABEL[d.function]}` : ''}{d.fieldName ? ` · ${d.fieldName}` : ''}
            {d._count.sources > 0 ? ` · ${d._count.sources} logged error${d._count.sources === 1 ? '' : 's'}` : ''}
            <span className="flex gap-1 mt-0.5">Added from: <OriginList origin={d.origin} className="font-medium text-text-primary" /></span>
          </p>
          {deleted && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900">
              <span>This use case is deleted: it is hidden from every list and its errors show as not added.</span>
              {can.restore && (
                <button type="button" disabled={!!busy} onClick={() => void act('restore', () => libraryService.restore(d.id), 'Restored')}
                  className="px-3 py-1 text-xs font-semibold text-white bg-amber-600 rounded-lg disabled:opacity-50">Restore</button>
              )}
            </div>
          )}
          <label className="block">
            <span className="block mb-1 text-xs font-semibold text-text-secondary">Library solution (used by every pair without its own)</span>
            <textarea className={fieldClass} rows={4} maxLength={8000} value={solution} disabled={!can.write || deleted || !!busy} onChange={(e) => setSolution(e.target.value)} />
          </label>
          {can.write && !deleted && (
            <div className="flex gap-2">
              <button type="button" disabled={!!busy || !solution.trim() || solution.trim() === d.solution}
                onClick={() => void act('solution', () => libraryService.update(d.id, { solution: solution.trim(), expectedUpdatedAt: d.updatedAt }).then(() => setSolution('')), 'Solution saved')}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg disabled:opacity-50">Save library solution</button>
              <button type="button" disabled={!!busy} onClick={() => onEdit(d)} className="px-3 py-1.5 text-xs font-semibold border border-border rounded-lg hover:bg-bg-light">Edit scope, type or field</button>
            </div>
          )}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-text-secondary">Migration pairs ({d.pairStatuses.length})</span>
            {d.pairStatuses.length === 0 && <p className="text-xs text-text-secondary">Not added to any migration pair yet.</p>}
            {d.pairStatuses.map((s) => (
              <PairRow key={`${s.pairId}:${s.updatedAt}`} s={s} label={labelOf(s.pairId, s.pair.displayName)} librarySolution={d.solution}
                can={can} disabled={deleted || !!busy} act={act} useCaseId={d.id} />
            ))}
            {can.decide && !deleted && free.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <select aria-label="Pair to add" className={`${fieldClass} !w-auto`} value={addPair} onChange={(e) => setAddPair(e.target.value)} disabled={!!busy}>
                  <option value="">Add to migration pair…</option>
                  {free.map((p) => <option key={p.id} value={p.id}>{p.displayName} · {pairState(p)}</option>)}
                </select>
                <button type="button" disabled={!addPair || !!busy}
                  onClick={() => void act('add', () => libraryService.attach([d.id], [addPair]).then(() => setAddPair('')), 'Added to the pair as To be handled')}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-orange-600 rounded-lg disabled:opacity-50">Add</button>
              </div>
            )}
            <p className="text-xs text-text-secondary">
              {can.decide && can.tech ? 'You can add pairs, set decisions and tech status.' : can.decide ? 'You add pairs and set decisions (accountant). Tech status is set by tech.' : can.tech ? 'You set the tech status on To be handled pairs. Pairs and decisions are set by accountants.' : 'Read only.'}
            </p>
          </div>
          {error && <div role="alert" className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
          {notice && <div role="status" className="px-3 py-2 bg-green-50 border border-green-200 rounded-lg text-sm text-green-700">{notice}</div>}
          <div className="flex justify-end"><button type="button" onClick={onClose} className="px-4 py-2 text-sm border border-border rounded-lg hover:bg-bg-light">Close</button></div>
        </div>
      )}
    </Modal>
  );
};
