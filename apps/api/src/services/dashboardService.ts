import { z } from 'zod';
import {
  currentQuarterInManila,
  quarterRange,
  saleTypeSchema,
  unitSchema,
  type DashboardAnalytics,
  type DashboardLatestRecords,
  type DashboardSummary,
  type FarmSupplyAlertList,
} from '@harvestgo/shared';
import type { AuthContext } from '../types.js';
import { throwDbError } from '../utils/dbErrors.js';

const totals = z.object({
  harvest_kg: z.coerce.number(),
  harvest_pcs: z.coerce.number(),
  harvest_records: z.coerce.number(),
  sales_raw: z.coerce.number(),
  sales_value_added: z.coerce.number(),
  expenses_total: z.coerce.number(),
});

const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const harvestRows = z.array(z.object({
  harvest_date: date,
  quantity: z.coerce.number(),
  unit: unitSchema,
}));
const saleRows = z.array(z.object({
  sale_date: date,
  sale_type: saleTypeSchema,
  amount: z.coerce.number(),
}));
const expenseRows = z.array(z.object({
  expense_date: date,
  amount: z.coerce.number(),
}));
const farmSupplyRows = z.array(z.object({
  id: z.string(),
  name: z.string(),
  quantity: z.coerce.number(),
  unit: z.string().nullable(),
  low_stock_threshold: z.preprocess(
    (value) => value === null || value === undefined ? value : Number(value),
    z.number().nullable(),
  ),
}));
const profileEmbed = z.object({ full_name: z.string() });
const cropEmbed = z.object({ name: z.string() });
const embed = <T extends z.ZodType>(schema: T) => z.union([schema, z.array(schema)]).nullable();
const one = <T>(value: T | T[] | null | undefined): T | undefined =>
  Array.isArray(value) ? value[0] : value ?? undefined;
const latestHarvestRows = z.array(z.object({
  id: z.string(), harvest_date: date, quantity: z.coerce.number(), unit: unitSchema,
  crops: embed(cropEmbed), profiles: embed(profileEmbed),
}));
const latestSaleRows = z.array(z.object({
  id: z.string(), sale_date: date, sale_type: saleTypeSchema, product_name: z.string().nullable(),
  quantity: z.coerce.number().nullable(), unit: unitSchema.nullable(), amount: z.coerce.number(),
  crops: embed(cropEmbed), profiles: embed(profileEmbed),
}));
const latestExpenseRows = z.array(z.object({
  id: z.string(), expense_date: date, description: z.string(), amount: z.coerce.number(),
  crops: embed(cropEmbed), profiles: embed(profileEmbed),
}));
type DashboardQueryResult = { data: unknown; error: { code?: string; message?: string } | null };
async function safeDashboardQuery(query: PromiseLike<DashboardQueryResult>): Promise<DashboardQueryResult> {
  try {
    return await query;
  } catch (error) {
    return {
      data: null,
      error: { code: 'NETWORK', message: error instanceof Error ? error.message : String(error) },
    };
  }
}

/** Adds up one quarter. The adding happens inside the database (as the logged-in person, so the security rules apply). */
export async function dashboardSummary(
  actor: AuthContext,
  query: { year?: number; quarter?: number },
): Promise<DashboardSummary> {
  const now = currentQuarterInManila();
  const year = query.year ?? now.year;
  const quarter = query.quarter ?? now.quarter;
  const { from, to } = quarterRange(year, quarter);

  const { data, error } = await actor.db.rpc('dashboard_summary', { p_from: from, p_to: to });
  if (error) throwDbError(error, 'Dashboard totals');
  const t = totals.parse(data);

  return {
    period: { year, quarter, from, to },
    harvest: { totalKg: round(t.harvest_kg, 3), totalPcs: round(t.harvest_pcs, 3), records: t.harvest_records },
    sales: {
      raw: round(t.sales_raw, 2),
      valueAdded: round(t.sales_value_added, 2),
      total: round(t.sales_raw + t.sales_value_added, 2), // gross revenue = raw + value-added (SRS 1.5)
    },
    expenses: { total: round(t.expenses_total, 2) },
  };
}

/** Returns chart series from records visible to the signed-in user through RLS. */
export async function dashboardAnalytics(
  actor: AuthContext,
  query: { year?: number; quarter?: number },
): Promise<DashboardAnalytics> {
  const now = currentQuarterInManila();
  const year = query.year ?? now.year;
  const quarter = query.quarter ?? now.quarter;
  const { from, to } = quarterRange(year, quarter);

  const [harvestResult, salesResult, expenseResult] = await Promise.all([
    actor.db.from('harvest_records').select('harvest_date, quantity, unit')
      .gte('harvest_date', from).lte('harvest_date', to).is('archived_at', null),
    actor.db.from('sales_records').select('sale_date, sale_type, amount')
      .gte('sale_date', from).lte('sale_date', to).is('archived_at', null),
    actor.db.from('expenses').select('expense_date, amount')
      .gte('expense_date', from).lte('expense_date', to).is('archived_at', null),
  ]);
  if (harvestResult.error) throwDbError(harvestResult.error, 'Dashboard harvest chart');
  if (salesResult.error) throwDbError(salesResult.error, 'Dashboard sales chart');
  if (expenseResult.error) throwDbError(expenseResult.error, 'Dashboard expense chart');

  const harvest = harvestRows.parse(harvestResult.data);
  const sales = saleRows.parse(salesResult.data);
  const expenses = expenseRows.parse(expenseResult.data);
  const monthKeys = Array.from({ length: 3 }, (_, index) => {
    const month = (quarter - 1) * 3 + index + 1;
    return `${year}-${String(month).padStart(2, '0')}`;
  });
  const totals = new Map(monthKeys.map((month) => [month, { harvestKg: 0, sales: 0, expenses: 0 }]));
  const salesMix = { raw: 0, value_added: 0 };

  for (const row of harvest) {
    const month = totals.get(row.harvest_date.slice(0, 7));
    if (month && row.unit !== 'pcs') month.harvestKg += row.unit === 'g' ? row.quantity / 1000 : row.quantity;
  }
  for (const row of sales) {
    const month = totals.get(row.sale_date.slice(0, 7));
    if (month) month.sales += row.amount;
    salesMix[row.sale_type] += row.amount;
  }
  for (const row of expenses) {
    const month = totals.get(row.expense_date.slice(0, 7));
    if (month) month.expenses += row.amount;
  }

  const periods = monthKeys.map((month) => ({ month, ...totals.get(month)! }));
  return {
    period: { year, quarter, from, to },
    harvestByMonth: periods.map(({ month, harvestKg }) => ({ month, kg: round(harvestKg, 3) })),
    salesByMonth: periods.map(({ month, sales: amount }) => ({ month, amount: round(amount, 2) })),
    expensesByMonth: periods.map(({ month, expenses: amount }) => ({ month, amount: round(amount, 2) })),
    salesMix: [
      { saleType: 'raw', amount: round(salesMix.raw, 2) },
      { saleType: 'value_added', amount: round(salesMix.value_added, 2) },
    ],
  };
}

/** Loads latest records using columns already present in the core schema. */
export async function dashboardLatestRecords(actor: AuthContext): Promise<DashboardLatestRecords> {
  const [harvestResult, salesResult, expenseResult] = await Promise.all([
    safeDashboardQuery(actor.db.from('harvest_records')
      .select('id, harvest_date, quantity, unit, crops(name), profiles!harvest_records_created_by_fkey(full_name)')
      .order('harvest_date', { ascending: false }).order('created_at', { ascending: false }).limit(5).is('archived_at', null)),
    safeDashboardQuery(actor.db.from('sales_records')
      .select('id, sale_date, sale_type, product_name, quantity, unit, amount, crops(name), profiles!sales_records_created_by_fkey(full_name)')
      .order('sale_date', { ascending: false }).order('created_at', { ascending: false }).limit(5).is('archived_at', null)),
    safeDashboardQuery(actor.db.from('expenses')
      .select('id, expense_date, description, amount, crops(name), profiles!expenses_created_by_fkey(full_name)')
      .order('expense_date', { ascending: false }).order('created_at', { ascending: false }).limit(5).is('archived_at', null)),
  ]);

  const errors = { harvests: null as string | null, sales: null as string | null, expenses: null as string | null };
  const parseSection = <T,>(
    key: keyof typeof errors,
    title: string,
    result: { data: unknown; error: { code?: string; message?: string } | null },
    parse: (value: unknown) => T[],
  ): T[] => {
    try {
      if (result.error) throw result.error;
      return parse(result.data);
    } catch (error) {
      const details = error instanceof Error ? error.message : String(error);
      console.error(`[dashboard] latest ${title} failed:`, details);
      errors[key] = `Could not load recent ${title}.`;
      return [];
    }
  };

  const harvests = parseSection('harvests', 'harvests', harvestResult, (value) => latestHarvestRows.parse(value).map((row) => ({
    id: row.id, recordType: 'Harvest' as const, description: row.crops ? one(row.crops)?.name ?? 'Harvest record' : 'Harvest record',
    date: row.harvest_date, recordedBy: one(row.profiles)?.full_name ?? 'Not available', status: null,
    quantity: row.quantity, unit: row.unit, amount: null,
  })));
  const sales = parseSection('sales', 'sales', salesResult, (value) => latestSaleRows.parse(value).map((row) => ({
    id: row.id, recordType: 'Sale' as const,
    description: `${row.product_name ?? (one(row.crops)?.name ?? 'Sale')}${row.sale_type === 'value_added' ? ' (value-added)' : ' (raw produce)'}`,
    date: row.sale_date, recordedBy: one(row.profiles)?.full_name ?? 'Not available', status: null,
    quantity: row.quantity, unit: row.unit, amount: row.amount,
  })));
  const expenses = parseSection('expenses', 'expenses', expenseResult, (value) => latestExpenseRows.parse(value).map((row) => ({
    id: row.id, recordType: 'Expense' as const,
    description: `${row.description}${one(row.crops)?.name ? ` — ${one(row.crops)?.name}` : ''}`,
    date: row.expense_date, recordedBy: one(row.profiles)?.full_name ?? 'Not available', status: null,
    quantity: null, unit: null, amount: row.amount,
  })));

  const records = [...harvests, ...sales, ...expenses].sort((a, b) => b.date.localeCompare(a.date));
  return { records, errors };
}

/** Returns threshold-based alerts using supplies visible to the signed-in user through RLS. */
export async function dashboardSupplyAlerts(actor: AuthContext): Promise<FarmSupplyAlertList> {
  const { data, error } = await actor.db.from('farm_supplies')
    .select('id,name,quantity,unit,low_stock_threshold')
    .eq('is_active', true)
    .not('low_stock_threshold', 'is', null)
    .order('quantity');
  if (error) throwDbError(error, 'Farm supply alerts');

  const rows = farmSupplyRows.parse(data ?? []);
  return {
    supplies: rows.flatMap((row) => {
      const threshold = row.low_stock_threshold;
      if (threshold === null || row.quantity > threshold) return [];
      return [{
        id: row.id,
        name: row.name,
        quantity: row.quantity,
        unit: row.unit,
        lowStockThreshold: threshold,
      }];
    }),
  };
}