import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiFetch = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', () => ({
  apiFetch,
  ApiRequestError: class ApiRequestError extends Error {
    constructor(public status: number, public code: string, message: string, public details?: Record<string, string[]>) {
      super(message);
    }
  },
}));
vi.mock('./Dialog', () => ({
  Dialog: ({ title, children }: { title: string; children: ReactNode }) => (
    <div role="dialog" aria-label={title}>{children}</div>
  ),
  inputClass: '',
  primaryButton: '',
  secondaryButton: '',
}));

import { ActivityFormDialog } from './ActivityFormDialog';

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  apiFetch.mockReset().mockResolvedValue({});
});

function setValue(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('ActivityFormDialog dynamic participants', () => {
  it('calculates row and grand totals and submits custom participant records', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => root.render(<ActivityFormDialog onSaved={vi.fn()} onClose={vi.fn()} />));
    try {
      const title = container.querySelector<HTMLInputElement>('#title');
      const add = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Add participant');
      if (!title || !add) throw new Error('Activity form controls are missing.');
      await act(async () => setValue(title, 'Community Gardening Workshop'));
      await act(async () => add.click());

      const type = container.querySelector<HTMLInputElement>('input[aria-label="Participant type"]');
      if (!type) throw new Error('Participant type field is missing.');
      await act(async () => setValue(type, 'Agricultural Students'));
      const male = container.querySelector<HTMLInputElement>('input[aria-label="Agricultural Students, male"]');
      const female = container.querySelector<HTMLInputElement>('input[aria-label="Agricultural Students, female"]');
      if (!male || !female) throw new Error('Participant count fields are missing.');
      await act(async () => setValue(male, '8'));
      await act(async () => setValue(female, '12'));

      expect(container.textContent).toContain('Total: 20');
      expect(container.textContent).toContain('Grand total');
      expect(container.textContent).toContain('20');

      const form = container.querySelector('form');
      if (!form) throw new Error('Activity form is missing.');
      await act(async () => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        await Promise.resolve();
      });
      expect(apiFetch).toHaveBeenCalledWith('/activities', expect.objectContaining({
        method: 'POST',
        json: expect.objectContaining({
          attendance: [{ participantTypeName: 'Agricultural Students', male: 8, female: 12 }],
        }),
      }));
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  });
});
