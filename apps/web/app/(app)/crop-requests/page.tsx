import type { Metadata } from 'next';
import { CropRequestsManager } from '@/components/CropRequestsManager';

export const metadata: Metadata = { title: 'Crop Requests | HarvestGo' };

export default function CropRequestsPage() {
  return <CropRequestsManager />;
}
