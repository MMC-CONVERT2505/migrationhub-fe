import React from 'react';
import { Link } from 'react-router-dom';
import { ATTENTION_LABEL, type MigrationAttention } from '@/api/adminMigrations';
import { cn, formatNumber } from '@/utils/format';
import type { AnalyticsAttention } from '@/types/api';

interface Props {
  data: AnalyticsAttention | null;
  failed?: boolean;
  pairId?: string;
}

export const NeedsAttention: React.FC<Props> = ({ data, failed, pairId }) => {
  const items: Array<{ key: MigrationAttention; count: number; hint: string }> = data
    ? [
        { key: 'failed', count: data.failed, hint: 'Migrations that failed' },
        { key: 'stuck', count: data.stuck, hint: `No update for over ${data.stuckAfterMinutes} min` },
        { key: 'qa_pending', count: data.qaPending, hint: 'Finished, QA not recorded' },
        { key: 'karbon_failed', count: data.karbonFailed, hint: 'Karbon did not accept the update' },
      ]
    : [];

  return (
    <section aria-label="Needs attention" className="bg-white border border-border rounded-xl shadow-card mb-5">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-b border-border bg-bg-light rounded-t-xl">
        <h3 className="text-sm font-bold text-text-primary">Needs attention</h3>
        <span className="text-xs text-text-secondary">Right now · not limited by the date filter</span>
      </div>

      {!data ? (
        <p className="px-5 py-4 text-sm text-text-secondary">{failed ? 'Could not load. Retrying…' : 'Loading…'}</p>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 p-4">
          {items.map((item) => (
            <Link
              key={item.key}
              to={`/admin/migrations?attention=${item.key}${pairId ? `&pair=${encodeURIComponent(pairId)}` : ''}`}
              className="block rounded-lg border border-border p-3 hover:border-border-medium hover:bg-bg-light transition-colors"
            >
              <p className={cn('text-2xl font-bold leading-none mb-1', item.count > 0 ? 'text-red-600' : 'text-text-primary')}>
                {formatNumber(item.count)}
              </p>
              <p className="text-xs font-semibold text-text-primary">{ATTENTION_LABEL[item.key]}</p>
              <p className="text-[11px] text-text-secondary">{item.hint}</p>
            </Link>
          ))}
        </div>
      )}

      {!!data?.mmcFailed && (
        <p className="px-5 pb-3 text-xs text-amber-700">
          {formatNumber(data.mmcFailed)} MMC website order sync {data.mmcFailed === 1 ? 'record has' : 'records have'} failed or uncertain steps (no list page yet).
        </p>
      )}
      {data && failed && <p className="px-5 pb-3 text-xs text-amber-700">These counts may be out of date.</p>}
    </section>
  );
};
