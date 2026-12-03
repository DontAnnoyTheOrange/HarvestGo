import { describe, expect, it, vi } from 'vitest';
import { farmSupplyMovementSchema } from '@harvestgo/shared';
import { listFarmSupplies, recordFarmSupplyMovement } from './services/farmSupplyService.js';

const supplyId = 'c0d0e08e-bb22-4e16-a3db-081845555555';
const movementId = 'd0d0e08e-bb22-4e16-a3db-081845555555';
const movement = farmSupplyMovementSchema.parse({
  type: 'adjustment',
  quantity: 1,
  movementDate: '2026-12-01',
  reason: 'Physical count correction',
  adjustmentDirection: 'decrease',
});

function actor(role: 'general_manager' | 'administrative_staff', rpc = vi.fn()) {
  return {
    context: { userId: 'user-1', role, db: { rpc } } as never,
    rpc,
  };
}

function chain(result: unknown) {
  const c = new Proxy({}, {
    get: (_target, property) => property === 'then'
      ? (resolve: (value: unknown) => void) => resolve(result)
      : () => c,
  });
  return c;
}

describe('farm supply service', () => {
  it('keeps unset units and low-stock thresholds null when reading supplies', async () => {
    const from = vi.fn()
      .mockReturnValueOnce(chain({
        data: [{ id: supplyId, name: 'Seeds', quantity: '0', unit: null, low_stock_threshold: null, is_active: true, created_at: '2026-12-01' }],
        error: null,
      }))
      .mockReturnValueOnce(chain({ data: [], error: null }));
    const data = await listFarmSupplies({ db: { from } } as never);
    expect(data.supplies[0]).toMatchObject({ name: 'Seeds', unit: null, lowStockThreshold: null });
  });

  it('permits a GM adjustment and passes the direction and reason to the atomic RPC', async () => {
    const db = actor('general_manager', vi.fn().mockResolvedValue({ data: movementId, error: null }));
    await recordFarmSupplyMovement(db.context, supplyId, movement);
    expect(db.rpc).toHaveBeenCalledWith('record_farm_supply_movement', {
      p_supply_id: supplyId,
      p_movement_type: 'adjustment',
      p_quantity: 1,
      p_movement_date: '2026-12-01',
      p_reason: 'Physical count correction',
      p_crop_id: null,
      p_expense_id: null,
      p_adjustment_direction: 'decrease',
    });
  });

  it('rejects staff adjustments before calling the database', async () => {
    const db = actor('administrative_staff');
    await expect(recordFarmSupplyMovement(db.context, supplyId, movement))
      .rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it('maps database stock conflicts by SQLSTATE code', async () => {
    const db = actor('general_manager', vi.fn().mockResolvedValue({
      data: null,
      error: { code: 'HG461', message: 'INSUFFICIENT_SUPPLY_STOCK' },
    }));
    await expect(recordFarmSupplyMovement(db.context, supplyId, movement))
      .rejects.toMatchObject({ status: 409, code: 'INSUFFICIENT_STOCK' });
  });

  it('turns an unclassified RPC failure into a generic 503', async () => {
    const db = actor('general_manager', vi.fn().mockResolvedValue({
      data: null,
      error: { code: 'XX000', message: 'sensitive database detail' },
    }));
    await expect(recordFarmSupplyMovement(db.context, supplyId, movement))
      .rejects.toMatchObject({
        status: 503,
        message: 'The system is temporarily unavailable. Please try again soon.',
      });
  });
});
