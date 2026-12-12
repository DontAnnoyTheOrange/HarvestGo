'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { sessionUserSchema, type SessionUser } from '@harvestgo/shared';
import { ApiRequestError, apiFetch } from './api';

export type SessionState =
  | { status: 'loading' }
  | { status: 'anonymous' }
  | { status: 'error'; message: string }
  | { status: 'authenticated'; user: SessionUser };

type SessionContextValue = { state: SessionState; reload: () => void };
const SessionContext = createContext<SessionContextValue | null>(null);

/** Fetches the signed-in user once for the persistent authenticated layout. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' });

  const load = useCallback(async () => {
    setState({ status: 'loading' });
    try {
      const data = await apiFetch<{ user: unknown }>('/auth/me');
      const user = sessionUserSchema.safeParse(data.user);
      setState(user.success ? { status: 'authenticated', user: user.data } : { status: 'error', message: 'Unexpected answer from the server.' });
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) setState({ status: 'anonymous' });
      else setState({ status: 'error', message: err instanceof Error ? err.message : 'Something went wrong.' });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return <SessionContext.Provider value={{ state, reload: () => void load() }}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession must be used inside <SessionProvider>');
  return session;
}
