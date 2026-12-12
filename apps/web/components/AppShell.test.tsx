import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  usePathname: vi.fn(),
  routerReplace: vi.fn(),
  routerRefresh: vi.fn(),
}));

vi.mock('@/lib/api', () => ({ apiFetch: mocks.apiFetch }));
vi.mock('next/navigation', () => ({
  usePathname: mocks.usePathname,
  useRouter: () => ({ replace: mocks.routerReplace, refresh: mocks.routerRefresh }),
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a>,
}));
vi.mock('./ChangePasswordDialog', () => ({
  ChangePasswordDialog: ({ onSaved }: { onSaved: () => void }) => (
    <div role="dialog" aria-label="Change your password"><button onClick={onSaved}>Save password</button></div>
  ),
}));

import { AppShell } from './AppShell';
import { RoleGate } from './RoleGate';
import { SettingsWorkspace } from './SettingsWorkspace';
import { SessionProvider } from '@/lib/useSession';

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  mocks.apiFetch.mockReset().mockResolvedValue({ user: {
    id: 'manager-1',
    email: 'manager@example.test',
    fullName: 'Farm Manager',
    role: 'general_manager',
  } });
  mocks.usePathname.mockReturnValue('/settings');
  mocks.routerReplace.mockReset();
  mocks.routerRefresh.mockReset();
});

async function renderShell(children: ReactNode) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(<SessionProvider><AppShell>{children}</AppShell></SessionProvider>);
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

describe('AppShell and Settings', () => {
  it('keeps the footer focused on settings and logout, and offers password changes in Settings', async () => {
    const view = await renderShell(<SettingsWorkspace />);
    try {
      const footer = view.container.querySelector('aside')!;
      expect(footer.textContent).toContain('Farm Manager');
      expect(footer.textContent).toContain('General Manager');
      expect(footer.textContent).not.toContain('Change password');
      expect(footer.querySelector('a[href="/settings"]')?.getAttribute('aria-current')).toBe('page');
      expect(footer.textContent).toContain('Log out');

      expect(view.container.textContent).toContain('Account');
      expect(view.container.textContent).toContain('Password');
      const changePassword = [...view.container.querySelectorAll('button')].find((button) => button.textContent === 'Change password');
      expect(changePassword).toBeDefined();
      await act(async () => changePassword?.click());
      expect(view.container.querySelector('[role="dialog"][aria-label="Change your password"]')).not.toBeNull();
      expect(mocks.apiFetch).toHaveBeenCalledTimes(1);
    } finally {
      view.unmount();
    }
  });

  it('blocks Staff from GM-only content', async () => {
    mocks.apiFetch.mockResolvedValueOnce({ user: {
      id: 'staff-1',
      email: 'staff@example.test',
      fullName: 'Farm Staff',
      role: 'administrative_staff',
    } });
    const view = await renderShell(<RoleGate role="general_manager"><p>Restricted tools</p></RoleGate>);
    try {
      expect(view.container.textContent).toContain('You do not have access to this page.');
      expect(view.container.textContent).not.toContain('Restricted tools');
    } finally {
      view.unmount();
    }
  });
});
