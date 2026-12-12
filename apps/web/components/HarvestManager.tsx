'use client';

import { Button } from './Button';
import { useEffect, useState } from 'react';
import { HARVEST_SORTS, harvestListSchema, type HarvestList, type HarvestRecord, type HarvestSort, type RecordStatusFilter as RecordStatusFilterValue } from '@harvestgo/shared';
import { apiFetch } from '@/lib/api';
import { useCrops } from '@/lib/useCrops';
import { useCurrentUser } from './AppShell';
import { ConfirmDialog } from './ConfirmDialog';
import { inputClass } from './Dialog';
import { HarvestFormDialog } from './HarvestFormDialog';
import { RecordTabs } from './RecordTabs';
import { RecordStatusFilter } from './RecordStatusFilter';

const PAGE_SIZE = 20;
const SORT_LABELS: Record<HarvestSort, string> = {
  date_desc: 'Newest first',
  date_asc: 'Oldest first',
  quantity_desc: 'Largest amount',
  quantity_asc: 'Smallest amount',
};

type Load = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: HarvestList };
type Open = { kind: 'none' } | { kind: 'create' } | { kind: 'edit'; record: HarvestRecord } | { kind: 'archive'; record: HarvestRecord };

const number = new Intl.NumberFormat('en-PH', { maximumFractionDigits: 3 });
function showDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function HarvestManager() {
  const me = useCurrentUser();
  const isManager = me.role === 'general_manager';
  const crops = useCrops(true);

  const [cropId, setCropId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState<RecordStatusFilterValue>('active');
  const [sort, setSort] = useState<HarvestSort>('date_desc');
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [open, setOpen] = useState<Open>({ kind: 'none' });
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const filtered = cropId !== '' || from !== '' || to !== '' || status !== 'active';

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE), sort, status });
    if (cropId) params.set('cropId', cropId);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    apiFetch<unknown>(`/harvests?${params}`)
      .then((raw) => {
        if (cancelled) return;
        const data = harvestListSchema.parse(raw);
        const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
        if (data.records.length === 0 && page > pages) setPage(pages); // we were past the end; step back
        else setLoad({ status: 'ready', data });
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoad({ status: 'error', message: err instanceof Error ? err.message : 'Could not load harvests.' });
      });
    return () => {
      cancelled = true;
    };
  }, [page, cropId, from, to, sort, status, reloadKey]);

  const close = () => setOpen({ kind: 'none' });
  function saved(message: string) {
    close();
    setProblem(null);
    setNotice(message);
    setReloadKey((k) => k + 1);
  }
  function changeFilter(apply: () => void) {
    apply();
    setPage(1);
    setLoad({ status: 'loading' });
  }
  function clearFilters() {
    changeFilter(() => {
      setCropId('');
      setFrom('');
      setTo('');
      setStatus('active');
    });
  }

  async function unarchive(record: HarvestRecord) {
    try {
      await apiFetch(`/harvests/${record.id}/unarchive`, { method: 'PATCH' });
      saved('Harvest record restored. Find it under Status: Active.');
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'Could not restore the harvest record. Please try again.');
    }
  }

  const totalPages = load.status === 'ready' ? Math.max(1, Math.ceil(load.data.total / PAGE_SIZE)) : 1;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-leaf-700">Harvests</h1>
          <p className="text-leaf-900/70">Daily harvest amounts by crop (ATI report Section A).</p>
        </div>
        <Button onClick={() => setOpen({ kind: 'create' })} variant="primary">Record harvest</Button>
      </div>

      <RecordTabs active="harvests" />

      {notice && <p role="status" className="rounded-lg border-2 border-leaf-600 bg-leaf-50 p-3 font-medium">{notice}</p>}
      {problem && <p role="alert" className="rounded-lg border-2 border-red-600 bg-red-50 p-3 font-medium text-red-900">{problem}</p>}

      <fieldset className="grid gap-3 rounded-xl border-2 border-leaf-100 bg-white p-4 sm:grid-cols-2 lg:grid-cols-6">
        <legend className="px-2 text-sm font-semibold">Filter and sort</legend>
        <div className="lg:col-span-2">
          <label htmlFor="f-crop" className="block text-sm font-medium">Crop</label>
          <select id="f-crop" value={cropId} onChange={(e) => changeFilter(() => setCropId(e.target.value))} className={inputClass}>
            <option value="">All crops</option>
            {crops.state.status === 'ready' && crops.state.items.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="f-from" className="block text-sm font-medium">From</label>
          <input id="f-from" type="date" value={from} max={to || undefined} onChange={(e) => changeFilter(() => setFrom(e.target.value))} className={inputClass} />
        </div>
        <div>
          <label htmlFor="f-to" className="block text-sm font-medium">To</label>
          <input id="f-to" type="date" value={to} min={from || undefined} onChange={(e) => changeFilter(() => setTo(e.target.value))} className={inputClass} />
        </div>
        <RecordStatusFilter value={status} onChange={(value) => changeFilter(() => setStatus(value))} />
        <div>
          <label htmlFor="f-sort" className="block text-sm font-medium">Sort</label>
          <select id="f-sort" value={sort} onChange={(e) => changeFilter(() => setSort(e.target.value as HarvestSort))} className={inputClass}>
            {HARVEST_SORTS.map((s) => <option key={s} value={s}>{SORT_LABELS[s]}</option>)}
          </select>
        </div>
        {filtered && (
          <div className="sm:col-span-2 lg:col-span-5">
            <Button onClick={clearFilters} variant="secondary">Clear filters</Button>
          </div>
        )}
      </fieldset>

      {load.status === 'loading' && <p role="status" className="text-leaf-900/70">Loading harvests...</p>}
      {load.status === 'error' && (
        <div role="alert" className="rounded-lg border-2 border-red-600 bg-red-50 p-4 text-red-900">
          {load.message}
          <Button onClick={() => { setLoad({ status: 'loading' }); setReloadKey((k) => k + 1); }} variant="secondary" className="ml-4">Try again</Button>
        </div>
      )}

      {load.status === 'ready' && load.data.total === 0 && (
        <div className="rounded-xl border-2 border-dashed border-leaf-100 bg-white p-8 text-center">
          {status === 'archived' ? (
            <p>No archived harvest records.</p>
          ) : filtered ? (
            <>
              <p>No harvests match these filters.</p>
              <Button onClick={clearFilters} variant="secondary" className="mt-3">Clear filters</Button>
            </>
          ) : (
            <>
              <p>No harvests recorded yet.</p>
              <Button onClick={() => setOpen({ kind: 'create' })} variant="primary" className="mt-3">Record the first harvest</Button>
            </>
          )}
        </div>
      )}

      {load.status === 'ready' && load.data.total > 0 && (
        <>
          <div className="hidden overflow-x-auto rounded-xl border-2 border-leaf-100 bg-white xl:block">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <caption className="sr-only">Harvest records</caption>
              <thead className="bg-leaf-50">
                <tr>
                  <th scope="col" className="p-3">Date</th>
                  <th scope="col" className="p-3">Crop</th>
                  <th scope="col" className="p-3 text-right">Amount</th>
                  <th scope="col" className="p-3">Notes</th>
                  <th scope="col" className="p-3">Status</th>
                  <th scope="col" className="p-3">Recorded by</th>
                  <th scope="col" className="p-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {load.data.records.map((r) => {
                  const canEdit = isManager || r.createdBy === me.id; // the server enforces this too
                  return (
                    <tr key={r.id} className="border-t border-leaf-100 align-top">
                      <td className="whitespace-nowrap p-3">{showDate(r.harvestDate)}</td>
                      <td className="p-3"><span className="font-medium">{r.cropName}</span><span className="block text-xs text-leaf-900/60">{r.categoryName}</span></td>
                      <td className="whitespace-nowrap p-3 text-right font-medium">
                        {number.format(r.quantity)} {r.unit}
                        {r.linkedSalesQuantity > 0 && <span className="block text-xs font-normal text-leaf-900/60">{number.format(r.linkedSalesQuantity)} {r.unit} linked to sales</span>}
                      </td>
                      <td className="max-w-xs p-3 text-leaf-900/80"><span className="line-clamp-2">{r.notes ?? ''}</span></td>
                      <td className="p-3">{r.status === 'archived' && <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">Archived</span>}</td>
                      <td className="p-3">{r.createdByName}</td>
                      <td className="p-3 align-middle">
                        <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                          {canEdit && r.status === 'active' && <Button onClick={() => setOpen({ kind: 'edit', record: r })} variant="outline" aria-label={`Edit ${r.cropName} harvest of ${showDate(r.harvestDate)}`}>Edit</Button>}
                          {isManager && r.status === 'active' && <Button onClick={() => setOpen({ kind: 'archive', record: r })} variant="danger" aria-label={`Archive ${r.cropName} harvest of ${showDate(r.harvestDate)}`}>Archive</Button>}
                          {isManager && r.status === 'archived' && <Button onClick={() => void unarchive(r)} variant="secondary" aria-label={`Unarchive ${r.cropName} harvest of ${showDate(r.harvestDate)}`}>Unarchive</Button>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="grid gap-3 xl:hidden">
            {load.data.records.map((r) => {
              const canEdit = isManager || r.createdBy === me.id;
              return (
                <article key={r.id} className="space-y-3 rounded-xl border-2 border-leaf-100 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold">{r.cropName}</p>
                      <p className="text-xs text-leaf-900/60">{r.categoryName}</p>
                    </div>
                    <p className="text-sm">{showDate(r.harvestDate)}</p>
                  </div>
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    <div><dt className="text-xs text-leaf-900/60">Amount</dt><dd className="font-medium">{number.format(r.quantity)} {r.unit}</dd></div>
                    <div><dt className="text-xs text-leaf-900/60">Recorded by</dt><dd className="break-words">{r.createdByName}</dd></div>
                    {r.linkedSalesQuantity > 0 && <div><dt className="text-xs text-leaf-900/60">Linked to sales</dt><dd>{number.format(r.linkedSalesQuantity)} {r.unit}</dd></div>}
                    {r.status === 'archived' && <div><dt className="text-xs text-leaf-900/60">Status</dt><dd><span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">Archived</span></dd></div>}
                  </dl>
                  {r.notes && <p className="break-words rounded-lg bg-leaf-50 p-3 text-sm">{r.notes}</p>}
                  <div className="flex flex-wrap justify-end gap-2 border-t border-leaf-100 pt-3">
                    {canEdit && r.status === 'active' && <Button onClick={() => setOpen({ kind: 'edit', record: r })} variant="outline" aria-label={`Edit ${r.cropName} harvest of ${showDate(r.harvestDate)}`}>Edit</Button>}
                    {isManager && r.status === 'active' && <Button onClick={() => setOpen({ kind: 'archive', record: r })} variant="danger" aria-label={`Archive ${r.cropName} harvest of ${showDate(r.harvestDate)}`}>Archive</Button>}
                    {isManager && r.status === 'archived' && <Button onClick={() => void unarchive(r)} variant="secondary" aria-label={`Unarchive ${r.cropName} harvest of ${showDate(r.harvestDate)}`}>Unarchive</Button>}
                  </div>
                </article>
              );
            })}
          </div>

          <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <p>{load.data.total} record{load.data.total === 1 ? '' : 's'}</p>
            <div className="flex items-center gap-3">
              <Button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} variant="secondary">Previous</Button>
              <span>Page {page} of {totalPages}</span>
              <Button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages} variant="secondary">Next</Button>
            </div>
          </nav>
        </>
      )}

      {open.kind === 'create' && crops.state.status === 'ready' && <HarvestFormDialog crops={crops.state.items} onSaved={saved} onClose={close} />}
      {open.kind === 'edit' && crops.state.status === 'ready' && <HarvestFormDialog record={open.record} crops={crops.state.items} onSaved={saved} onClose={close} />}
      {open.kind === 'archive' && (
        <ConfirmDialog
          title={`Archive "${open.record.cropName} harvest of ${showDate(open.record.harvestDate)}"?`}
          message="It will be hidden from the main list, totals and new reports. You can restore it anytime under Status: Archived."
          confirmLabel="Archive"
          onClose={close}
          onConfirm={async () => {
            await apiFetch(`/harvests/${open.record.id}/archive`, { method: 'PATCH' });
            saved('Harvest record archived. Find it under Status: Archived.');
          }}
        />
      )}
    </div>
  );
}
