import type { Metadata } from 'next';
import { DocumentManager } from '@/components/DocumentManager';

export const metadata: Metadata = { title: 'Documents | HarvestGo' };

export default function DocumentsPage() {
  return <DocumentManager />;
}