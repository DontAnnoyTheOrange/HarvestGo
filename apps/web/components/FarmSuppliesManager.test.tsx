import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), role: 'administrative_staff' }));
vi.mock('@/lib/api', () => ({
  apiFetch: mocks.apiFetch,
  ApiRequestError: class ApiRequestError extends Error {
    constructor(
      public status: number,
      public code: string,
      message: string,
      public details?: Record<string, string[]>,
    ) {
      super(message);
    }
  },
}));
vi.mock('@/lib/useApi', () => ({
  useApi: (path: string) => path.startsWith('/farm-supplies')
    ? { state: { status: 'ready', data: { supplies: [
      { id: 's1', name: 'Seeds', quantity: 0, unit: null, lowStockThreshold: null, isActive: true, createdAt: '2026-12-01' },
      { id: 's2', name: 'Concoction', quantity: 1, unit: 'L', lowStockThreshold: 2, isActive: true, createdAt: '2026-12-01' },
    ], movements: [] } }, reload: vi.fn() }
    : { state: { status: 'ready', data: { records: [], total: 0, page: 1, pageSize: 100 } }, reload: vi.fn() },
}));
vi.mock('@/lib/useCrops', () => ({
  useCrops: () => ({ state: { status: 'ready', items: [{ id: 'crop-1', name: 'Kamatis' }] } }),
}));
vi.mock('./AppShell', () => ({
  useCurrentUser: () => ({ role: mocks.role, fullName: 'Farm User' }),
}));
vi.mock('./Dialog', () => ({
  Dialog: ({ title, children }: { title: string; children: ReactNode }) => (
    <div role="dialog" aria-label={title}><h2>{title}</h2>{children}</div>
  ),
  inputClass: '',
  primaryButton: '',
  secondaryButton: '',
}));

import { FarmSuppliesManager } from './FarmSuppliesManager';

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  mocks.role = 'administrative_staff';
  mocks.apiFetch.mockReset().mockResolvedValue({});
});

async function renderManager() {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<FarmSuppliesManager />));
  return {
    container,
    unmount() {
      act(() => root.unmount());
      container.remove();
    },
  };
}

function button(container: HTMLElement, label: string) {
  const found = Array.from(container.querySelectorAll('button')).find((candidate) => candidate.textContent?.includes(label));
  if (!(found instanceof HTMLButtonElement)) throw new Error(`Button ${label} is missing.`);
  return found;
}

describe('FarmSuppliesManager', () => {
  it('does not invent thresholds and only alerts when a threshold is set', async () => {
    const view = await renderManager();
    try {
      expect(view.container.textContent).toContain('No alert set');
      expect(view.container.textContent).toContain('Low stock');
      expect(view.container.textContent).toContain('Low stock threshold: Not set');
      expect(view.container.textContent).not.toContain('Low stock threshold: 5');
    } finally {
      view.unmount();
    }
  });

  it('limits supply editing and adjustment controls to the General Manager', async () => {
    const staffView = await renderManager();
    try {
      expect(staffView.container.textContent).not.toContain('Add supply');
      expect(staffView.container.textContent).not.toContain('Edit details');
      await act(async () => button(staffView.container, 'Record movement').click());
      const movementType = staffView.container.querySelector<HTMLSelectElement>('select[name="type"]');
      expect(Array.from(movementType?.options ?? []).map((option) => option.value)).toEqual(['restock', 'usage']);
    } finally {
      staffView.unmount();
    }

    mocks.role = 'general_manager';
    const managerView = await renderManager();
    try {
      expect(managerView.container.textContent).toContain('Add supply');
      expect(managerView.container.textContent).toContain('Edit details');
      await act(async () => button(managerView.container, 'Record movement').click());
      const movementType = managerView.container.querySelector<HTMLSelectElement>('select[name="type"]');
      expect(Array.from(movementType?.options ?? []).map((option) => option.value)).toEqual(['restock', 'usage', 'adjustment']);
      expect(managerView.container.querySelector<HTMLInputElement>('input[name="reason"]')?.required).toBe(true);
    } finally {
      managerView.unmount();
    }
  });

  it('uses selectable canonical units, leaves optional values unset, and shows field errors', async () => {
    mocks.role = 'general_manager';
    const view = await renderManager();
    try {
      await act(async () => button(view.container, 'Add supply').click());
      const unit = view.container.querySelector<HTMLSelectElement>('select[name="unit"]');
      const threshold = view.container.querySelector<HTMLInputElement>('input[name="threshold"]');
      const form = view.container.querySelector('form');
      if (!unit || !threshold || !form) throw new Error('Supply form is incomplete.');
      expect(Array.from(unit.options).map((option) => option.value)).toEqual(['', 'pcs', 'kg', 'g', 'L', 'ml', 'pack', 'other']);
      expect(threshold.value).toBe('');
      await act(async () => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });
      const name = view.container.querySelector<HTMLInputElement>('input[name="name"]');
      expect(name?.getAttribute('aria-invalid')).toBe('true');
      expect(view.container.textContent).toContain('Enter a supply name.');
      expect(mocks.apiFetch).not.toHaveBeenCalled();
    } finally {
      view.unmount();
    }
  });
});
