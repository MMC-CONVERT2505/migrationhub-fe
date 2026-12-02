import { describe, expect, it } from 'vitest';
import { formatDuration, formatElapsed, formatFailedRecords, formatMinutes } from '../migrationTime';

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

describe('formatFailedRecords', () => {
  const ran = { status: 'COMPLETED' as const, startedAt: row.startedAt, dataCount: { totalRecords: 4500 } };

  it('prefers the counts the tool reported', () => {
    const view = formatFailedRecords({
      ...ran,
      migratedRecords: 4488,
      failedRecords: 12,
      errorLogFailures: { records: 30, otherErrors: 0 },
    });
    expect(view.text).toBe('12 / 4,500');
    expect(view.failed).toBe(true);
    expect(view.title).toMatch(/Reported by the tool: 4,488 migrated, 12 failed/);
  });

  it('falls back to the error log when the tool reported nothing', () => {
    const view = formatFailedRecords({ ...ran, failedRecords: null, errorLogFailures: { records: 3, otherErrors: 0 } });
    expect(view.text).toBe('3 / 4,500');
    expect(view.title).toMatch(/From the error log/);
    expect(formatFailedRecords({ ...ran }).text).toBe('0 / 4,500');
  });

  it('ignores a half-reported outcome', () => {
    expect(formatFailedRecords({ ...ran, failedRecords: 9, migratedRecords: null }).text).toBe('0 / 4,500');
  });

  it('is blank before the run starts', () => {
    expect(formatFailedRecords({ ...ran, status: 'DRAFT', startedAt: null }).text).toBe('—');
  });

  it('derives the total from the outcome when no source count exists', () => {
    expect(formatFailedRecords({ ...ran, dataCount: null, migratedRecords: 90, failedRecords: 10 }).text).toBe('10 / 100');
    expect(formatFailedRecords({ ...ran, dataCount: null, errorLogFailures: { records: 3, otherErrors: 0 } }).text).toBe('3 / —');
  });

  it('explains counts that do not add up', () => {
    expect(formatFailedRecords({ ...ran, migratedRecords: 4000, failedRecords: 0 }).title).toMatch(/500 source records neither/);
    expect(formatFailedRecords({ ...ran, migratedRecords: 4600, failedRecords: 0 }).title).toMatch(/exceeds the source count by 100/);
    expect(formatFailedRecords({ ...ran, dataCount: { totalRecords: 2 }, migratedRecords: 0, failedRecords: 5 }).title)
      .toMatch(/More failures/);
    expect(formatFailedRecords({ ...ran, errorLogFailures: { records: 0, otherErrors: 1 } }).title).toMatch(/1 error not tied/);
  });
});

describe('formatMinutes', () => {
  it('formats server averages', () => {
    expect(formatMinutes(null)).toBe('—');
    expect(formatMinutes(0)).toBe('<1 min');
    expect(formatMinutes(42)).toBe('42 min');
  });
});
