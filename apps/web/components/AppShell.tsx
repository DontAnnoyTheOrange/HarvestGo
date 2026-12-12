'use client';

import { Button } from './Button';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ROLE_LABELS, type Role, type SessionUser } from '@harvestgo/shared';
import { apiFetch } from '@/lib/api';
import { useSession } from '@/lib/useSession';

const UserContext = createContext<SessionUser | null>(null);

/** Gives any screen inside the shell access to "who is logged in". */
export function useCurrentUser(): SessionUser {
  const user = useContext(UserContext);
  if (!user) throw new Error('useCurrentUser must be used inside <AppShell>');
  return user;
}

// Small line icons (decorative, so screen readers skip them).
const icons = {
  dashboard: 'M3 12l9-9 9 9M5 10v10h5v-6h4v6h5V10',
  harvest: 'M12 22V10M12 10C12 6 9 4 5 4c0 4 2 6 7 6zM12 13c0-3 2-5 6-5 0 3-2 5-6 5z',
  crops: 'M4 20h16M7 20V9l5-5 5 5v11M10 20v-5h4v5',
  requests: 'M8 5h8M8 9h8M8 13h5M5 3h14v18H5zM15 17l2 2 4-5',
  supplies: 'M4 7h16v13H4zM8 7V4h8v3M4 11h16M10 11v3h4v-3',
  users: 'M16 11a4 4 0 10-8 0 4 4 0 008 0zM4 21c0-4 3.5-6 8-6s8 2 8 6',
  expenses: 'M3 7h18v12H3zM3 7l3-3h12l3 3M16 13h2',
  sales: 'M3 5h2l2 10h10l2-7H6M9 20a1 1 0 100-2 1 1 0 000 2zM17 20a1 1 0 100-2 1 1 0 000 2z',
  activities: 'M8 7V3M16 7V3M4 11h16M5 5h14v16H5z',
  reports: 'M4 20h16M7 20V10M12 20V4M17 20v-7',
  documents: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
  issues: 'M12 9v4M12 17h.01M10.3 3.9L2.4 18a2 2 0 001.7 3h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z',
  logout: 'M10 17l5-5-5-5M15 12H3m9-8h7a2 2 0 012 2v12a2 2 0 01-2 2h-7',
} as const;

function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={icons[name]} />
    </svg>
  );
}

interface NavItem { href: string; label: string; icon: keyof typeof icons }
interface NavGroup { label?: string; items: NavItem[] }

function menuFor(role: Role): NavGroup[] {
  const groups: NavGroup[] = [
    { items: [{ href: '/dashboard', label: 'Dashboard', icon: 'dashboard' }] },
    {
      label: 'Farm management',
      items: [
        ...(role === 'general_manager' ? [{ href: '/admin/crops', label: 'Crop Management', icon: 'crops' as const }] : []),
        { href: '/crop-requests', label: 'Crop Requests', icon: 'requests' },
        { href: '/farm-supplies', label: 'Farm Supplies', icon: 'supplies' },
        { href: '/harvests', label: 'Harvest & Sales', icon: 'harvest' },
        { href: '/expenses', label: 'Expenses', icon: 'expenses' },
      ],
    },
    {
      label: 'Farm records',
      items: [
        { href: '/issues', label: 'Farm Concerns', icon: 'issues' },
        { href: '/documents', label: 'Documentation', icon: 'documents' },
      ],
    },
    { label: 'Activities', items: [{ href: '/activities', label: 'Farm Activities', icon: 'activities' }] },
  ];
  groups.push({
    label: 'Reporting',
    items: [
      { href: '/reports', label: 'Report Template Library', icon: 'reports' },
      ...(role === 'general_manager' ? [{ href: '/reports/editor', label: 'Report Editor', icon: 'documents' as const }] : []),
    ],
  });
  if (role === 'general_manager') {
    groups.push({
      label: 'Administration',
      items: [{ href: '/admin/users', label: 'Users', icon: 'users' }],
    });
  }
  return groups;
}

/**
 * The frame around every logged-in page: a vertical sidebar on the left.
 * On phones and small tablets the sidebar slides in from a menu button.
 * Hiding a menu item is only a courtesy. The server and database decide what is really allowed.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { state, reload } = useSession();
  const [loggingOut, setLoggingOut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuWasOpen = useRef(false);

  useEffect(() => {
    if (state.status === 'anonymous') router.replace('/login');
  }, [state.status, router]);

  // Close the slide-in menu after choosing a page.
  useEffect(() => setMenuOpen(false), [pathname]);

  // Esc closes the menu, and focus moves into it when it opens.
  useEffect(() => {
    if (menuOpen) closeRef.current?.focus();
    else if (menuWasOpen.current) menuButtonRef.current?.focus();
    menuWasOpen.current = menuOpen;
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  async function logout() {
    setLoggingOut(true);
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } finally {
      router.replace('/login');
      router.refresh();
    }
  }

  if (state.status === 'loading' || state.status === 'anonymous') {
    return (
      <div className="min-h-screen md:flex" aria-busy="true">
        <aside aria-hidden="true" className="hidden h-screen w-64 shrink-0 bg-[#165B37] p-5 md:block">
          <div className="h-7 w-32 animate-pulse rounded bg-white/15" />
          <div className="mt-10 space-y-3">
            {[0, 1, 2, 3, 4, 5].map((item) => <div key={item} className="h-10 animate-pulse rounded-lg bg-white/10" />)}
          </div>
        </aside>
        <main aria-hidden="true" className="min-w-0 flex-1 p-6">
          <div className="mx-auto max-w-7xl">
            <div className="h-9 w-56 animate-pulse rounded bg-leaf-100" />
            <div className="mt-6 h-56 animate-pulse rounded-2xl bg-leaf-50" />
          </div>
        </main>
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <div className="p-8">
        <p role="alert" className="rounded-lg border-2 border-red-600 bg-red-50 p-4 text-red-900">{state.message}</p>
        <Button onClick={() => void reload()} variant="secondary" className="mt-4">Try again</Button>
      </div>
    );
  }

  const { user } = state;
  const isActive = (href: string) => pathname === href || (href !== '/reports' && pathname.startsWith(`${href}/`));

  return (
    <UserContext.Provider value={user}>
      <div className="min-h-screen md:flex">
        {/* Top bar: phones and small tablets only */}
        <header className="sticky top-0 z-20 flex items-center justify-between bg-[#124A2D] px-4 py-3 text-white md:hidden">
          <span className="flex items-center gap-2 text-lg font-bold"><Icon name="harvest" /> HarvestGo</span>
          <Button
            ref={menuButtonRef}
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu" aria-expanded={menuOpen} aria-controls="sidebar"
            variant="unstyled"
            className="min-h-10 rounded-lg bg-white/10 px-3 text-sm font-semibold transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40"
          >
            Menu
          </Button>
        </header>

        {menuOpen && <div className="fixed inset-0 z-30 bg-black/50 md:hidden" onClick={() => setMenuOpen(false)} aria-hidden="true" />}

        {/* The vertical sidebar */}
        <aside
          id="sidebar"
          className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-[#165B37] text-white transition-transform duration-200 md:sticky md:inset-y-auto md:top-0 md:z-auto md:h-screen md:translate-x-0 md:visible ${
            menuOpen ? 'translate-x-0' : '-translate-x-full invisible'
          }`}
        >
          <div className="flex shrink-0 items-center justify-between border-b border-white/15 bg-[#124A2D] px-5 py-5">
            <span className="flex items-center gap-2 text-xl font-bold tracking-tight"><Icon name="harvest" /> HarvestGo</span>
            <Button
              ref={closeRef} onClick={() => setMenuOpen(false)} aria-label="Close menu"
              variant="unstyled"
              className="min-h-10 rounded-lg bg-white/10 px-3 text-sm font-semibold transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40 md:hidden"
            >
              Close
            </Button>
          </div>

          <nav aria-label="Main" className="sidebar-nav-scroll min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-3 py-5 pb-4">
            {menuFor(user.role).map((group, i) => (
              <div key={group.label ?? `group-${i}`}>
                {group.label && <p className="mb-2.5 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A7C8B3]">{group.label}</p>}
                <ul className="space-y-1">
                  {group.items.map((item) => (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={() => setMenuOpen(false)}
                        aria-current={isActive(item.href) ? 'page' : undefined}
                        className="flex min-h-10 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 aria-[current=page]:bg-[#D1FAE5] aria-[current=page]:font-semibold aria-[current=page]:text-[#14532D]"
                      >
                        <Icon name={item.icon} />
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>

          <div aria-label="User account" className="flex shrink-0 flex-col gap-3 border-t border-white/15 p-4">
            <div className="flex min-w-0 items-center gap-3">
              <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/15 text-white"><Icon name="users" /></span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{user.fullName}</p>
                <p className="truncate text-xs text-white/70">{ROLE_LABELS[user.role]}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Link
                href="/settings"
                onClick={() => setMenuOpen(false)}
                aria-current={isActive('/settings') ? 'page' : undefined}
                className="flex min-h-10 items-center justify-center gap-2 rounded-lg bg-white/10 px-2 text-sm font-semibold text-white transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40 aria-[current=page]:bg-[#D1FAE5] aria-[current=page]:text-[#14532D]"
              >
                <Image src="/settings-gear-white.png" alt="" aria-hidden width={20} height={20} className="h-5 w-5 shrink-0 object-contain" />Settings
              </Link>
              <Button
                onClick={() => void logout()} disabled={loggingOut}
                variant="unstyled"
                className="flex min-h-10 items-center justify-center gap-2 rounded-lg bg-white/10 px-2 text-sm font-semibold text-white transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Icon name="logout" />{loggingOut ? 'Logging out...' : 'Log out'}
              </Button>
            </div>
          </div>
        </aside>

        <main className="min-w-0 flex-1 p-4 sm:p-6 xl:p-8">
          <div className="mx-auto max-w-7xl">
            {children}
          </div>
        </main>
      </div>
    </UserContext.Provider>
  );
}
