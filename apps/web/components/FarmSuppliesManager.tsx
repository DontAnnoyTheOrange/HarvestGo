'use client';

import { useState } from 'react';
import { z } from 'zod';
import {
  createFarmSupplySchema, expenseListSchema, FARM_SUPPLY_UNITS, farmSupplyListSchema,
  farmSupplyMovementSchema, farmSupplyUnitSchema, todayInManila,
  updateFarmSupplySchema, type FarmSupplyRecord,
} from '@harvestgo/shared';
import { ApiRequestError, apiFetch } from '@/lib/api';
import { showDate } from '@/lib/format';
import { useApi } from '@/lib/useApi';
import { useCrops } from '@/lib/useCrops';
import { inventoryErrorMessage } from '@/lib/inventoryError';
import { useCurrentUser } from './AppShell';
import { Dialog, inputClass, primaryButton, secondaryButton } from './Dialog';

type OpenDialog = { kind: 'none' } | { kind: 'create' } | { kind: 'edit'; supply: FarmSupplyRecord } | { kind: 'movement'; supply: FarmSupplyRecord };

export function FarmSuppliesManager() {
  const user = useCurrentUser();
  const isManager = user.role === 'general_manager';
  const supplies = useApi('/farm-supplies', farmSupplyListSchema);
  const expenses = useApi('/expenses?page=1&pageSize=100', expenseListSchema);
  const crops = useCrops();
  const [open, setOpen] = useState<OpenDialog>({ kind: 'none' });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function saveSupply(event: React.FormEvent<HTMLFormElement>, existing?: FarmSupplyRecord) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    setFieldErrors({});
    const rawUnit = String(form.get('unit') ?? '');
    const rawThreshold = String(form.get('threshold') ?? '').trim();
    const values = {
      name: String(form.get('name') ?? ''),
      lowStockThreshold: rawThreshold === '' ? null : Number(rawThreshold),
      ...(existing && rawUnit === '__keep__' ? {} : { unit: rawUnit || null }),
    };
    const parsed = existing
      ? updateFarmSupplySchema.safeParse(values)
      : createFarmSupplySchema.safeParse(values);
    if (!parsed.success) {
      setFieldErrors(fieldMessages(parsed.error));
      return;
    }
    setBusy(true);
    try {
      if (existing) {
        await apiFetch(`/farm-supplies/${existing.id}`, { method: 'PATCH', json: parsed.data });
      } else {
        await apiFetch('/farm-supplies', { method: 'POST', json: parsed.data });
      }
      setOpen({ kind: 'none' });
      setNotice(existing ? 'Supply details updated.' : 'Supply added to inventory.');
      supplies.reload();
    } catch (err) {
      setError(applyServerFieldErrors(err, setFieldErrors) ?? inventoryErrorMessage(err, 'save this supply'));
    } finally {
      setBusy(false);
    }
  }

  async function recordMovement(event: React.FormEvent<HTMLFormElement>, supply: FarmSupplyRecord) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    setFieldErrors({});
    const rawDirection = String(form.get('adjustmentDirection') ?? '');
    const parsed = farmSupplyMovementSchema.safeParse({
      type: String(form.get('type') ?? ''),
      quantity: Number(form.get('quantity')),
      movementDate: String(form.get('date') ?? ''),
      reason: String(form.get('reason') ?? ''),
      adjustmentDirection: rawDirection || undefined,
      cropId: String(form.get('cropId') ?? '') || null,
      expenseId: String(form.get('expenseId') ?? '') || null,
    });
    if (!parsed.success) {
      setFieldErrors(fieldMessages(parsed.error));
      return;
    }
    setBusy(true);
    try {
      await apiFetch(`/farm-supplies/${supply.id}/movements`, {
        method: 'POST',
        json: parsed.data,
      });
      setOpen({ kind: 'none' });
      setNotice('Stock movement recorded.');
      supplies.reload();
    } catch (err) {
      setError(applyServerFieldErrors(err, setFieldErrors) ?? inventoryErrorMessage(err, 'record this stock movement'));
    } finally {
      setBusy(false);
    }
  }

  function openForm(next: OpenDialog) {
    setError(null);
    setFieldErrors({});
    setOpen(next);
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-leaf-700">Farm management</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">Farm Supplies</h1>
          <p className="mt-1 text-sm text-slate-600">Monitor inventory, low-stock levels, and recent movements.</p>
        </div>
        {isManager && <button onClick={() => openForm({ kind: 'create' })} className={primaryButton}>Add supply</button>}
      </header>

      {notice && <p role="status" className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-900">{notice}</p>}
      {error && open.kind === 'none' && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">{error}</p>}

      {supplies.state.status === 'loading' && <p role="status" className="text-sm text-slate-500">Loading inventory...</p>}
      {supplies.state.status === 'error' && (
        <div role="alert" className="rounded-xl border border-red-200 bg-white p-5 text-sm text-red-800">
          Could not load farm supplies. Check your connection, then retry.
          <button onClick={supplies.reload} className={`${secondaryButton} ml-2`}>Try again</button>
        </div>
      )}
      {supplies.state.status === 'ready' && supplies.state.data.supplies.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <p className="font-semibold text-slate-800">No supplies in the inventory yet</p>
          <p className="mt-1 text-sm text-slate-500">{isManager ? 'Add the supplies your team needs to track.' : 'Ask a manager to add supplies to the inventory.'}</p>
        </div>
      )}

      {supplies.state.status === 'ready' && supplies.state.data.supplies.length > 0 && (
        <section aria-label="Supply inventory" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {supplies.state.data.supplies.map((supply) => {
            const low = supply.lowStockThreshold !== null && supply.quantity <= supply.lowStockThreshold;
            return (
              <article key={supply.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-bold text-slate-900">{supply.name}</h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Low stock threshold: {supply.lowStockThreshold === null ? 'Not set' : `${supply.lowStockThreshold} ${supply.unit ?? ''}`}
                    </p>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${low ? 'bg-amber-50 text-amber-800' : 'bg-green-50 text-green-800'}`}>
                    {low ? 'Low stock' : supply.lowStockThreshold === null ? 'No alert set' : 'In stock'}
                  </span>
                </div>
                <p className="mt-5 text-3xl font-bold tracking-tight text-slate-900">
                  {supply.quantity} <span className="text-sm font-medium text-slate-500">{supply.unit ?? 'unit not set'}</span>
                </p>
                <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                  <button onClick={() => openForm({ kind: 'movement', supply })} className={primaryButton}>Record movement</button>
                  {isManager && <button onClick={() => openForm({ kind: 'edit', supply })} className={secondaryButton}>Edit details</button>}
                </div>
              </article>
            );
          })}
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-bold text-slate-900">Recent stock movements</h2>
          <p className="mt-1 text-sm text-slate-500">Latest restocks and usage recorded by your team.</p>
        </div>
        {supplies.state.status === 'ready' && supplies.state.data.movements.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">No stock movements recorded yet.</p>
        ) : supplies.state.status === 'ready' ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[42rem] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="px-5 py-3">Date</th><th className="px-5 py-3">Supply</th><th className="px-5 py-3">Movement</th><th className="px-5 py-3 text-right">Quantity</th><th className="px-5 py-3">Recorded by</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {supplies.state.data.movements.map((movement) => (
                  <tr key={movement.id}>
                    <td className="px-5 py-3 whitespace-nowrap">{showDate(movement.movementDate)}</td>
                    <td className="px-5 py-3 font-medium">{movement.supplyName}</td>
                    <td className="px-5 py-3 capitalize">
                      {movement.type}{movement.adjustmentDirection ? ` (${movement.adjustmentDirection})` : ''}
                      {movement.cropName && <span className="block text-xs text-slate-500">For {movement.cropName}</span>}
                      {movement.expenseDescription && <span className="block text-xs text-slate-500">Expense: {movement.expenseDescription}</span>}
                      {movement.reason && <span className="block text-xs text-slate-500">{movement.reason}</span>}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {movement.type === 'restock' || movement.adjustmentDirection === 'increase' ? '+' : '-'}{movement.quantity}
                      <span className="text-slate-500"> -&gt; {movement.quantityAfter}</span>
                    </td>
                    <td className="px-5 py-3">{movement.recordedByName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      {open.kind === 'create' && (
        <Dialog title="Add farm supply" onClose={() => openForm({ kind: 'none' })}>
          <form onSubmit={(event) => void saveSupply(event)} noValidate className="space-y-4">
            <SupplyFields fieldErrors={fieldErrors} />
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <DialogActions onCancel={() => openForm({ kind: 'none' })} busy={busy} submit="Add supply" />
          </form>
        </Dialog>
      )}
      {open.kind === 'edit' && (
        <Dialog title="Edit supply details" onClose={() => openForm({ kind: 'none' })}>
          <form onSubmit={(event) => void saveSupply(event, open.supply)} noValidate className="space-y-4">
            <SupplyFields supply={open.supply} fieldErrors={fieldErrors} />
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <DialogActions onCancel={() => openForm({ kind: 'none' })} busy={busy} submit="Save changes" />
          </form>
        </Dialog>
      )}
      {open.kind === 'movement' && (
        <Dialog title={`Record movement - ${open.supply.name}`} onClose={() => openForm({ kind: 'none' })}>
          <form onSubmit={(event) => void recordMovement(event, open.supply)} noValidate className="space-y-4">
            <p className="text-sm text-slate-600">Available: <strong>{open.supply.quantity} {open.supply.unit ?? 'unit not set'}</strong></p>
            <MovementFields
              isManager={isManager}
              crops={crops.state.status === 'ready' ? crops.state.items : []}
              expenses={expenses.state.status === 'ready' ? expenses.state.data.records : []}
              fieldErrors={fieldErrors}
            />
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <DialogActions onCancel={() => openForm({ kind: 'none' })} busy={busy} submit="Save movement" />
          </form>
        </Dialog>
      )}
    </div>
  );
}

function fieldMessages(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (typeof field === 'string' && fields[field] === undefined) fields[field] = issue.message;
  }
  return fields;
}

function applyServerFieldErrors(error: unknown, setErrors: (errors: Record<string, string>) => void): string | null {
  if (!(error instanceof ApiRequestError) || !error.details || Object.keys(error.details).length === 0) return null;
  setErrors(Object.fromEntries(
    Object.entries(error.details).flatMap(([field, messages]) => messages[0] ? [[field, messages[0]]] : []),
  ));
  return null;
}

function SupplyFields({ supply, fieldErrors }: { supply?: FarmSupplyRecord; fieldErrors: Record<string, string> }) {
  const parsedUnit = supply?.unit ? farmSupplyUnitSchema.safeParse(supply.unit) : null;
  const unitValue = supply?.unit ? parsedUnit?.success ? parsedUnit.data : '__keep__' : '';
  return (
    <>
      <label className="block text-sm font-medium">Supply name
        <input
          name="name" required maxLength={100} defaultValue={supply?.name} className={inputClass}
          aria-invalid={!!fieldErrors.name} aria-describedby={fieldErrors.name ? 'supply-name-error' : undefined}
        />
        {fieldErrors.name && <span id="supply-name-error" className="mt-1 block text-sm text-red-700">{fieldErrors.name}</span>}
      </label>
      <label className="block text-sm font-medium">Unit
        <select
          name="unit" defaultValue={unitValue} className={inputClass}
          aria-invalid={!!fieldErrors.unit} aria-describedby={fieldErrors.unit ? 'supply-unit-error' : undefined}
        >
          <option value="">Not set</option>
          {FARM_SUPPLY_UNITS.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
          {unitValue === '__keep__' && <option value="__keep__">Keep existing unit: {supply?.unit}</option>}
        </select>
        {fieldErrors.unit && <span id="supply-unit-error" className="mt-1 block text-sm text-red-700">{fieldErrors.unit}</span>}
      </label>
      <label className="block text-sm font-medium">Low-stock threshold (optional)
        <input
          name="threshold" type="number" min="0" step="0.001"
          defaultValue={supply?.lowStockThreshold ?? ''} className={inputClass}
          aria-invalid={!!fieldErrors.lowStockThreshold}
          aria-describedby={fieldErrors.lowStockThreshold ? 'supply-threshold-error' : 'supply-threshold-hint'}
        />
        {fieldErrors.lowStockThreshold
          ? <span id="supply-threshold-error" className="mt-1 block text-sm text-red-700">{fieldErrors.lowStockThreshold}</span>
          : <span id="supply-threshold-hint" className="mt-1 block text-xs text-slate-500">Leave blank to turn off low-stock alerts.</span>}
      </label>
    </>
  );
}

function MovementFields({
  isManager, crops, expenses, fieldErrors,
}: {
  isManager: boolean;
  crops: Array<{ id: string; name: string }>;
  expenses: Array<{ id: string; description: string; amount: number; expenseDate: string }>;
  fieldErrors: Record<string, string>;
}) {
  const [type, setType] = useState<'restock' | 'usage' | 'adjustment'>('restock');
  const field = (name: string) => ({
    'aria-invalid': !!fieldErrors[name],
    'aria-describedby': fieldErrors[name] ? `movement-${name}-error` : undefined,
  });
  return (
    <>
      <label className="block text-sm font-medium">Movement *
        <select
          name="type" value={type} onChange={(event) => setType(event.target.value as typeof type)}
          className={inputClass} {...field('type')}
        >
          <option value="restock">Restock</option>
          <option value="usage">Usage</option>
          {isManager && <option value="adjustment">Adjustment (General Manager)</option>}
        </select>
        {fieldErrors.type && <span id="movement-type-error" className="mt-1 block text-sm text-red-700">{fieldErrors.type}</span>}
      </label>
      {type === 'adjustment' && (
        <label className="block text-sm font-medium">Adjustment direction *
          <select name="adjustmentDirection" className={inputClass} {...field('adjustmentDirection')}>
            <option value="">Choose direction</option>
            <option value="increase">Increase</option>
            <option value="decrease">Decrease</option>
          </select>
          {fieldErrors.adjustmentDirection && <span id="movement-adjustmentDirection-error" className="mt-1 block text-sm text-red-700">{fieldErrors.adjustmentDirection}</span>}
        </label>
      )}
      <label className="block text-sm font-medium">Quantity *
        <input name="quantity" type="number" min="0.001" step="0.001" required className={inputClass} {...field('quantity')} />
        {fieldErrors.quantity && <span id="movement-quantity-error" className="mt-1 block text-sm text-red-700">{fieldErrors.quantity}</span>}
      </label>
      <label className="block text-sm font-medium">Date *
        <input name="date" type="date" max={todayInManila()} defaultValue={todayInManila()} required className={inputClass} {...field('movementDate')} />
        {fieldErrors.movementDate && <span id="movement-movementDate-error" className="mt-1 block text-sm text-red-700">{fieldErrors.movementDate}</span>}
      </label>
      {type === 'usage' && (
        <label className="block text-sm font-medium">Crop used for (optional)
          <select name="cropId" defaultValue="" className={inputClass} {...field('cropId')}>
            <option value="">No crop selected</option>
            {crops.map((crop) => <option key={crop.id} value={crop.id}>{crop.name}</option>)}
          </select>
          {fieldErrors.cropId && <span id="movement-cropId-error" className="mt-1 block text-sm text-red-700">{fieldErrors.cropId}</span>}
        </label>
      )}
      {type === 'restock' && (
        <label className="block text-sm font-medium">Expense (optional)
          <select name="expenseId" defaultValue="" className={inputClass} {...field('expenseId')}>
            <option value="">No expense linked</option>
            {expenses.map((expense) => <option key={expense.id} value={expense.id}>{expense.description} - ₱{expense.amount.toLocaleString('en-PH', { minimumFractionDigits: 2 })}</option>)}
          </select>
          {fieldErrors.expenseId && <span id="movement-expenseId-error" className="mt-1 block text-sm text-red-700">{fieldErrors.expenseId}</span>}
        </label>
      )}
      <label className="block text-sm font-medium">Reason *
        <input name="reason" maxLength={300} required className={inputClass} {...field('reason')} />
        {fieldErrors.reason && <span id="movement-reason-error" className="mt-1 block text-sm text-red-700">{fieldErrors.reason}</span>}
      </label>
    </>
  );
}

function DialogActions({ onCancel, busy, submit }: { onCancel: () => void; busy: boolean; submit: string }) {
  return (
    <div className="flex justify-end gap-2">
      <button type="button" onClick={onCancel} disabled={busy} className={secondaryButton}>Cancel</button>
      <button type="submit" disabled={busy} className={primaryButton}>{busy ? 'Saving...' : submit}</button>
    </div>
  );
}
