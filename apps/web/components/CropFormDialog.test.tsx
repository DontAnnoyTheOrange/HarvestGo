import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn() }));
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
vi.mock('./Dialog', () => ({
  Dialog: ({ title, children }: { title: string; children: ReactNode }) => (
    <div role="dialog" aria-label={title}><h2>{title}</h2>{children}</div>
  ),
  inputClass: '',
  primaryButton: '',
  secondaryButton: '',
}));

import { ApiRequestError } from '@/lib/api';
import { CropFormDialog } from './CropFormDialog';

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  mocks.apiFetch.mockReset();
});

async function renderDialog(crop?: { id: string; name: string; isActive: boolean; categoryId: number; categoryName: string }) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(
    <CropFormDialog
      crop={crop}
      categories={[
        { id: 1, name: 'Rice' },
        { id: 2, name: 'Vegetables' },
        { id: 3, name: 'Fruits' },
        { id: 4, name: 'Poultry' },
        { id: 5, name: 'Livestock' },
        { id: 6, name: 'Others' },
        { id: 7, name: 'Root Crops' },
      ]}
      onSaved={vi.fn()}
      onClose={vi.fn()}
    />,
  ));
  return {
    container,
    unmount() {
      act(() => root.unmount());
      container.remove();
    },
  };
}

describe('CropFormDialog', () => {
  it('orders categories consistently in Add and Edit forms without changing their IDs', async () => {
    const expectedNames = ['Rice', 'Vegetables', 'Fruits', 'Poultry', 'Livestock', 'Root Crops', 'Others'];
    const expectedIds = ['1', '2', '3', '4', '5', '7', '6'];
    for (const crop of [undefined, { id: 'crop-1', name: 'Ube', isActive: true, categoryId: 7, categoryName: 'Root Crops' }]) {
      const view = await renderDialog(crop);
      try {
        const category = view.container.querySelector<HTMLSelectElement>('#category');
        if (!category) throw new Error(`Crop category field was not rendered: ${view.container.innerHTML}`);
        expect(Array.from(category.options, (option) => option.textContent)).toEqual(expectedNames);
        expect(Array.from(category.options, (option) => option.value)).toEqual(expectedIds);
        expect(category.value).toBe(crop?.categoryId === undefined ? '1' : String(crop.categoryId));
      } finally {
        view.unmount();
      }
    }
  });

  it('associates server category errors with the category control', async () => {
    mocks.apiFetch.mockRejectedValue(new ApiRequestError(
      400,
      'VALIDATION_ERROR',
      'Please correct the highlighted fields.',
      { categoryId: ['Dragonfruit is a fruit. Choose Fruits.'] },
    ));
    const view = await renderDialog();
    try {
      const category = view.container.querySelector<HTMLSelectElement>('#category');
      const name = view.container.querySelector<HTMLInputElement>('#cropName');
      const form = view.container.querySelector('form');
      if (!category || !name || !form) throw new Error('Crop form fields were not rendered.');
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
        setter?.call(category, '2');
        category.dispatchEvent(new Event('change', { bubbles: true }));
        const nameSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        nameSetter?.call(name, 'Dragonfruit');
        name.dispatchEvent(new Event('input', { bubbles: true }));
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        await Promise.resolve();
      });
      expect(category.getAttribute('aria-invalid')).toBe('true');
      expect(category.getAttribute('aria-describedby')).toBe('category-error');
      expect(view.container.textContent).toContain('Dragonfruit is a fruit. Choose Fruits.');
    } finally {
      view.unmount();
    }
  });

  it('asks the user to confirm the category for an unlisted crop', async () => {
    const view = await renderDialog();
    try {
      const name = view.container.querySelector<HTMLInputElement>('#cropName');
      if (!name) throw new Error('Crop name field was not rendered.');
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        setter?.call(name, 'Amaranth');
        name.dispatchEvent(new Event('input', { bubbles: true }));
      });
      expect(view.container.textContent).toContain('Confirm that Amaranth belongs in Rice');
    } finally {
      view.unmount();
    }
  });
});
