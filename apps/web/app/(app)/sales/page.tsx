import type { Metadata } from 'next';
import { SaleManager } from '@/components/SaleManager';

export const metadata: Metadata = { title: 'Sales | HarvestGo' };

export default function SalesPage() {
  return <SaleManager />;
}