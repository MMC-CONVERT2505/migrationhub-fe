import React from 'react';
import { SearchableSelect, type SelectOption } from '@/components/admin/SearchableSelect';
import { RANGE_PRESETS, type DashboardFilter } from '@/utils/dashboardFilter';
import { isoDay } from '@/utils/dateRange';
import { cn } from '@/utils/format';

interface Props {
  filter: DashboardFilter;
  onChange: (filter: DashboardFilter) => void;
  pairs: SelectOption[];
  pairsLoading: boolean;
  pairsError: string;
  onRetryPairs: () => void;
  /** Why the custom range cannot be applied yet. */
  error?: string;
}

const DATE_INPUT = 'px-2.5 py-1.5 text-xs rounded-lg border border-border bg-white text-text-primary focus:outline-none focus:ring-2 focus:ring-blue-500/30';

export const DashboardFilters: React.FC<Props> = ({ filter, onChange, pairs, pairsLoading, pairsError, onRetryPairs, error }) => {
  const today = isoDay(new Date());
  const selected = filter.pairId
    ? pairs.find((p) => p.value === filter.pairId) ?? { value: filter.pairId, label: 'Selected pair' }
    : null;

  return (
    <div className="mb-5">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Date range" className="flex flex-wrap gap-1.5">
          {RANGE_PRESETS.map((p) => (
            <button
              key={p.key}
              onClick={() => onChange({ ...filter, preset: p.key })}
              aria-pressed={filter.preset === p.key}
              className={cn(
                'px-3 py-1 text-xs font-semibold rounded-full transition-colors',
                filter.preset === p.key
                  ? 'bg-blue-600 text-white'
                  : 'bg-bg-light text-text-secondary hover:text-text-primary border border-border',
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        {filter.preset === 'custom' && (
          <>
            <input type="date" aria-label="From date" value={filter.from} max={filter.to || today}
              onChange={(e) => onChange({ ...filter, from: e.target.value })} className={DATE_INPUT} />
            <span className="text-xs text-text-secondary">to</span>
            <input type="date" aria-label="To date" value={filter.to} min={filter.from} max={today}
              onChange={(e) => onChange({ ...filter, to: e.target.value })} className={DATE_INPUT} />
          </>
        )}
        <SearchableSelect
          label="Migration pair"
          allLabel="All pairs"
          searchPlaceholder="Search pair"
          options={pairs}
          selected={selected}
          onSelect={(o) => onChange({ ...filter, pairId: o?.value ?? '' })}
          loading={pairsLoading}
          error={pairsError}
          onRetry={onRetryPairs}
        />
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  );
};
