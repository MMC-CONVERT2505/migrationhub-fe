import type { MigrationStatus } from '@/api/adminMigrations';

const FINISHED: MigrationStatus[] = ['COMPLETED', 'PARTIAL_SUCCESS'];

const between = (status: MigrationStatus, start: string | null, end: string | null): string => {
  if (!FINISHED.includes(status) || !start || !end) return '—';
  const ms = Date.parse(end) - Date.parse(start);
  if (!(ms >= 0)) return '—';
  return ms < 60_000 ? '<1 min' : `${Math.round(ms / 60_000)} min`;
};

/** Turnaround: creation to completion. Not updatedAt: later edits (QA review) move it. */
export function formatTurnaround(m: { status: MigrationStatus; createdAt: string; completedAt: string | null }): string {
  return between(m.status, m.createdAt, m.completedAt);
}

/** Processing: the run itself, start to completion. */
export function formatProcessing(m: { status: MigrationStatus; startedAt: string | null; completedAt: string | null }): string {
  return between(m.status, m.startedAt, m.completedAt);
}

/** A server average, already in whole minutes; null when nothing has completed. */
export const formatMinutes = (minutes: number | null | undefined): string =>
  minutes == null ? '—' : minutes === 0 ? '<1 min' : `${minutes.toLocaleString('en-AU')} min`;
