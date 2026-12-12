'use client';

import { Button } from './Button';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  QUARTERS, activeTemplateSchema, currentQuarterInManila, reportListSchema, reportTemplateHistorySchema,
  type ReportList, type ReportRecord, type ReportTemplateDocument, type ReportTemplateRecord, type RecordStatusFilter as RecordStatusFilterValue,
} from '@harvestgo/shared';
import { ApiRequestError, apiFetch } from '@/lib/api';
import { QUARTER_LABELS } from '@/lib/format';
import { useApi } from '@/lib/useApi';
import { useCurrentUser } from './AppShell';
import { ConfirmDialog } from './ConfirmDialog';
import { inputClass, secondaryButton } from './Dialog';
import { GenerateReportDialog } from './GenerateReportDialog';
import { Pagination } from './Pagination';
import { ReportDownloadDialog } from './ReportDownloadDialog';
import { TemplateEditorDialog } from './TemplateEditorDialog';
import { DocumentTemplateEditor } from './DocumentTemplateEditor';
import { RecordStatusFilter } from './RecordStatusFilter';

const PAGE_SIZE = 20;
const size = (b: number | null) => (b === null ? '' : b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const when = (iso: string) => new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });

type Load = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: ReportList };
type HistoryLoad =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: ReportTemplateRecord[] };
type Open =
  | { kind: 'none' }
  | { kind: 'generate' }
  | { kind: 'download'; record: ReportRecord }
  | { kind: 'archive'; record: ReportRecord }
  | { kind: 'restore-template'; template: ReportTemplateRecord }
  | { kind: 'template' }
  | { kind: 'document-template'; initial?: ReportTemplateDocument };

export function ReportManager() {
  const me = useCurrentUser();
  const isManager = me.role === 'general_manager';
  const template = useApi('/report-templates/active', activeTemplateSchema);
  const thisYear = currentQuarterInManila().year;
  const years = [thisYear, thisYear - 1, thisYear - 2, thisYear - 3];

  const [year, setYear] = useState('');
  const [quarter, setQuarter] = useState('');
  const [status, setStatus] = useState<RecordStatusFilterValue>('active');
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [open, setOpen] = useState<Open>({ kind: 'none' });
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [settingUp, setSettingUp] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyReloadKey, setHistoryReloadKey] = useState(0);
  const [historyLoad, setHistoryLoad] = useState<HistoryLoad>({ status: 'loading' });
  const [templateSearch, setTemplateSearch] = useState('');
  const [templateCategory, setTemplateCategory] = useState<'all' | 'mine' | 'official'>('all');
  const filtered = year !== '' || quarter !== '' || status !== 'active';

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE), status });
    if (year) params.set('year', year);
    if (quarter) params.set('quarter', quarter);
    apiFetch<unknown>(`/reports?${params}`)
      .then((raw) => {
        if (cancelled) return;
        const data = reportListSchema.parse(raw);
        const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
        if (data.records.length === 0 && page > pages) setPage(pages);
        else setLoad({ status: 'ready', data });
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoad({ status: 'error', message: err instanceof Error ? err.message : 'Could not load reports.' });
      });
    return () => { cancelled = true; };
  }, [page, year, quarter, status, reloadKey]);

  useEffect(() => {
    if (!historyOpen || !isManager) return;
    let cancelled = false;
    setHistoryLoad({ status: 'loading' });
    apiFetch<unknown>('/report-templates/history')
      .then((raw) => {
        const parsed = reportTemplateHistorySchema.parse(raw);
        if (!cancelled) setHistoryLoad({ status: 'ready', data: parsed.templates });
      })
      .catch((err: unknown) => {
        if (!cancelled) setHistoryLoad({ status: 'error', message: err instanceof Error ? err.message : 'Could not load template history.' });
      });
    return () => { cancelled = true; };
  }, [historyOpen, historyReloadKey, isManager]);

  const close = () => setOpen({ kind: 'none' });
  const changeFilter = (apply: () => void) => { apply(); setPage(1); setLoad({ status: 'loading' }); };
  const totalPages = load.status === 'ready' ? Math.max(1, Math.ceil(load.data.total / PAGE_SIZE)) : 1;

  async function unarchive(record: ReportRecord) {
    setProblem(null);
    try {
      await apiFetch(`/reports/${record.id}/unarchive`, { method: 'PATCH' });
      setNotice('Report restored. Find it under Status: Active.');
      setReloadKey((key) => key + 1);
    } catch (err) {
      setProblem(err instanceof ApiRequestError ? err.message : 'Could not restore the report. Please try again.');
    }
  }

  async function setUpOfficial() {
    setSettingUp(true);
    setProblem(null);
    try {
      await apiFetch('/report-templates/official', { method: 'POST' });
      setNotice('The official ATI template is set up. You can now make reports.');
      template.reload();
    } catch (err) {
      setProblem(err instanceof ApiRequestError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setSettingUp(false);
    }
  }

  const active = template.state.status === 'ready' ? template.state.data.template : null;
  const activeDocument: ReportTemplateDocument | undefined =
    active?.config.schemaVersion === 2 ? active.config : undefined;
  const libraryCards = [
    { title: active?.name ?? 'Official ATI Report', category: 'official' as const, description: active ? `Published version ${active.version} · Official reporting layout` : 'The published DA-ATI reporting layout', kind: 'active' as const },
    { title: 'Quarterly report starter', category: 'mine' as const, description: 'Flexible starting point with farm records and photo sections', kind: 'starter' as const },
    { title: 'Blank flexible report', category: 'mine' as const, description: 'Start from a clean page and add only what you need', kind: 'blank' as const },
  ];
  const visibleLibraryCards = libraryCards.filter((card) =>
    (templateCategory === 'all' || card.category === templateCategory) &&
    card.title.toLowerCase().includes(templateSearch.toLowerCase()));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-leaf-700">Report Template Library</h1>
          <p className="text-leaf-900/70">Quarterly Accomplishment Reports for DA-ATI RTC IV-A (form ATI-QF/PAD-119). Made from your records.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isManager && <Link href="/reports/editor" className={secondaryButton}>Open report editor</Link>}
          {isManager && <Button type="button" onClick={() => setHistoryOpen((open) => !open)} variant="secondary">{historyOpen ? 'Hide template history' : 'Template history'}</Button>}
          <Button onClick={() => { setNotice(null); setOpen({ kind: 'generate' }); }} disabled={!active} variant="primary">Make a report</Button>
        </div>
      </div>

      {notice && <p role="status" className="rounded-lg border-2 border-leaf-600 bg-leaf-50 p-3 font-medium">{notice}</p>}
      {problem && <p role="alert" className="rounded-lg border-2 border-red-600 bg-red-50 p-3 font-medium text-red-900">{problem}</p>}

      {template.state.status === 'error' && (
        <p role="alert" className="rounded-lg border-2 border-red-600 bg-red-50 p-3 text-red-900">
          {template.state.message}           <Button onClick={template.reload} variant="secondary">Try again</Button>
        </p>
      )}
      {template.state.status === 'ready' && !active && (
        <div role="note" className="rounded-xl border-2 border-amber-500 bg-amber-50 p-4 text-amber-900">
          <p className="font-semibold">No report template is set up yet.</p>
          {isManager ? (
            <>
              <p className="mt-1 text-sm">The template is the layout of the PDF. Set up the official ATI-QF/PAD-119 layout to start making reports.</p>
              <div className="mt-3 flex flex-wrap gap-3">
                <Button onClick={() => void setUpOfficial()} disabled={settingUp} variant="primary">{settingUp ? 'Setting up...' : 'Set up the official ATI template'}</Button>
                <Button onClick={() => setOpen({ kind: 'template' })} variant="secondary">Edit template settings</Button>
                <Button onClick={() => setOpen({ kind: 'document-template' })} variant="secondary">Create flexible template</Button>
              </div>
            </>
          ) : (
            <p className="mt-1 text-sm">Please ask the General Manager to set up the official template.</p>
          )}
        </div>
      )}
      {active && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-leaf-100 bg-white p-3">
          <p className="text-sm text-leaf-900/60">Layout in use: {active.name}, version {active.version}.</p>
          {isManager && (
            <div className="flex flex-wrap gap-2">
              {active.config.schemaVersion === 1
                ? <Button onClick={() => setOpen({ kind: 'template' })} variant="secondary">Edit template</Button>
                : <Button onClick={() => setOpen({ kind: 'document-template', initial: activeDocument })} variant="secondary">Edit flexible template</Button>}
              <Button onClick={() => setOpen({ kind: 'document-template' })} variant="secondary">Create flexible template</Button>
            </div>
          )}
        </div>
      )}

      <section aria-label="Report template library" className="overflow-hidden rounded-2xl border border-[#e2e8e2] bg-white shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#e2e8e2] bg-[#fbfdfb] p-4 sm:p-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#228b3b]">Design workspace</p>
            <h2 className="mt-1 text-xl font-bold text-[#14532d]">Template Library</h2>
            <p className="mt-1 text-sm text-slate-600">Choose a published layout or customize a flexible farm report.</p>
          </div>
          {isManager && <Button type="button" onClick={() => setOpen({ kind: 'document-template' })} variant="primary">＋ Create New Template</Button>}
        </div>
        <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_15rem] sm:p-5">
          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2" role="group" aria-label="Template categories">
                {([
                  ['all', 'All Templates'], ['mine', 'My Templates'], ['official', 'Official Templates'],
                ] as const).map(([category, label]) => <Button key={category} type="button" aria-pressed={templateCategory === category} onClick={() => setTemplateCategory(category)} variant="unstyled" className={`min-h-9 rounded-full border px-3 py-1.5 text-xs font-semibold ${templateCategory === category ? 'border-slate-300 bg-slate-200 text-slate-900' : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'}`}>{label}</Button>)}
              </div>
              <label className="sr-only" htmlFor="report-template-search">Search templates</label>
              <input id="report-template-search" value={templateSearch} onChange={(event) => setTemplateSearch(event.target.value)} placeholder="Search templates..." className={`${inputClass} mt-0 w-full sm:max-w-xs`} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {visibleLibraryCards.map((card) => (
                <Button key={card.kind} type="button" onClick={() => {
                  if (!isManager) return;
                  if (card.kind === 'active') {
                    if (active?.config.schemaVersion === 2) setOpen({ kind: 'document-template', initial: active.config });
                    else setOpen({ kind: 'template' });
                  } else {
                    setOpen({ kind: 'document-template' });
                  }
                }} disabled={!isManager && card.kind !== 'active'} variant="unstyled" className="group overflow-hidden rounded-xl border border-slate-200 bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:border-slate-400 hover:shadow-md">
                  <span className="relative flex h-40 items-center justify-center overflow-hidden bg-[#eff4ef] p-3">
                    <span className="flex h-full w-[55%] flex-col overflow-hidden rounded-sm bg-white p-3 shadow-md transition group-hover:scale-[1.03]">
                      <span className="flex items-center gap-1 border-b border-[#e2e8e2] pb-2"><span className="h-3 w-3 rounded-full bg-[#228b3b]" /><span className="text-[7px] font-bold text-[#14532d]">HarvestGo</span></span>
                      <span className="mt-2 h-2 w-3/4 rounded-sm bg-[#14532d]" /><span className="mt-1 h-1 w-1/2 rounded bg-[#a7c7a7]" />
                      {card.kind !== 'blank' && <span className="mt-2 h-9 rounded-sm bg-cover bg-center" style={{ backgroundImage: "url('/kabutihanfarm.jpg')" }} />}
                      <span className="mt-2 h-1 rounded bg-[#e8f5e9]" /><span className="mt-1 h-1 w-5/6 rounded bg-slate-200" />
                      <span className="mt-2 grid grid-cols-3 gap-1">{[0, 1, 2].map((cell) => <span key={cell} className="h-3 rounded-sm border border-[#dce6dc] bg-[#f8faf8]" />)}</span>
                    </span>
                    {card.category === 'official' && <span className="absolute right-3 top-3 rounded-full bg-[#dcfce7] px-2 py-1 text-[9px] font-bold text-[#14532d]">{active ? 'PUBLISHED' : 'OFFICIAL'}</span>}
                  </span>
                  <span className="block p-3"><span className="block truncate text-sm font-semibold text-slate-900">{card.title}</span><span className="mt-1 block min-h-8 text-xs leading-4 text-slate-500">{card.description}</span></span>
                </Button>
              ))}
              {visibleLibraryCards.length === 0 && <p className="col-span-full rounded-xl border border-dashed border-[#d5dfd5] p-8 text-center text-sm text-slate-500">No templates match your search.</p>}
            </div>
            <p className="text-[11px] text-slate-500">Agricultural imagery in these thumbnails is illustrative only; report PDFs use the actual photos attached to the selected report.</p>
          </div>
          <aside className="rounded-xl border border-[#e2e8e2] bg-[#fbfdfb] p-4">
            <div className="flex items-center justify-between gap-2"><h3 className="font-bold text-slate-900">Recent Templates</h3><Button type="button" onClick={() => setHistoryOpen((open) => !open)} variant="outline" className="min-h-8 px-2 py-1 text-xs">{historyOpen ? 'Hide' : 'View all'}</Button></div>
            {active ? (
              <div className="mt-4 flex items-center gap-3">
                <span className="flex h-16 w-12 shrink-0 flex-col gap-1 rounded border border-[#e2e8e2] bg-white p-1.5 shadow-sm"><span className="h-1 w-3/4 bg-[#14532d]" /><span className="h-1 bg-[#e8f5e9]" /><span className="h-6 rounded-sm bg-cover bg-center" style={{ backgroundImage: "url('/kabutihanfarm.jpg')" }} /><span className="h-1 bg-slate-200" /></span>
                <span className="min-w-0"><span className="block truncate text-sm font-semibold">{active.name}</span><span className="block text-xs text-slate-500">Version {active.version} · Current</span></span>
              </div>
            ) : <p className="mt-4 rounded-lg bg-white p-3 text-xs text-slate-500">Set up the official ATI template to see it here.</p>}
            {isManager && <Button type="button" onClick={() => setOpen({ kind: 'document-template' })} variant="primary" className="mt-5 w-full">＋ Create New Template</Button>}
          </aside>
        </div>
      </section>

      {historyOpen && isManager && (
        <section aria-label="Published template history" className="space-y-3 rounded-xl border-2 border-leaf-100 bg-white p-4">
          <div>
            <h2 className="font-bold text-slate-900">Published template versions</h2>
            <p className="mt-1 text-sm text-slate-600">Restoring a version publishes a new active version. Existing reports keep the layout they were made with.</p>
          </div>
          {historyLoad.status === 'loading' && <p role="status" className="text-sm text-slate-600">Loading template versions...</p>}
          {historyLoad.status === 'error' && <p role="alert" className="text-sm text-red-800">{historyLoad.message}</p>}
          {historyLoad.status === 'ready' && historyLoad.data.length === 0 && <p className="text-sm text-slate-600">No published versions yet.</p>}
          {historyLoad.status === 'ready' && historyLoad.data.length > 0 && (
            <ul className="divide-y divide-leaf-100">
              {historyLoad.data.map((version) => (
                <li key={version.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium">{version.name} <span className="text-sm text-slate-500">v{version.version}</span></p>
                    <p className="text-xs text-slate-500">{when(version.createdAt)}{version.isActive ? ' · Active' : ''}</p>
                  </div>
                  {!version.isActive && (
                    <Button
                      type="button"
                      onClick={() => setOpen({ kind: 'restore-template', template: version })}
                      variant="secondary"
                    >
                      Restore as active
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <fieldset className="grid gap-3 rounded-xl border-2 border-leaf-100 bg-white p-4 sm:grid-cols-4">
        <legend className="px-2 text-sm font-semibold">Filter</legend>
        <div>
          <label htmlFor="f-year" className="block text-sm font-medium">Year</label>
          <select id="f-year" value={year} onChange={(e) => changeFilter(() => setYear(e.target.value))} className={inputClass}>
            <option value="">All years</option>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="f-quarter" className="block text-sm font-medium">Quarter</label>
          <select id="f-quarter" value={quarter} onChange={(e) => changeFilter(() => setQuarter(e.target.value))} className={inputClass}>
            <option value="">All quarters</option>
            {QUARTERS.map((q) => <option key={q} value={q}>{QUARTER_LABELS[q]}</option>)}
          </select>
        </div>
        <RecordStatusFilter value={status} onChange={(value) => changeFilter(() => setStatus(value))} />
        {filtered && <div className="flex items-end"><Button onClick={() => changeFilter(() => { setYear(''); setQuarter(''); setStatus('active'); })} variant="secondary">Clear filters</Button></div>}
      </fieldset>

      {load.status === 'loading' && <p role="status" className="text-leaf-900/70">Loading reports...</p>}
      {load.status === 'error' && (
        <div role="alert" className="rounded-lg border-2 border-red-600 bg-red-50 p-4 text-red-900">
          {load.message}
          <Button onClick={() => { setLoad({ status: 'loading' }); setReloadKey((k) => k + 1); }} variant="secondary" className="ml-4">Try again</Button>
        </div>
      )}

      {load.status === 'ready' && load.data.total === 0 && (
        <div className="rounded-xl border-2 border-dashed border-leaf-100 bg-white p-8 text-center">
          {status === 'archived' ? <p>No archived reports.</p> : filtered ? <p>No reports match these filters.</p> : <p>No reports have been made yet.</p>}
        </div>
      )}

      {open.kind === 'template' && isManager && (
        <TemplateEditorDialog
          initial={active?.config.schemaVersion === 1 ? active.config : undefined}
          onClose={() => setOpen({ kind: 'none' })}
          onSaved={() => {
            setNotice('Template settings updated.');
            setOpen({ kind: 'none' });
            template.reload();
          }}
        />
      )}
      {open.kind === 'document-template' && isManager && (
        <DocumentTemplateEditor
          initial={open.initial}
          onClose={close}
          onSaved={() => {
            setNotice('Flexible template published. New reports will use this version.');
            close();
            template.reload();
          }}
        />
      )}

      {load.status === 'ready' && load.data.total > 0 && (
        <>
          <div className="hidden overflow-x-auto rounded-xl border-2 border-leaf-100 bg-white xl:block">
            <table className="w-full min-w-[46rem] text-left text-sm">
              <caption className="sr-only">Report history</caption>
              <thead className="bg-leaf-50">
                <tr>
                  <th scope="col" className="p-3">Quarter</th>
                  <th scope="col" className="p-3">Made on</th>
                  <th scope="col" className="p-3">Made by</th>
                  <th scope="col" className="p-3">Layout</th>
                  <th scope="col" className="p-3 text-right">Photos</th>
                  <th scope="col" className="p-3 text-right">Size</th>
                  <th scope="col" className="p-3">Status</th>
                  <th scope="col" className="p-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {load.data.records.map((r) => {
                  const label = `Q${r.periodQuarter} ${r.periodYear} report made on ${when(r.generatedAt)}`;
                  return (
                    <tr key={r.id} className="border-t border-leaf-100 align-top">
                      <td className="whitespace-nowrap p-3 font-medium">Q{r.periodQuarter} {r.periodYear}</td>
                      <td className="whitespace-nowrap p-3">{when(r.generatedAt)}</td>
                      <td className="p-3">{r.generatedByName}</td>
                      <td className="p-3 text-xs">{r.templateName}<span className="block text-leaf-900/60">version {r.templateVersion}</span></td>
                      <td className="p-3 text-right">{r.photoCount}</td>
                      <td className="whitespace-nowrap p-3 text-right">{size(r.sizeBytes)}</td>
                      <td className="p-3">{r.status === 'archived' && <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">Archived</span>}</td>
                      <td className="p-3 align-middle">
                        <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                          <Button onClick={() => setOpen({ kind: 'download', record: r })} variant="primary" aria-label={`Download ${label}`}>Download</Button>
                          {isManager && r.status === 'active' && <Button onClick={() => setOpen({ kind: 'archive', record: r })} variant="danger" aria-label={`Archive ${label}`}>Archive</Button>}
                          {isManager && r.status === 'archived' && <Button onClick={() => void unarchive(r)} variant="secondary" aria-label={`Unarchive ${label}`}>Unarchive</Button>}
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
              const label = `Q${r.periodQuarter} ${r.periodYear} report made on ${when(r.generatedAt)}`;
              return (
                <article key={r.id} className="space-y-3 rounded-xl border-2 border-leaf-100 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="font-semibold">Q{r.periodQuarter} {r.periodYear}</p>
                    <p className="text-sm">{when(r.generatedAt)}</p>
                  </div>
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    <div><dt className="text-xs text-leaf-900/60">Made by</dt><dd className="break-words">{r.generatedByName}</dd></div>
                    <div>
                      <dt className="text-xs text-leaf-900/60">Layout</dt>
                      <dd className="break-words">{r.templateName}<span className="block text-xs text-leaf-900/60">Version {r.templateVersion}</span></dd>
                    </div>
                    <div><dt className="text-xs text-leaf-900/60">Photos</dt><dd>{r.photoCount}</dd></div>
                    <div><dt className="text-xs text-leaf-900/60">PDF size</dt><dd>{size(r.sizeBytes)}</dd></div>
                    <div>
                      <dt className="text-xs text-leaf-900/60">Status</dt>
                      <dd>{r.status === 'archived' ? <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">Archived</span> : 'Active'}</dd>
                    </div>
                  </dl>
                  <div className="flex flex-wrap justify-end gap-2 border-t border-leaf-100 pt-3">
                    <Button onClick={() => setOpen({ kind: 'download', record: r })} variant="primary" aria-label={`Download ${label}`}>Download</Button>
                    {isManager && r.status === 'active' && <Button onClick={() => setOpen({ kind: 'archive', record: r })} variant="danger" aria-label={`Archive ${label}`}>Archive</Button>}
                    {isManager && r.status === 'archived' && <Button onClick={() => void unarchive(r)} variant="secondary" aria-label={`Unarchive ${label}`}>Unarchive</Button>}
                  </div>
                </article>
              );
            })}
          </div>
          <Pagination page={page} totalPages={totalPages} total={load.data.total} noun="report" onPage={setPage} />
        </>
      )}

      {open.kind === 'generate' && active && (
        <GenerateReportDialog
          template={active}
          onClose={close}
          onDone={(record) => {
            setNotice(`The Q${record.periodQuarter} ${record.periodYear} report is ready.`);
            setReloadKey((k) => k + 1);
            setOpen({ kind: 'download', record });
          }}
        />
      )}
      {open.kind === 'download' && <ReportDownloadDialog record={open.record} onClose={close} />}
      {open.kind === 'archive' && (
        <ConfirmDialog
          title={`Archive "Q${open.record.periodQuarter} ${open.record.periodYear} report"?`}
          message="It will be hidden from the main list. The generated PDF remains available to download. Restore it anytime under Status: Archived."
          confirmLabel="Archive" onClose={close}
          onConfirm={async () => {
            await apiFetch(`/reports/${open.record.id}/archive`, { method: 'PATCH' });
            close();
            setNotice('Report archived. Find it under Status: Archived.');
            setReloadKey((k) => k + 1);
          }}
        />
      )}
      {open.kind === 'restore-template' && (
        <ConfirmDialog
          title="Restore this template version?"
          message={`Version ${open.template.version} of "${open.template.name}" will be copied into a new version and used for future reports. Existing reports will not change.`}
          confirmLabel="Restore version"
          destructive={false}
          onClose={close}
          onConfirm={async () => {
            const raw = await apiFetch<unknown>('/report-templates/restore', {
              method: 'POST',
              json: { id: open.template.id },
            });
            const restored = activeTemplateSchema.parse(raw).template;
            if (!restored) throw new Error('The restored template could not be verified.');
            setNotice(`Version ${open.template.version} was restored as version ${restored.version}.`);
            close();
            template.reload();
            setHistoryReloadKey((key) => key + 1);
          }}
        />
      )}
    </div>
  );
}
