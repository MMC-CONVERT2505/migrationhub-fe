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

export type RecordsTone = 'danger' | 'warning' | 'success';

export interface RecordsView {
  /** "1,238 / 1,250" once the outcome is known, the source total before, "—" when uncounted. */
  main: string;
  /** "12 failed", "All migrated"…: shown only when there is something to say. */
  badge: { text: string; tone: RecordsTone; label: string } | null;
  /** Hover text: where the numbers come from, and anything that doesn't add up. */
  title: string;
}

const n = (v: number) => v.toLocaleString('en-AU');
const plural = (v: number, word: string) => `${n(v)} ${word}${v === 1 ? '' : 's'}`;

/**
 * The Records cell. The tool's reported outcome (migrated + failed) wins; until it
 * reports one, the source count stands alone, with failures from the error log
 * flagged as an estimate.
 */
export function formatRecords(m: {
  status: MigrationStatus;
  startedAt: string | null;
  dataCount?: { totalRecords: number; categories?: Record<string, number> | null } | null;
  migratedRecords?: number | null;
  failedRecords?: number | null;
  errorLogFailures?: { records: number; otherErrors: number } | null;
}): RecordsView {
  const total = m.dataCount?.totalRecords ?? null;
  const notes: string[] = [];
  let main: string;
  let badge: RecordsView['badge'] = null;

  if (m.migratedRecords != null && m.failedRecords != null) {
    const migrated = m.migratedRecords;
    const failed = m.failedRecords;
    main = `${n(migrated)} / ${n(total ?? migrated + failed)}`;
    notes.push(`Reported by the tool: ${n(migrated)} migrated, ${n(failed)} failed.`);
    if (total == null) notes.push('No source count: total = migrated + failed.');
    const unaccounted = total == null ? 0 : total - migrated - failed;

    if (failed > 0) {
      badge = { text: `${n(failed)} failed`, tone: 'danger', label: plural(failed, 'failed record') };
    } else if (unaccounted > 0) {
      // Nothing failed, but not everything arrived: never show that as a clean run.
      badge = { text: `${n(unaccounted)} not migrated`, tone: 'warning', label: plural(unaccounted, 'record') + ' not migrated' };
    } else {
      badge = { text: '✓ All migrated', tone: 'success', label: 'All records migrated' };
    }
    if (unaccounted > 0) notes.push(`${plural(unaccounted, 'source record')} neither migrated nor failed (skipped or not attempted).`);
    if (unaccounted < 0) notes.push(`Migrated + failed exceeds the source count by ${n(-unaccounted)}.`);
  } else {
    main = total == null ? '—' : n(total);
    notes.push(total == null ? 'Not counted yet.' : 'Records found in the source.');
    const started = m.startedAt != null || HAS_RUN.includes(m.status);
    const estimated = m.errorLogFailures?.records ?? 0;
    if (started && estimated > 0) {
      badge = { text: `~${n(estimated)} failed`, tone: 'warning', label: `About ${plural(estimated, 'failed record')}` };
      notes.push(`${plural(estimated, 'failed record')} in the error log (estimate: the tool hasn't reported its counts).`);
    } else if (started && FINISHED.includes(m.status)) {
      notes.push("The tool hasn't reported how many records migrated.");
    }
  }

  const other = m.errorLogFailures?.otherErrors ?? 0;
  if (other > 0) notes.push(`${plural(other, 'error')} not tied to a record (auth, API…).`);

  const categories = Object.entries(m.dataCount?.categories ?? {});
  if (categories.length) notes.push('', ...categories.map(([name, v]) => `${name}: ${n(v)}`));

  return { main, badge, title: notes.join('\n') };
}
