import type { Metadata } from 'next';
import { HarvestManager } from '@/components/HarvestManager';

export const metadata: Metadata = { title: 'Harvests | HarvestGo' };

export default function HarvestsPage() {
  return <HarvestManager />;
}