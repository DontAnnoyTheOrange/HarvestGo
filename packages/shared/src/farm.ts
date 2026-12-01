import { z } from 'zod';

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

export const cropSchema = z.object({
  id: z.string(),
  name: z.string(),
  isActive: z.boolean(),
  categoryId: z.number(),
  categoryName: z.string(),
  inventoryQuantity: z.number().nullable(),
  inventoryUnit: unitSchema.nullable(),
});
export type Crop = z.infer<typeof cropSchema>;

const inventoryAmountSchema = z.number({ error: 'Enter a stock quantity or leave it blank.' })
  .min(0, { error: 'The stock quantity cannot be negative.' })
  .max(999999.999, { error: 'That stock quantity is too large.' })
  .refine((value) => Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-6, {
    error: 'Use at most 3 decimal places.',
  });

const cropNameSchema = z
  .string()
  .trim()
  .min(1, { error: 'Enter the crop name.' })
  .max(80, { error: 'The name is too long (80 characters max).' });

export const createCropSchema = z.object({
  categoryId: z.number({ error: 'Choose a category.' }).int().positive({ error: 'Choose a category.' }),
  name: cropNameSchema,
  inventoryQuantity: inventoryAmountSchema.nullable().default(null),
  inventoryUnit: unitSchema.nullable().default(null),
}).superRefine((value, ctx) => {
  if ((value.inventoryQuantity === null) !== (value.inventoryUnit === null)) {
    ctx.addIssue({ code: 'custom', path: ['inventoryUnit'], message: 'Choose a unit when tracking crop stock.' });
  }
});
export type CreateCropInput = z.infer<typeof createCropSchema>;

export const updateCropSchema = z
  .object({
    name: cropNameSchema.optional(),
    isActive: z.boolean().optional(),
    inventoryQuantity: inventoryAmountSchema.nullable().optional(),
    inventoryUnit: unitSchema.nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (Object.values(value).every((item) => item === undefined)) {
      ctx.addIssue({ code: 'custom', message: 'Nothing to change.' });
    }
    if ((value.inventoryQuantity !== undefined) !== (value.inventoryUnit !== undefined)) {
      ctx.addIssue({ code: 'custom', path: ['inventoryUnit'], message: 'Set both the stock quantity and unit, or clear both.' });
    } else if (value.inventoryQuantity !== undefined && (value.inventoryQuantity === null) !== (value.inventoryUnit === null)) {
      ctx.addIssue({ code: 'custom', path: ['inventoryUnit'], message: 'Choose a unit when tracking crop stock.' });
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
  sort: z.enum(HARVEST_SORTS).default('date_desc'),
});
export type ListHarvestsQuery = z.infer<typeof listHarvestsQuery>;

export const harvestRecordSchema = z.object({
  id: z.string(),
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

// ---------------- Farm supplies ----------------
const supplyNameSchema = z.string().trim().min(1, { error: 'Enter a supply name.' })
  .max(100, { error: 'Supply names must be 100 characters or fewer.' });
const stockAmountSchema = z.number({ error: 'Enter a number.' }).min(0)
  .max(999999.999, { error: 'That number is too large.' })
  .refine((value) => Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-6, {
    error: 'Use at most 3 decimal places.',
  });

export const createFarmSupplySchema = z.object({
  name: supplyNameSchema,
  unit: z.string().trim().min(1, { error: 'Enter a unit.' }).max(30),
  lowStockThreshold: stockAmountSchema,
});
export type CreateFarmSupplyInput = z.infer<typeof createFarmSupplySchema>;

export const updateFarmSupplySchema = z.object({
  name: supplyNameSchema.optional(),
  unit: z.string().trim().min(1).max(30).optional(),
  lowStockThreshold: stockAmountSchema.optional(),
  isActive: z.boolean().optional(),
}).refine((value) => Object.values(value).some((item) => item !== undefined), {
  error: 'Nothing to change.',
});
export type UpdateFarmSupplyInput = z.infer<typeof updateFarmSupplySchema>;

export const farmSupplyMovementSchema = z.object({
  type: z.enum(['restock', 'usage']),
  quantity: quantitySchema,
  movementDate: pastOrTodayDate,
  reason: z.string().trim().max(300, { error: 'Keep the note under 300 characters.' })
    .nullish().transform((value) => value || null),
});
export type FarmSupplyMovementInput = z.infer<typeof farmSupplyMovementSchema>;

export const farmSupplyRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  quantity: z.number(),
  unit: z.string(),
  lowStockThreshold: z.number(),
  isActive: z.boolean(),
  createdAt: z.string(),
});
export type FarmSupplyRecord = z.infer<typeof farmSupplyRecordSchema>;

export const farmSupplyMovementRecordSchema = z.object({
  id: z.string(),
  supplyId: z.string(),
  supplyName: z.string(),
  type: z.enum(['restock', 'usage']),
  quantity: z.number(),
  quantityAfter: z.number(),
  movementDate: z.string(),
  reason: z.string().nullable(),
  recordedByName: z.string(),
  recordedAt: z.string(),
});
export type FarmSupplyMovementRecord = z.infer<typeof farmSupplyMovementRecordSchema>;

export const farmSupplyListSchema = z.object({
  supplies: z.array(farmSupplyRecordSchema),
  movements: z.array(farmSupplyMovementRecordSchema),
});
export type FarmSupplyList = z.infer<typeof farmSupplyListSchema>;