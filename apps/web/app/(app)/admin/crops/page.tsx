import type { Metadata } from 'next';
import { RoleGate } from '@/components/RoleGate';
import { CropsManager } from '@/components/CropsManager';

export const metadata: Metadata = { title: 'Crops | HarvestGo' };

export default function CropsPage() {
  return (
    <RoleGate role="general_manager">
      <CropsManager />
    </RoleGate>
  );
}