import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OFFICIAL_TEMPLATE_CONFIG } from '@harvestgo/shared';

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  apiFetchBlob: vi.fn(),
  reload: vi.fn(),
  templateState: { status: 'ready', data: { template: null as null | Record<string, unknown> } },
  user: { role: 'general_manager' },
}));

vi.mock('@/lib/api', () => ({
  apiFetch: mocks.apiFetch,
  apiFetchBlob: mocks.apiFetchBlob,
  ApiRequestError: class ApiRequestError extends Error {},
}));
vi.mock('@/lib/useApi', () => ({
  useApi: () => ({ state: mocks.templateState, reload: mocks.reload }),
}));
vi.mock('./AppShell', () => ({ useCurrentUser: () => mocks.user }));
vi.mock('./Dialog', () => ({
  Dialog: ({ title, children }: { title: string; children: ReactNode }) => (
    <div role="dialog" aria-label={title}><h2>{title}</h2>{children}</div>
  ),
  inputClass: '',
  primaryButton: '',
  secondaryButton: '',
  destructiveButton: '',
}));

import { ReportManager } from './ReportManager';

const reportList = { records: [], total: 0, page: 1, pageSize: 20 };
const report = {
  id: 'report-1',
  status: 'active' as const,
  periodYear: 2026,
  periodQuarter: 4,
  templateName: 'ATI report',
  templateVersion: 1,
  fileName: 'Q4-2026.pdf',
  sizeBytes: 1200,
  photoCount: 0,
  generatedBy: 'gm-1',
  generatedByName: 'Grace',
  generatedAt: '2026-10-01T00:00:00Z',
};

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  mocks.apiFetch.mockReset().mockImplementation(async (path: string) => path === '/report-templates/draft' ? { draft: null } : reportList);
  mocks.reload.mockReset();
  mocks.templateState = { status: 'ready', data: { template: null } };
  mocks.user = { role: 'general_manager' };
});

async function renderManager() {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(<ReportManager />);
    await Promise.resolve();
  });
  return {
    container,
    unmount() {
      act(() => root.unmount());
      container.remove();
    },
  };
}

function findButton(container: HTMLElement, label: string): HTMLButtonElement {
  const button = Array.from(container.querySelectorAll('button')).find((candidate) => candidate.textContent?.trim() === label);
  if (!(button instanceof HTMLButtonElement)) throw new Error(`Button "${label}" was not found.`);
  return button;
}

describe('report template editor wiring', () => {
  it('archives a named report and offers restore from the archived filter', async () => {
    let active = true;
    mocks.apiFetch.mockImplementation(async (path: string) => {
      if (path === '/reports/report-1/archive') {
        active = false;
        return { record: { ...report, status: 'archived' } };
      }
      if (path === '/reports/report-1/unarchive') {
        active = true;
        return { record: report };
      }
      if (path.startsWith('/reports?')) {
        const status = new URLSearchParams(path.split('?')[1]).get('status');
        return {
          records: status === 'archived' ? (active ? [] : [{ ...report, status: 'archived' }])
            : status === 'all' ? [active ? report : { ...report, status: 'archived' }]
              : active ? [report] : [],
          total: status === 'archived' ? (active ? 0 : 1) : active || status === 'all' ? 1 : 0,
          page: 1,
          pageSize: 20,
        };
      }
      return reportList;
    });

    const view = await renderManager();
    try {
      await act(async () => Promise.resolve());
      expect(findButton(view.container, 'Archive')).toBeInstanceOf(HTMLButtonElement);
      await act(async () => findButton(view.container, 'Archive').click());
      expect(view.container.textContent).toContain('Archive "Q4 2026 report"?');
      expect(view.container.textContent).toContain('hidden from the main list');
      const archiveDialog = view.container.querySelector<HTMLElement>('[role="dialog"]');
      if (!archiveDialog) throw new Error('Archive confirmation dialog was not found.');
      await act(async () => {
        findButton(archiveDialog, 'Archive').click();
        await Promise.resolve();
      });
      expect(mocks.apiFetch).toHaveBeenCalledWith('/reports/report-1/archive', { method: 'PATCH' });
      expect(view.container.textContent).toContain('Report archived. Find it under Status: Archived.');

      const status = view.container.querySelector<HTMLSelectElement>('#f-status');
      if (!status) throw new Error('Status filter was not found.');
      await act(async () => {
        status.value = 'archived';
        status.dispatchEvent(new Event('change', { bubbles: true }));
        await Promise.resolve();
      });
      expect(view.container.textContent).toContain('Archived');
      expect(findButton(view.container, 'Unarchive')).toBeInstanceOf(HTMLButtonElement);
      await act(async () => {
        findButton(view.container, 'Unarchive').click();
        await Promise.resolve();
      });
      expect(mocks.apiFetch).toHaveBeenCalledWith('/reports/report-1/unarchive', { method: 'PATCH' });
    } finally {
      view.unmount();
    }
  });

  it('opens from the official defaults when no template is active', async () => {
    const view = await renderManager();
    try {
      await act(async () => {
        findButton(view.container, 'Edit template settings').click();
      });

      expect(view.container.querySelector('[aria-label="Edit report template"]')).not.toBeNull();
      const reportTitle = Array.from(view.container.querySelectorAll('input')).find((input) => input.value === OFFICIAL_TEMPLATE_CONFIG.reportTitle);
      expect(reportTitle?.value).toBe(OFFICIAL_TEMPLATE_CONFIG.reportTitle);
    } finally {
      view.unmount();
    }
  });

  it('opens the flexible-template creation options when no template is active', async () => {
    const view = await renderManager();
    try {
      await act(async () => findButton(view.container, 'Create flexible template').click());
      expect(view.container.querySelector('[aria-label="Flexible report template editor"]')).not.toBeNull();
      expect(view.container.textContent).toContain('Blank flexible report');
      expect(view.container.textContent).toContain('Quarterly report starter');
    } finally {
      view.unmount();
    }
  });

  it('saves a template once and does not publish a duplicate version from the parent', async () => {
    mocks.templateState = {
      status: 'ready',
      data: {
        template: {
          id: 'template-1',
          name: 'Official ATI-QF/PAD-119 Rev. 00',
          version: 1,
          isActive: true,
          config: OFFICIAL_TEMPLATE_CONFIG,
          createdAt: '2026-10-01T00:00:00Z',
        },
      },
    };
    mocks.apiFetch.mockImplementation(async (path: string) => {
      if (path === '/report-templates/custom') return { template: { config: OFFICIAL_TEMPLATE_CONFIG } };
      return reportList;
    });

    const view = await renderManager();
    try {
      await act(async () => {
        findButton(view.container, 'Edit template').click();
      });
      await act(async () => {
        findButton(view.container, 'Save changes').click();
        await Promise.resolve();
      });

      const publishCalls = mocks.apiFetch.mock.calls.filter(([path]) => path === '/report-templates/custom');
      expect(publishCalls).toHaveLength(1);
      expect(mocks.reload).toHaveBeenCalledTimes(1);
    } finally {
      view.unmount();
    }
  });

  it('loads published versions and restores an older version as a new active version', async () => {
    const record = {
      id: 'template-old',
      name: 'Official ATI-QF/PAD-119 Rev. 00',
      version: 1,
      isActive: false,
      config: OFFICIAL_TEMPLATE_CONFIG,
      createdAt: '2026-09-01T00:00:00Z',
    };
    mocks.templateState = {
      status: 'ready',
      data: { template: { ...record, id: 'template-current', version: 2, isActive: true } },
    };
    mocks.apiFetch.mockImplementation(async (path: string) => {
      if (path === '/report-templates/history') return { templates: [record] };
      if (path === '/report-templates/restore') {
        return { template: { ...record, id: 'template-new', version: 3, isActive: true } };
      }
      return reportList;
    });

    const view = await renderManager();
    try {
      await act(async () => findButton(view.container, 'Template history').click());
      expect(view.container.textContent).toContain('Official ATI-QF/PAD-119 Rev. 00 v1');
      await act(async () => findButton(view.container, 'Restore as active').click());
      expect(view.container.querySelector('[aria-label="Restore this template version?"]')).not.toBeNull();
      await act(async () => {
        findButton(view.container, 'Restore version').click();
        await Promise.resolve();
      });

      expect(mocks.apiFetch).toHaveBeenCalledWith('/report-templates/restore', {
        method: 'POST',
        json: { id: 'template-old' },
      });
      expect(mocks.reload).toHaveBeenCalled();
      expect(view.container.textContent).toContain('restored as version 3');
    } finally {
      view.unmount();
    }
  });
});
