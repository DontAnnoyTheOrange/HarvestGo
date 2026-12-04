'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  QUARTERS, currentQuarterInManila, dashboardAnalyticsSchema, dashboardLatestRecordsSchema,
  farmSupplyAlertListSchema, type FarmSupplyAlertList,
  dashboardSummarySchema, type DashboardAnalytics, type DashboardLatestRecords, type Quarter,
} from '@harvestgo/shared';
import { amount3, peso, QUARTER_LABELS, showDate } from '@/lib/format';
import { useApi, type ApiState } from '@/lib/useApi';
import { useCurrentUser } from './AppShell';
import { inputClass, secondaryButton } from './Dialog';

function Card({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 ${className}`}>
      <h2 className="text-sm font-semibold uppercase tracking-wide text-leaf-900/70">{title}</h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Status<T>({ state, label, children, retry, loading }: { state: ApiState<T>; label: string; children: (data: T) => ReactNode; retry: () => void; loading?: ReactNode }) {
  if (state.status === 'loading') return loading ?? <p role="status" className="text-sm text-leaf-900/60">Loading...</p>;
  if (state.status === 'error') {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
        <p>Could not load {label}. Please try again.</p>
        <button onClick={retry} className="rounded-lg border border-red-700 bg-white px-3 py-1.5 font-semibold text-red-800 hover:bg-red-100 focus:outline-none focus:ring-2 focus:ring-red-700">Retry</button>
      </div>
    );
  }
  return <>{children(state.data)}</>;
}

function DashboardChartsSkeleton() {
  return (
    <section aria-label="Quarterly charts" aria-busy="true" className="space-y-4">
      <span role="status" className="sr-only">Loading dashboard charts</span>
      <div className="grid items-stretch gap-4 lg:grid-cols-2">
        {[0, 1].map((item) => (
          <div key={item} aria-hidden="true" className="h-[18rem] animate-pulse rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="h-4 w-2/5 rounded bg-slate-200" />
            <div className="mt-4 h-[15rem] rounded-lg bg-slate-100" />
          </div>
        ))}
      </div>
    </section>
  );
}

type ChartSeries = { label: string; color: string; values: number[] };

function LineChart({
  title,
  months,
  series,
  formatValue,
}: {
  title: string;
  months: string[];
  series: ChartSeries[];
  formatValue: (value: number) => string;
}) {
  const max = Math.max(0, ...series.flatMap((item) => item.values));
  const scaleMax = max || 1;
  const x = (index: number) => months.length <= 1 ? 320 : 72 + index * (540 / (months.length - 1));
  const y = (value: number) => 184 - (value / scaleMax) * 148;
  const hasData = max > 0;

  return (
    <Card title={title} className="min-h-[18rem]">
      <svg viewBox="0 0 640 230" role="img" aria-label={title} className="block w-full">
        <title>{title}</title>
        {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
          const value = scaleMax * fraction;
          const yPos = y(value);
          return (
            <g key={fraction}>
              <line x1="62" y1={yPos} x2="620" y2={yPos} stroke="#e2e8f0" strokeDasharray="4 5" />
              <text x="54" y={yPos + 4} textAnchor="end" fill="#64748b" fontSize="9">
                {value.toLocaleString('en-PH', { maximumFractionDigits: 1 })}
              </text>
            </g>
          );
        })}
        {months.map((month, index) => (
          <text key={month} x={x(index)} y="211" textAnchor="middle" fill="#475569" fontSize="11">
            {new Date(`${month}-01T00:00:00`).toLocaleDateString('en-PH', { month: 'short' })}
          </text>
        ))}
        {series.map((item) => (
          <g key={item.label}>
            <polyline
              fill="none"
              stroke={item.color}
              strokeWidth="3"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={item.values.map((value, index) => `${x(index)},${y(value)}`).join(' ')}
            />
            {item.values.map((value, index) => (
              <circle key={`${item.label}-${months[index]}`} cx={x(index)} cy={y(value)} r="4" fill={item.color} stroke="white" strokeWidth="2" />
            ))}
          </g>
        ))}
      </svg>
      {!hasData && <p className="text-center text-xs text-slate-500">No records for this quarter yet.</p>}
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        {series.map((item) => (
          <li key={item.label} className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
            {item.label}: {formatValue(item.values.reduce((sum, value) => sum + value, 0))}
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function SalesMixChart({ data }: { data: DashboardAnalytics['salesMix'] }) {
  const labels = data.map((item) => ({
    ...item,
    label: item.saleType === 'raw' ? 'Raw produce' : 'Value-added',
    color: item.saleType === 'raw' ? '#2563EB' : '#F59E0B',
  }));
  const total = labels.reduce((sum, item) => sum + item.amount, 0);
  let angle = -90;
  const slices = labels.filter((item) => item.amount > 0).map((item) => {
    const start = angle;
    angle += (item.amount / total) * 360;
    return { ...item, start, end: angle };
  });
  const point = (degrees: number) => {
    const radians = (degrees * Math.PI) / 180;
    return { x: 60 + 50 * Math.cos(radians), y: 60 + 50 * Math.sin(radians) };
  };

  return (
    <Card title="Sales mix" className="min-h-[18rem]">
      <div className="flex flex-wrap items-center justify-center gap-5">
        <svg viewBox="0 0 120 120" role="img" aria-label="Gross sales by sale type" className="h-36 w-36 shrink-0">
          <title>Gross sales by sale type</title>
          {total === 0 ? (
            <circle cx="60" cy="60" r="48" fill="#e2e8f0" />
          ) : slices.length === 1 ? (
            <circle cx="60" cy="60" r="48" fill={slices[0]!.color} />
          ) : slices.map((slice) => {
            const start = point(slice.start);
            const end = point(slice.end);
            const largeArc = slice.end - slice.start > 180 ? 1 : 0;
            return (
              <path
                key={slice.saleType}
                d={`M 60 60 L ${start.x} ${start.y} A 50 50 0 ${largeArc} 1 ${end.x} ${end.y} Z`}
                fill={slice.color}
                stroke="white"
                strokeWidth="1"
              />
            );
          })}
          <circle cx="60" cy="60" r="27" fill="white" />
          <text x="60" y="58" textAnchor="middle" fill="#14532d" fontSize="9" fontWeight="600">TOTAL</text>
          <text x="60" y="70" textAnchor="middle" fill="#14532d" fontSize={peso.format(total).length > 10 ? '7' : '9'} fontWeight="700">{peso.format(total)}</text>
        </svg>
        <ul className="min-w-40 space-y-3 text-sm">
          {labels.map((item) => (
            <li key={item.saleType} className="flex items-start gap-2">
              <span aria-hidden="true" className="mt-1 h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: item.color }} />
              <span>{item.label}<span className="block font-semibold text-slate-900">{peso.format(item.amount)} ({(total > 0 ? (item.amount / total) * 100 : 0).toLocaleString('en-PH', { maximumFractionDigits: 1 })}%)</span></span>
            </li>
          ))}
          {total === 0 && <li className="text-xs text-slate-500">No sales recorded for this quarter.</li>}
        </ul>
      </div>
    </Card>
  );
}

function LatestRecords({ data, retry }: { data: DashboardLatestRecords; retry: () => void }) {
  const failedSections = Object.entries(data.errors).filter(([, error]) => error !== null);
  const typeLabel: Record<DashboardLatestRecords['records'][number]['recordType'], string> = {
    Harvest: 'Harvest', Sale: 'Sale', Expense: 'Expense',
  };
  const columns = (
    <>
      <span className="font-semibold text-slate-500">Date</span>
      <span className="font-semibold text-slate-500">Recorded by</span>
      <span className="font-semibold text-slate-500">Status</span>
    </>
  );
  const rows = data.records.map((record) => (
    <div key={`${record.recordType}-${record.id}`} className="grid gap-1 border-t border-slate-100 py-3 text-sm md:grid-cols-[minmax(0,2fr)_minmax(7rem,1fr)_minmax(7rem,1fr)_minmax(7rem,0.8fr)] md:items-center md:gap-3 md:px-3">
      <div className="min-w-0">
        <span className="mb-1 inline-flex rounded-full bg-leaf-50 px-2 py-0.5 text-xs font-semibold text-leaf-900 md:hidden">{typeLabel[record.recordType]}</span>
        <span className="mb-1 hidden rounded-full bg-leaf-50 px-2 py-0.5 text-xs font-semibold text-leaf-900 md:mr-2 md:inline-flex">{typeLabel[record.recordType]}</span>
        <span className="break-words font-medium">{record.description}</span>
        {record.quantity !== null && record.unit && <span className="ml-1 text-slate-600">{amount3.format(record.quantity)} {record.unit}</span>}
        {record.amount !== null && <span className="ml-1 text-slate-600">{peso.format(record.amount)}</span>}
      </div>
      <span className="text-slate-700">{showDate(record.date)}</span>
      <span className="text-slate-700">{record.recordedBy}</span>
      <span className="text-slate-500">{record.status ?? '—'}</span>
    </div>
  ));

  return (
    <section aria-label="Latest records" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      {failedSections.length > 0 && (
        <div className="mb-3 space-y-2">
          {failedSections.map(([source, message]) => (
            <div key={source} role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
              <span>{message}</span>
              <button onClick={retry} className="rounded-md border border-red-700 bg-white px-3 py-1 font-semibold text-red-800 hover:bg-red-100 focus:outline-none focus:ring-2 focus:ring-red-700">Retry</button>
            </div>
          ))}
        </div>
      )}
      {data.records.length === 0 && failedSections.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600">No recent records yet.</p>
      ) : data.records.length > 0 ? (
        <>
          <div className="divide-y divide-slate-100 md:hidden">{rows}</div>
          <div className="hidden overflow-x-auto md:block">
            <div className="grid grid-cols-[minmax(0,2fr)_minmax(7rem,1fr)_minmax(7rem,1fr)_minmax(7rem,0.8fr)] gap-3 bg-slate-50 px-3 py-2 text-xs uppercase tracking-wide">
              <span className="font-semibold text-slate-500">Record</span>{columns}
            </div>
            <div>{rows}</div>
          </div>
        </>
      ) : null}
    </section>
  );
}

function FarmSupplyAlertsCard({
  state, retry,
}: {
  state: ApiState<FarmSupplyAlertList>;
  retry: () => void;
}) {
  return (
    <Card title="Farm supply alerts">
      {state.status === 'loading' ? (
        <p role="status" className="text-sm text-slate-500">Loading supply alerts...</p>
      ) : state.status === 'error' ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 text-sm text-red-800">
          <p>Could not load farm supply alerts. Check your connection and try again.</p>
          <button onClick={retry} className="rounded-lg border border-red-700 bg-white px-3 py-1.5 font-semibold text-red-800 hover:bg-red-100">Retry</button>
        </div>
      ) : state.data.supplies.length === 0 ? (
        <p className="text-sm text-slate-600">No supplies are at or below their configured low-stock threshold.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {state.data.supplies.map((supply) => (
            <li key={supply.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span className="font-semibold text-slate-800">{supply.name}</span>
              <span className="text-amber-800">
                {amount3.format(supply.quantity)} {supply.unit ?? 'unit not set'}
                <span className="ml-1 text-slate-500">(threshold {amount3.format(supply.lowStockThreshold)})</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <Link href="/farm-supplies" className={`${secondaryButton} mt-3 inline-flex px-3 py-1.5 text-sm`}>
        View farm supplies
      </Link>
    </Card>
  );
}

export function DashboardHome() {
  const user = useCurrentUser();
  const now = currentQuarterInManila();
  const [year, setYear] = useState(now.year);
  const [quarter, setQuarter] = useState<Quarter>(now.quarter);
  const years = [now.year, now.year - 1, now.year - 2, now.year - 3];

  const summary = useApi(`/dashboard/summary?year=${year}&quarter=${quarter}`, dashboardSummarySchema);
  const analytics = useApi(`/dashboard/analytics?year=${year}&quarter=${quarter}`, dashboardAnalyticsSchema);
  const latestRecords = useApi('/dashboard/latest-records', dashboardLatestRecordsSchema);
  const supplyAlerts = useApi('/dashboard/supply-alerts', farmSupplyAlertListSchema);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshMessage, setRefreshMessage] = useState<string | null>(null);
  const refreshingRef = useRef(false);
  const sawLoadingRef = useRef(false);
  const isAnyLoading = summary.state.status === 'loading'
    || analytics.state.status === 'loading'
    || latestRecords.state.status === 'loading'
    || supplyAlerts.state.status === 'loading';
  const hasRequestError = summary.state.status === 'error'
    || analytics.state.status === 'error'
    || latestRecords.state.status === 'error'
    || supplyAlerts.state.status === 'error';

  useEffect(() => {
    if (!refreshingRef.current) return;
    if (isAnyLoading) {
      sawLoadingRef.current = true;
      return;
    }
    if (!sawLoadingRef.current) return;
    refreshingRef.current = false;
    sawLoadingRef.current = false;
    setRefreshing(false);
    const partialLatestFailure = latestRecords.state.status === 'ready'
      && Object.values(latestRecords.state.data.errors).some(Boolean);
    const failed = hasRequestError || partialLatestFailure;
    setRefreshMessage(failed ? 'Refresh finished, but some dashboard data could not be loaded.' : 'Dashboard overview refreshed.');
  }, [refreshing, isAnyLoading, hasRequestError, latestRecords.state]);

  function refreshOverview() {
    if (refreshingRef.current || isAnyLoading) return;
    refreshingRef.current = true;
    sawLoadingRef.current = false;
    setRefreshing(true);
    setRefreshMessage(null);
    summary.reload();
    analytics.reload();
    latestRecords.reload();
    supplyAlerts.reload();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-leaf-700">Farm overview</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">Welcome back, {user.fullName.split(' ')[0]}</h1>
          <p className="mt-1 text-sm text-slate-600">Here&apos;s what&apos;s happening at Kabutihan Farm.</p>
        </div>
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <div>
            <label htmlFor="d-year" className="block text-sm font-medium">Year</label>
            <select id="d-year" value={year} onChange={(e) => { setYear(Number(e.target.value)); setRefreshMessage(null); }} className={inputClass}>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="d-quarter" className="block text-sm font-medium">Quarter</label>
            <select id="d-quarter" value={quarter} onChange={(e) => { setQuarter(Number(e.target.value) as Quarter); setRefreshMessage(null); }} className={inputClass}>
              {QUARTERS.map((q) => <option key={q} value={q}>{QUARTER_LABELS[q]}</option>)}
            </select>
          </div>
          <button
            type="button"
            onClick={refreshOverview}
            disabled={refreshing || isAnyLoading}
            aria-label={refreshing ? 'Refreshing dashboard overview' : 'Refresh dashboard overview'}
            className={`${secondaryButton} inline-flex h-11 items-center gap-2 px-3 text-sm disabled:cursor-not-allowed disabled:opacity-60`}
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 8A6.5 6.5 0 104 14.5M16.5 8V3.5M16.5 8H12" />
            </svg>
            {refreshing ? 'Refreshing...' : 'Refresh overview'}
          </button>
        </div>
      </div>
      {refreshMessage && <p role="status" className="text-sm text-leaf-800">{refreshMessage}</p>}

      <section className="relative isolate flex min-h-56 items-end overflow-hidden rounded-2xl bg-leaf-900 p-6 text-white shadow-sm sm:min-h-64 sm:p-8">
        <Image
          src="/kabutihanfarm.jpg"
          alt="Growing crops at Kabutihan Farm"
          fill
          priority
          sizes="(max-width: 768px) 100vw, 1200px"
          className="-z-20 object-cover"
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#102d1b]/90 via-[#102d1b]/55 to-[#102d1b]/10" />
        <div className="max-w-xl">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-green-100">Kabutihan Farm</p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Growing better, together.</h2>
          <p className="mt-2 max-w-lg text-sm text-white/85">Keep your farm records, harvests, and reports moving in one place.</p>
          <Link href="/harvests" className="mt-5 inline-flex rounded-lg bg-leaf-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-green-700 focus:outline-none focus:ring-4 focus:ring-white/40">
            View harvest &amp; sales
          </Link>
        </div>
      </section>

      <Status state={summary.state} label="quarter summary" retry={summary.reload}>
        {(s) => (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <Card title="Gross revenue">
              <p className="text-3xl font-bold text-leaf-700">{peso.format(s.sales.total)}</p>
              <dl className="mt-2 space-y-1 text-sm">
                <div className="flex justify-between"><dt>Raw produce</dt><dd className="font-medium">{peso.format(s.sales.raw)}</dd></div>
                <div className="flex justify-between"><dt>Value-added</dt><dd className="font-medium">{peso.format(s.sales.valueAdded)}</dd></div>
              </dl>
            </Card>
            <Card title="Expenses">
              <p className="text-3xl font-bold text-leaf-700">{peso.format(s.expenses.total)}</p>
              <p className="mt-2 text-sm text-leaf-900/70">Money spent on crops this quarter.</p>
            </Card>
            <Card title="Harvest">
              <p className="text-3xl font-bold text-leaf-700">{amount3.format(s.harvest.totalKg)} kg</p>
              <p className="mt-2 text-sm">
                {s.harvest.totalPcs > 0 && <span>plus {amount3.format(s.harvest.totalPcs)} pcs. </span>}
                <span className="text-leaf-900/70">{s.harvest.records} record{s.harvest.records === 1 ? '' : 's'}.</span>
              </p>
            </Card>
            <p className="text-xs text-slate-500 sm:col-span-2 xl:col-span-3">
              {showDate(s.period.from)} to {showDate(s.period.to)}. Gross revenue is raw plus value-added sales (expenses are not deducted).
            </p>
          </div>
        )}
      </Status>

      <FarmSupplyAlertsCard state={supplyAlerts.state} retry={supplyAlerts.reload} />

      <Status state={analytics.state} label="dashboard charts" retry={analytics.reload} loading={<DashboardChartsSkeleton />}>
        {(data) => (
          <section aria-label="Quarterly charts" className="space-y-4">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-slate-900">Quarterly trends</h2>
              <p className="mt-1 text-sm text-slate-500">Charts use records for the selected quarter; pieces are excluded from kilogram totals.</p>
            </div>
            <div className="grid items-stretch gap-4 lg:grid-cols-2">
              <LineChart
                title="Harvest by month (kg)"
                months={data.harvestByMonth.map((item) => item.month)}
                series={[{ label: 'Harvest', color: '#228B3B', values: data.harvestByMonth.map((item) => item.kg) }]}
                formatValue={(value) => `${value.toLocaleString('en-PH', { maximumFractionDigits: 2 })} kg`}
              />
              <SalesMixChart data={data.salesMix} />
            </div>
          </section>
        )}
      </Status>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">Latest Records</h2>
          <p className="mt-1 text-sm text-slate-500">Recent activity from your farm logs.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/crop-requests" className={`${secondaryButton} px-3 py-1.5 text-sm`}>Crop Requests</Link>
          <Link href="/farm-supplies" className={`${secondaryButton} px-3 py-1.5 text-sm`}>Farm Supplies</Link>
        </div>
      </div>
      <Status state={latestRecords.state} label="latest records" retry={latestRecords.reload}>
        {(data) => <LatestRecords data={data} retry={latestRecords.reload} />}
      </Status>
    </div>
  );
}