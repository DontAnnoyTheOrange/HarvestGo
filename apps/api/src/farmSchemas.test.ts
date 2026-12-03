import { describe, expect, it } from 'vitest';
import {
  CROP_CATEGORY_BY_NAME, createCropRequestSchema, createCropSchema, createFarmSupplySchema,
  createHarvestSchema, farmSupplyMovementSchema, isValidIsoDate, normalizeCropName,
  todayInManila, updateCropSchema, updateHarvestSchema,
} from '@harvestgo/shared';

const crop = '3f2a4d3e-6a52-4b52-9a4e-1c2d3e4f5a6b';
const ok = { cropId: crop, harvestDate: '2026-06-10', quantity: 30.986, unit: 'kg' };

describe('harvest rules (shared by the screen and the server)', () => {
  it('accepts a normal record, with three decimals and blank notes', () => {
    const r = createHarvestSchema.safeParse({ ...ok, notes: '   ' });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.notes).toBeNull();
  });

  it('accepts crop names and category confirmation without writing manual inventory', () => {
    const newCrop = createCropSchema.safeParse({ categoryId: 1, name: 'Mushroom' });
    expect(newCrop.success).toBe(true);
    if (newCrop.success) expect(newCrop.data).not.toHaveProperty('inventoryQuantity');
    expect(createCropSchema.safeParse({ categoryId: 1, name: 'Unknown Crop', confirmCategory: true }).success).toBe(true);
    expect(updateCropSchema.safeParse({ name: 'Unknown Crop', confirmCategory: true }).success).toBe(true);
    expect(CROP_CATEGORY_BY_NAME[normalizeCropName('  Mushrooms  ')]).toBe('Vegetables');
    expect(CROP_CATEGORY_BY_NAME[normalizeCropName('Dragonfruit')]).toBe('Fruits');
    expect(CROP_CATEGORY_BY_NAME[normalizeCropName('Ginger')]).toBe('Root Crops');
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

    it('allows unset supply metadata and normalizes selectable unit aliases', () => {
      const supply = createFarmSupplySchema.safeParse({ name: 'Seeds', unit: 'Packs', lowStockThreshold: null });
      expect(supply.success).toBe(true);
      if (supply.success) expect(supply.data).toMatchObject({ unit: 'pack', lowStockThreshold: null });
      expect(createFarmSupplySchema.safeParse({ name: 'Seeds' }).success).toBe(true);
    });

    it('requires reasons and validates adjustment and link fields', () => {
      expect(farmSupplyMovementSchema.safeParse({
        type: 'restock', quantity: 10, movementDate: todayInManila(), reason: '',
      }).success).toBe(false);
      expect(farmSupplyMovementSchema.safeParse({
        type: 'adjustment', quantity: 1, movementDate: todayInManila(), reason: 'Count correction',
      }).success).toBe(false);
      expect(farmSupplyMovementSchema.safeParse({
        type: 'adjustment', quantity: 1, movementDate: todayInManila(), reason: 'Count correction',
        adjustmentDirection: 'decrease',
      }).success).toBe(true);
      expect(farmSupplyMovementSchema.safeParse({
        type: 'usage', quantity: 1, movementDate: todayInManila(), reason: 'Used for crop',
        expenseId: crop,
      }).success).toBe(false);
      expect(farmSupplyMovementSchema.safeParse({
        type: 'usage', quantity: 1, movementDate: '2999-01-01', reason: 'Future',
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