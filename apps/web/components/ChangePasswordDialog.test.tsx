import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock('@/lib/api', () => ({
  apiFetch: mocks.apiFetch,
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
    <div role="dialog" aria-label={title}>{children}</div>
  ),
  inputClass: '',
  primaryButton: '',
  secondaryButton: '',
}));

import { ChangePasswordDialog } from './ChangePasswordDialog';

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  mocks.apiFetch.mockReset().mockResolvedValue({ ok: true });
});

describe('ChangePasswordDialog', () => {
  it('requires matching new passwords before submitting', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => root.render(<ChangePasswordDialog onSaved={vi.fn()} onClose={vi.fn()} />));
    try {
      const current = container.querySelector<HTMLInputElement>('#current-password')!;
      const next = container.querySelector<HTMLInputElement>('#new-password')!;
      const confirm = container.querySelector<HTMLInputElement>('#confirm-new-password')!;
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        setter?.call(current, 'CurrentPassword123');
        current.dispatchEvent(new Event('input', { bubbles: true }));
        setter?.call(next, 'NewPassword123');
        next.dispatchEvent(new Event('input', { bubbles: true }));
        setter?.call(confirm, 'DifferentPassword123');
        confirm.dispatchEvent(new Event('input', { bubbles: true }));
        container.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });
      expect(container.textContent).toContain('The new passwords do not match.');
      expect(mocks.apiFetch).not.toHaveBeenCalled();
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  });

  it('sends the current and new password and reports success', async () => {
    const onSaved = vi.fn();
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => root.render(<ChangePasswordDialog onSaved={onSaved} onClose={vi.fn()} />));
    try {
      for (const [id, value] of [
        ['current-password', 'CurrentPassword123'],
        ['new-password', 'NewPassword123'],
        ['confirm-new-password', 'NewPassword123'],
      ]) {
        const input = container.querySelector<HTMLInputElement>(`#${id}`)!;
        await act(async () => {
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
          setter?.call(input, value);
          input.dispatchEvent(new Event('input', { bubbles: true }));
        });
      }
      await act(async () => {
        container.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        await Promise.resolve();
      });
      expect(mocks.apiFetch).toHaveBeenCalledWith('/auth/password', {
        method: 'PUT',
        json: { currentPassword: 'CurrentPassword123', newPassword: 'NewPassword123' },
      });
      expect(onSaved).toHaveBeenCalledTimes(1);
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  });
});
