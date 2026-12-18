import React, { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/api/client';
import type { UseCasePair } from '@/api/useCases';
import {
  DECISION_LABEL, FUNCTION_LABEL, SCOPE_LABEL, TECH_LABEL, libraryService,
  type LibraryDecision, type LibraryDetail, type LibraryMeta, type LibraryTech,
} from '@/api/useCaseLibrary';
import { Modal } from '@/components/admin/Modal';
import { fieldClass } from './classification';

const msg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);
const sel = 'px-2 py-1 text-xs border border-border rounded-md bg-white max-w-[11rem] disabled:opacity-60 disabled:cursor-not-allowed';

export const pairState = (p: UseCasePair): string =>
  p.isActive === false ? 'Inactive' : p.isMaintenance ? 'Maintenance' : 'Live';

/** Solution plus the decision and tech status of EVERY pair, each editable only by the role that owns it. */
export const DetailPanel: React.FC<{
  id: string;
  pairs: UseCasePair[];
  meta: LibraryMeta | null;
  can: { write: boolean; decide: boolean; tech: boolean };
  onClose: () => void;
  onChanged: () => void;
  onEdit: (d: LibraryDetail) => void;
}> = ({ id, pairs, meta, can, onClose, onChanged, onEdit }) => {
  const [d, setD] = useState<LibraryDetail | null>(null);
  const [solution, setSolution] = useState('');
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
  return (
    <Modal title={d?.title ?? 'Use case'} onClose={onClose} size="xl" locked={!!busy}>
      {!d ? (
        error ? <p role="alert" className="text-sm text-red-700">{error}</p> : <p role="status" className="text-sm text-text-secondary">Loading…</p>
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-text-secondary">
            {SCOPE_LABEL[d.scope]}{typeLabel ? ` · ${typeLabel}` : ''}{d.function ? ` · ${FUNCTION_LABEL[d.function]}` : ''}{d.fieldName ? ` · ${d.fieldName}` : ''}
            {d._count.sources > 0 ? ` · ${d._count.sources} logged error${d._count.sources === 1 ? '' : 's'}` : ''}
          </p>
          <label className="block">
            <span className="block mb-1 text-xs font-semibold text-text-secondary">Solution</span>
            <textarea className={fieldClass} rows={5} maxLength={8000} value={solution} disabled={!can.write || deleted || !!busy} onChange={(e) => setSolution(e.target.value)} />
          </label>
          {can.write && !deleted && (
            <div className="flex gap-2">
              <button type="button" disabled={!!busy || !solution.trim() || solution.trim() === d.solution}
                onClick={() => void act('solution', () => libraryService.update(d.id, { solution: solution.trim(), expectedUpdatedAt: d.updatedAt }).then(() => setSolution('')), 'Solution saved')}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg disabled:opacity-50">Save solution</button>
              <button type="button" disabled={!!busy} onClick={() => onEdit(d)} className="px-3 py-1.5 text-xs font-semibold border border-border rounded-lg hover:bg-bg-light">Edit scope, type or field</button>
            </div>
          )}
          <div>
            <span className="block mb-1 text-xs font-semibold text-text-secondary">Status by pair</span>
            <div className="overflow-x-auto border border-border rounded-lg">
              <table className="w-full text-sm min-w-[32rem]">
                <thead className="bg-bg-light"><tr>
                  <th className="px-3 py-2 text-left text-xs font-medium text-text-secondary">Pair</th>
                  <th className="px-3 py-2 text-left text-xs font-medium text-blue-700">Accountant decision</th>
                  <th className="px-3 py-2 text-left text-xs font-medium text-purple-700">Tech status</th>
                </tr></thead>
                <tbody>
                  {pairs.map((p) => {
                    const s = d.pairStatuses.find((x) => x.pairId === p.id);
                    return (
                      <tr key={p.id} className="border-t border-border">
                        <td className="px-3 py-2">{p.displayName} <span className="text-[11px] text-text-secondary">· {pairState(p)}</span></td>
                        <td className="px-3 py-2">
                          <select aria-label={`Decision for ${p.displayName}`} className={sel} disabled={!can.decide || deleted || !!busy} value={s?.decision ?? ''}
                            onChange={(e) => void act(`d${p.id}`, () => libraryService.setDecision(d.id, p.id, (e.target.value || null) as LibraryDecision | null, s?.updatedAt), 'Decision saved')}>
                            <option value="">Not decided</option>{Object.entries(DECISION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          {s?.decision === 'ToBeHandled' ? (
                            <select aria-label={`Tech status for ${p.displayName}`} className={sel} disabled={!can.tech || deleted || !!busy} value={s.techStatus ?? 'NotImplemented'}
                              onChange={(e) => void act(`t${p.id}`, () => libraryService.setTech(d.id, p.id, e.target.value as LibraryTech, s.updatedAt), 'Tech status saved')}>
                              {Object.entries(TECH_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                            </select>
                          ) : <span className="text-xs text-text-secondary">Not needed</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-1 text-xs text-text-secondary">
              {can.decide && can.tech ? 'You can set decisions and tech status.' : can.decide ? 'You set decisions (accountant). Tech status is set by tech.' : can.tech ? 'You set the tech status on To be handled rows. Decisions are set by accountants.' : 'Read only.'}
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
