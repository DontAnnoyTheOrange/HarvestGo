'use client';

import { useMemo, useState } from 'react';
import { z } from 'zod';
import {
  CROP_REQUEST_STATUSES, UNIT_LABELS, UNITS, createCropRequestSchema,
  cropRequestListSchema, cropStockListSchema, type CropRequestRecord, type CropRequestStatus, type Unit,
} from '@harvestgo/shared';
import { ApiRequestError, apiFetch } from '@/lib/api';
import { showDate } from '@/lib/format';
import { useApi } from '@/lib/useApi';
import { useCrops } from '@/lib/useCrops';
import { inventoryErrorMessage } from '@/lib/inventoryError';
import { useCurrentUser } from './AppShell';
import { destructiveButton, Dialog, inputClass, primaryButton, secondaryButton } from './Dialog';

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
  const stock = useApi('/crop-requests/stock', cropStockListSchema);
  const crops = useCrops();
  const [filter, setFilter] = useState<'all' | CropRequestStatus>('all');
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [cropId, setCropId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState<Unit>('kg');
  const [reason, setReason] = useState('');

  const records = useMemo(() => {
    if (requests.state.status !== 'ready') return [];
    return requests.state.data.records.filter((record) => filter === 'all' || record.status === filter);
  }, [filter, requests.state]);
  const selectedStock = stock.state.status === 'ready'
    ? stock.state.data.records.find((record) => record.cropId === cropId)
    : undefined;
  const availableUnits = selectedStock
    ? UNITS.filter((value) => value === 'pcs'
      ? selectedStock.availablePieces > 0
      : selectedStock.availableGrams > 0)
    : [];
  const availableForUnit = (record: NonNullable<typeof selectedStock>, value: Unit) =>
    value === 'pcs' ? record.availablePieces : record.availableGrams / (value === 'kg' ? 1000 : 1);
  const availableText = (record: NonNullable<typeof selectedStock>, value: Unit) =>
    `${availableForUnit(record, value).toLocaleString('en-PH', { maximumFractionDigits: 3 })} ${value}`;

  async function submitRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});
    const parsed = createCropRequestSchema.safeParse({
      cropId,
      quantity: Number(quantity),
      unit,
      reason,
    });
    if (!parsed.success) {
      const flattened = z.flattenError(parsed.error).fieldErrors;
      setFieldErrors(Object.fromEntries(
        Object.entries(flattened).flatMap(([field, messages]) => messages?.[0] ? [[field, messages[0]]] : []),
      ));
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch('/crop-requests', {
        method: 'POST',
        json: parsed.data,
      });
      setCreating(false);
      setCropId('');
      setQuantity('1');
      setReason('');
      setFieldErrors({});
      setNotice('Crop request submitted for review.');
      requests.reload();
      stock.reload();
    } catch (err) {
      if (err instanceof ApiRequestError && err.details) {
        setFieldErrors(Object.fromEntries(
          Object.entries(err.details).flatMap(([field, messages]) => messages[0] ? [[field, messages[0]]] : []),
        ));
        if (Object.keys(err.details).length === 0) setError(inventoryErrorMessage(err, 'submit the crop request'));
      } else setError(inventoryErrorMessage(err, 'submit the crop request'));
    } finally {
      setSubmitting(false);
    }
  }

  async function review(record: CropRequestRecord, status: 'approved' | 'rejected') {
    setBusyId(record.id);
    setError(null);
    try {
      await apiFetch(`/crop-requests/${record.id}`, { method: 'PATCH', json: { status } });
      setNotice(`Request ${status}.`);
    } catch (err) {
      setError(inventoryErrorMessage(err, 'update the crop request'));
    } finally {
      setBusyId(null);
      requests.reload();
      stock.reload();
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
        <button
          onClick={() => setCreating(true)}
          disabled={crops.state.status !== 'ready' || stock.state.status !== 'ready' || crops.state.items.length === 0}
          className={primaryButton}
        >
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
      {stock.state.status === 'loading' && <p role="status" className="text-sm text-slate-500">Loading available crop stock...</p>}
      {requests.state.status === 'error' && (
        <div role="alert" className="rounded-xl border border-red-200 bg-white p-5 text-sm text-red-800">
          Could not load crop requests. Check your connection, then retry.
          <button onClick={requests.reload} className={`${secondaryButton} ml-2`}>Try again</button>
        </div>
      )}
      {stock.state.status === 'error' && (
        <div role="alert" className="rounded-xl border border-red-200 bg-white p-5 text-sm text-red-800">
          Could not load available crop stock. Ask the General Manager to verify that migration 0009 is installed, then retry.
          <button onClick={stock.reload} className={`${secondaryButton} ml-2`}>Try again</button>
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
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                {stock.state.status === 'ready' && (() => {
                  const currentStock = stock.state.data.records.find((item) => item.cropId === record.cropId);
                  const available = currentStock ? availableForUnit(currentStock, record.unit) : 0;
                  return <p className="text-sm text-slate-600">Available now: <strong>{Math.max(0, available).toLocaleString('en-PH', { maximumFractionDigits: 3 })} {record.unit}</strong></p>;
                })()}
                <div className="ml-auto flex gap-2">
                  <button onClick={() => void review(record, 'rejected')} disabled={busyId !== null} className={destructiveButton}>Reject</button>
                  <button onClick={() => void review(record, 'approved')} disabled={busyId !== null} className={primaryButton}>{busyId === record.id ? 'Reviewing...' : 'Approve'}</button>
                </div>
              </div>
            )}
          </article>
        ))}
      </section>

      {creating && (
        <Dialog title="New crop request" onClose={() => setCreating(false)}>
          <form onSubmit={(event) => void submitRequest(event)} noValidate className="space-y-4">
            <div>
              <label htmlFor="request-crop" className="block text-sm font-medium">Crop</label>
              <select
                id="request-crop"
                value={cropId}
                onChange={(event) => {
                  const nextId = event.target.value;
                  setCropId(nextId);
                  setFieldErrors((previous) => {
                    const next = { ...previous };
                    delete next.cropId;
                    delete next.quantity;
                    delete next.unit;
                    return next;
                  });
                  const nextCrop = crops.state.status === 'ready' ? crops.state.items.find((crop) => crop.id === nextId) : undefined;
                  const nextStock = stock.state.status === 'ready'
                    ? stock.state.data.records.find((record) => record.cropId === nextId)
                    : undefined;
                  const choices = nextStock
                    ? UNITS.filter((value) => value === 'pcs'
                      ? nextStock.availablePieces > 0
                      : nextStock.availableGrams > 0)
                    : [];
                  if (choices.length > 0) setUnit(choices.includes('kg') ? 'kg' : choices[0]!);
                }}
                className={inputClass}
                aria-invalid={!!fieldErrors.cropId}
                aria-describedby={fieldErrors.cropId ? 'request-crop-error' : 'request-crop-hint'}
              >
                <option value="">Choose a crop</option>
                {crops.state.status === 'ready' && crops.state.items.map((crop) => (
                  <option
                    key={crop.id}
                    value={crop.id}
                    disabled={stock.state.status !== 'ready' || !stock.state.data.records.some((record) =>
                      record.cropId === crop.id && (record.availableGrams > 0 || record.availablePieces > 0))}
                  >
                    {crop.name} - {crop.categoryName}
                    {stock.state.status === 'ready' && (() => {
                      const available = stock.state.data.records.find((record) => record.cropId === crop.id);
                      if (!available || (available.availableGrams <= 0 && available.availablePieces <= 0)) return ' — no stock available; record a harvest first';
                      const options = [
                        ...(available.availableGrams > 0 ? [`${(available.availableGrams / 1000).toLocaleString('en-PH', { maximumFractionDigits: 3 })} kg`] : []),
                        ...(available.availablePieces > 0 ? [`${available.availablePieces.toLocaleString('en-PH', { maximumFractionDigits: 3 })} pcs`] : []),
                      ];
                      return ` — ${options.join(', ')} available`;
                    })()}
                  </option>
                ))}
              </select>
              {fieldErrors.cropId && <p id="request-crop-error" className="mt-1 text-sm text-red-700">{fieldErrors.cropId}</p>}
              {!fieldErrors.cropId && <p id="request-crop-hint" className="mt-1 text-xs text-slate-600">Only units with harvested stock are available for selection.</p>}
            </div>
            <div className="grid grid-cols-[1fr_7rem] gap-3">
              <label className="block text-sm font-medium">Quantity
                <input
                  type="number" min="0.001" step="0.001" required value={quantity}
                  onChange={(event) => {
                    setQuantity(event.target.value);
                    setFieldErrors((previous) => {
                      const next = { ...previous };
                      delete next.quantity;
                      return next;
                    });
                  }}
                  className={inputClass} aria-invalid={!!fieldErrors.quantity}
                  aria-describedby={fieldErrors.quantity ? 'request-quantity-error' : selectedStock ? 'request-stock-hint' : undefined}
                />
                {fieldErrors.quantity && <span id="request-quantity-error" className="mt-1 block text-sm text-red-700">{fieldErrors.quantity}</span>}
                {!fieldErrors.quantity && selectedStock && <span id="request-stock-hint" className="mt-1 block text-xs text-slate-600">Available: {availableText(selectedStock, unit)}</span>}
              </label>
              <label className="block text-sm font-medium">Unit
                <select
                  value={unit}
                  onChange={(event) => {
                    setUnit(event.target.value as Unit);
                    setFieldErrors((previous) => {
                      const next = { ...previous };
                      delete next.unit;
                      return next;
                    });
                  }}
                  className={inputClass} disabled={availableUnits.length === 0}
                  aria-invalid={!!fieldErrors.unit} aria-describedby={fieldErrors.unit ? 'request-unit-error' : undefined}
                >
                  {availableUnits.map((value) => <option key={value} value={value}>{UNIT_LABELS[value]}</option>)}
                </select>
                {fieldErrors.unit && <span id="request-unit-error" className="mt-1 block text-sm text-red-700">{fieldErrors.unit}</span>}
              </label>
            </div>
            <label className="block text-sm font-medium">Reason (optional)
              <textarea
                rows={3} maxLength={500} value={reason}
                onChange={(event) => {
                  setReason(event.target.value);
                  setFieldErrors((previous) => {
                    const next = { ...previous };
                    delete next.reason;
                    return next;
                  });
                }}
                className={inputClass} aria-invalid={!!fieldErrors.reason}
                aria-describedby={fieldErrors.reason ? 'request-reason-error' : undefined}
              />
              {fieldErrors.reason && <span id="request-reason-error" className="mt-1 block text-sm text-red-700">{fieldErrors.reason}</span>}
            </label>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCreating(false)} className={secondaryButton}>Cancel</button>
              <button type="submit" disabled={submitting || availableUnits.length === 0} className={primaryButton}>{submitting ? 'Submitting...' : 'Submit request'}</button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}
