import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  role: 'administrative_staff',
  requestReload: vi.fn(),
  stockReload: vi.fn(),
}));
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
  useApi: (path: string) => path === '/crop-requests'
    ? { state: { status: 'ready', data: { records: [{
      id: 'request-1', cropId: '11111111-1111-4111-8111-111111111111', cropName: 'Kamatis', quantity: 1, unit: 'kg',
      reason: null, status: 'pending', requestedBy: 'staff-1', requestedByName: 'Staff',
      reviewedByName: null, reviewedAt: null, createdAt: '2026-12-01T00:00:00Z',
    }] } }, reload: mocks.requestReload }
    : { state: { status: 'ready', data: { records: [
      { cropId: '11111111-1111-4111-8111-111111111111', cropName: 'Kamatis', categoryName: 'Vegetables', isActive: true, availableGrams: 12500, availablePieces: 0 },
      { cropId: '22222222-2222-4222-8222-222222222222', cropName: 'Papaya', categoryName: 'Fruits', isActive: true, availableGrams: 0, availablePieces: 0 },
    ] } }, reload: mocks.stockReload },
}));
vi.mock('@/lib/useCrops', () => ({
  useCrops: () => ({ state: { status: 'ready', items: [
    { id: '11111111-1111-4111-8111-111111111111', name: 'Kamatis', categoryName: 'Vegetables', isActive: true },
    { id: '22222222-2222-4222-8222-222222222222', name: 'Papaya', categoryName: 'Fruits', isActive: true },
  ] } }),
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

import { ApiRequestError } from '@/lib/api';
import { CropRequestsManager } from './CropRequestsManager';

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  mocks.role = 'administrative_staff';
  mocks.apiFetch.mockReset().mockResolvedValue({});
  mocks.requestReload.mockClear();
  mocks.stockReload.mockClear();
});

async function renderManager() {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<CropRequestsManager />));
  return {
    container,
    unmount() {
      act(() => root.unmount());
      container.remove();
    },
  };
}

async function openRequestForm(container: HTMLElement) {
  const button = Array.from(container.querySelectorAll('button')).find((item) => item.textContent?.includes('New request'));
  if (!(button instanceof HTMLButtonElement)) throw new Error('New request button is unavailable.');
  await act(async () => button.click());
}

function setControlValue(element: HTMLInputElement | HTMLSelectElement, value: string) {
  const prototype = element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLSelectElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
  setter?.call(element, value);
  element.dispatchEvent(new Event(element instanceof HTMLInputElement ? 'input' : 'change', { bubbles: true }));
}

describe('CropRequestsManager stock-aware requests', () => {
  it('shows searchable stock-aware suggestions and disables crops without any available unit', async () => {
    const view = await renderManager();
    try {
      await openRequestForm(view.container);
      const crop = view.container.querySelector<HTMLInputElement>('#request-crop');
      if (!crop) throw new Error('Crop selector is missing.');
      await act(async () => crop.focus());
      expect(crop.getAttribute('role')).toBe('combobox');
      expect(view.container.textContent).toContain('Kamatis');
      expect(view.container.textContent).toContain('Papaya');
      expect(view.container.textContent).toContain('Unavailable — no stock');
      const unavailable = view.container.querySelector<HTMLButtonElement>('#request-crop-option-22222222-2222-4222-8222-222222222222');
      expect(unavailable?.disabled).toBe(true);
      await act(async () => setControlValue(crop, 'Kam'));
      expect(view.container.textContent).not.toContain('Papaya');
      await act(async () => crop.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })));
      expect(crop.getAttribute('aria-activedescendant')).toBe('request-crop-option-11111111-1111-4111-8111-111111111111');
      await act(async () => crop.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
      expect(view.container.textContent).toContain('12.5 kg');
      expect(view.container.textContent).toContain('Available: 12.5 kg');
      const units = view.container.querySelectorAll<HTMLSelectElement>('select');
      expect(Array.from(units[0]?.options ?? []).map((option) => option.value)).toEqual(['kg', 'g']);
    } finally {
      view.unmount();
    }
  });

  it('shows server quantity errors beside the quantity field', async () => {
    mocks.apiFetch.mockRejectedValue(new ApiRequestError(
      400,
      'VALIDATION_ERROR',
      'Please correct the highlighted fields.',
      { quantity: ['Only 12.5 kg of Kamatis is available.'] },
    ));
    const view = await renderManager();
    try {
      await openRequestForm(view.container);
      const crop = view.container.querySelector<HTMLInputElement>('#request-crop');
      const quantity = view.container.querySelector<HTMLInputElement>('input[type="number"]');
      const form = view.container.querySelector('form');
      if (!crop || !quantity || !form) throw new Error('Crop request form is incomplete.');
      await act(async () => setControlValue(crop, 'Kamatis'));
      const suggestion = view.container.querySelector<HTMLButtonElement>('#request-crop-option-11111111-1111-4111-8111-111111111111');
      if (!suggestion) throw new Error('Available crop suggestion is missing.');
      await act(async () => suggestion.click());
      await act(async () => setControlValue(quantity, '13'));
      await act(async () => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(mocks.apiFetch).toHaveBeenCalledTimes(1);
      expect(quantity.getAttribute('aria-invalid')).toBe('true');
      expect(view.container.textContent).toContain('Only 12.5 kg of Kamatis is available.');
    } finally {
      view.unmount();
    }
  });

  it('does not accept arbitrary crop names without selecting a registered crop', async () => {
    const view = await renderManager();
    try {
      await openRequestForm(view.container);
      const crop = view.container.querySelector<HTMLInputElement>('#request-crop');
      const form = view.container.querySelector('form');
      if (!crop || !form) throw new Error('Crop request form is incomplete.');
      await act(async () => setControlValue(crop, 'Not registered'));
      expect(view.container.textContent).toContain('No matching crops found.');
      await act(async () => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        await Promise.resolve();
      });
      expect(mocks.apiFetch).not.toHaveBeenCalled();
    } finally {
      view.unmount();
    }
  });

  it('shows pending stock to managers, refreshes after review, and hides review actions from staff', async () => {
    const staffView = await renderManager();
    try {
      expect(Array.from(staffView.container.querySelectorAll('button')).some((item) => item.textContent === 'Approve')).toBe(false);
    } finally {
      staffView.unmount();
    }

    mocks.role = 'general_manager';
    const managerView = await renderManager();
    try {
      expect(managerView.container.textContent).toContain('Available now: 12.5 kg');
      const approve = Array.from(managerView.container.querySelectorAll('button')).find((item) => item.textContent === 'Approve');
      if (!(approve instanceof HTMLButtonElement)) throw new Error('Approve button is missing.');
      await act(async () => {
        approve.click();
        await Promise.resolve();
      });
      expect(mocks.requestReload).toHaveBeenCalled();
      expect(mocks.stockReload).toHaveBeenCalled();
    } finally {
      managerView.unmount();
    }
  });
});
