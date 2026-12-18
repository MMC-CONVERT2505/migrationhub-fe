import { describe, expect, it } from 'vitest';
import { emptyForm, plainify, splitFunctionId, toInput, validateForm } from '../classification';

const meta = { transactionTypes: [{ key: 'bill_payments', label: 'Bill payments' }], fields: {} };
const ok = { title: 't', solution: 's' };

describe('validateForm', () => {
  it('universal needs only a use case and solution', () => {
    expect(validateForm(emptyForm({ scope: 'Universal', ...ok }))).toEqual({});
  });
  it('transaction scope needs a type; field scope also needs a field (Both is allowed)', () => {
    expect(validateForm(emptyForm({ scope: 'Transaction', ...ok })).transactionType).toBeTruthy();
    const f = emptyForm({ scope: 'Field', transactionType: 'bills', function: 'Both', ...ok });
    expect(validateForm(f).fieldName).toBeTruthy();
    expect(validateForm({ ...f, fieldName: 'Vendor' })).toEqual({});
  });
  it('does not require a title when adding a group', () => {
    expect(validateForm(emptyForm({ scope: 'Universal', solution: 's' }), { titleRequired: false })).toEqual({});
  });
});

describe('toInput', () => {
  it('never sends a type or field for a universal case', () => {
    expect(toInput(emptyForm({ scope: 'Universal', transactionType: 'bills', fieldName: 'Vendor' }))).toMatchObject({ transactionType: undefined, fieldName: undefined });
  });
});

describe('helpers', () => {
  it('reads type and direction from a function id', () => {
    expect(splitFunctionId('bill_payments.push', meta)).toEqual({ transactionType: 'bill_payments', function: 'Push' });
    expect(splitFunctionId('mystery.sync', meta)).toEqual({ transactionType: '', function: null });
  });
  it('uses the prototype wording for known errors', () => {
    expect(plainify('Attachment invoice_9012.pdf exceeds maximum file size.')).toBe('Attachment is too large for the new system');
    expect(plainify('Credit Note cannot be allocated as the allocation amount is greater than the amount remaining on the Credit Note')).toBe('Payment uses more credit than is left on the credit note');
    expect(plainify('Journal entry 56 is out of balance by 0.02')).toBe('Journal does not balance');
    expect(plainify('Refund receipt 12: payment method Cheque not found')).toBe('Payment method does not exist in the new system');
  });
  it('cleans up an unknown error: ids, numbers and file names removed', () => {
    expect(plainify('Bill payment 3176: widget 9 failed for scan.png.')).toBe('Bill payment: widget failed for file');
  });
});
