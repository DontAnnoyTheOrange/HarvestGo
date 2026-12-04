import { describe, expect, it, vi } from 'vitest';
import { listDocuments } from './services/documentService.js';
import { listExpenses } from './services/expenseService.js';
import { listHarvests } from './services/harvestService.js';
import { listIssues } from './services/issueService.js';
import { dashboardLatestRecords } from './services/dashboardService.js';
import { listReports } from './services/reportService.js';
import { listSales } from './services/saleService.js';

function fakeDb() {
  const selects: string[] = [];
  const response = { data: [], count: 0, error: null };
  let query: Record<string, unknown>;
  query = new Proxy({}, {
    get: (_target, property) => {
      if (property === 'then') return (resolve: (result: typeof response) => void) => resolve(response);
      if (property === 'select') return (select: string) => { selects.push(select); return query; };
      return () => query;
    },
  });
  return { db: { from: vi.fn(() => query) }, selects };
}

const actor = (db: unknown) => ({ userId: 'gm', role: 'general_manager', db }) as never;

describe('record profile embeds', () => {
  it('uses explicit creator/uploader foreign keys and no ambiguous bare profiles embed', async () => {
    const fake = fakeDb();
    const auth = actor(fake.db);
    const listQuery = { page: 1, pageSize: 20, status: 'active' as const, sort: 'date_desc' as const };

    await Promise.all([
      listHarvests(auth, listQuery),
      listSales(auth, listQuery),
      listExpenses(auth, listQuery),
      listIssues(auth, listQuery),
      listDocuments(auth, listQuery),
      listReports(auth, { page: 1, pageSize: 20, status: 'active' }),
      dashboardLatestRecords(auth),
    ]);

    expect(fake.selects.some((select) => /\bprofiles\s*\(/.test(select))).toBe(false);
    for (const foreignKey of [
      'harvest_records_created_by_fkey',
      'sales_records_created_by_fkey',
      'expenses_created_by_fkey',
      'operational_issues_created_by_fkey',
      'documents_uploaded_by_fkey',
      'reports_generated_by_fkey',
    ]) {
      expect(fake.selects.some((select) => select.includes(`profiles!${foreignKey}(full_name)`))).toBe(true);
    }
  });
});
