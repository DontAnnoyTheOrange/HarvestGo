'use client';

import type { ReactNode } from 'react';
import type { Role } from '@harvestgo/shared';
import { useCurrentUser } from './AppShell';

export function RoleGate({ role, children }: { role: Role; children: ReactNode }) {
  const user = useCurrentUser();
  if (user.role !== role) {
    return (
      <p role="alert" className="rounded-lg border-2 border-red-600 bg-red-50 p-4 text-red-900">
        You do not have access to this page.
      </p>
    );
  }
  return children;
}
