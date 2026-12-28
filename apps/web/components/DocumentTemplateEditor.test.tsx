import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), apiFetchBlob: vi.fn() }));
vi.mock('@/lib/api', () => ({
  apiFetch: mocks.apiFetch,
  apiFetchBlob: mocks.apiFetchBlob,
  ApiRequestError: class ApiRequestError extends Error {
    details?: Record<string, string[]>;
    constructor(message: string, details?: Record<string, string[]>) {
      super(message);
      this.details = details;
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
  destructiveButton: '',
}));

import { DocumentTemplateEditor } from './DocumentTemplateEditor';

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  mocks.apiFetch.mockReset().mockImplementation(async (path: string) => path === '/report-templates/draft' ? { draft: null } : {});
  mocks.apiFetchBlob.mockReset().mockResolvedValue(new Blob(['%PDF-preview'], { type: 'application/pdf' }));
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:template-preview') });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
});

async function renderEditor() {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(<DocumentTemplateEditor onSaved={vi.fn()} onClose={vi.fn()} />);
  });
  return {
    container,
    unmount() {
      act(() => root.unmount());
      container.remove();
    },
  };
}

function button(container: HTMLElement, label: string): HTMLButtonElement {
  const found = Array.from(container.querySelectorAll('button')).find((candidate) => candidate.textContent?.includes(label) || candidate.getAttribute('aria-label')?.includes(label));
  if (!(found instanceof HTMLButtonElement)) throw new Error(`Button "${label}" was not found.`);
  return found;
}

function pointerEvent(type: string, values: { pointerId: number; clientX: number; clientY: number }) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  for (const [key, value] of Object.entries(values)) Object.defineProperty(event, key, { value });
  return event;
}

describe('DocumentTemplateEditor', () => {
  it('offers blank and starter creation choices when there is no active v2 template', async () => {
    const view = await renderEditor();
    try {
      expect(view.container.textContent).toContain('Blank flexible report');
      expect(view.container.textContent).toContain('Quarterly report starter');
      await act(async () => button(view.container, 'Blank flexible report').click());
      expect(view.container.querySelector('[aria-label="Page preview"]')).not.toBeNull();
      expect(view.container.querySelector('#document-name')).not.toBeNull();
    } finally {
      view.unmount();
    }
  });

  it('edits advanced photo placement, previews the renderer PDF, and publishes only once', async () => {
    const onSaved = vi.fn();
    mocks.apiFetch.mockImplementation(async (path: string, options?: { json?: unknown }) => {
      if (path === '/report-templates/draft' && !options) return { draft: null };
      if (path === '/report-templates/draft') return { draft: { document: options?.json, updatedAt: '2026-11-06T08:00:00Z' } };
      return {};
    });
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => root.render(<DocumentTemplateEditor onSaved={onSaved} onClose={vi.fn()} />));
    try {
      await act(async () => button(container, 'Quarterly report starter').click());
      const addElement = container.querySelector('select[aria-label="Add element"]');
      if (!(addElement instanceof HTMLSelectElement)) throw new Error('Element picker was not found.');
      await act(async () => {
        addElement.value = 'photo_group';
        addElement.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await act(async () => button(container, 'Properties').click());
      expect(container.textContent).toContain('Start photo');
      expect(container.textContent).toContain('Continue to pages');

      await act(async () => {
        button(container, 'Save draft').click();
        await Promise.resolve();
      });
      expect(mocks.apiFetch).toHaveBeenCalledWith('/report-templates/draft', expect.objectContaining({ method: 'POST' }));
      const name = container.querySelector<HTMLInputElement>('#document-name');
      if (!name) throw new Error('Template name field was not found.');
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        setter?.call(name, 'Unsaved change');
        name.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => button(container, 'Load saved draft').click());
      expect(container.querySelector<HTMLInputElement>('#document-name')?.value).toBe('Quarterly report starter');

      await act(async () => {
        button(container, 'Preview PDF').click();
        await Promise.resolve();
      });
      expect(mocks.apiFetchBlob).toHaveBeenCalledWith('/report-templates/preview', expect.objectContaining({
        method: 'POST',
        json: expect.objectContaining({ document: expect.objectContaining({ schemaVersion: 2 }), year: expect.any(Number), quarter: expect.any(Number) }),
      }));
      expect(container.querySelector('iframe[title="Rendered report PDF preview"]')).not.toBeNull();

      await act(async () => {
        button(container, 'Save and publish').click();
        await Promise.resolve();
      });
      const saves = mocks.apiFetch.mock.calls.filter(([path]) => path === '/report-templates/custom');
      expect(saves).toHaveLength(1);
      expect(saves[0]?.[1]).toMatchObject({ method: 'POST', json: { schemaVersion: 2 } });
      expect(onSaved).toHaveBeenCalledTimes(1);
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  });

  it('reorders flow elements and supports bounded pointer movement and resizing', async () => {
    const view = await renderEditor();
    try {
      await act(async () => button(view.container, 'Blank flexible report').click());
      const picker = view.container.querySelector<HTMLSelectElement>('select[aria-label="Add element"]');
      if (!picker) throw new Error('Element picker was not found.');
      for (const type of ['report_title', 'paragraph']) {
        await act(async () => {
          picker.value = type;
          picker.dispatchEvent(new Event('change', { bubbles: true }));
        });
      }

      const canvas = view.container.querySelector('[aria-label="Page 1 canvas"]');
      const items = canvas?.querySelectorAll<HTMLButtonElement>('button[draggable="true"]');
      if (!canvas || !items || items.length !== 2) throw new Error('Flow elements were not rendered.');
      const transfer = { effectAllowed: '', dropEffect: '', setData: vi.fn(), getData: vi.fn(() => '') };
      const start = new Event('dragstart', { bubbles: true });
      Object.defineProperty(start, 'dataTransfer', { value: transfer });
      await act(async () => items[0]!.dispatchEvent(start));
      expect(transfer.setData).toHaveBeenCalledWith('text/plain', expect.any(String));
      const over = new Event('dragover', { bubbles: true, cancelable: true });
      Object.defineProperty(over, 'dataTransfer', { value: transfer });
      await act(async () => items[1]!.parentElement!.dispatchEvent(over));
      const drop = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(drop, 'dataTransfer', { value: transfer });
      await act(async () => items[1]!.parentElement!.dispatchEvent(drop));
      const reordered = Array.from(canvas.querySelectorAll<HTMLButtonElement>('button[draggable="true"]'));
      expect(reordered[0]?.getAttribute('aria-label')).toContain('Enter text.');

      await act(async () => button(view.container, 'Properties').click());
      const placement = Array.from(view.container.querySelectorAll('label'))
        .find((label) => label.textContent?.startsWith('Placement'))
        ?.querySelector('select');
      if (!placement) throw new Error('Placement control was not found.');
      await act(async () => {
        placement.value = 'positioned';
        placement.dispatchEvent(new Event('change', { bubbles: true }));
      });

      const content = canvas.querySelector('[data-canvas-content]') as HTMLDivElement;
      Object.defineProperty(content, 'getBoundingClientRect', {
        configurable: true,
        value: () => ({ left: 0, top: 0, width: 400, height: 600 }),
      });
      Object.defineProperty(HTMLButtonElement.prototype, 'setPointerCapture', { configurable: true, value: vi.fn() });
      const moveButton = Array.from(canvas.querySelectorAll<HTMLButtonElement>('button'))
        .find((candidate) => candidate.getAttribute('aria-label')?.includes('Drag to reposition'));
      if (!moveButton) throw new Error('Positioned element was not rendered.');
      await act(async () => moveButton.dispatchEvent(pointerEvent('pointerdown', { pointerId: 7, clientX: 10, clientY: 10 })));
      await act(async () => moveButton.dispatchEvent(pointerEvent('pointermove', { pointerId: 7, clientX: 110, clientY: 130 })));
      await act(async () => moveButton.dispatchEvent(pointerEvent('pointerup', { pointerId: 7, clientX: 110, clientY: 130 })));

      const field = (name: string) => {
        const label = Array.from(view.container.querySelectorAll('label')).find((candidate) => candidate.textContent?.startsWith(name));
        return label?.querySelector('input')?.value;
      };
      expect(field('X (%)')).toBe('30');
      expect(field('Y (%)')).toBe('25');

      const resize = canvas.querySelector<HTMLButtonElement>('button[aria-label^="Resize"]');
      if (!resize) throw new Error('Resize handle was not rendered.');
      await act(async () => resize.dispatchEvent(pointerEvent('pointerdown', { pointerId: 8, clientX: 110, clientY: 130 })));
      await act(async () => resize.dispatchEvent(pointerEvent('pointermove', { pointerId: 8, clientX: 150, clientY: 190 })));
      await act(async () => resize.dispatchEvent(pointerEvent('pointerup', { pointerId: 8, clientX: 150, clientY: 190 })));
      expect(field('WIDTH (%)')).toBe('60');
      expect(field('HEIGHT (%)')).toBe('25');
    } finally {
      view.unmount();
    }
  });

  it('provides template workspace tabs, undo and redo, zoom, and multi-page navigation', async () => {
    const view = await renderEditor();
    try {
      await act(async () => button(view.container, 'Blank flexible report').click());
      const picker = view.container.querySelector<HTMLSelectElement>('select[aria-label="Add element"]');
      if (!picker) throw new Error('Element picker was not found.');
      await act(async () => {
        picker.value = 'report_title';
        picker.dispatchEvent(new Event('change', { bubbles: true }));
      });

      const canvas = view.container.querySelector('[aria-label="Page 1 canvas"]');
      expect(canvas?.querySelectorAll('button[draggable="true"]')).toHaveLength(1);
      expect(button(view.container, 'Undo').disabled).toBe(false);
      const layerName = view.container.querySelector<HTMLInputElement>('[aria-label="Rename Report title"]');
      if (!layerName) throw new Error('Layer name input was not found.');
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        setter?.call(layerName, 'Cover Title');
        layerName.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => button(view.container, 'Hide Cover Title').click());
      expect(canvas?.querySelectorAll('button[draggable="true"]')).toHaveLength(0);
      await act(async () => button(view.container, 'Undo').click());
      expect(canvas?.querySelectorAll('button[draggable="true"]')).toHaveLength(1);
      expect(view.container.querySelector<HTMLInputElement>('[aria-label="Rename Cover Title"]')?.value).toBe('Cover Title');
      await act(async () => button(view.container, 'Redo').click());
      expect(canvas?.querySelectorAll('button[draggable="true"]')).toHaveLength(0);
      await act(async () => button(view.container, 'Undo').click());

      await act(async () => button(view.container, 'Design').click());
      expect(view.container.textContent).toContain('Report themes');
      await act(async () => button(view.container, 'Properties').click());
      expect(view.container.textContent).toContain('Page setup');

      await act(async () => button(view.container, '＋ Add page').click());
      expect(view.container.querySelectorAll('[aria-label^="Select and drag Page"]')).toHaveLength(2);
      await act(async () => button(view.container, 'Duplicate page').click());
      expect(view.container.querySelectorAll('[aria-label^="Select and drag Page"]')).toHaveLength(3);

      await act(async () => button(view.container, 'Zoom in').click());
      expect(view.container.textContent).toContain('110%');
    } finally {
      view.unmount();
    }
  });
});
