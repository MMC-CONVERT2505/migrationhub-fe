import React from 'react';
import { SearchableSelect, type SelectOption } from '@/components/admin/SearchableSelect';
import { DateRangeFilter } from '@/components/admin/DateRangeFilter';
import type { DashboardFilter } from '@/utils/dashboardFilter';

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

export const DashboardFilters: React.FC<Props> = ({ filter, onChange, pairs, pairsLoading, pairsError, onRetryPairs, error }) => {
  const selected = filter.pairId
    ? pairs.find((p) => p.value === filter.pairId) ?? { value: filter.pairId, label: 'Selected pair' }
    : null;

  return (
    <div className="mb-5">
      <div className="flex flex-wrap items-center gap-2">
        <DateRangeFilter value={filter} onChange={(date) => onChange({ ...filter, ...date })} />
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
