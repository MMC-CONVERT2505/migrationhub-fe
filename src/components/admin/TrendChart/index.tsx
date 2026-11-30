import React from 'react';
import { formatNumber } from '@/utils/format';
import type { AnalyticsTrend } from '@/types/api';

const SERIES = [
  { key: 'completed', label: 'Completed', color: '#16a34a' },
  { key: 'failed', label: 'Failed', color: '#dc2626' },
  { key: 'other', label: 'Not finished', color: 'rgb(var(--text-tertiary))' },
] as const;

/** The server sends calendar days, so format them as UTC to keep the same day in every zone. */
function bucketLabel(date: string, bucket: AnalyticsTrend['bucket']): string {
  const text = new Date(`${date}T00:00:00Z`).toLocaleDateString('en-AU', {
    timeZone: 'UTC',
    ...(bucket === 'month' ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' }),
  });
  return bucket === 'week' ? `Week of ${text}` : text;
}

interface Props {
  trend: AnalyticsTrend | null;
  failed?: boolean;
}

export const TrendChart: React.FC<Props> = ({ trend, failed }) => {
  const points = trend?.points ?? [];
  const max = Math.max(...points.map((p) => p.total), 1);
  const empty = points.every((p) => p.total === 0);

  return (
    <section aria-label="Migration trend" className="bg-white border border-border rounded-xl overflow-hidden shadow-card mb-5">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-border bg-bg-light">
        <div>
          <h3 className="text-sm font-bold text-text-primary">Migrations over time</h3>
          <p className="text-xs text-text-secondary mt-0.5">
            By creation date{trend ? `, per ${trend.bucket}` : ''}, with each order's current status
          </p>
        </div>
        <div className="flex gap-3">
          {SERIES.map((s) => (
            <span key={s.key} className="flex items-center gap-1.5 text-xs text-text-secondary">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      </div>

      <div className="p-5">
        {!trend ? (
          <p className="h-40 flex items-center justify-center text-sm text-text-secondary">{failed ? 'Could not load. Retrying…' : 'Loading…'}</p>
        ) : empty ? (
          <p className="h-40 flex items-center justify-center text-sm text-text-secondary">No migrations in this period</p>
        ) : (
          <>
            <p className="text-[10px] text-text-secondary font-mono mb-1">Peak {formatNumber(max)}</p>
            <div className="admin-scroll">
              <div className="flex items-end gap-0.5 h-40 border-b border-border">
                {points.map((p) => {
                  const values = { completed: p.completed, failed: p.failed, other: Math.max(p.total - p.completed - p.failed, 0) };
                  const text = `${bucketLabel(p.date, trend.bucket)}: ${p.total} total, ${p.completed} completed, ${p.failed} failed`;
                  return (
                    <div key={p.date} role="img" aria-label={text} title={text} className="flex-1 min-w-[6px] max-w-[48px] h-full flex flex-col-reverse">
                      {SERIES.map((s) => (
                        <div key={s.key} style={{ height: `${(values[s.key] / max) * 100}%`, backgroundColor: s.color }} />
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-between mt-1 text-[10px] text-text-secondary font-mono">
              <span>{bucketLabel(points[0].date, trend.bucket)}</span>
              {points.length > 1 && <span>{bucketLabel(points[points.length - 1].date, trend.bucket)}</span>}
            </div>
          </>
        )}
      </div>
    </section>
  );
};
