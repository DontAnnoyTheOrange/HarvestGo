'use client';

import { Button } from './Button';
import { useEffect, useState } from 'react';
import {
  ACTIVITY_SORTS, SERVICE_TYPES, SERVICE_TYPE_LABELS, activityListSchema,
  type ActivityList, type ActivityRecord, type ActivitySort, type ServiceType, type RecordStatusFilter as RecordStatusFilterValue,
} from '@harvestgo/shared';
import { ApiRequestError, apiFetch } from '@/lib/api';
import { showDate } from '@/lib/format';
import { ActivityFormDialog } from './ActivityFormDialog';
import { useCurrentUser } from './AppShell';
import { ConfirmDialog } from './ConfirmDialog';
import { inputClass } from './Dialog';
import { Pagination } from './Pagination';
import { RecordStatusFilter } from './RecordStatusFilter';

const PAGE_SIZE = 20;
const SORT_LABELS: Record<ActivitySort, string> = { date_desc: 'Newest first', date_asc: 'Oldest first' };
type Load = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: ActivityList };
type Open = { kind: 'none' } | { kind: 'create' } | { kind: 'edit'; record: ActivityRecord } | { kind: 'archive'; record: ActivityRecord };

export function ActivityManager() {
  const me = useCurrentUser();
  const isManager = me.role === 'general_manager';

  const [serviceType, setServiceType] = useState<ServiceType | ''>('');
  const [status, setStatus] = useState<RecordStatusFilterValue>('active');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState<ActivitySort>('date_desc');
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [open, setOpen] = useState<Open>({ kind: 'none' });
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const filtered = serviceType !== '' || status !== 'active' || from !== '' || to !== '';

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE), sort, status });
    if (serviceType) params.set('serviceType', serviceType);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    apiFetch<unknown>(`/activities?${params}`)
      .then((raw) => {
        if (cancelled) return;
        const data = activityListSchema.parse(raw);
        const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
        if (data.records.length === 0 && page > pages) setPage(pages);
        else setLoad({ status: 'ready', data });
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoad({ status: 'error', message: err instanceof Error ? err.message : 'Could not load activities.' });
      });
    return () => { cancelled = true; };
  }, [page, serviceType, status, from, to, sort, reloadKey]);

  const close = () => setOpen({ kind: 'none' });
  const saved = (message: string) => { close(); setProblem(null); setNotice(message); setReloadKey((k) => k + 1); };
  const changeFilter = (apply: () => void) => { apply(); setPage(1); setLoad({ status: 'loading' }); };
  const clearFilters = () => changeFilter(() => { setServiceType(''); setStatus('active'); setFrom(''); setTo(''); });
  const totalPages = load.status === 'ready' ? Math.max(1, Math.ceil(load.data.total / PAGE_SIZE)) : 1;

  async function unarchive(r: ActivityRecord) {
    setProblem(null);
    try {
      await apiFetch(`/activities/${r.id}/unarchive`, { method: 'PATCH' });
      setNotice('Activity restored. Find it under Status: Active.');
      setReloadKey((k) => k + 1);
    } catch (err) {
      setProblem(err instanceof ApiRequestError ? err.message : 'Something went wrong. Please try again.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-leaf-700">Activities</h1>
          <p className="text-leaf-900/70">Trainings, technical assistance and other services, with head-counts (ATI report Services Rendered).</p>
        </div>
        <Button onClick={() => setOpen({ kind: 'create' })} variant="primary">Record activity</Button>
      </div>

      {notice && <p role="status" className="rounded-lg border-2 border-leaf-600 bg-leaf-50 p-3 font-medium">{notice}</p>}
      {problem && <p role="alert" className="rounded-lg border-2 border-red-600 bg-red-50 p-3 font-medium text-red-900">{problem}</p>}
      <fieldset className="grid gap-3 rounded-xl border-2 border-leaf-100 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
        <legend className="px-2 text-sm font-semibold">Filter and sort</legend>
        <div>
          <label htmlFor="f-type" className="block text-sm font-medium">Kind of service</label>
          <select id="f-type" value={serviceType} onChange={(e) => changeFilter(() => setServiceType(e.target.value as ServiceType | ''))} className={inputClass}>
            <option value="">All kinds</option>
            {SERVICE_TYPES.map((t) => <option key={t} value={t}>{SERVICE_TYPE_LABELS[t]}</option>)}
          </select>
        </div>
        <RecordStatusFilter value={status} onChange={(value) => changeFilter(() => setStatus(value))} />
        <div>
          <label htmlFor="f-from" className="block text-sm font-medium">From</label>
          <input id="f-from" type="date" value={from} max={to || undefined} onChange={(e) => changeFilter(() => setFrom(e.target.value))} className={inputClass} />
        </div>
        <div>
          <label htmlFor="f-to" className="block text-sm font-medium">To</label>
          <input id="f-to" type="date" value={to} min={from || undefined} onChange={(e) => changeFilter(() => setTo(e.target.value))} className={inputClass} />
        </div>
        <div>
          <label htmlFor="f-sort" className="block text-sm font-medium">Sort</label>
          <select id="f-sort" value={sort} onChange={(e) => changeFilter(() => setSort(e.target.value as ActivitySort))} className={inputClass}>
            {ACTIVITY_SORTS.map((s) => <option key={s} value={s}>{SORT_LABELS[s]}</option>)}
          </select>
        </div>
        {filtered && <div className="sm:col-span-2 lg:col-span-5"><Button onClick={clearFilters} variant="secondary">Clear filters</Button></div>}
      </fieldset>

      {load.status === 'loading' && <p role="status" className="text-leaf-900/70">Loading activities...</p>}
      {load.status === 'error' && (
        <div role="alert" className="rounded-lg border-2 border-red-600 bg-red-50 p-4 text-red-900">
          {load.message}
          <Button onClick={() => { setLoad({ status: 'loading' }); setReloadKey((k) => k + 1); }} variant="secondary" className="ml-4">Try again</Button>
        </div>
      )}

      {load.status === 'ready' && load.data.total === 0 && (
        <div className="rounded-xl border-2 border-dashed border-leaf-100 bg-white p-8 text-center">
          {status === 'archived' ? <p>No archived activities.</p> : filtered ? (<><p>No activities match these filters.</p><Button onClick={clearFilters} variant="secondary" className="mt-3">Clear filters</Button></>)
            : (<><p>No activities recorded yet.</p><Button onClick={() => setOpen({ kind: 'create' })} variant="primary" className="mt-3">Record the first activity</Button></>)}
        </div>
      )}

      {load.status === 'ready' && load.data.total > 0 && (
        <>
          <div className="hidden overflow-x-auto rounded-xl border-2 border-leaf-100 bg-white xl:block">
            <table className="w-full min-w-[52rem] text-left text-sm">
              <caption className="sr-only">Service activities</caption>
              <thead className="bg-leaf-50">
                <tr>
                  <th scope="col" className="p-3">Date</th>
                  <th scope="col" className="p-3">Activity</th>
                  <th scope="col" className="p-3">Participants</th>
                  <th scope="col" className="p-3">Status</th>
                  <th scope="col" className="p-3">Recorded by</th>
                  <th scope="col" className="p-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {load.data.records.map((r) => {
                  const canEdit = isManager || r.createdBy === me.id; // the server enforces this too
                  const present = r.attendance.filter((a) => a.male + a.female > 0).map((a) => a.participantTypeName);
                  return (
                    <tr key={r.id} className="border-t border-leaf-100 align-top">
                      <td className="whitespace-nowrap p-3">{showDate(r.activityDate)}</td>
                      <td className="p-3"><span className="font-medium">{r.title}</span><span className="block text-xs text-leaf-900/60">{SERVICE_TYPE_LABELS[r.serviceType]}</span></td>
                      <td className="p-3">
                        <span className="font-medium">{r.totals.male} male, {r.totals.female} female</span>
                        <span className="block text-xs">Total {r.totals.total}</span>
                        {present.length > 0 && <span className="block text-xs text-leaf-900/60">{present.join(', ')}</span>}
                      </td>
                      <td className="p-3">{r.status === 'archived' && <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">Archived</span>}</td>
                      <td className="p-3">{r.createdByName}</td>
                      <td className="p-3 align-middle">
                        <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                          {canEdit && r.status === 'active' && <Button onClick={() => setOpen({ kind: 'edit', record: r })} variant="outline" aria-label={`Edit ${r.title}`}>Edit</Button>}
                          {isManager && r.status === 'active' && <Button onClick={() => setOpen({ kind: 'archive', record: r })} variant="danger" aria-label={`Archive ${r.title}`}>Archive</Button>}
                          {isManager && r.status === 'archived' && <Button onClick={() => void unarchive(r)} variant="secondary" aria-label={`Unarchive ${r.title}`}>Unarchive</Button>}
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
              const present = r.attendance.filter((a) => a.male + a.female > 0).map((a) => a.participantTypeName);
              return (
                <article key={r.id} className="space-y-3 rounded-xl border-2 border-leaf-100 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words font-semibold">{r.title}</p>
                      <p className="text-xs text-leaf-900/60">{SERVICE_TYPE_LABELS[r.serviceType]}</p>
                    </div>
                    <p className="text-sm">{showDate(r.activityDate)}</p>
                  </div>
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <dt className="text-xs text-leaf-900/60">Participants</dt>
                      <dd className="font-medium">{r.totals.male} male, {r.totals.female} female<span className="block text-xs font-normal">Total {r.totals.total}</span></dd>
                    </div>
                    <div>
                      <dt className="text-xs text-leaf-900/60">Status</dt>
                      <dd>{r.status === 'archived' ? <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">Archived</span> : 'Active'}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-leaf-900/60">Recorded by</dt>
                      <dd className="break-words">{r.createdByName}</dd>
                    </div>
                    {present.length > 0 && (
                      <div>
                        <dt className="text-xs text-leaf-900/60">Participant groups</dt>
                        <dd className="break-words">{present.join(', ')}</dd>
                      </div>
                    )}
                  </dl>
                  <div className="flex flex-wrap justify-end gap-2 border-t border-leaf-100 pt-3">
                    {canEdit && r.status === 'active' && <Button onClick={() => setOpen({ kind: 'edit', record: r })} variant="outline" aria-label={`Edit ${r.title}`}>Edit</Button>}
                    {isManager && r.status === 'active' && <Button onClick={() => setOpen({ kind: 'archive', record: r })} variant="danger" aria-label={`Archive ${r.title}`}>Archive</Button>}
                    {isManager && r.status === 'archived' && <Button onClick={() => void unarchive(r)} variant="secondary" aria-label={`Unarchive ${r.title}`}>Unarchive</Button>}
                  </div>
                </article>
              );
            })}
          </div>
          <Pagination page={page} totalPages={totalPages} total={load.data.total} noun="activity" onPage={setPage} />
        </>
      )}

      {open.kind === 'create' && <ActivityFormDialog onSaved={saved} onClose={close} />}
      {open.kind === 'edit' && <ActivityFormDialog record={open.record} onSaved={saved} onClose={close} />}
      {open.kind === 'archive' && (
        <ConfirmDialog
          title={`Archive "${open.record.title}"?`}
          message="It will be hidden from the main list and new reports. You can restore it anytime under Status: Archived."
          confirmLabel="Archive" onClose={close}
          onConfirm={async () => {
            await apiFetch(`/activities/${open.record.id}/archive`, { method: 'PATCH' });
            saved('Activity archived. Find it under Status: Archived.');
          }}
        />
      )}
    </div>
  );
}
