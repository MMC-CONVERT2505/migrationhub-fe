import { describe, expect, it } from 'vitest';
import { formatMigrationTime } from '../migrationTime';

const row = { status: 'COMPLETED' as const, createdAt: '2026-11-30T10:00:00Z', completedAt: '2026-11-30T12:15:20Z' };

describe('formatMigrationTime', () => {
  it('shows whole minutes from creation to completion', () => {
    expect(formatMigrationTime(row)).toBe('135 min');
    expect(formatMigrationTime({ ...row, status: 'PARTIAL_SUCCESS' })).toBe('135 min');
  });

  it('does not show a short run as zero', () => {
    expect(formatMigrationTime({ ...row, completedAt: '2026-11-30T10:00:40Z' })).toBe('<1 min');
  });

  it('is blank when not completed or the time is unknown', () => {
    expect(formatMigrationTime({ ...row, completedAt: null })).toBe('—');
    expect(formatMigrationTime({ ...row, status: 'RUNNING' })).toBe('—');
    expect(formatMigrationTime({ ...row, status: 'UNDER_REVIEW' })).toBe('—');
    expect(formatMigrationTime({ ...row, completedAt: '2026-11-30T09:00:00Z' })).toBe('—');
  });
});
