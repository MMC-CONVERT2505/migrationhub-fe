import React from 'react';
import type { MetricRow } from '@/utils/pairMetrics';

interface Props {
  title: string;
  subtitle: string;
  rows: MetricRow[];
  loading?: boolean;
  emptyText: string;
}

/** One measure per migration pair, as labelled bars. */
export const PairMetricChart: React.FC<Props> = ({ title, subtitle, rows, loading, emptyText }) => (
  <section aria-label={title} aria-busy={loading} className="bg-white border border-border rounded-xl overflow-hidden shadow-card">
    <div className="px-5 py-4 border-b border-border bg-bg-light">
      <h3 className="text-sm font-bold text-text-primary">{title}</h3>
      <p className="text-xs text-text-secondary mt-0.5">{subtitle}</p>
    </div>
    {loading ? (
      <div className="p-5 space-y-3 animate-pulse">
        {Array(5).fill(null).map((_, i) => <div key={i} className="h-4 bg-bg-lighter rounded" />)}
      </div>
    ) : rows.length === 0 ? (
      <p className="px-5 py-10 text-center text-sm text-text-secondary">{emptyText}</p>
    ) : (
      <ul className="p-5 space-y-1 max-h-96 overflow-y-auto">
        {rows.map((r) => (
          <li key={r.id} title={`${r.label}: ${r.value}${r.detail ? ` (${r.detail})` : ''}`} className="flex items-center gap-3 px-1 py-1.5 rounded hover:bg-bg-light">
            <span className="w-36 shrink-0 truncate text-xs font-medium text-text-secondary">{r.label}</span>
            <span aria-hidden className="flex-1 h-2.5 bg-bg-lighter rounded-r overflow-hidden">
              <span className="block h-full bg-blue-600 rounded-r transition-all duration-500" style={{ width: `${r.share}%` }} />
            </span>
            <span className="shrink-0 min-w-[4.5rem] text-right text-xs font-semibold tabular-nums text-text-primary">{r.value}</span>
            {r.detail && <span className="shrink-0 min-w-[4.5rem] text-right text-xs tabular-nums text-text-secondary">{r.detail}</span>}
          </li>
        ))}
      </ul>
    )}
  </section>
);
