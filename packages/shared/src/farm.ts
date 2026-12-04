import { z } from 'zod';
import { recordStatusFilterSchema, recordStatusSchema } from './status.js';

// ---------------- Dates ----------------

/** Today's date in the Philippines, as YYYY-MM-DD. */
export function todayInManila(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/** True only for real calendar dates written as YYYY-MM-DD (so 2026-02-30 fails). */
export function isValidIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const dateSchema = z
  .string({ error: 'Enter a valid date.' })
  .refine(isValidIsoDate, { error: 'Enter a valid date.' })
  .refine((s) => s >= '2020-01-01', { error: 'That date is too far in the past.' });

const pastOrTodayDate = dateSchema.refine((s) => s <= todayInManila(), {
  error: 'The date cannot be in the future.',
});

// ---------------- Units ----------------
export const UNITS = ['kg', 'g', 'pcs'] as const;
export const unitSchema = z.enum(UNITS, { error: 'Choose a unit.' });
export type Unit = z.infer<typeof unitSchema>;
export const UNIT_LABELS: Record<Unit, string> = { kg: 'kg', g: 'g', pcs: 'pcs' };

// ---------------- Crops ----------------
export const cropCategorySchema = z.object({ id: z.number(), name: z.string() });
export type CropCategory = z.infer<typeof cropCategorySchema>;

export function normalizeCropName(name: string): string {
  const normalized = name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');
  return normalized === 'mushrooms' ? 'mushroom' : normalized;
}

const cropCategoryEntries: Record<string, readonly string[]> = {
  Fruits: [
    'Pineapple', 'Papaya', 'Banana', 'Guyabano', 'Rambutan', 'Mango',
    'Dragonfruit', 'Apple', 'Avocado', 'Calamansi', 'Coconut', 'Guava',
    'Jackfruit', 'Lanzones', 'Orange', 'Passion Fruit', 'Pomelo',
    'Strawberry', 'Watermelon',
  ],
  Vegetables: [
    'Talong', 'Pechay', 'Okra', 'Ampalaya', 'Pipino', 'Kalabasa', 'Kamatis',
    'Sitaw', 'Mushroom', 'Lettuce', 'Kale', 'Basil', 'Eggplant', 'Cabbage',
    'Cauliflower', 'Celery', 'Corn', 'Cucumber', 'Onion', 'Garlic', 'Spinach',
    'Squash', 'Tomato',
  ],
  'Root Crops': [
    'Ginger', 'Cassava', 'Carrot', 'Potato', 'Radish', 'Sweet Potato', 'Taro',
    'Turmeric', 'Yam',
  ],
  Rice: ['Rice'],
};

export const CROP_CATEGORY_BY_NAME: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(
    Object.entries(cropCategoryEntries).flatMap(([category, names]) =>
      names.map((name) => [normalizeCropName(name), category] as const),
    ),
  ),
);

export const cropSchema = z.object({
  id: z.string(),
  name: z.string(),
  isActive: z.boolean(),
  categoryId: z.number(),
  categoryName: z.string(),
});
export type Crop = z.infer<typeof cropSchema>;

const cropNameSchema = z
  .string()
  .trim()
  .transform((name) => name.replace(/\s+/g, ' '))
  .pipe(z.string()
  .min(1, { error: 'Enter the crop name.' })
  .max(80, { error: 'The name is too long (80 characters max).' }));

export const createCropSchema = z.object({
  categoryId: z.number({ error: 'Choose a category.' }).int().positive({ error: 'Choose a category.' }),
  name: cropNameSchema,
  confirmCategory: z.boolean().optional(),
});
export type CreateCropInput = z.infer<typeof createCropSchema>;

export const updateCropSchema = z
  .object({
    name: cropNameSchema.optional(),
    isActive: z.boolean().optional(),
    confirmCategory: z.boolean().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.name === undefined && value.isActive === undefined) {
      ctx.addIssue({ code: 'custom', message: 'Nothing to change.' });
    }
  });
export type UpdateCropInput = z.infer<typeof updateCropSchema>;

// ---------------- Harvest records ----------------
const quantitySchema = z
  .number({ error: 'Enter a number.' })
  .positive({ error: 'The amount must be more than 0.' })
  .max(999999.999, { error: 'That number is too large.' })
  .refine((n) => Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6, {
    error: 'Use at most 3 decimal places.',
  });

/** Blank notes become null so "no notes" is always stored the same way. */
const notesSchema = z
  .string()
  .trim()
  .max(1000, { error: 'Notes are too long (1000 characters max).' })
  .nullish()
  .transform((v) => (v ? v : null));

const harvestFields = z.object({
  cropId: z.uuid({ error: 'Choose a crop.' }),
  harvestDate: pastOrTodayDate,
  quantity: quantitySchema,
  unit: unitSchema,
  notes: notesSchema,
});

/** `confirmDuplicate` = "yes, I know a similar record exists, save anyway". */
export const createHarvestSchema = harvestFields.extend({ confirmDuplicate: z.boolean().optional() });
export type CreateHarvestInput = z.infer<typeof createHarvestSchema>;

export const updateHarvestSchema = harvestFields
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), { error: 'Nothing to change.' });
export type UpdateHarvestInput = z.infer<typeof updateHarvestSchema>;

export const HARVEST_SORTS = ['date_desc', 'date_asc', 'quantity_desc', 'quantity_asc'] as const;
export type HarvestSort = (typeof HARVEST_SORTS)[number];

/** What the list page may ask for. Page size is capped to keep things fast on slow connections. */
export const listHarvestsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(20),
  cropId: z.uuid().optional(),
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  status: recordStatusFilterSchema,
  sort: z.enum(HARVEST_SORTS).default('date_desc'),
});
export type ListHarvestsQuery = z.infer<typeof listHarvestsQuery>;

export const harvestRecordSchema = z.object({
  id: z.string(),
  status: recordStatusSchema,
  cropId: z.string(),
  linkedSalesQuantity: z.number().default(0),
  cropName: z.string(),
  categoryName: z.string(),
  harvestDate: z.string(),
  quantity: z.number(),
  unit: unitSchema,
  notes: z.string().nullable(),
  createdBy: z.string(),
  createdByName: z.string(),
  createdAt: z.string(),
});
export type HarvestRecord = z.infer<typeof harvestRecordSchema>;

export const harvestListSchema = z.object({
  records: z.array(harvestRecordSchema),
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
});
export type HarvestList = z.infer<typeof harvestListSchema>;

// ---------------- Crop requests ----------------
export const CROP_REQUEST_STATUSES = ['pending', 'approved', 'rejected'] as const;
export const cropRequestStatusSchema = z.enum(CROP_REQUEST_STATUSES);
export type CropRequestStatus = z.infer<typeof cropRequestStatusSchema>;

export const createCropRequestSchema = z.object({
  cropId: z.uuid({ error: 'Choose a crop.' }),
  quantity: quantitySchema,
  unit: unitSchema,
  reason: z.string().trim().max(500, { error: 'Keep the reason under 500 characters.' })
    .nullish().transform((value) => value || null),
});
export type CreateCropRequestInput = z.infer<typeof createCropRequestSchema>;

export const reviewCropRequestSchema = z.object({
  status: z.enum(['approved', 'rejected']),
});
export type ReviewCropRequestInput = z.infer<typeof reviewCropRequestSchema>;

export const cropRequestRecordSchema = z.object({
  id: z.string(),
  cropId: z.string(),
  cropName: z.string(),
  quantity: z.number(),
  unit: unitSchema,
  reason: z.string().nullable(),
  status: cropRequestStatusSchema,
  requestedBy: z.string(),
  requestedByName: z.string(),
  reviewedByName: z.string().nullable(),
  reviewedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type CropRequestRecord = z.infer<typeof cropRequestRecordSchema>;

export const cropRequestListSchema = z.object({ records: z.array(cropRequestRecordSchema) });
export type CropRequestList = z.infer<typeof cropRequestListSchema>;

export const cropStockRecordSchema = z.object({
  cropId: z.uuid(),
  cropName: z.string(),
  categoryName: z.string(),
  isActive: z.boolean(),
  availableGrams: z.number(),
  availablePieces: z.number(),
});
export type CropStockRecord = z.infer<typeof cropStockRecordSchema>;
export const cropStockListSchema = z.object({ records: z.array(cropStockRecordSchema) });
export type CropStockList = z.infer<typeof cropStockListSchema>;

// ---------------- Farm supplies ----------------
const supplyNameSchema = z.string().trim().min(1, { error: 'Enter a supply name.' })
  .max(100, { error: 'Supply names must be 100 characters or fewer.' });
const stockAmountSchema = z.number({ error: 'Enter a number.' }).min(0)
  .max(999999.999, { error: 'That number is too large.' })
  .refine((value) => Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-6, {
    error: 'Use at most 3 decimal places.',
  });

export const FARM_SUPPLY_UNITS = ['pcs', 'kg', 'g', 'L', 'ml', 'pack', 'other'] as const;
export const farmSupplyUnitSchema = z.preprocess((value) => {
  if (typeof value !== 'string') return value;
  const normalized = value.trim().toLocaleLowerCase('en');
  const aliases: Record<string, (typeof FARM_SUPPLY_UNITS)[number]> = {
    pc: 'pcs', pcs: 'pcs', piece: 'pcs', pieces: 'pcs',
    kg: 'kg', kilogram: 'kg', kilograms: 'kg',
    g: 'g', gram: 'g', grams: 'g',
    l: 'L', liter: 'L', liters: 'L', litre: 'L', litres: 'L',
    ml: 'ml', milliliter: 'ml', milliliters: 'ml', millilitre: 'ml', millilitres: 'ml',
    pack: 'pack', packs: 'pack', other: 'other',
  };
  return aliases[normalized] ?? value;
}, z.enum(FARM_SUPPLY_UNITS));
export type FarmSupplyUnit = z.infer<typeof farmSupplyUnitSchema>;

const nullableStockAmountSchema = stockAmountSchema.nullable().default(null);

export const createFarmSupplySchema = z.object({
  name: supplyNameSchema,
  unit: farmSupplyUnitSchema.nullable().default(null),
  lowStockThreshold: nullableStockAmountSchema,
});
export type CreateFarmSupplyInput = z.infer<typeof createFarmSupplySchema>;

export const updateFarmSupplySchema = z.object({
  name: supplyNameSchema.optional(),
  unit: farmSupplyUnitSchema.nullable().optional(),
  lowStockThreshold: stockAmountSchema.nullable().optional(),
  isActive: z.boolean().optional(),
}).refine((value) => Object.values(value).some((item) => item !== undefined), {
  error: 'Nothing to change.',
});
export type UpdateFarmSupplyInput = z.infer<typeof updateFarmSupplySchema>;

export const farmSupplyMovementSchema = z.object({
  type: z.enum(['restock', 'usage', 'adjustment']),
  quantity: quantitySchema,
  movementDate: pastOrTodayDate,
  reason: z.string().trim().min(1, { error: 'Enter a reason for this movement.' })
    .max(300, { error: 'Keep the reason under 300 characters.' }),
  adjustmentDirection: z.enum(['increase', 'decrease']).optional(),
  cropId: z.uuid().nullable().optional(),
  expenseId: z.uuid().nullable().optional(),
}).superRefine((value, ctx) => {
  if (value.type === 'adjustment' && value.adjustmentDirection === undefined) {
    ctx.addIssue({ code: 'custom', path: ['adjustmentDirection'], message: 'Choose whether to increase or decrease stock.' });
  }
  if (value.type !== 'adjustment' && value.adjustmentDirection !== undefined) {
    ctx.addIssue({ code: 'custom', path: ['adjustmentDirection'], message: 'Only adjustments have a direction.' });
  }
  if (value.cropId && value.type !== 'usage') {
    ctx.addIssue({ code: 'custom', path: ['cropId'], message: 'Link a crop only to a usage movement.' });
  }
  if (value.expenseId && value.type !== 'restock') {
    ctx.addIssue({ code: 'custom', path: ['expenseId'], message: 'Link an expense only to a restock.' });
  }
});
export type FarmSupplyMovementInput = z.infer<typeof farmSupplyMovementSchema>;

export const farmSupplyRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  quantity: z.number(),
  unit: z.string().nullable(),
  lowStockThreshold: z.number().nullable(),
  isActive: z.boolean(),
  createdAt: z.string(),
});
export type FarmSupplyRecord = z.infer<typeof farmSupplyRecordSchema>;

export const farmSupplyMovementRecordSchema = z.object({
  id: z.string(),
  supplyId: z.string(),
  supplyName: z.string(),
  type: z.enum(['restock', 'usage', 'adjustment']),
  adjustmentDirection: z.enum(['increase', 'decrease']).nullable(),
  quantity: z.number(),
  quantityAfter: z.number(),
  movementDate: z.string(),
  reason: z.string().nullable(),
  recordedByName: z.string(),
  recordedAt: z.string(),
  cropName: z.string().nullable(),
  expenseDescription: z.string().nullable(),
});
export type FarmSupplyMovementRecord = z.infer<typeof farmSupplyMovementRecordSchema>;

export const farmSupplyListSchema = z.object({
  supplies: z.array(farmSupplyRecordSchema),
  movements: z.array(farmSupplyMovementRecordSchema),
});
export type FarmSupplyList = z.infer<typeof farmSupplyListSchema>;

export const farmSupplyAlertListSchema = z.object({
  supplies: z.array(z.object({
    id: z.string(),
    name: z.string(),
    quantity: z.number(),
    unit: z.string().nullable(),
    lowStockThreshold: z.number(),
  })),
});
export type FarmSupplyAlertList = z.infer<typeof farmSupplyAlertListSchema>;