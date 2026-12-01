import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_COOKIE, REFRESH_COOKIE } from '@harvestgo/shared';
import { AppShell } from '@/components/AppShell';
import { FarmSuppliesManager } from '@/components/FarmSuppliesManager';

export const metadata: Metadata = { title: 'Farm Supplies | HarvestGo' };

export default async function FarmSuppliesPage() {
  const jar = await cookies();
  if (!jar.has(ACCESS_COOKIE) && !jar.has(REFRESH_COOKIE)) redirect('/login');
  return (
    <AppShell>
      <FarmSuppliesManager />
    </AppShell>
  );
}
