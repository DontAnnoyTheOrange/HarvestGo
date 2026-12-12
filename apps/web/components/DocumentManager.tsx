'use client';

import { Button } from './Button';
import { useEffect, useState } from 'react';
import {
  DOCUMENT_KINDS, DOCUMENT_KIND_LABELS, DOCUMENT_SORTS, activityListSchema, documentListSchema,
  type DocumentKind, type DocumentList, type DocumentRecord, type DocumentSort, type RecordStatusFilter as RecordStatusFilterValue,
} from '@harvestgo/shared';
import { apiFetch } from '@/lib/api';
import { showDate } from '@/lib/format';
import { useApi } from '@/lib/useApi';
import { useCurrentUser } from './AppShell';
import { ConfirmDialog } from './ConfirmDialog';
import { inputClass } from './Dialog';
import { DocumentEditDialog } from './DocumentEditDialog';
import { DocumentUploadDialog } from './DocumentUploadDialog';
import { DocumentReplaceDialog } from './DocumentReplaceDialog';
import { DocumentViewDialog } from './DocumentViewDialog';
import { Pagination } from './Pagination';
import { RecordStatusFilter } from './RecordStatusFilter';
import { DocumentRowActions } from './DocumentRowActions';

const PAGE_SIZE = 20;
const SORT_LABELS: Record<DocumentSort, string> = { date_desc: 'Newest first', date_asc: 'Oldest first' };
const size = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

type Load = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: DocumentList };
type Open =
  | { kind: 'none' } | { kind: 'upload' }
  | { kind: 'view'; record: DocumentRecord } | { kind: 'edit'; record: DocumentRecord }
  | { kind: 'replace'; record: DocumentRecord } | { kind: 'archive'; record: DocumentRecord };

export function DocumentManager() {
  const me = useCurrentUser();
  const isManager = me.role === 'general_manager';
  const activities = useApi('/activities?pageSize=100&status=all&sort=date_desc', activityListSchema);

  const [kind, setKind] = useState<DocumentKind | ''>('');
  const [activityId, setActivityId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState<RecordStatusFilterValue>('active');
  const [sort, setSort] = useState<DocumentSort>('date_desc');
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [open, setOpen] = useState<Open>({ kind: 'none' });
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const filtered = kind !== '' || activityId !== '' || from !== '' || to !== '' || status !== 'active';

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE), sort, status });
    if (kind) params.set('kind', kind);
    if (activityId) params.set('activityId', activityId);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    apiFetch<unknown>(`/documents?${params}`)
      .then((raw) => {
        if (cancelled) return;
        const data = documentListSchema.parse(raw);
        const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
        if (data.records.length === 0 && page > pages) setPage(pages);
        else setLoad({ status: 'ready', data });
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoad({ status: 'error', message: err instanceof Error ? err.message : 'Could not load files.' });
      });
    return () => { cancelled = true; };
  }, [page, kind, activityId, from, to, sort, status, reloadKey]);

  const close = () => setOpen({ kind: 'none' });
  const saved = (message: string) => { close(); setProblem(null); setNotice(message); setReloadKey((k) => k + 1); };
  const changeFilter = (apply: () => void) => { apply(); setPage(1); setLoad({ status: 'loading' }); };
  const clearFilters = () => changeFilter(() => { setKind(''); setActivityId(''); setFrom(''); setTo(''); setStatus('active'); });
  const totalPages = load.status === 'ready' ? Math.max(1, Math.ceil(load.data.total / PAGE_SIZE)) : 1;

  async function unarchive(record: DocumentRecord) {
    setProblem(null);
    try {
      await apiFetch(`/documents/${record.id}/unarchive`, { method: 'PATCH' });
      saved('Document restored. Find it under Status: Active.');
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'Could not restore the document. Please try again.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-leaf-700">Documentation</h1>
          <p className="text-leaf-900/70">Private report photos (ATI report Section G). Historical supporting files remain available.</p>
        </div>
        <Button onClick={() => setOpen({ kind: 'upload' })} variant="primary">Upload photo</Button>
      </div>

      {notice && <p role="status" className="rounded-lg border-2 border-leaf-600 bg-leaf-50 p-3 font-medium">{notice}</p>}
      {problem && <p role="alert" className="rounded-lg border-2 border-red-600 bg-red-50 p-3 font-medium text-red-900">{problem}</p>}

      <fieldset className="grid gap-3 rounded-xl border-2 border-leaf-100 bg-white p-4 sm:grid-cols-2 lg:grid-cols-6">
        <legend className="px-2 text-sm font-semibold">Filter and sort</legend>
        <div>
          <label htmlFor="f-kind" className="block text-sm font-medium">Kind</label>
          <select id="f-kind" value={kind} onChange={(e) => changeFilter(() => setKind(e.target.value as DocumentKind | ''))} className={inputClass}>
            <option value="">All files</option>
            {DOCUMENT_KINDS.map((k) => <option key={k} value={k}>{DOCUMENT_KIND_LABELS[k]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="f-activity" className="block text-sm font-medium">Activity</label>
          <select id="f-activity" value={activityId} onChange={(e) => changeFilter(() => setActivityId(e.target.value))} className={inputClass}>
            <option value="">All activities</option>
            {activities.state.status === 'ready' && activities.state.data.records.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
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
          <select id="f-sort" value={sort} onChange={(e) => changeFilter(() => setSort(e.target.value as DocumentSort))} className={inputClass}>
            {DOCUMENT_SORTS.map((s) => <option key={s} value={s}>{SORT_LABELS[s]}</option>)}
          </select>
        </div>
        {filtered && <div className="sm:col-span-2 lg:col-span-6"><Button onClick={clearFilters} variant="secondary">Clear filters</Button></div>}
      </fieldset>

      {load.status === 'loading' && <p role="status" className="text-leaf-900/70">Loading files...</p>}
      {load.status === 'error' && (
        <div role="alert" className="rounded-lg border-2 border-red-600 bg-red-50 p-4 text-red-900">
          {load.message}
          <Button onClick={() => { setLoad({ status: 'loading' }); setReloadKey((k) => k + 1); }} variant="secondary" className="ml-4">Try again</Button>
        </div>
      )}

      {load.status === 'ready' && load.data.total === 0 && (
        <div className="rounded-xl border-2 border-dashed border-leaf-100 bg-white p-8 text-center">
          {status === 'archived' ? <p>No archived documents.</p> : filtered ? (<><p>No files match these filters.</p><Button onClick={clearFilters} variant="secondary" className="mt-3">Clear filters</Button></>)
            : (<><p>No files uploaded yet.</p><Button onClick={() => setOpen({ kind: 'upload' })} variant="primary" className="mt-3">Upload the first file</Button></>)}
        </div>
      )}

      {load.status === 'ready' && load.data.total > 0 && (
        <>
          <div className="hidden overflow-x-auto rounded-xl border-2 border-leaf-100 bg-white xl:block">
            <table className="w-full min-w-[52rem] text-left text-sm">
              <caption className="sr-only">Documents and photos</caption>
              <thead className="bg-leaf-50">
                <tr>
                  <th scope="col" className="p-3">Date</th>
                  <th scope="col" className="p-3">File</th>
                  <th scope="col" className="p-3">Caption</th>
                  <th scope="col" className="p-3">Linked activity</th>
                  <th scope="col" className="p-3">Status</th>
                  <th scope="col" className="p-3">Uploaded by</th>
                  <th scope="col" className="p-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {load.data.records.map((r) => {
                  const canEdit = isManager || r.uploadedBy === me.id; // the server enforces this too
                  const label = r.caption || r.originalName;
                  return (
                    <tr key={r.id} className="border-t border-leaf-100 align-middle">
                      <td className="whitespace-nowrap p-3">{showDate(r.documentDate)}</td>
                      <td className="p-3"><span className="font-medium break-all">{r.originalName}</span><span className="block text-xs text-leaf-900/60">{DOCUMENT_KIND_LABELS[r.kind]}, {size(r.sizeBytes)}</span></td>
                      <td className="max-w-xs p-3">{r.caption ?? ''}</td>
                      <td className="p-3">{r.activityTitle ?? ''}</td>
                      <td className="p-3">{r.status === 'archived' && <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">Archived</span>}</td>
                      <td className="p-3">{r.uploadedByName}</td>
                      <td className="p-3 align-middle">
                        <DocumentRowActions
                          label={label}
                          directAction={() => setOpen({ kind: 'view', record: r })}
                          actions={[
                            ...(canEdit && r.status === 'active' ? [{ label: 'Edit', icon: 'edit' as const, onSelect: () => setOpen({ kind: 'edit', record: r }) }] : []),
                            ...(canEdit && r.status === 'active' && r.kind === 'photo' ? [{ label: 'Replace photo', icon: 'replace' as const, onSelect: () => setOpen({ kind: 'replace', record: r }) }] : []),
                            ...(isManager && r.status === 'active' ? [{ label: 'Archive', icon: 'archive' as const, destructive: true, onSelect: () => setOpen({ kind: 'archive', record: r }) }] : []),
                            ...(isManager && r.status === 'archived' ? [{ label: 'Unarchive', icon: 'archive' as const, onSelect: () => void unarchive(r) }] : []),
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="grid gap-3 xl:hidden">
            {load.data.records.map((r) => {
              const canEdit = isManager || r.uploadedBy === me.id;
              const label = r.caption || r.originalName;
              const actions = [
                ...(canEdit && r.status === 'active' ? [{ label: 'Edit', icon: 'edit' as const, onSelect: () => setOpen({ kind: 'edit', record: r }) }] : []),
                ...(canEdit && r.status === 'active' && r.kind === 'photo' ? [{ label: 'Replace photo', icon: 'replace' as const, onSelect: () => setOpen({ kind: 'replace', record: r }) }] : []),
                ...(isManager && r.status === 'active' ? [{ label: 'Archive', icon: 'archive' as const, destructive: true, onSelect: () => setOpen({ kind: 'archive', record: r }) }] : []),
                ...(isManager && r.status === 'archived' ? [{ label: 'Unarchive', icon: 'archive' as const, onSelect: () => void unarchive(r) }] : []),
              ];
              return (
                <article key={r.id} className="space-y-3 rounded-xl border-2 border-leaf-100 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words font-semibold">{label}</p>
                      <p className="text-xs text-leaf-900/60">{DOCUMENT_KIND_LABELS[r.kind]}, {size(r.sizeBytes)}</p>
                    </div>
                    <p className="text-sm">{showDate(r.documentDate)}</p>
                  </div>
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    <div className="col-span-2"><dt className="text-xs text-leaf-900/60">File</dt><dd className="break-all">{r.originalName}</dd></div>
                    {r.caption && <div><dt className="text-xs text-leaf-900/60">Caption</dt><dd className="break-words">{r.caption}</dd></div>}
                    {r.activityTitle && <div><dt className="text-xs text-leaf-900/60">Linked activity</dt><dd className="break-words">{r.activityTitle}</dd></div>}
                    <div>
                      <dt className="text-xs text-leaf-900/60">Status</dt>
                      <dd>{r.status === 'archived' ? <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">Archived</span> : 'Active'}</dd>
                    </div>
                    <div><dt className="text-xs text-leaf-900/60">Uploaded by</dt><dd className="break-words">{r.uploadedByName}</dd></div>
                  </dl>
                  <div className="flex justify-end border-t border-leaf-100 pt-3">
                    <DocumentRowActions
                      label={label}
                      directAction={() => setOpen({ kind: 'view', record: r })}
                      actions={actions}
                    />
                  </div>
                </article>
              );
            })}
          </div>
          <Pagination page={page} totalPages={totalPages} total={load.data.total} noun="file" onPage={setPage} />
        </>
      )}

      {open.kind === 'upload' && <DocumentUploadDialog onSaved={saved} onClose={close} />}
      {open.kind === 'view' && <DocumentViewDialog record={open.record} onClose={close} />}
      {open.kind === 'edit' && <DocumentEditDialog record={open.record} onSaved={saved} onClose={close} />}
      {open.kind === 'replace' && <DocumentReplaceDialog record={open.record} onSaved={saved} onClose={close} />}
      {open.kind === 'archive' && (
        <ConfirmDialog
          title={`Archive "${open.record.caption || open.record.originalName}"?`}
          message="It will be hidden from the main list and new report photo selection. The stored file and existing reports remain available. Restore it anytime under Status: Archived."
          confirmLabel="Archive" onClose={close}
          onConfirm={async () => { await apiFetch(`/documents/${open.record.id}/archive`, { method: 'PATCH' }); saved('Document archived. Find it under Status: Archived.'); }}
        />
      )}
    </div>
  );
}
