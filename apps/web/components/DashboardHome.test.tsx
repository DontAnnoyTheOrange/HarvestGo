import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  summaryReload: vi.fn(),
  analyticsReload: vi.fn(),
  analyticsState: vi.fn(),
  latestReload: vi.fn(),
  supplyAlertsReload: vi.fn(),
}));

vi.mock('@/lib/useApi', () => ({
  useApi: (path: string) => {
    if (path.startsWith('/dashboard/summary')) return {
      state: { status: 'ready', data: {
        period: { year: 2026, quarter: 2, from: '2026-04-01', to: '2026-06-30' },
        harvest: { totalKg: 12, totalPcs: 3, records: 2 },
        sales: { raw: 0, valueAdded: 0, total: 0 },
        expenses: { total: 0 },
      } },
      reload: mocks.summaryReload,
    };
    if (path.startsWith('/dashboard/analytics')) return {
      state: mocks.analyticsState(),
      reload: mocks.analyticsReload,
    };
    if (path.startsWith('/dashboard/supply-alerts')) return {
      state: { status: 'ready', data: { supplies: [{
        id: 'supply-1', name: 'Seeds', quantity: 2, unit: 'pack', lowStockThreshold: 5,
      }] } },
      reload: mocks.supplyAlertsReload,
    };
    return {
      state: { status: 'ready', data: { records: [], errors: { harvests: null, sales: null, expenses: null } } },
      reload: mocks.latestReload,
    };
  },
}));
vi.mock('./AppShell', () => ({ useCurrentUser: () => ({ fullName: 'Farm Manager' }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a>,
}));
vi.mock('next/image', () => ({
  default: ({ alt, src }: { alt: string; src: string }) => <img alt={alt} src={src} />,
}));

import { DashboardHome, SalesMixChart } from './DashboardHome';

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  mocks.summaryReload.mockClear();
  mocks.analyticsReload.mockClear();
  mocks.analyticsState.mockReturnValue({ status: 'ready', data: {
    period: { year: 2026, quarter: 2, from: '2026-04-01', to: '2026-06-30' },
    harvestByMonth: [{ month: '2026-04', kg: 0 }, { month: '2026-05', kg: 12 }, { month: '2026-06', kg: 0 }],
    salesByMonth: [], expensesByMonth: [],
    salesMix: [{ saleType: 'raw', amount: 0 }, { saleType: 'value_added', amount: 0 }],
  } });
  mocks.latestReload.mockClear();
  mocks.supplyAlertsReload.mockClear();
});

async function renderDashboard() {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<DashboardHome />));
  return {
    container,
    unmount() {
      act(() => root.unmount());
      container.remove();
    },
  };
}

describe('DashboardHome', () => {
  it('reserves chart-card space while loading and keeps a retry action on error', async () => {
    mocks.analyticsState.mockReturnValue({ status: 'loading' });
    const loading = await renderDashboard();
    try {
      expect(loading.container.querySelector('[aria-label="Quarterly charts"]')?.getAttribute('aria-busy')).toBe('true');
      expect(loading.container.querySelectorAll('[aria-hidden="true"].h-\\[18rem\\]')).toHaveLength(2);
      expect(loading.container.querySelector('[role="status"]')?.textContent).toBe('Loading dashboard charts');
      expect(loading.container.textContent).not.toContain('Loading...');
    } finally {
      loading.unmount();
    }

    mocks.analyticsState.mockReturnValue({ status: 'error', message: 'unavailable' });
    const failed = await renderDashboard();
    try {
      const retry = [...failed.container.querySelectorAll('button')].find((button) => button.textContent === 'Retry');
      expect(retry).toBeDefined();
      await act(async () => retry?.click());
      expect(mocks.analyticsReload).toHaveBeenCalledTimes(1);
    } finally {
      failed.unmount();
    }
  });

  it('shows only the harvest and sales-mix charts and refreshes the selected overview', async () => {
    const view = await renderDashboard();
    try {
      expect(view.container.querySelectorAll('svg[role="img"]')).toHaveLength(2);
      expect(view.container.textContent).toContain('Harvest by month (kg)');
      expect(view.container.textContent).toContain('Sales mix');
      expect(view.container.textContent).not.toContain('Sales and expenses by month');

      const year = view.container.querySelector<HTMLSelectElement>('#d-year');
      if (!year) throw new Error('Year filter is missing.');
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
        setter?.call(year, String(Number(year.value) - 1));
        year.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await act(async () => view.container.querySelector<HTMLButtonElement>('[aria-label="Refresh dashboard overview"]')?.click());
      expect(mocks.summaryReload).toHaveBeenCalledTimes(1);
      expect(mocks.analyticsReload).toHaveBeenCalledTimes(1);
      expect(mocks.latestReload).toHaveBeenCalledTimes(1);
      expect(mocks.supplyAlertsReload).toHaveBeenCalledTimes(1);
      expect(year.value).toBe(String(new Date().getFullYear() - 1));
      expect(view.container.textContent).toContain('Seeds');
      expect(view.container.querySelector('a[href="/farm-supplies"]')?.textContent).toContain('View farm supplies');
    } finally {
      view.unmount();
    }
  });

  it('shows zero values and zero percentages for both categories without drawing a false slice', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => root.render(<SalesMixChart data={[
      { saleType: 'raw', amount: 0 },
      { saleType: 'value_added', amount: 0 },
    ]} />));
    try {
      expect(container.textContent?.match(/₱0\.00 \(0%\)/g)).toHaveLength(2);
      expect(container.querySelector('circle[fill="#e2e8f0"]')).not.toBeNull();
      expect(container.querySelector('path')).toBeNull();
      expect(container.querySelector('[style*="rgb(37, 99, 235)"]')).not.toBeNull();
      expect(container.querySelector('[style*="rgb(245, 158, 11)"]')).not.toBeNull();
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  });
});
