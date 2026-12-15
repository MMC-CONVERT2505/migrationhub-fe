import React, { useState } from 'react';
import { Modal } from '@/components/admin/Modal';
import { ApiError } from '@/api/client';
import {
  USE_CASE_STATUSES,
  type ModuleInput,
  type UseCase,
  type UseCaseInput,
  type UseCaseModule,
  type UseCaseStatus,
} from '@/api/useCases';

export const STATUS_LABEL: Record<UseCaseStatus, string> = {
  NotSet: 'Not set',
  ToDo: 'To do',
  InProgress: 'In progress',
  ReadyForUat: 'Ready for UAT',
  Done: 'Done',
  Bug: 'Bug',
};

export const STATUS_STYLE: Record<UseCaseStatus, string> = {
  NotSet: 'bg-gray-100 text-gray-600',
  ToDo: 'bg-amber-50 text-amber-700',
  InProgress: 'bg-blue-50 text-blue-700',
  ReadyForUat: 'bg-purple-50 text-purple-700',
  Done: 'bg-green-50 text-green-700',
  Bug: 'bg-red-50 text-red-700',
};

export const fieldClass =
  'w-full px-3 py-2 text-sm border border-border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500';

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="block">
    <span className="block mb-1 text-xs font-semibold text-text-secondary">{label}</span>
    {children}
  </label>
);

export const StatusOptions = () => (
  <>
    {USE_CASE_STATUSES.map((s) => (
      <option key={s} value={s}>{STATUS_LABEL[s]}</option>
    ))}
  </>
);

/** Submit handling shared by both dialogs: stays open and shows the server's reason on failure. */
function useSubmit(onClose: () => void) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const submit = async (action: () => Promise<void>) => {
    setSaving(true);
    setError('');
    try {
      await action();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save.');
      setSaving(false);
    }
  };
  return { saving, error, submit };
}

const Footer: React.FC<{ saving: boolean; error: string; onClose: () => void }> = ({ saving, error, onClose }) => (
  <>
    {error && <div role="alert" className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
    <div className="flex justify-end gap-2">
      <button type="button" onClick={onClose} disabled={saving} className="px-4 py-2 text-sm font-medium text-text-secondary border border-border rounded-lg hover:bg-bg-light">
        Cancel
      </button>
      <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60">
        {saving ? 'Saving…' : 'Save'}
      </button>
    </div>
  </>
);

export const ModuleDialog: React.FC<{
  module?: UseCaseModule;
  onSave: (data: ModuleInput & { name: string }) => Promise<void>;
  onClose: () => void;
}> = ({ module, onSave, onClose }) => {
  const [form, setForm] = useState({
    name: module?.name ?? '',
    devStatus: module?.devStatus ?? ('NotSet' as UseCaseStatus),
    uatStatus: module?.uatStatus ?? ('NotSet' as UseCaseStatus),
    notes: module?.notes ?? '',
  });
  const { saving, error, submit } = useSubmit(onClose);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  return (
    <Modal title={module ? 'Edit module' : 'Add module'} onClose={onClose} size="lg" locked={saving}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void submit(() => onSave(form)); }}>
        <Field label="Function name or feature">
          <input className={fieldClass} value={form.name} onChange={(e) => set({ name: e.target.value })} required maxLength={120} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Development status">
            <select className={fieldClass} value={form.devStatus} onChange={(e) => set({ devStatus: e.target.value as UseCaseStatus })}><StatusOptions /></select>
          </Field>
          <Field label="UAT status">
            <select className={fieldClass} value={form.uatStatus} onChange={(e) => set({ uatStatus: e.target.value as UseCaseStatus })}><StatusOptions /></select>
          </Field>
        </div>
        <Field label="Notes">
          <textarea className={fieldClass} rows={3} value={form.notes} onChange={(e) => set({ notes: e.target.value })} maxLength={4000} />
        </Field>
        <Footer saving={saving} error={error} onClose={onClose} />
      </form>
    </Modal>
  );
};

export const UseCaseDialog: React.FC<{
  useCase?: UseCase;
  onSave: (data: UseCaseInput & { scenario: string }) => Promise<void>;
  onClose: () => void;
}> = ({ useCase, onSave, onClose }) => {
  const [form, setForm] = useState({
    reference: useCase?.reference ?? '',
    section: useCase?.section ?? '',
    scenario: useCase?.scenario ?? '',
    exampleRef: useCase?.exampleRef ?? '',
    solution: useCase?.solution ?? '',
    comments: useCase?.comments ?? '',
    status: useCase?.status ?? ('NotSet' as UseCaseStatus),
    isCritical: useCase?.isCritical ?? false,
  });
  const { saving, error, submit } = useSubmit(onClose);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  return (
    <Modal title={useCase ? 'Edit use case' : 'Add use case'} onClose={onClose} size="xl" locked={saving}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void submit(() => onSave(form)); }}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Reference (Sr No.)">
            <input className={fieldClass} value={form.reference} onChange={(e) => set({ reference: e.target.value })} maxLength={30} />
          </Field>
          <Field label="Section">
            <input className={fieldClass} value={form.section} onChange={(e) => set({ section: e.target.value })} maxLength={120} placeholder="e.g. Multi Currency" />
          </Field>
        </div>
        <Field label="Source case">
          <textarea className={fieldClass} rows={3} value={form.scenario} onChange={(e) => set({ scenario: e.target.value })} required maxLength={4000} />
        </Field>
        <Field label="Destination solution">
          <textarea className={fieldClass} rows={4} value={form.solution} onChange={(e) => set({ solution: e.target.value })} maxLength={8000} />
        </Field>
        <Field label="Example transaction numbers">
          <input className={fieldClass} value={form.exampleRef} onChange={(e) => set({ exampleRef: e.target.value })} maxLength={1000} />
        </Field>
        <Field label="Comments">
          <textarea className={fieldClass} rows={2} value={form.comments} onChange={(e) => set({ comments: e.target.value })} maxLength={4000} />
        </Field>
        <div className="grid grid-cols-2 gap-3 items-end">
          <Field label="Status">
            <select className={fieldClass} value={form.status} onChange={(e) => set({ status: e.target.value as UseCaseStatus })}><StatusOptions /></select>
          </Field>
          <label className="flex items-center gap-2 py-2 text-sm text-text-primary">
            <input type="checkbox" checked={form.isCritical} onChange={(e) => set({ isCritical: e.target.checked })} />
            Critical edge case
          </label>
        </div>
        <Footer saving={saving} error={error} onClose={onClose} />
      </form>
    </Modal>
  );
};
