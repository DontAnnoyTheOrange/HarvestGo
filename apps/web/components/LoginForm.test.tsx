import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh, replace: mocks.replace }),
}));
vi.mock('@/lib/api', () => ({
  apiFetch: mocks.apiFetch,
  ApiRequestError: class ApiRequestError extends Error {},
}));

import { LoginForm } from './LoginForm';

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});

describe('LoginForm', () => {
  it('toggles password visibility from the accessible control', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => root.render(<LoginForm />));

    try {
      const password = container.querySelector<HTMLInputElement>('#password')!;
      expect(password.type).toBe('password');

      await act(async () => {
        container.querySelector<HTMLButtonElement>('[aria-label="Show password"]')!.click();
      });
      expect(password.type).toBe('text');
      expect(container.querySelector('[aria-label="Hide password"]')).not.toBeNull();

      await act(async () => {
        container.querySelector<HTMLButtonElement>('[aria-label="Hide password"]')!.click();
      });
      expect(password.type).toBe('password');
      expect(container.querySelector('[aria-label="Show password"]')).not.toBeNull();
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  });
});
