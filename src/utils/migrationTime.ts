import type { MigrationStatus } from '@/api/adminMigrations';

const FINISHED: MigrationStatus[] = ['COMPLETED', 'PARTIAL_SUCCESS'];

/** Creation to completion in whole minutes; "—" when not completed. Not updatedAt: later edits (QA review) move it. */
export function formatMigrationTime(m: { status: MigrationStatus; createdAt: string; completedAt: string | null }): string {
  if (!FINISHED.includes(m.status) || !m.completedAt) return '—';
  const ms = Date.parse(m.completedAt) - Date.parse(m.createdAt);
  if (!(ms >= 0)) return '—';
  return ms < 60_000 ? '<1 min' : `${Math.round(ms / 60_000)} min`;
}
