import React from 'react';
import {
  FUNCTION_LABEL,
  SCOPE_HINT,
  SCOPE_LABEL,
  type ClassificationInput,
  type LibraryFunction,
  type LibraryMeta,
  type LibraryScope,
} from '@/api/useCaseLibrary';

export const fieldClass =
  'w-full px-3 py-2 text-sm border border-border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60 disabled:cursor-not-allowed';

export interface ClassForm {
  scope: LibraryScope;
  transactionType: string;
  function: LibraryFunction;
  fieldName: string;
  title: string;
  solution: string;
}

export const emptyForm = (over: Partial<ClassForm> = {}): ClassForm => ({
  scope: 'Transaction',
  transactionType: '',
  function: 'Push',
  fieldName: '',
  title: '',
  solution: '',
  ...over,
});

/** Same rules as the server; the server stays the authority. */
export function validateForm(f: ClassForm, opts: { titleRequired?: boolean } = {}): Partial<Record<keyof ClassForm, string>> {
  const e: Partial<Record<keyof ClassForm, string>> = {};
  if (f.scope !== 'Universal' && !f.transactionType) e.transactionType = 'Pick a transaction type.';
  if (f.scope === 'Field' && !f.fieldName) e.fieldName = 'Pick a field.';
  if ((opts.titleRequired ?? true) && !f.title.trim()) e.title = 'Enter the use case.';
  if (!f.solution.trim()) e.solution = 'Enter the solution.';
  return e;
}

/** What the server takes: a universal case never carries a type or field. */
export function toInput(f: ClassForm): ClassificationInput {
  const uni = f.scope === 'Universal';
  return {
    scope: f.scope,
    transactionType: uni ? undefined : f.transactionType || undefined,
    function: f.function,
    fieldName: uni ? undefined : f.fieldName || undefined,
  };
}

export const fieldsFor = (meta: LibraryMeta | null, type: string): string[] =>
  meta ? (meta.fields[type] ?? meta.fields._generic ?? []) : [];

const Err: React.FC<{ msg?: string }> = ({ msg }) => (msg ? <p role="alert" className="mt-1 text-xs text-red-600">{msg}</p> : null);

const Radios = <T extends string>({ name, value, options, onChange, hint }: {
  name: string; value: T; options: T[]; onChange: (v: T) => void; hint?: (v: T) => string | undefined;
}) => (
  <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label={name}>
    {options.map((o) => (
      <label key={o} className={`border rounded-lg px-2.5 py-2 text-xs cursor-pointer ${value === o ? 'border-orange-500 bg-orange-50' : 'border-border bg-white'}`}>
        <input type="radio" name={name} className="sr-only" checked={value === o} onChange={() => onChange(o)} />
        <span className="font-medium">{name === 'Scope' ? SCOPE_LABEL[o as LibraryScope] : FUNCTION_LABEL[o as LibraryFunction]}</span>
        {hint?.(o) && <span className="block text-text-secondary text-[11px]">{hint(o)}</span>}
      </label>
    ))}
  </div>
);

const Label: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="block">
    <span className="block mb-1 text-xs font-semibold text-text-secondary">{label}</span>
    {children}
  </div>
);

/**
 * The six inputs of the "add to use case" panel. Changing scope or transaction type clears what no
 * longer applies, so a stale field can never be submitted.
 */
export const ClassificationFields: React.FC<{
  form: ClassForm;
  errors: Partial<Record<keyof ClassForm, string>>;
  meta: LibraryMeta | null;
  onChange: (patch: Partial<ClassForm>) => void;
  /** Group adds take each error's own wording, so there is no single title to type. */
  hideTitle?: boolean;
  disabled?: boolean;
}> = ({ form, errors, meta, onChange, hideTitle, disabled }) => {
  const uni = form.scope === 'Universal';
  const fields = fieldsFor(meta, form.transactionType);
  return (
    <div className="space-y-3">
      <Label label="Scope">
        <Radios name="Scope" value={form.scope} options={['Universal', 'Transaction', 'Field'] as LibraryScope[]} hint={(s) => SCOPE_HINT[s]}
          onChange={(scope) => onChange({ scope, ...(scope === 'Universal' ? { transactionType: '', fieldName: '' } : {}) })} />
      </Label>
      <Label label="Transaction type">
        <select className={fieldClass} disabled={uni || disabled} value={form.transactionType} aria-label="Transaction type"
          onChange={(e) => onChange({ transactionType: e.target.value, fieldName: '' })}>
          <option value="">{uni ? 'All' : 'Select'}</option>
          {meta?.transactionTypes.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
        </select>
        <Err msg={errors.transactionType} />
      </Label>
      <Label label="Function">
        <Radios name="Function" value={form.function}
          options={['Push', 'Pull', 'Both'] as LibraryFunction[]}
          onChange={(fn) => onChange({ function: fn })} />
        <Err msg={errors.function} />
      </Label>
      <Label label="Field">
        <select className={fieldClass} disabled={uni || !form.transactionType || disabled} value={form.fieldName} aria-label="Field"
          onChange={(e) => onChange({ fieldName: e.target.value })}>
          <option value="">{uni ? 'All' : !form.transactionType ? 'Select transaction type first' : form.scope === 'Field' ? 'Select' : 'All fields'}</option>
          {form.fieldName && !fields.includes(form.fieldName) && <option value={form.fieldName}>{form.fieldName} (no longer in list)</option>}
          {fields.map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
        <Err msg={errors.fieldName} />
      </Label>
      {!hideTitle && (
        <Label label="Use case">
          <input className={fieldClass} value={form.title} maxLength={300} disabled={disabled} aria-label="Use case" onChange={(e) => onChange({ title: e.target.value })} />
          <Err msg={errors.title} />
        </Label>
      )}
      <Label label="Solution">
        <textarea className={fieldClass} rows={4} maxLength={8000} disabled={disabled} value={form.solution} aria-label="Solution" onChange={(e) => onChange({ solution: e.target.value })} />
        <Err msg={errors.solution} />
      </Label>
    </div>
  );
};

/** Known tool wordings -> plain language (the prototype's rule list). Anything else falls back to a cleaned-up copy. */
const PLAIN: [RegExp, string][] = [
  [/exceeds maximum file size/i, 'Attachment is too large for the new system'],
  [/credit note cannot be allocated.*greater than the amount remaining/i, 'Payment uses more credit than is left on the credit note'],
  [/no vendor credit or journal entry found/i, 'Bill payment has no credit or journal to apply against'],
  [/account type (\w+) is not allowed on expense/i, 'Expense uses an account type the new system does not allow'],
  [/tax code not mapped/i, 'Tax code does not exist in the new system'],
  [/out of balance/i, 'Journal does not balance'],
  [/line with no account/i, 'Journal line has no account'],
  [/payment method (.+) not found/i, 'Payment method does not exist in the new system'],
];

/** First draft of the use case line from an error message; the accountant can edit it. */
export const plainify = (msg: string): string => {
  for (const [re, text] of PLAIN) if (re.test(msg)) return text;
  const s = msg
    .replace(/\b[\w-]+\.(pdf|jpe?g|png|csv|xlsx?)\b/gi, 'file')
    .replace(/\b\d+(\.\d+)?\b/g, '')
    .replace(/["'][^"']*["']/g, '')
    .replace(/\s*:\s*/g, ': ')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s.:]+$/, '')
    .trim();
  return (s.charAt(0).toUpperCase() + s.slice(1)).slice(0, 300);
};

/** `bill_payments.push` → transaction type and direction, when they are known. */
export const splitFunctionId = (functionId: string, meta: LibraryMeta | null): { transactionType: string; function: LibraryFunction | null } => {
  const [type, dir] = functionId.toLowerCase().split('.');
  return {
    transactionType: meta?.transactionTypes.some((t) => t.key === type) ? type : '',
    function: dir === 'push' ? 'Push' : dir === 'pull' ? 'Pull' : null,
  };
};
