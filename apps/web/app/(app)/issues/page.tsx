import type { Metadata } from 'next';
import { IssueManager } from '@/components/IssueManager';

export const metadata: Metadata = { title: 'Issues | HarvestGo' };

export default function IssuesPage() {
  return <IssueManager />;
}