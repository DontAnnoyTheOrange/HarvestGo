import type { Metadata } from 'next';
import { ExpenseManager } from '@/components/ExpenseManager';

export const metadata: Metadata = { title: 'Expenses | HarvestGo' };

export default function ExpensesPage() {
  return <ExpenseManager />;
}