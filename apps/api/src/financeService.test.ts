import { describe, expect, it, vi } from 'vitest';
import { createExpense, updateExpense } from './services/expenseService.js';
import { createSale, unarchiveSale, updateSale } from './services/saleService.js';
import { dashboardAnalytics, dashboardLatestRecords, dashboardSummary, dashboardSupplyAlerts } from './services/dashboardService.js';

/** A pretend database call: any chain of .select().eq()... finally resolves to `result`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function chain(result: unknown): any {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const c: any = new Proxy({}, { get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res(result) : () => c) });
  return c;
}
function fakeDb(...answers: unknown[]) {
  const from = vi.fn();
  for (const a of answers) from.mockReturnValueOnce(chain(a));
  return { from };
}
const actor = (role: string, userId: string, db: unknown) => ({ userId, role, db }) as never;
const crop = '3f2a4d3e-6a52-4b52-9a4e-1c2d3e4f5a6b';
const embeds = { created_by: 'u1', created_at: '2026-06-10T00:00:00Z', crops: { name: 'Mushroom', crop_categories: { name: 'Vegetables' } }, profiles: { full_name: 'Staff Bee' } };
const okCrop = { data: { id: crop, is_active: true }, error: null };

const expenseIn = { cropId: crop, expenseDate: '2026-06-10', description: 'Substrate', amount: 198.25, quantity: null, unit: null };
const expenseRow = { id: 'e1', crop_id: crop, expense_date: '2026-06-10', description: 'Substrate', amount: '198.25', quantity: null, unit: null, ...embeds };
const saleIn = { cropId: crop, harvestId: null, saleDate: '2026-06-10', saleType: 'value_added', productName: 'Mushroom Chips', quantity: null, unit: null, amount: 3052.5 } as const;
const saleRow = { id: 's1', crop_id: crop, harvest_id: null, sale_date: '2026-06-10', sale_type: 'value_added', product_name: 'Mushroom Chips', quantity: null, unit: null, amount: 3052.5, ...embeds };

describe('expenses', () => {
  it('warns about a likely duplicate instead of saving', async () => {
    const db = fakeDb(okCrop, { data: [{ id: 'old' }], error: null });
    await expect(createExpense(actor('administrative_staff', 'u1', db), expenseIn)).rejects.toMatchObject({ status: 409, code: 'DUPLICATE_SUSPECTED' });
    expect(db.from).toHaveBeenCalledTimes(2);
  });
  it('saves after confirmation and reads amounts as numbers', async () => {
    const db = fakeDb(okCrop, { data: expenseRow, error: null });
    const rec = await createExpense(actor('administrative_staff', 'u1', db), { ...expenseIn, confirmDuplicate: true });
    expect(rec).toMatchObject({ amount: 198.25, cropName: 'Mushroom', categoryName: 'Vegetables', createdByName: 'Staff Bee' });
  });
  it('returns an optional purchased quantity and unit', async () => {
    const db = fakeDb(okCrop, {
      data: { ...expenseRow, quantity: '5.5', unit: 'kg' },
      error: null,
    });
    const rec = await createExpense(actor('administrative_staff', 'u1', db), {
      ...expenseIn, quantity: 5.5, unit: 'kg', confirmDuplicate: true,
    });
    expect(rec).toMatchObject({ quantity: 5.5, unit: 'kg' });
  });
  it('refuses a switched-off crop', async () => {
    const db = fakeDb({ data: { id: crop, is_active: false }, error: null });
    await expect(createExpense(actor('administrative_staff', 'u1', db), expenseIn)).rejects.toMatchObject({ status: 400 });
  });
  it("stops Staff editing someone else's expense before touching it", async () => {
    const db = fakeDb({ data: { id: 'e1', created_by: 'other', crop_id: crop }, error: null });
    await expect(updateExpense(actor('administrative_staff', 'u1', db), 'e1', expenseIn)).rejects.toMatchObject({ status: 403 });
    expect(db.from).toHaveBeenCalledTimes(1);
  });
  it('404 when editing something that is not there', async () => {
    await expect(updateExpense(actor('general_manager', 'gm', fakeDb({ data: null, error: null })), 'e1', expenseIn)).rejects.toMatchObject({ status: 404 });
  });
});

describe('sales', () => {
  it('warns about a duplicate sale', async () => {
    const db = fakeDb(okCrop, { data: [{ id: 'old' }], error: null });
    await expect(createSale(actor('administrative_staff', 'u1', db), saleIn)).rejects.toMatchObject({ status: 409 });
  });
  it('saves a value-added sale', async () => {
    const db = fakeDb(okCrop, { data: [], error: null }, { data: saleRow, error: null });
    const rec = await createSale(actor('administrative_staff', 'u1', db), saleIn);
    expect(rec).toMatchObject({ saleType: 'value_added', productName: 'Mushroom Chips', amount: 3052.5, quantity: null });
  });
  it('returns the harvest association for linked raw sales', async () => {
    const harvestId = 'c3b4e199-c140-48f0-81d0-cf9ff9d8bd10';
    const db = fakeDb(okCrop, {
      data: {
        ...saleRow, harvest_id: harvestId, sale_type: 'raw', product_name: null, quantity: 2, unit: 'kg',
      },
      error: null,
    });
    const rec = await createSale(actor('administrative_staff', 'u1', db), {
      ...saleIn, harvestId, saleType: 'raw', productName: null, quantity: 2, unit: 'kg', confirmDuplicate: true,
    });
    expect(rec).toMatchObject({ harvestId, quantity: 2, unit: 'kg' });
  });
  it('lets the Manager edit anyone, and Staff only their own', async () => {
    const mine = fakeDb({ data: { id: 's1', created_by: 'u1', crop_id: crop, archived_at: null }, error: null }, { data: saleRow, error: null });
    await expect(updateSale(actor('administrative_staff', 'u1', mine), 's1', saleIn)).resolves.toBeDefined();
    const theirs = fakeDb({ data: { id: 's1', created_by: 'other', crop_id: crop, archived_at: null }, error: null });
    await expect(updateSale(actor('administrative_staff', 'u1', theirs), 's1', saleIn)).rejects.toMatchObject({ status: 403 });
    const manager = fakeDb({ data: { id: 's1', created_by: 'other', crop_id: crop, archived_at: null }, error: null }, { data: saleRow, error: null });
    await expect(updateSale(actor('general_manager', 'gm', manager), 's1', saleIn)).resolves.toBeDefined();
  });

  it('explains when restoring a linked sale would over-link its harvest', async () => {
    const linked = { ...saleRow, harvest_id: 'h1', sale_type: 'raw', product_name: null, quantity: 5, unit: 'kg', archived_at: '2026-06-10T00:00:00Z' };
    const db = fakeDb(
      { data: linked, error: null },
      { data: null, error: { code: '23514', message: 'LINKED_HARVEST_QUANTITY_EXCEEDED' } },
    );
    await expect(unarchiveSale(actor('general_manager', 'gm', db), 's1')).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining('does not have enough quantity remaining'),
    });
  });
});

describe('dashboard totals', () => {
  const rpc = (data: unknown, error: unknown = null) => ({ rpc: vi.fn().mockResolvedValue({ data, error }) });

  it('builds the quarter, rounds, and adds raw + value-added for gross revenue', async () => {
    const db = rpc({ harvest_kg: '31.78600000000000000000', harvest_pcs: '45.000', harvest_records: 3, sales_raw: '4958.00', sales_value_added: '3052.50', expenses_total: '260.75' });
    const out = await dashboardSummary(actor('administrative_staff', 'u1', db), { year: 2026, quarter: 2 });
    expect(db.rpc).toHaveBeenCalledWith('dashboard_summary', { p_from: '2026-04-01', p_to: '2026-06-30' });
    expect(out).toEqual({
      period: { year: 2026, quarter: 2, from: '2026-04-01', to: '2026-06-30' },
      harvest: { totalKg: 31.786, totalPcs: 45, records: 3 },
      sales: { raw: 4958, valueAdded: 3052.5, total: 8010.5 },
      expenses: { total: 260.75 },
    });

  });

  describe('dashboard analytics', () => {
    it('aggregates chart series by month without mixing piece counts into kilograms', async () => {
      const db = fakeDb(
        { data: [
          { harvest_date: '2026-04-04', quantity: '1500', unit: 'g' },
          { harvest_date: '2026-04-11', quantity: '4', unit: 'kg' },
          { harvest_date: '2026-04-15', quantity: '8', unit: 'pcs' },
        ], error: null },
        { data: [
          { sale_date: '2026-04-12', sale_type: 'raw', amount: '100.50' },
          { sale_date: '2026-06-02', sale_type: 'value_added', amount: '50' },
        ], error: null },
        { data: [{ expense_date: '2026-05-03', amount: '20.25' }], error: null },
      );
      const out = await dashboardAnalytics(actor('administrative_staff', 'u1', db), { year: 2026, quarter: 2 });
      expect(out.harvestByMonth).toEqual([
        { month: '2026-04', kg: 5.5 },
        { month: '2026-05', kg: 0 },
        { month: '2026-06', kg: 0 },
      ]);
      expect(out.salesByMonth).toEqual([
        { month: '2026-04', amount: 100.5 },
        { month: '2026-05', amount: 0 },
        { month: '2026-06', amount: 50 },
      ]);
      expect(out.expensesByMonth[1]).toEqual({ month: '2026-05', amount: 20.25 });
      expect(out.salesMix).toEqual([
        { saleType: 'raw', amount: 100.5 },
        { saleType: 'value_added', amount: 50 },
      ]);
    });

    it('surfaces database failures instead of returning empty chart data', async () => {
      const db = fakeDb(
        { data: null, error: { code: '42501', message: 'permission denied' } },
        { data: [], error: null },
        { data: [], error: null },
      );
      await expect(dashboardAnalytics(actor('general_manager', 'gm', db), { year: 2026, quarter: 2 }))
        .rejects.toMatchObject({ status: 403 });
    });
  });

  it('handles an empty quarter', async () => {
    const db = rpc({ harvest_kg: 0, harvest_pcs: 0, harvest_records: 0, sales_raw: 0, sales_value_added: 0, expenses_total: 0 });
    const out = await dashboardSummary(actor('general_manager', 'gm', db), { year: 2025, quarter: 1 });
    expect(out.sales.total).toBe(0);
  });

  it('reports a database problem as unavailable instead of showing zeros', async () => {
    const db = rpc(null, { code: 'PGRST202', message: 'function not found' });
    await expect(dashboardSummary(actor('general_manager', 'gm', db), { year: 2026, quarter: 2 })).rejects.toMatchObject({ status: 503 });
  });
});

describe('dashboard latest records', () => {
  it('combines real records and keeps a failed source separate from successful sources', async () => {
    const db = fakeDb(
      { data: [{ id: 'h1', harvest_date: '2026-06-11', quantity: '5', unit: 'kg', crops: { name: 'Mushroom' }, profiles: { full_name: 'Bee' } }], error: null },
      { data: null, error: { code: '42501', message: 'permission denied' } },
      { data: [{ id: 'e1', expense_date: '2026-06-09', description: 'Substrate', amount: '12.5', crops: { name: 'Mushroom' }, profiles: { full_name: 'Bee' } }], error: null },
    );
    const result = await dashboardLatestRecords(actor('administrative_staff', 'u1', db));
    expect(result.records.map((record) => record.id)).toEqual(['h1', 'e1']);
    expect(result.records[0]).toMatchObject({ recordType: 'Harvest', description: 'Mushroom', quantity: 5, unit: 'kg', recordedBy: 'Bee' });
    expect(result.errors).toEqual({ harvests: null, sales: 'Could not load recent sales.', expenses: null });
  });
});

describe('dashboard farm supply alerts', () => {
  it('returns only active supplies at or below an explicitly set threshold', async () => {
    const db = fakeDb({
      data: [
        { id: 's1', name: 'Seeds', quantity: '2', unit: 'pack', low_stock_threshold: '5' },
        { id: 's2', name: 'Concoction', quantity: '7', unit: null, low_stock_threshold: '5' },
        { id: 's3', name: 'Rubberband', quantity: '0', unit: null, low_stock_threshold: null },
      ],
      error: null,
    });
    const result = await dashboardSupplyAlerts(actor('administrative_staff', 'u1', db));
    expect(result.supplies).toEqual([{
      id: 's1', name: 'Seeds', quantity: 2, unit: 'pack', lowStockThreshold: 5,
    }]);
  });

  it('surfaces database errors instead of showing an empty alert card', async () => {
    const db = fakeDb({ data: null, error: { code: '42501', message: 'permission denied' } });
    await expect(dashboardSupplyAlerts(actor('general_manager', 'gm', db)))
      .rejects.toMatchObject({ status: 403 });
  });
});