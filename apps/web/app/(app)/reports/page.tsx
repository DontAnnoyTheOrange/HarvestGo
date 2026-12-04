import type { Metadata } from 'next';
import { ReportManager } from '@/components/ReportManager';

export const metadata: Metadata = { title: 'Reports | HarvestGo' };

export default function ReportsPage() {
  return <ReportManager />;
}