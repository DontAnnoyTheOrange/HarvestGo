'use client';

import { Button } from './Button';
import { useEffect, useState } from 'react';
import { MONEY_SORTS, expenseListSchema, type ExpenseList, type ExpenseRecord, type MoneySort, type RecordStatusFilter as RecordStatusFilterValue } from '@harvestgo/shared';
import { apiFetch } from '@/lib/api';
import { peso, showDate } from '@/lib/format';
import { useCrops } from '@/lib/useCrops';
import { useCurrentUser } from './AppShell';
import { ConfirmDialog } from './ConfirmDialog';
import { inputClass } from './Dialog';
import { ExpenseFormDialog } from './ExpenseFormDialog';
import { Pagination } from './Pagination';
import { RecordStatusFilter } from './RecordStatusFilter';

const PAGE_SIZE = 20;
const SORT_LABELS: Record<MoneySort, string> = { date_desc: 'Newest first', date_asc: 'Oldest first', amount_desc: 'Largest amount', amount_asc: 'Smallest amount' };

type Load = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: ExpenseList };
type Open = { kind: 'none' } | { kind: 'create' } | { kind: 'edit'; record: ExpenseRecord } | { kind: 'archive'; record: ExpenseRecord };

export function ExpenseManager() {
  const me = useCurrentUser();
  const isManager = me.role === 'general_manager';
  const crops = useCrops(true);

  const [cropId, setCropId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState<RecordStatusFilterValue>('active');
  const [sort, setSort] = useState<MoneySort>('date_desc');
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
    apiFetch<unknown>(`/expenses?${params}`)
      .then((raw) => {
        if (cancelled) return;
        const data = expenseListSchema.parse(raw);
        const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
        if (data.records.length === 0 && page > pages) setPage(pages);
        else setLoad({ status: 'ready', data });
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoad({ status: 'error', message: err instanceof Error ? err.message : 'Could not load expenses.' });
      });
    return () => { cancelled = true; };
  }, [page, cropId, from, to, sort, status, reloadKey]);

  const close = () => setOpen({ kind: 'none' });
  const saved = (message: string) => { close(); setProblem(null); setNotice(message); setReloadKey((k) => k + 1); };
  const changeFilter = (apply: () => void) => { apply(); setPage(1); setLoad({ status: 'loading' }); };
  const clearFilters = () => changeFilter(() => { setCropId(''); setFrom(''); setTo(''); setStatus('active'); });
  const totalPages = load.status === 'ready' ? Math.max(1, Math.ceil(load.data.total / PAGE_SIZE)) : 1;

  async function unarchive(record: ExpenseRecord) {
    setProblem(null);
    try {
      await apiFetch(`/expenses/${record.id}/unarchive`, { method: 'PATCH' });
      saved('Expense restored. Find it under Status: Active.');
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'Could not restore the expense. Please try again.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-leaf-700">Expenses</h1>
          <p className="text-leaf-900/70">Money spent on each crop (ATI report Section B, Cost of Production).</p>
        </div>
        <Button onClick={() => setOpen({ kind: 'create' })} variant="primary">Record expense</Button>
      </div>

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
          <select id="f-sort" value={sort} onChange={(e) => changeFilter(() => setSort(e.target.value as MoneySort))} className={inputClass}>
            {MONEY_SORTS.map((s) => <option key={s} value={s}>{SORT_LABELS[s]}</option>)}
          </select>
        </div>
        {filtered && <div className="sm:col-span-2 lg:col-span-6"><Button onClick={clearFilters} variant="secondary">Clear filters</Button></div>}
      </fieldset>

      {load.status === 'loading' && <p role="status" className="text-leaf-900/70">Loading expenses...</p>}
      {load.status === 'error' && (
        <div role="alert" className="rounded-lg border-2 border-red-600 bg-red-50 p-4 text-red-900">
          {load.message}
          <Button onClick={() => { setLoad({ status: 'loading' }); setReloadKey((k) => k + 1); }} variant="secondary" className="ml-4">Try again</Button>
        </div>
      )}

      {load.status === 'ready' && load.data.total === 0 && (
        <div className="rounded-xl border-2 border-dashed border-leaf-100 bg-white p-8 text-center">
          {status === 'archived' ? <p>No archived expense records.</p> : filtered ? (<><p>No expenses match these filters.</p><Button onClick={clearFilters} variant="secondary" className="mt-3">Clear filters</Button></>)
            : (<><p>No expenses recorded yet.</p><Button onClick={() => setOpen({ kind: 'create' })} variant="primary" className="mt-3">Record the first expense</Button></>)}
        </div>
      )}

      {load.status === 'ready' && load.data.total > 0 && (
        <>
          <div className="hidden overflow-x-auto rounded-xl border-2 border-leaf-100 bg-white xl:block">
            <table className="w-full min-w-[46rem] text-left text-sm">
              <caption className="sr-only">Expenses</caption>
              <thead className="bg-leaf-50">
                <tr>
                  <th scope="col" className="p-3">Date</th>
                  <th scope="col" className="p-3">Crop</th>
                  <th scope="col" className="p-3">What it was for</th>
                  <th scope="col" className="p-3 text-right">Amount</th>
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
                      <td className="whitespace-nowrap p-3">{showDate(r.expenseDate)}</td>
                      <td className="p-3"><span className="font-medium">{r.cropName}</span><span className="block text-xs text-leaf-900/60">{r.categoryName}</span></td>
                      <td className="p-3">
                        {r.description}
                        {r.quantity !== null && r.unit !== null && <span className="block text-xs text-leaf-900/60">{r.quantity} {r.unit}</span>}
                      </td>
                      <td className="whitespace-nowrap p-3 text-right font-medium">{peso.format(r.amount)}</td>
                      <td className="p-3">{r.status === 'archived' && <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">Archived</span>}</td>
                      <td className="p-3">{r.createdByName}</td>
                      <td className="p-3 align-middle">
                        <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                          {canEdit && r.status === 'active' && <Button onClick={() => setOpen({ kind: 'edit', record: r })} variant="outline" aria-label={`Edit expense ${r.description}`}>Edit</Button>}
                          {isManager && r.status === 'active' && <Button onClick={() => setOpen({ kind: 'archive', record: r })} variant="danger" aria-label={`Archive expense ${r.description}`}>Archive</Button>}
                          {isManager && r.status === 'archived' && <Button onClick={() => void unarchive(r)} variant="secondary" aria-label={`Unarchive expense ${r.description}`}>Unarchive</Button>}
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
                      <p className="break-words font-semibold">{r.description}</p>
                      <p className="text-xs text-leaf-900/60">{r.cropName} · {r.categoryName}</p>
                    </div>
                    <p className="text-sm">{showDate(r.expenseDate)}</p>
                  </div>
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    <div><dt className="text-xs text-leaf-900/60">Amount</dt><dd className="font-medium">{peso.format(r.amount)}</dd></div>
                    <div><dt className="text-xs text-leaf-900/60">Recorded by</dt><dd className="break-words">{r.createdByName}</dd></div>
                    {r.quantity !== null && r.unit !== null && <div><dt className="text-xs text-leaf-900/60">Quantity</dt><dd>{r.quantity} {r.unit}</dd></div>}
                  </dl>
                  {r.status === 'archived' && <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">Archived</span>}
                  <div className="flex flex-wrap justify-end gap-2 border-t border-leaf-100 pt-3">
                    {canEdit && r.status === 'active' && <Button onClick={() => setOpen({ kind: 'edit', record: r })} variant="outline" aria-label={`Edit expense ${r.description}`}>Edit</Button>}
                    {isManager && r.status === 'active' && <Button onClick={() => setOpen({ kind: 'archive', record: r })} variant="danger" aria-label={`Archive expense ${r.description}`}>Archive</Button>}
                    {isManager && r.status === 'archived' && <Button onClick={() => void unarchive(r)} variant="secondary" aria-label={`Unarchive expense ${r.description}`}>Unarchive</Button>}
                  </div>
                </article>
              );
            })}
          </div>
          <Pagination page={page} totalPages={totalPages} total={load.data.total} noun="expense" onPage={setPage} />
        </>
      )}

      {open.kind === 'create' && crops.state.status === 'ready' && <ExpenseFormDialog crops={crops.state.items} onSaved={saved} onClose={close} />}
      {open.kind === 'edit' && crops.state.status === 'ready' && <ExpenseFormDialog record={open.record} crops={crops.state.items} onSaved={saved} onClose={close} />}
      {open.kind === 'archive' && (
        <ConfirmDialog
          title={`Archive "${open.record.description}" expense?`}
          message="It will be hidden from the main list, totals and new reports. You can restore it anytime under Status: Archived."
          confirmLabel="Archive" onClose={close}
          onConfirm={async () => { await apiFetch(`/expenses/${open.record.id}/archive`, { method: 'PATCH' }); saved('Expense archived. Find it under Status: Archived.'); }}
        />
      )}
    </div>
  );
}
