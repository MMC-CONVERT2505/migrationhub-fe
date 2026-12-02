import type { MigrationStatus } from '@/api/adminMigrations';

const FINISHED: MigrationStatus[] = ['COMPLETED', 'PARTIAL_SUCCESS'];
const HAS_RUN: MigrationStatus[] = ['RUNNING', 'PARTIAL_SUCCESS', 'UNDER_REVIEW', 'COMPLETED', 'FAILED'];

const MINUTE = 60_000;

/** "<1 min", "42 min", "2 h 5 min", "3 d 4 h": the two largest units. */
export function formatElapsed(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  if (ms < MINUTE) return '<1 min';
  const totalMin = Math.round(ms / MINUTE);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) return hours ? `${days} d ${hours} h` : `${days} d`;
  if (hours > 0) return mins ? `${hours} h ${mins} min` : `${hours} h`;
  return `${mins} min`;
}

/**
 * Migration duration: the run itself, start to completion. Blank until it finishes,
 * or when either time is missing or out of order (clock skew, bad data).
 */
export function formatDuration(m: { status: MigrationStatus; startedAt: string | null; completedAt: string | null }): string {
  if (!FINISHED.includes(m.status) || !m.startedAt || !m.completedAt) return '—';
  return formatElapsed(Date.parse(m.completedAt) - Date.parse(m.startedAt));
}

/** A server average, already in whole minutes; null when nothing has completed. */
export const formatMinutes = (minutes: number | null | undefined): string =>
  minutes == null ? '—' : minutes === 0 ? '<1 min' : `${minutes.toLocaleString('en-AU')} min`;

export interface FailedRecordsView {
  text: string;
  failed: boolean;
  title?: string;
}

const n = (v: number) => v.toLocaleString('en-AU');

/**
 * "failed / total" records. The tool's own reported counts win; without them the
 * failed count falls back to the error log. Blank before the run starts.
 */
export function formatFailedRecords(m: {
  status: MigrationStatus;
  startedAt: string | null;
  dataCount?: { totalRecords: number } | null;
  migratedRecords?: number | null;
  failedRecords?: number | null;
  errorLogFailures?: { records: number; otherErrors: number } | null;
}): FailedRecordsView {
  if (!m.startedAt && !HAS_RUN.includes(m.status)) return { text: '—', failed: false };
  const reported = m.failedRecords != null && m.migratedRecords != null;
  const failed = reported ? m.failedRecords! : (m.errorLogFailures?.records ?? 0);
  const other = m.errorLogFailures?.otherErrors ?? 0;
  // The source count is the total; without it, a reported outcome is the next best.
  const total = m.dataCount?.totalRecords ?? (reported ? m.migratedRecords! + m.failedRecords! : null);

  const notes: string[] = [
    reported
      ? `Reported by the tool: ${n(m.migratedRecords!)} migrated, ${n(m.failedRecords!)} failed.`
      : 'From the error log: the tool did not report its counts.',
  ];
  if (m.dataCount == null) {
    notes.push(reported ? 'Total = migrated + failed: no source count was reported.' : 'Total unknown: no source count was reported.');
  } else if (failed > m.dataCount.totalRecords) {
    notes.push('More failures than source records: the source count did not include them.');
  } else if (reported) {
    const unaccounted = m.dataCount.totalRecords - m.migratedRecords! - m.failedRecords!;
    if (unaccounted > 0) notes.push(`${n(unaccounted)} source record${unaccounted === 1 ? '' : 's'} neither migrated nor failed (skipped or not attempted).`);
    if (unaccounted < 0) notes.push(`Migrated + failed exceeds the source count by ${n(-unaccounted)}.`);
  }
  if (other > 0) notes.push(`${n(other)} error${other === 1 ? '' : 's'} not tied to a record (auth, API…).`);

  return {
    text: `${n(failed)} / ${total == null ? '—' : n(total)}`,
    failed: failed > 0,
    title: notes.join('\n'),
  };
}
