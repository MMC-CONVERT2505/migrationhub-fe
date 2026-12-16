import React, { useEffect, useRef, useState } from 'react';
import type { ErrorLogEntry } from '@/api/adminErrorLogs';
import type { AddFromErrorsResult, UseCaseErrorType } from '@/api/useCases';
import { ApiError } from '@/api/client';
import { countLabel } from './shared';
import type { UseCaseLinks } from './useCaseLinks';

/** Data errors are about the customer's data; everything else (API, auth, infra, tech) is technical. */
export const errorTypeOfCategory = (category: string): UseCaseErrorType => (category === 'DATA' ? 'Data' : 'Tech');

type Target = { kind: 'error'; entry: ErrorLogEntry } | { kind: 'group'; functionId: string; errors: number };

const describe = (r: AddFromErrorsResult): string => {
  const parts = [
    r.created && `${countLabel(r.created, 'new use case')} will be created`,
    r.reopened && `${r.reopened} finished use case(s) will be reopened`,
    r.existing && `${r.existing} already in use cases (not added again)`,
    r.ignored && `${r.ignored} skipped (deleted use case)`,
  ].filter(Boolean);
  return parts.join(' · ') || 'Nothing to add';
};

/** Asks for the kind, field and universal flag, and shows beforehand whether it matches an existing use case. */
export const AddToUseCaseDialog: React.FC<{ target: Target; useCases: UseCaseLinks; onClose: () => void }> = ({ target, useCases, onClose }) => {
  const single = target.kind === 'error' ? target.entry : null;
  const [type, setType] = useState<'auto' | UseCaseErrorType>(single ? errorTypeOfCategory(single.category) : 'auto');
  const [field, setField] = useState(single?.fieldPath ?? '');
  const [universal, setUniversal] = useState(false);
  const [preview, setPreview] = useState<AddFromErrorsResult | null>(null);
  const [previewError, setPreviewError] = useState('');
  const seq = useRef(0);

  const opts = () => ({
    ...(type !== 'auto' && { errorType: type }),
    ...(single && { fieldPath: field.trim() }),
    ...(universal && { universal: true }),
  });

  useEffect(() => {
    const mine = ++seq.current;
    setPreview(null);
    setPreviewError('');
    const t = setTimeout(async () => {
      try {
        const res = await useCases.preview(single ? { errorLogId: single.id } : { functionId: (target as { functionId: string }).functionId }, opts());
        if (mine === seq.current) setPreview(res);
      } catch (err) {
        if (mine === seq.current) setPreviewError(err instanceof ApiError ? err.message : 'Could not check existing use cases.');
      }
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, field, universal]);

  const submit = async () => {
    onClose();
    if (single) await useCases.addErrors(single.id, opts());
    else await useCases.addFunction((target as { functionId: string }).functionId, opts());
  };

  const nothing = preview !== null && preview.created === 0 && preview.reopened === 0;
  const title = single ? 'Add error to use case' : `Add ${countLabel((target as { errors: number }).errors, 'error')} of ${(target as { functionId: string }).functionId}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-md bg-white rounded-xl shadow-xl border border-border p-5 space-y-4">
        <h2 className="text-sm font-bold text-text-primary break-words">{title}</h2>
        {single && <p className="text-xs text-text-secondary break-words">{single.message}</p>}
        <label className="block text-xs">
          <span className="font-semibold text-text-secondary">Error type</span>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as 'auto' | UseCaseErrorType)}
            className="mt-1 w-full px-2 py-1.5 border border-border rounded-lg bg-white text-xs"
          >
            {!single && <option value="auto">From each error's category</option>}
            <option value="Data">Data error</option>
            <option value="Tech">Tech error</option>
          </select>
        </label>
        {single && (
          <label className="block text-xs">
            <span className="font-semibold text-text-secondary">Field (optional)</span>
            <input
              value={field}
              onChange={(e) => setField(e.target.value)}
              maxLength={256}
              placeholder="e.g. Customer.EmailAddress"
              className="mt-1 w-full px-2 py-1.5 border border-border rounded-lg text-xs font-mono"
            />
            {single.fieldValue && <span className="block mt-1 text-[11px] text-text-secondary">Value seen: {single.fieldValue}</span>}
          </label>
        )}
        <label className="flex items-start gap-2 text-xs">
          <input type="checkbox" checked={universal} onChange={(e) => setUniversal(e.target.checked)} className="mt-0.5" />
          <span>
            <span className="font-semibold text-text-primary">Universal</span>
            <span className="block text-text-secondary">Applies to many migration pairs. Each pair keeps its own status and solution.</span>
          </span>
        </label>
        <p role="status" className={`text-xs rounded-lg px-3 py-2 ${previewError ? 'bg-red-50 text-red-700' : nothing ? 'bg-green-50 text-green-700' : 'bg-bg-light text-text-secondary'}`}>
          {previewError || (preview ? describe(preview) : 'Checking existing use cases…')}
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-border bg-white hover:bg-bg-light">
            Cancel
          </button>
          <button
            type="button"
            disabled={!preview || nothing}
            onClick={submit}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Add to use case
          </button>
        </div>
      </div>
    </div>
  );
};
