'use client';

import type { RecordStatusFilter as RecordStatusFilterValue } from '@harvestgo/shared';
import { inputClass } from './Dialog';

export function RecordStatusFilter({
  value,
  onChange,
}: {
  value: RecordStatusFilterValue;
  onChange: (value: RecordStatusFilterValue) => void;
}) {
  return (
    <div>
      <label htmlFor="f-status" className="block text-sm font-medium">Status</label>
      <select id="f-status" value={value} onChange={(event) => onChange(event.target.value as RecordStatusFilterValue)} className={inputClass}>
        <option value="active">Active</option>
        <option value="archived">Archived</option>
        <option value="all">All</option>
      </select>
    </div>
  );
}
