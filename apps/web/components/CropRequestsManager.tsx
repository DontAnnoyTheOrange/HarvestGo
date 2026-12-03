'use client';

import { useMemo, useState } from 'react';
import {
  CROP_REQUEST_STATUSES, UNIT_LABELS, UNITS, cropRequestListSchema,
  type CropRequestRecord, type CropRequestStatus,
} from '@harvestgo/shared';
import { apiFetch } from '@/lib/api';
import { showDate } from '@/lib/format';
import { useApi } from '@/lib/useApi';
import { useCrops } from '@/lib/useCrops';
import { useCurrentUser } from './AppShell';
import { Dialog, inputClass, primaryButton, secondaryButton } from './Dialog';

const labels: Record<CropRequestStatus, string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
};

const badge: Record<CropRequestStatus, string> = {
  pending: 'bg-amber-50 text-amber-800 ring-amber-200',
  approved: 'bg-green-50 text-green-800 ring-green-200',
  rejected: 'bg-red-50 text-red-800 ring-red-200',
};

export function CropRequestsManager() {
  const user = useCurrentUser();
  const isManager = user.role === 'general_manager';
  const requests = useApi('/crop-requests', cropRequestListSchema);
  const crops = useCrops();
  const [filter, setFilter] = useState<'all' | CropRequestStatus>('all');
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cropId, setCropId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState<(typeof UNITS)[number]>('kg');
  const [reason, setReason] = useState('');

  const records = useMemo(() => {
    if (requests.state.status !== 'ready') return [];
    return requests.state.data.records.filter((record) => filter === 'all' || record.status === filter);
  }, [filter, requests.state]);
  const selectedCrop = crops.state.status === 'ready'
    ? crops.state.items.find((crop) => crop.id === cropId)
    : undefined;

  async function submitRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    try {
      await apiFetch('/crop-requests', {
        method: 'POST',
        json: { cropId, quantity: Number(quantity), unit, reason },
      });
      setCreating(false);
      setCropId('');
      setQuantity('1');
      setReason('');
      setNotice('Crop request submitted for review.');
      requests.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit the crop request.');
    }
  }

  async function review(record: CropRequestRecord, status: 'approved' | 'rejected') {
    setBusyId(record.id);
    setError(null);
    try {
      await apiFetch(`/crop-requests/${record.id}`, { method: 'PATCH', json: { status } });
      setNotice(`Request ${status}.`);
      requests.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the crop request.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-leaf-700">Farm management</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">Crop Requests</h1>
          <p className="mt-1 text-sm text-slate-600">Request crops and track approval from the farm manager.</p>
        </div>
        <button onClick={() => setCreating(true)} disabled={crops.state.status !== 'ready' || crops.state.items.length === 0} className={primaryButton}>
          New request
        </button>
      </header>

      {notice && <p role="status" className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-900">{notice}</p>}
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">{error}</p>}

      <nav aria-label="Request status" className="flex flex-wrap gap-2">
        {(['all', ...CROP_REQUEST_STATUSES] as const).map((value) => (
          <button
            key={value}
            onClick={() => setFilter(value)}
            aria-pressed={filter === value}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${filter === value ? 'bg-soft-green text-leaf-900' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}
          >
            {value === 'all' ? 'All requests' : labels[value]}
          </button>
        ))}
      </nav>

      {requests.state.status === 'loading' && <p role="status" className="text-sm text-slate-500">Loading crop requests...</p>}
      {requests.state.status === 'error' && (
        <div role="alert" className="rounded-xl border border-red-200 bg-white p-5 text-sm text-red-800">
          Could not load crop requests. {requests.state.message}
          <button onClick={requests.reload} className="ml-2 underline">Try again</button>
        </div>
      )}
      {requests.state.status === 'ready' && records.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <p className="font-semibold text-slate-800">{filter === 'all' ? 'No crop requests yet' : `No ${labels[filter]} requests`}</p>
          <p className="mt-1 text-sm text-slate-500">New requests will appear here for staff and managers.</p>
        </div>
      )}

      <section aria-label="Crop request list" className="grid gap-4 xl:grid-cols-2">
        {records.map((record) => (
          <article key={record.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{record.cropName}</h2>
                <p className="mt-1 text-sm text-slate-500">
                  {record.quantity} {UNIT_LABELS[record.unit]} | requested by {record.requestedByName} | {showDate(record.createdAt.slice(0, 10))}
                </p>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-bold ring-1 ${badge[record.status]}`}>{labels[record.status]}</span>
            </div>
            {record.reason && <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{record.reason}</p>}
            {record.reviewedByName && <p className="mt-3 text-xs text-slate-500">Reviewed by {record.reviewedByName}</p>}
            {isManager && record.status === 'pending' && (
              <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button onClick={() => void review(record, 'rejected')} disabled={busyId === record.id} className={secondaryButton}>Reject</button>
                <button onClick={() => void review(record, 'approved')} disabled={busyId === record.id} className={primaryButton}>Approve</button>
              </div>
            )}
          </article>
        ))}
      </section>

      {creating && (
        <Dialog title="New crop request" onClose={() => setCreating(false)}>
          <form onSubmit={submitRequest} className="space-y-4">
            <div>
              <label htmlFor="request-crop" className="block text-sm font-medium">Crop</label>
              <select
                id="request-crop"
                required
                value={cropId}
                onChange={(event) => {
                  const nextId = event.target.value;
                  setCropId(nextId);
                  const nextCrop = crops.state.status === 'ready' ? crops.state.items.find((crop) => crop.id === nextId) : undefined;
                  if (nextCrop?.inventoryUnit) setUnit(nextCrop.inventoryUnit);
                }}
                className={inputClass}
              >
                <option value="">Choose a crop</option>
                {crops.state.status === 'ready' && crops.state.items.map((crop) => (
                  <option key={crop.id} value={crop.id}>{crop.name} - {crop.categoryName}</option>
                ))}
              </select>
              {selectedCrop && (
                <p className="mt-1 text-xs text-slate-600">
                  {selectedCrop.inventoryQuantity === null
                    ? 'Stock is not tracked for this crop. A manager must record a verified balance before approving a request.'
                    : `Stock on record: ${selectedCrop.inventoryQuantity} ${selectedCrop.inventoryUnit}. Approval is limited to this balance.`}
                </p>
              )}
            </div>
            <div className="grid grid-cols-[1fr_7rem] gap-3">
              <label className="block text-sm font-medium">Quantity
                <input type="number" min="0.001" step="0.001" required value={quantity} onChange={(event) => setQuantity(event.target.value)} className={inputClass} />
              </label>
              <label className="block text-sm font-medium">Unit
                <select value={unit} onChange={(event) => setUnit(event.target.value as typeof unit)} className={inputClass}>
                  {UNITS.map((value) => <option key={value} value={value}>{UNIT_LABELS[value]}</option>)}
                </select>
              </label>
            </div>
            <label className="block text-sm font-medium">Reason (optional)
              <textarea rows={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} className={inputClass} />
            </label>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCreating(false)} className={secondaryButton}>Cancel</button>
              <button type="submit" className={primaryButton}>Submit request</button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}
