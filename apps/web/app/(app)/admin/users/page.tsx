import type { Metadata } from 'next';
import { RoleGate } from '@/components/RoleGate';
import { UsersManager } from '@/components/UsersManager';

export const metadata: Metadata = { title: 'Users | HarvestGo' };

export default function UsersPage() {
  return (
    <RoleGate role="general_manager">
      <UsersManager />
    </RoleGate>
  );
}
