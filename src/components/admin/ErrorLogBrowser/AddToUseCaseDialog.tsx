import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ErrorLogEntry } from '@/api/adminErrorLogs';
import { libraryService, SCOPE_LABEL, type FromErrorsResult, type LibraryMeta, type MatchItem } from '@/api/useCaseLibrary';
import { ApiError } from '@/api/client';
import { Modal } from '@/components/admin/Modal';
import { ClassificationFields, emptyForm, plainify, splitFunctionId, toInput, validateForm, type ClassForm } from '@/components/admin/UseCaseLibrary/classification';
import { countLabel } from './shared';
import type { UseCaseLinks } from './useCaseLinks';

type Target = { kind: 'error'; entry: ErrorLogEntry } | { kind: 'group'; functionId: string; errors: number };

let metaPromise: Promise<LibraryMeta> | null = null;
const loadMeta = () => (metaPromise ??= libraryService.meta().catch((e) => { metaPromise = null; throw e; }));

const describe = (r: FromErrorsResult): string => {
  const parts = [
    r.created && `${countLabel(r.created, 'new use case')} will be created`,
    r.linked && `${r.linked} already in the library (linked, not added again)`,
    r.ignored && `${r.ignored} matches a deleted use case and would be skipped`,
  ].filter(Boolean);
  if (!parts.length) return 'Nothing to add';
  return r.created + r.linked > 0 ? `${parts.join(' · ')}. Saved to the global list only: add it to migration pairs from Use cases.` : `${parts.join(' · ')}.`;
};

type Candidate = MatchItem & { exact: boolean };

/**
 * The six-input panel: scope, transaction type, function, field, use case, solution. Starts from what the error
 * says and previews on the server what saving would do. If the same case already exists, or a similar one does,
 * it offers "Link to existing" instead of creating a duplicate. Use cases are global: saving adds it to no
 * migration pair (this migration's pair is only recorded as where it came from).
 */
export const AddToUseCaseDialog: React.FC<{ target: Target; useCases: UseCaseLinks; onClose: () => void }> = ({ target, useCases, onClose }) => {
  const single = target.kind === 'error' ? target.entry : null;
  const functionId = target.kind === 'group' ? target.functionId : target.entry.functionId;
  const [meta, setMeta] = useState<LibraryMeta | null>(null);
  const [metaError, setMetaError] = useState('');
  const [form, setForm] = useState<ClassForm>(() => emptyForm({ title: single ? plainify(single.message) : '' }));
  const [touched, setTouched] = useState(false);
  const [preview, setPreview] = useState<FromErrorsResult | null>(null);
  const [previewError, setPreviewError] = useState('');
  const [near, setNear] = useState<Candidate[]>([]);
  const [choice, setChoice] = useState<'new' | string>('new');
  const [choiceTouched, setChoiceTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    let live = true;
    loadMeta()
      .then((m) => {
        if (!live) return;
        setMeta(m);
        const guess = splitFunctionId(functionId, m);
        const field = single?.fieldPath && guess.transactionType && (m.fields[guess.transactionType] ?? m.fields._generic).includes(single.fieldPath) ? single.fieldPath : '';
        setForm((f) => ({
          ...f,
          scope: field ? 'Field' : guess.transactionType ? 'Transaction' : 'Universal',
          transactionType: guess.transactionType,
          function: guess.function ?? f.function,
          fieldName: field,
        }));
      })
      .catch(() => live && setMetaError('Could not load transaction types. Close and try again.'));
    return () => { live = false; };
  }, [functionId, single]);

  const linking = choice !== 'new';
  const errors = useMemo(() => {
    const e = validateForm(form, { titleRequired: !!single });
    if (linking) { delete e.solution; delete e.title; }
    return e;
  }, [form, single, linking]);
  const classOk = !errors.transactionType && !errors.fieldName && !errors.function;
  const set = (patch: Partial<ClassForm>) => { setTouched(true); setForm((f) => ({ ...f, ...patch })); };

  const body = () => ({ ...toInput(form), title: single ? form.title.trim() : undefined, solution: form.solution.trim() || 'Preview' });
  const ref = single ? { errorLogId: single.id } : { functionId };

  // Server-side preview: runs the real matching, then undoes it.
  useEffect(() => {
    if (!meta || !classOk) { setPreview(null); return; }
    const mine = ++seq.current;
    setPreview(null);
    setPreviewError('');
    const t = setTimeout(async () => {
      try {
        const res = await useCases.preview(ref, body());
        if (mine === seq.current) setPreview(res);
      } catch (err) {
        if (mine === seq.current) setPreviewError(err instanceof ApiError ? err.message : 'Could not check existing use cases.');
      }
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta, classOk, form.scope, form.transactionType, form.function, form.fieldName]);

  // Same or similar wording already saved (same transaction type): offered, never linked silently.
  useEffect(() => {
    if (!single || !meta) return;
    let live = true;
    libraryService
      .match(single.message, form.transactionType || undefined)
      .then((m) => live && setNear([...m.exact.map((x) => ({ ...x, exact: true })), ...m.similar.map((x) => ({ ...x, exact: false }))]))
      .catch(() => undefined);
    return () => { live = false; };
  }, [single, meta, form.transactionType]);

  // The identical case (same scope, type, direction, field and wording) cannot be created twice: it is the one to link.
  const identical = preview?.items.find((i) => i.result === 'linked');
  const candidates: Candidate[] = useMemo(() => {
    const list = [...near];
    if (identical && !list.some((c) => c.id === identical.useCaseId))
      list.unshift({ id: identical.useCaseId, title: identical.title, scope: form.scope, transactionType: form.transactionType || null, function: form.function, fieldName: form.fieldName || null, exact: true });
    return list;
  }, [near, identical, form.scope, form.transactionType, form.function, form.fieldName]);
  useEffect(() => {
    if (!single) return; // a group has no single case to link to: the server links each error by its wording
    if (identical && !choiceTouched) setChoice(identical.useCaseId);
    if (!identical && !choiceTouched && choice !== 'new' && !candidates.some((c) => c.id === choice)) setChoice('new');
  }, [single, identical, choiceTouched, candidates, choice]);

  const submit = async () => {
    setTouched(true);
    if (Object.keys(errors).length || submitting) return;
    setSubmitting(true);
    onClose();
    if (single && linking) await useCases.linkError(single.id, choice, candidates.find((c) => c.id === choice)?.title ?? 'Use case');
    else if (single) await useCases.addErrors(single.id, body());
    else await useCases.addFunction(functionId, body());
  };

  // Deleted cases the same wording maps to: adding would skip them, so offer to bring them back.
  const deleted = useMemo(() => {
    const m = new Map((preview?.items ?? []).filter((i) => i.result === 'ignored').map((i) => [i.useCaseId, i.title]));
    return [...m].map(([id, t]) => ({ id, title: t }));
  }, [preview]);
  const nothingToDo = !!preview && preview.created + preview.linked === 0;
  const restore = async () => {
    setTouched(true);
    if (Object.keys(errors).length || submitting) return;
    setSubmitting(true);
    onClose();
    await useCases.restoreAndAdd(single ? { errorLogId: single.id } : { functionId }, deleted.map((d) => d.id), body());
  };

  const title = single ? 'Add to use case' : `Add ${countLabel((target as { errors: number }).errors, 'error')} of ${functionId}`;
  const mustLink = !!identical && !!single;

  return (
    <Modal title={title} onClose={onClose} size="lg" locked={submitting}>
      <div className="space-y-3">
        {single && <p className="text-xs text-text-secondary break-words bg-bg-light rounded-lg px-3 py-2">{single.message}</p>}
        {!single && <p className="text-xs text-text-secondary">Errors with the same wording become one use case; different wordings each get their own.</p>}
        {metaError ? (
          <p role="alert" className="text-xs text-red-700">{metaError}</p>
        ) : (
          <ClassificationFields form={form} errors={touched ? errors : {}} meta={meta} onChange={set} hideTitle={!single || linking} disabled={submitting} />
        )}
        {single && candidates.length > 0 && (
          <fieldset className="text-xs rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 space-y-1.5">
            <legend className="px-1 font-semibold text-amber-800">{mustLink ? 'This use case already exists' : 'Similar use cases already exist'}</legend>
            {!mustLink && (
              <label className="flex items-start gap-2">
                <input type="radio" name="uc-choice" checked={choice === 'new'} onChange={() => { setChoiceTouched(true); setChoice('new'); }} />
                <span>Create a new use case</span>
              </label>
            )}
            {candidates.map((c) => (
              <label key={c.id} className="flex items-start gap-2">
                <input type="radio" name="uc-choice" checked={choice === c.id} onChange={() => { setChoiceTouched(true); setChoice(c.id); }} />
                <span>
                  <span className="font-semibold">Link to existing:</span> {c.title}
                  <span className="block text-text-secondary">{SCOPE_LABEL[c.scope]}{c.transactionType ? ` · ${meta?.transactionTypes.find((t) => t.key === c.transactionType)?.label ?? c.transactionType}` : ''}{c.fieldName ? ` · ${c.fieldName}` : ''}{c.exact ? ' · same wording' : ''}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {!linking && (
          <p role="status" className={`text-xs rounded-lg px-3 py-2 ${previewError ? 'bg-red-50 text-red-700' : 'bg-bg-light text-text-secondary'}`}>
            {previewError || (preview ? describe(preview) : classOk ? 'Checking existing use cases…' : 'Choose where this use case applies.')}
          </p>
        )}
        {!linking && deleted.length > 0 && (
          <div role="alert" className="text-xs rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 space-y-1.5 text-amber-900">
            <p>
              {deleted.length === 1 ? <>This error matches the deleted use case <span className="font-semibold">“{deleted[0].title}”</span>.</> : <>These errors match {deleted.length} deleted use cases.</>}{' '}
              {nothingToDo ? 'Adding it as is would do nothing.' : 'Those errors would be skipped.'}
            </p>
            <p>Restore it to add this error to it, or change the scope, transaction type or field to make it a different use case.</p>
            {useCases.canRestore ? (
              <button type="button" disabled={submitting} onClick={() => void restore()} className="px-2.5 py-1 font-semibold rounded-md bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50">
                Restore and add
              </button>
            ) : (
              <p>Ask someone who can delete use cases to restore it on the Use cases page (Show deleted).</p>
            )}
          </div>
        )}
        {linking && <p role="status" className="text-xs rounded-lg px-3 py-2 bg-bg-light text-text-secondary">The error is attached to the chosen use case. No migration pair is changed.</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-border bg-white hover:bg-bg-light">Cancel</button>
          <button type="button" disabled={(!linking && (!preview || nothingToDo)) || submitting} onClick={submit} className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">
            {linking ? 'Link to existing' : 'Add to use case'}
          </button>
        </div>
      </div>
    </Modal>
  );
};
