import { z } from 'zod';
import type {
  CreateFarmSupplyInput, FarmSupplyList, FarmSupplyMovementInput, FarmSupplyRecord, UpdateFarmSupplyInput,
} from '@harvestgo/shared';
import type { AuthContext } from '../types.js';
import { rpcResult, throwDbError } from '../utils/dbErrors.js';
import { HttpError, ServiceUnavailableError } from '../utils/errors.js';
import { oneOf } from '../utils/embeds.js';

const supplyRow = z.object({
  id: z.string(),
  name: z.string(),
  quantity: z.coerce.number(),
  unit: z.string().nullable(),
  low_stock_threshold: z.preprocess(
    (value) => value === null || value === undefined ? value : Number(value),
    z.number().nullable(),
  ),
  is_active: z.boolean(),
  created_at: z.string(),
});
const nameRow = z.object({ name: z.string() });
const profileRow = z.object({ full_name: z.string() });
const expenseRow = z.object({ description: z.string() });
const movementRow = z.object({
  id: z.string(),
  supply_id: z.string(),
  movement_type: z.enum(['restock', 'usage', 'adjustment']),
  adjustment_direction: z.enum(['increase', 'decrease']).nullable(),
  quantity: z.coerce.number(),
  quantity_after: z.coerce.number(),
  movement_date: z.string(),
  reason: z.string().nullable(),
  recorded_at: z.string(),
  crop_id: z.string().nullable(),
  expense_id: z.string().nullable(),
  farm_supplies: z.union([nameRow, z.array(nameRow)]).nullable(),
  profiles: z.union([profileRow, z.array(profileRow)]).nullable(),
  crops: z.union([nameRow, z.array(nameRow)]).nullable(),
  expenses: z.union([expenseRow, z.array(expenseRow)]).nullable(),
});

function toSupply(raw: unknown): FarmSupplyRecord {
  const row = supplyRow.parse(raw);
  return {
    id: row.id,
    name: row.name,
    quantity: row.quantity,
    unit: row.unit,
    lowStockThreshold: row.low_stock_threshold,
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}

export async function listFarmSupplies(actor: AuthContext): Promise<FarmSupplyList> {
  const [supplies, movements] = await Promise.all([
    actor.db.from('farm_supplies').select('id,name,quantity,unit,low_stock_threshold,is_active,created_at')
      .eq('is_active', true).order('name'),
    actor.db.from('farm_supply_movements')
      .select('id,supply_id,movement_type,adjustment_direction,quantity,quantity_after,movement_date,reason,recorded_at,crop_id,expense_id,farm_supplies(name),profiles(full_name),crops(name),expenses(description)')
      .order('recorded_at', { ascending: false }).limit(25),
  ]);
  if (supplies.error) throwDbError(supplies.error, 'Farm supplies');
  if (movements.error) throwDbError(movements.error, 'Farm supply movements');

  return {
    supplies: (supplies.data ?? []).map(toSupply),
    movements: (movements.data ?? []).map((raw) => {
      const row = movementRow.parse(raw);
      return {
        id: row.id,
        supplyId: row.supply_id,
        supplyName: oneOf(row.farm_supplies)?.name ?? '(unknown supply)',
        type: row.movement_type,
        adjustmentDirection: row.adjustment_direction,
        quantity: row.quantity,
        quantityAfter: row.quantity_after,
        movementDate: row.movement_date,
        reason: row.reason,
        recordedByName: oneOf(row.profiles)?.full_name ?? '',
        recordedAt: row.recorded_at,
        cropName: oneOf(row.crops)?.name ?? null,
        expenseDescription: oneOf(row.expenses)?.description ?? null,
      };
    }),
  };
}

export async function createFarmSupply(actor: AuthContext, input: CreateFarmSupplyInput): Promise<FarmSupplyRecord> {
  const { data, error } = await actor.db.from('farm_supplies').insert({
    name: input.name,
    unit: input.unit,
    low_stock_threshold: input.lowStockThreshold,
    created_by: actor.userId,
  }).select('id,name,quantity,unit,low_stock_threshold,is_active,created_at').single();
  if (error) throwDbError(error, 'Farm supply');
  return toSupply(data);
}

export async function updateFarmSupply(
  actor: AuthContext,
  id: string,
  input: UpdateFarmSupplyInput,
): Promise<FarmSupplyRecord> {
  const patch: Record<string, unknown> = { updated_by: actor.userId };
  if (input.name !== undefined) patch.name = input.name;
  if (input.unit !== undefined) patch.unit = input.unit;
  if (input.lowStockThreshold !== undefined) patch.low_stock_threshold = input.lowStockThreshold;
  if (input.isActive !== undefined) patch.is_active = input.isActive;
  const { data, error } = await actor.db.from('farm_supplies').update(patch).eq('id', id)
    .select('id,name,quantity,unit,low_stock_threshold,is_active,created_at').maybeSingle();
  if (error) throwDbError(error, 'Farm supply');
  if (!data) throw new HttpError(404, 'NOT_FOUND', 'Farm supply not found.');
  return toSupply(data);
}

export async function recordFarmSupplyMovement(
  actor: AuthContext,
  id: string,
  input: FarmSupplyMovementInput,
) {
  if (input.type === 'adjustment' && actor.role !== 'general_manager') {
    throw new HttpError(403, 'FORBIDDEN', 'Only the General Manager can make stock adjustments.');
  }
  const movementId = await rpcResult(actor.db.rpc('record_farm_supply_movement', {
    p_supply_id: id,
    p_movement_type: input.type,
    p_quantity: input.quantity,
    p_movement_date: input.movementDate,
    p_reason: input.reason,
    p_crop_id: input.cropId ?? null,
    p_expense_id: input.expenseId ?? null,
    p_adjustment_direction: input.adjustmentDirection ?? null,
  }), 'Farm supply movement');
  const parsedId = z.string().uuid().safeParse(movementId);
  if (!parsedId.success) throw new ServiceUnavailableError('Farm supply movement returned an invalid record id.');
  return parsedId.data;
}
