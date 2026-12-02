import { describe, expect, it } from 'vitest';
import { formatDuration, formatElapsed, formatRecords, formatMinutes } from '../migrationTime';

const row = {
  status: 'COMPLETED' as const,
  startedAt: '2026-11-30T10:00:00Z',
  completedAt: '2026-11-30T12:15:20Z',
};

describe('formatDuration', () => {
  it('measures the run from start to completion', () => {
    expect(formatDuration(row)).toBe('2 h 15 min');
    expect(formatDuration({ ...row, status: 'PARTIAL_SUCCESS' })).toBe('2 h 15 min');
  });

  it('does not show a short run as zero', () => {
    expect(formatDuration({ ...row, completedAt: '2026-11-30T10:00:40Z' })).toBe('<1 min');
  });

  it('is blank when not finished or the times are unusable', () => {
    expect(formatDuration({ ...row, completedAt: null })).toBe('—');
    expect(formatDuration({ ...row, startedAt: null })).toBe('—');
    expect(formatDuration({ ...row, status: 'RUNNING' })).toBe('—');
    expect(formatDuration({ ...row, status: 'UNDER_REVIEW' })).toBe('—');
    expect(formatDuration({ ...row, completedAt: '2026-11-30T09:00:00Z' })).toBe('—');
    expect(formatDuration({ ...row, completedAt: 'not a date' })).toBe('—');
  });
});

describe('formatElapsed', () => {
  it('uses the two largest units', () => {
    expect(formatElapsed(42 * 60_000)).toBe('42 min');
    expect(formatElapsed(60 * 60_000)).toBe('1 h');
    expect(formatElapsed((3 * 1440 + 4 * 60 + 10) * 60_000)).toBe('3 d 4 h');
    expect(formatElapsed(2 * 1440 * 60_000)).toBe('2 d');
  });
});

describe('formatRecords', () => {
  const base = { status: 'COMPLETED' as const, startedAt: row.startedAt, dataCount: { totalRecords: 1250 } };

  it('shows migrated / total with the failures flagged', () => {
    const v = formatRecords({ ...base, migratedRecords: 1238, failedRecords: 12, errorLogFailures: { records: 30, otherErrors: 0 } });
    expect(v.main).toBe('1,238 / 1,250');
    expect(v.badge).toMatchObject({ text: '12 failed', tone: 'danger' });
    expect(v.title).toMatch(/Reported by the tool: 1,238 migrated, 12 failed/);
  });

  it('ticks a run where everything migrated', () => {
    expect(formatRecords({ ...base, migratedRecords: 1250, failedRecords: 0 }).badge).toMatchObject({ text: '✓ All migrated', tone: 'success' });
  });

  it('never ticks a run that left records behind without failures', () => {
    const v = formatRecords({ ...base, migratedRecords: 1200, failedRecords: 0 });
    expect(v.badge).toMatchObject({ text: '50 not migrated', tone: 'warning' });
    expect(v.title).toMatch(/50 source records neither migrated nor failed/);
  });

  it('notes counts above the source total', () => {
    const v = formatRecords({ ...base, migratedRecords: 1300, failedRecords: 0 });
    expect(v.badge?.tone).toBe('success');
    expect(v.title).toMatch(/exceeds the source count by 50/);
  });

  it('uses migrated + failed as the total when no source count exists', () => {
    const v = formatRecords({ ...base, dataCount: null, migratedRecords: 90, failedRecords: 10 });
    expect(v.main).toBe('90 / 100');
    expect(v.title).toMatch(/No source count/);
  });

  it('shows the source total alone until the outcome is reported', () => {
    const v = formatRecords({ ...base, status: 'RUNNING' });
    expect(v.main).toBe('1,250');
    expect(v.badge).toBeNull();
    expect(formatRecords(base).title).toMatch(/hasn't reported how many/);
  });

  it('ignores a half-reported outcome', () => {
    expect(formatRecords({ ...base, migratedRecords: 1250, failedRecords: null }).main).toBe('1,250');
  });

  it('flags error-log failures as an estimate once the run started', () => {
    const v = formatRecords({ ...base, status: 'FAILED', errorLogFailures: { records: 3, otherErrors: 1 } });
    expect(v.badge).toMatchObject({ text: '~3 failed', tone: 'warning' });
    expect(v.title).toMatch(/estimate/);
    expect(v.title).toMatch(/1 error not tied to a record/);
    expect(formatRecords({ ...base, status: 'DRAFT', startedAt: null, errorLogFailures: { records: 3, otherErrors: 0 } }).badge).toBeNull();
  });

  it('is a dash when nothing is counted, and lists categories on hover', () => {
    expect(formatRecords({ status: 'DRAFT', startedAt: null }).main).toBe('—');
    expect(formatRecords({ status: 'DRAFT', startedAt: null }).title).toBe('Not counted yet.');
    expect(formatRecords({ ...base, dataCount: { totalRecords: 5, categories: { invoices: 3, contacts: 2 } } }).title)
      .toMatch(/invoices: 3\ncontacts: 2/);
  });
});

describe('formatMinutes', () => {
  it('formats server averages', () => {
    expect(formatMinutes(null)).toBe('—');
    expect(formatMinutes(0)).toBe('<1 min');
    expect(formatMinutes(42)).toBe('42 min');
  });
});
