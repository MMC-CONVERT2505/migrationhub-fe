import React from 'react';
import { RANGE_PRESETS, type DashboardFilter } from '@/utils/dashboardFilter';
import { isoDay } from '@/utils/dateRange';
import { cn } from '@/utils/format';

export type DateSelection = Pick<DashboardFilter, 'preset' | 'from' | 'to'>;

const DATE_INPUT = 'px-2.5 py-1.5 text-xs rounded-lg border border-border bg-white text-text-primary focus:outline-none focus:ring-2 focus:ring-blue-500/30';

/** Date presets plus a custom From/To, shared by the dashboard and the migrations list. */
export const DateRangeFilter: React.FC<{ value: DateSelection; onChange: (value: DateSelection) => void; label?: string }> = ({ value, onChange, label = 'Date range' }) => {
  const today = isoDay(new Date());
  return (
    <>
      <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
        {RANGE_PRESETS.map((p) => (
          <button
            key={p.key}
            onClick={() => onChange({ ...value, preset: p.key })}
            aria-pressed={value.preset === p.key}
            className={cn(
              'px-3 py-1 text-xs font-semibold rounded-full transition-colors',
              value.preset === p.key
                ? 'bg-blue-600 text-white'
                : 'bg-bg-light text-text-secondary hover:text-text-primary border border-border',
            )}
          >
            {p.label}
          </button>
        ))}
      </div>
      {value.preset === 'custom' && (
        <>
          <input type="date" aria-label="From date" value={value.from} max={value.to || today}
            onChange={(e) => onChange({ ...value, from: e.target.value })} className={DATE_INPUT} />
          <span className="text-xs text-text-secondary">to</span>
          <input type="date" aria-label="To date" value={value.to} min={value.from} max={today}
            onChange={(e) => onChange({ ...value, to: e.target.value })} className={DATE_INPUT} />
        </>
      )}
    </>
  );
};
