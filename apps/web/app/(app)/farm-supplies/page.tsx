import type { Metadata } from 'next';
import { FarmSuppliesManager } from '@/components/FarmSuppliesManager';

export const metadata: Metadata = { title: 'Farm Supplies | HarvestGo' };

export default function FarmSuppliesPage() {
  return <FarmSuppliesManager />;
}
