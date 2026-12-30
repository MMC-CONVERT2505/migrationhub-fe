import React from 'react';
import { formatNumber } from '@/utils/format';
import { PLATFORM_COLORS } from '@/constants/logos';
import { normalizePlatform } from '@/utils/platformMap';
import type { AnalyticsOutcomes } from '@/types/api';

// ─── Bar Chart ────────────────────────────────────────────────────────────────

interface BarChartProps {
  outcomes: AnalyticsOutcomes | null;
  loading?: boolean;
}

export const BarChart: React.FC<BarChartProps> = ({ outcomes, loading }) => {
  const rows = outcomes?.byPair ?? [];
  const max  = Math.max(...rows.map((r) => r.completed), 1);

  return (
    <div className="bg-white border border-border rounded-xl overflow-hidden shadow-card">
      <div className="px-5 py-4 border-b border-border bg-bg-light">
        <h3 className="text-sm font-bold text-text-primary">Migrations by Pair</h3>
        <p className="text-xs text-text-secondary mt-0.5">Total completed migrations per pair</p>
      </div>

      <div className="p-5 space-y-3">
        {loading || rows.length === 0 ? (
          Array(5).fill(null).map((_, i) => (
            <div key={i} className="flex items-center gap-3 animate-pulse">
              <div className="w-20 h-3 bg-bg-lighter rounded" />
              <div className="flex-1 h-5 bg-bg-lighter rounded" />
              <div className="w-10 h-3 bg-bg-lighter rounded" />
            </div>
          ))
        ) : (
          rows.map((row) => {
            const src   = normalizePlatform(row.source);
            const color = PLATFORM_COLORS[src] ?? '#64748b';
            const pct   = (row.completed / max) * 100;

            return (
              <div key={row.id} className="flex items-center gap-3">
                <div title={row.displayName} className="w-24 text-right text-xs text-text-secondary font-medium whitespace-nowrap shrink-0 truncate">
                  {row.displayName}
                </div>
                <div className="flex-1 h-5 bg-bg-lighter rounded overflow-hidden">
                  <div
                    className="h-full rounded flex items-center pl-2 transition-all duration-700"
                    style={{ width: `${pct}%`, backgroundColor: color }}
                  >
                    <span className="text-[10px] font-bold text-white/90 font-mono leading-none whitespace-nowrap">
                      {formatNumber(row.completed)}
                    </span>
                  </div>
                </div>
                <span className="w-12 text-right text-xs font-semibold font-mono text-text-secondary shrink-0">
                  {row.successRate}%
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
