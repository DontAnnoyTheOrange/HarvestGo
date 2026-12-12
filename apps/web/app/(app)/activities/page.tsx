import type { Metadata } from 'next';
import { ActivityManager } from '@/components/ActivityManager';

export const metadata: Metadata = { title: 'Activities | HarvestGo' };

export default function ActivitiesPage() {
  return <ActivityManager />;
}