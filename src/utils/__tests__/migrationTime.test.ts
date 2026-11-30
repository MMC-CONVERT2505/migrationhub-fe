import { describe, expect, it } from 'vitest';
import { formatMinutes, formatProcessing, formatTurnaround } from '../migrationTime';

const row = { status: 'COMPLETED' as const, createdAt: '2026-11-30T10:00:00Z', completedAt: '2026-11-30T12:15:20Z' };

describe('formatTurnaround', () => {
  it('shows whole minutes from creation to completion', () => {
    expect(formatTurnaround(row)).toBe('135 min');
    expect(formatTurnaround({ ...row, status: 'PARTIAL_SUCCESS' })).toBe('135 min');
  });

  it('does not show a short run as zero', () => {
    expect(formatTurnaround({ ...row, completedAt: '2026-11-30T10:00:40Z' })).toBe('<1 min');
  });

  it('is blank when not completed or the time is unknown', () => {
    expect(formatTurnaround({ ...row, completedAt: null })).toBe('—');
    expect(formatTurnaround({ ...row, status: 'RUNNING' })).toBe('—');
    expect(formatTurnaround({ ...row, status: 'UNDER_REVIEW' })).toBe('—');
    expect(formatTurnaround({ ...row, completedAt: '2026-11-30T09:00:00Z' })).toBe('—');
  });

  it('measures processing from the start of the run', () => {
    expect(formatProcessing({ ...row, startedAt: '2026-11-30T12:00:00Z' })).toBe('15 min');
    expect(formatProcessing({ ...row, startedAt: null })).toBe('—');
  });

  it('formats server averages', () => {
    expect(formatMinutes(null)).toBe('—');
    expect(formatMinutes(0)).toBe('<1 min');
    expect(formatMinutes(42)).toBe('42 min');
  });
});
