'use client';

import { useState } from 'react';
import {
  farmSupplyListSchema, todayInManila,
  type FarmSupplyRecord,
} from '@harvestgo/shared';
import { apiFetch } from '@/lib/api';
import { showDate } from '@/lib/format';
import { useApi } from '@/lib/useApi';
import { useCurrentUser } from './AppShell';
import { Dialog, inputClass, primaryButton, secondaryButton } from './Dialog';

type OpenDialog = { kind: 'none' } | { kind: 'create' } | { kind: 'edit'; supply: FarmSupplyRecord } | { kind: 'movement'; supply: FarmSupplyRecord };

export function FarmSuppliesManager() {
  const user = useCurrentUser();
  const isManager = user.role === 'general_manager';
  const supplies = useApi('/farm-supplies', farmSupplyListSchema);
  const [open, setOpen] = useState<OpenDialog>({ kind: 'none' });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function saveSupply(event: React.FormEvent<HTMLFormElement>, existing?: FarmSupplyRecord) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const body = {
        name: String(form.get('name') ?? ''),
        unit: String(form.get('unit') ?? ''),
        lowStockThreshold: Number(form.get('threshold')),
      };
      if (existing) {
        await apiFetch(`/farm-supplies/${existing.id}`, { method: 'PATCH', json: body });
      } else {
        await apiFetch('/farm-supplies', { method: 'POST', json: body });
      }
      setOpen({ kind: 'none' });
      setNotice(existing ? 'Supply details updated.' : 'Supply added to inventory.');
      supplies.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this supply.');
    } finally {
      setBusy(false);
    }
  }

  async function recordMovement(event: React.FormEvent<HTMLFormElement>, supply: FarmSupplyRecord) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/farm-supplies/${supply.id}/movements`, {
        method: 'POST',
        json: {
          type: String(form.get('type')),
          quantity: Number(form.get('quantity')),
          movementDate: String(form.get('date')),
          reason: String(form.get('reason') ?? ''),
        },
      });
      setOpen({ kind: 'none' });
      setNotice('Stock movement recorded.');
      supplies.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record this stock movement.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-leaf-700">Farm management</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">Farm Supplies</h1>
          <p className="mt-1 text-sm text-slate-600">Monitor inventory, low-stock levels, and recent movements.</p>
        </div>
        {isManager && <button onClick={() => setOpen({ kind: 'create' })} className={primaryButton}>Add supply</button>}
      </header>

      {notice && <p role="status" className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-900">{notice}</p>}
      {error && open.kind === 'none' && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">{error}</p>}

      {supplies.state.status === 'loading' && <p role="status" className="text-sm text-slate-500">Loading inventory...</p>}
      {supplies.state.status === 'error' && (
        <div role="alert" className="rounded-xl border border-red-200 bg-white p-5 text-sm text-red-800">
          Could not load farm supplies. {supplies.state.message}
          <button onClick={supplies.reload} className="ml-2 underline">Try again</button>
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
            const low = supply.quantity <= supply.lowStockThreshold;
            return (
              <article key={supply.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-bold text-slate-900">{supply.name}</h2>
                    <p className="mt-1 text-xs text-slate-500">Low stock threshold: {supply.lowStockThreshold} {supply.unit}</p>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${low ? 'bg-amber-50 text-amber-800' : 'bg-green-50 text-green-800'}`}>
                    {low ? 'Low stock' : 'In stock'}
                  </span>
                </div>
                <p className="mt-5 text-3xl font-bold tracking-tight text-slate-900">
                  {supply.quantity} <span className="text-sm font-medium text-slate-500">{supply.unit}</span>
                </p>
                <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                  <button onClick={() => setOpen({ kind: 'movement', supply })} className={primaryButton}>Record movement</button>
                  {isManager && <button onClick={() => setOpen({ kind: 'edit', supply })} className={secondaryButton}>Edit details</button>}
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
                    <td className="px-5 py-3 capitalize">{movement.type}{movement.reason ? <span className="block text-xs text-slate-500">{movement.reason}</span> : null}</td>
                    <td className="px-5 py-3 text-right">{movement.type === 'restock' ? '+' : '-'}{movement.quantity} <span className="text-slate-500">-&gt; {movement.quantityAfter}</span></td>
                    <td className="px-5 py-3">{movement.recordedByName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      {open.kind === 'create' && (
        <Dialog title="Add farm supply" onClose={() => setOpen({ kind: 'none' })}>
          <form onSubmit={(event) => void saveSupply(event)} className="space-y-4">
            <SupplyFields />
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <DialogActions onCancel={() => setOpen({ kind: 'none' })} busy={busy} submit="Add supply" />
          </form>
        </Dialog>
      )}
      {open.kind === 'edit' && (
        <Dialog title="Edit supply details" onClose={() => setOpen({ kind: 'none' })}>
          <form onSubmit={(event) => void saveSupply(event, open.supply)} className="space-y-4">
            <SupplyFields supply={open.supply} />
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <DialogActions onCancel={() => setOpen({ kind: 'none' })} busy={busy} submit="Save changes" />
          </form>
        </Dialog>
      )}
      {open.kind === 'movement' && (
        <Dialog title={`Record movement - ${open.supply.name}`} onClose={() => setOpen({ kind: 'none' })}>
          <form onSubmit={(event) => void recordMovement(event, open.supply)} className="space-y-4">
            <p className="text-sm text-slate-600">Available: <strong>{open.supply.quantity} {open.supply.unit}</strong></p>
            <label className="block text-sm font-medium">Movement
              <select name="type" className={inputClass}><option value="restock">Restock</option><option value="usage">Usage</option></select>
            </label>
            <label className="block text-sm font-medium">Quantity
              <input name="quantity" type="number" min="0.001" step="0.001" required className={inputClass} />
            </label>
            <label className="block text-sm font-medium">Date
              <input name="date" type="date" max={todayInManila()} defaultValue={todayInManila()} required className={inputClass} />
            </label>
            <label className="block text-sm font-medium">Note (optional)
              <input name="reason" maxLength={300} className={inputClass} />
            </label>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <DialogActions onCancel={() => setOpen({ kind: 'none' })} busy={busy} submit="Save movement" />
          </form>
        </Dialog>
      )}
    </div>
  );
}

function SupplyFields({ supply }: { supply?: FarmSupplyRecord }) {
  return (
    <>
      <label className="block text-sm font-medium">Supply name
        <input name="name" required maxLength={100} defaultValue={supply?.name} className={inputClass} />
      </label>
      <label className="block text-sm font-medium">Unit
        <input name="unit" required maxLength={30} placeholder="packs, bags, bottles..." defaultValue={supply?.unit} className={inputClass} />
      </label>
      <label className="block text-sm font-medium">Low-stock threshold
        <input name="threshold" type="number" min="0" step="0.001" required defaultValue={supply?.lowStockThreshold ?? 5} className={inputClass} />
      </label>
    </>
  );
}

function DialogActions({ onCancel, busy, submit }: { onCancel: () => void; busy: boolean; submit: string }) {
  return (
    <div className="flex justify-end gap-2">
      <button type="button" onClick={onCancel} className={secondaryButton}>Cancel</button>
      <button type="submit" disabled={busy} className={primaryButton}>{busy ? 'Saving...' : submit}</button>
    </div>
  );
}
