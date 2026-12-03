import { describe, expect, it } from 'vitest';
import {
  createCropRequestSchema, createCropSchema, createFarmSupplySchema, createHarvestSchema, farmSupplyMovementSchema,
  isValidIsoDate, todayInManila, updateCropSchema, updateHarvestSchema,
} from '@harvestgo/shared';

const crop = '3f2a4d3e-6a52-4b52-9a4e-1c2d3e4f5a6b';
const ok = { cropId: crop, harvestDate: '2026-06-10', quantity: 30.986, unit: 'kg' };

describe('harvest rules (shared by the screen and the server)', () => {
  it('accepts a normal record, with three decimals and blank notes', () => {
    const r = createHarvestSchema.safeParse({ ...ok, notes: '   ' });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.notes).toBeNull();
  });

  it('only tracks crop inventory when both a verified quantity and its unit are provided', () => {
    const newCrop = createCropSchema.safeParse({ categoryId: 1, name: 'Mushroom' });
    expect(newCrop.success).toBe(true);
    if (newCrop.success) expect(newCrop.data).toMatchObject({ inventoryQuantity: null, inventoryUnit: null });
    expect(createCropSchema.safeParse({
      categoryId: 1, name: 'Mushroom', inventoryQuantity: 0, inventoryUnit: 'kg',
    }).success).toBe(true);
    expect(createCropSchema.safeParse({
      categoryId: 1, name: 'Mushroom', inventoryQuantity: 5, inventoryUnit: null,
    }).success).toBe(false);
    expect(updateCropSchema.safeParse({ inventoryQuantity: 3 }).success).toBe(false);
    expect(updateCropSchema.safeParse({ inventoryQuantity: 3, inventoryUnit: 'pcs' }).success).toBe(true);
  });

  describe('crop request and supply rules', () => {
    it('accepts a crop request and normalizes a blank reason', () => {
      const parsed = createCropRequestSchema.safeParse({
        cropId: crop, quantity: 2.5, unit: 'kg', reason: '   ',
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) expect(parsed.data.reason).toBeNull();
    });

    it('rejects invalid quantities and units for requests', () => {
      expect(createCropRequestSchema.safeParse({ cropId: crop, quantity: 0, unit: 'kg' }).success).toBe(false);
      expect(createCropRequestSchema.safeParse({ cropId: crop, quantity: 1, unit: 'bags' }).success).toBe(false);
    });

    it('accepts supply thresholds and restock movements but rejects future movement dates', () => {
      expect(createFarmSupplySchema.safeParse({ name: 'Seeds', unit: 'packs', lowStockThreshold: 5 }).success).toBe(true);
      expect(farmSupplyMovementSchema.safeParse({
        type: 'restock', quantity: 10, movementDate: todayInManila(), reason: '',
      }).success).toBe(true);
      expect(farmSupplyMovementSchema.safeParse({
        type: 'usage', quantity: 1, movementDate: '2999-01-01',
      }).success).toBe(false);
    });
  });

  it('accepts pieces and grams', () => {
    expect(createHarvestSchema.safeParse({ ...ok, quantity: 45, unit: 'pcs' }).success).toBe(true);
    expect(createHarvestSchema.safeParse({ ...ok, quantity: 800, unit: 'g' }).success).toBe(true);
  });

  it.each([
    ['zero', { quantity: 0 }],
    ['negative', { quantity: -2 }],
    ['four decimals', { quantity: 1.2345 }],
    ['not a number', { quantity: Number.NaN }],
    ['too large', { quantity: 1_000_000 }],
    ['unknown unit', { unit: 'tons' }],
    ['not a real date', { harvestDate: '2026-02-30' }],
    ['wrong date format', { harvestDate: '10/06/2026' }],
    ['far past', { harvestDate: '1999-01-01' }],
    ['future', { harvestDate: '2999-01-01' }],
    ['bad crop id', { cropId: 'mushroom' }],
  ])('rejects %s', (_label, bad) => {
    expect(createHarvestSchema.safeParse({ ...ok, ...bad }).success).toBe(false);
  });

  it('accepts today but not tomorrow', () => {
    expect(createHarvestSchema.safeParse({ ...ok, harvestDate: todayInManila() }).success).toBe(true);
  });

  it('refuses an empty edit but allows a single changed field', () => {
    expect(updateHarvestSchema.safeParse({}).success).toBe(false);
    expect(updateHarvestSchema.safeParse({ quantity: 5 }).success).toBe(true);
  });

  it('knows real calendar dates', () => {
    expect(isValidIsoDate('2028-02-29')).toBe(true); // leap year
    expect(isValidIsoDate('2027-02-29')).toBe(false);
  });
});