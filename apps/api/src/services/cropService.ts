import { z } from 'zod';
import type { PostgrestError } from '@supabase/supabase-js';
import { CROP_CATEGORY_BY_NAME, normalizeCropName, type Crop, type CropCategory, type CreateCropInput, type UpdateCropInput } from '@harvestgo/shared';
import type { AuthContext } from '../types.js';
import { HttpError } from '../utils/errors.js';
import { throwDbError } from '../utils/dbErrors.js';

const CROP_SELECT = 'id, name, is_active, category_id, crop_categories(name)';
const nameOnly = z.object({ name: z.string() });
const cropRow = z.object({
  id: z.string(),
  name: z.string(),
  is_active: z.boolean(),
  category_id: z.number(),
  crop_categories: z.union([nameOnly, z.array(nameOnly)]).nullable(),
});
const duplicateRow = z.object({
  id: z.string(),
  name: z.string(),
  category_id: z.number(),
  crop_categories: z.union([nameOnly, z.array(nameOnly)]).nullable(),
});
const categoryRow = z.object({ id: z.number(), name: z.string() });

function toCrop(row: unknown): Crop {
  const r = cropRow.parse(row);
  const cat = Array.isArray(r.crop_categories) ? r.crop_categories[0] : r.crop_categories;
  return {
    id: r.id,
    name: r.name,
    isActive: r.is_active,
    categoryId: r.category_id,
    categoryName: cat?.name ?? '',
  };
}

function categoryDescription(category: string): string {
  if (category === 'Fruits') return 'a fruit';
  if (category === 'Vegetables') return 'a vegetable';
  if (category === 'Root Crops') return 'a root crop';
  return category.toLocaleLowerCase('en');
}

async function findDuplicates(actor: AuthContext, name: string, excludeId?: string) {
  const { data, error } = await actor.db
    .from('crops')
    .select('id,name,category_id,crop_categories(name)');
  if (error) throwDbError(error, 'Crops');
  return z.array(duplicateRow).parse(data ?? []).filter((row) =>
    row.id !== excludeId && normalizeCropName(row.name) === normalizeCropName(name));
}

function throwDuplicate(name: string, rows: z.infer<typeof duplicateRow>[]): never {
  const categories = [...new Set(rows.map((row) => {
    const category = Array.isArray(row.crop_categories) ? row.crop_categories[0] : row.crop_categories;
    return category?.name ?? 'an existing category';
  }))];
  const locations = categories.join(', ');
  const message = `${name} already exists in ${locations}.`;
  throw new HttpError(409, 'ALREADY_EXISTS', message, { name: [message] });
}

async function getCategory(actor: AuthContext, categoryId: number) {
  const { data, error } = await actor.db.from('crop_categories').select('id,name').eq('id', categoryId).maybeSingle();
  if (error) throwDbError(error, 'Crop category');
  const category = data ? categoryRow.parse(data) : null;
  if (!category) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Please correct the highlighted fields.', {
      categoryId: ['Choose a valid category.'],
    });
  }
  return category;
}

async function validateCropName(
  actor: AuthContext,
  name: string,
  categoryId: number,
  confirmCategory: boolean | undefined,
  excludeId?: string,
): Promise<void> {
  const category = await getCategory(actor, categoryId);
  const expectedCategory = CROP_CATEGORY_BY_NAME[normalizeCropName(name)];
  const details: Record<string, string[]> = {};
  if (expectedCategory && expectedCategory !== category.name) {
    const message = `${name} is ${categoryDescription(expectedCategory)}. Choose ${expectedCategory}.`;
    details.categoryId = [message];
  }
  const duplicates = await findDuplicates(actor, name, excludeId);
  if (duplicates.length > 0) {
    const categories = [...new Set(duplicates.map((row) => {
      const existingCategory = Array.isArray(row.crop_categories) ? row.crop_categories[0] : row.crop_categories;
      return existingCategory?.name ?? 'an existing category';
    }))];
    details.name = [`${name} already exists in ${categories.join(', ')}.`];
  }
  if (!expectedCategory && confirmCategory !== true) {
    const message = `Confirm that ${name} belongs in ${category.name}.`;
    details.categoryId = [message];
  }
  if (Object.keys(details).length > 0) {
    const hasDuplicate = duplicates.length > 0;
    throw new HttpError(
      hasDuplicate ? 409 : 400,
      hasDuplicate ? 'ALREADY_EXISTS' : 'VALIDATION_ERROR',
      hasDuplicate ? details.name?.[0] ?? `${name} already exists.` : 'Please correct the highlighted fields.',
      details,
    );
  }
}

async function throwTriggerDuplicate(actor: AuthContext, error: PostgrestError, name: string, excludeId?: string): Promise<never> {
  if (error.code !== 'HG460') throwDbError(error, 'That crop');
  const duplicates = await findDuplicates(actor, name, excludeId);
  if (duplicates.length > 0) throwDuplicate(name, duplicates);
  throw new HttpError(409, 'ALREADY_EXISTS', `${name} already exists.`, { name: [`${name} already exists.`] });
}

export async function listCategories(actor: AuthContext): Promise<CropCategory[]> {
  const { data, error } = await actor.db.from('crop_categories').select('id, name').order('sort_order');
  if (error) throwDbError(error, 'Crop categories');
  return z.array(z.object({ id: z.number(), name: z.string() })).parse(data);
}

export async function listCrops(actor: AuthContext, includeInactive: boolean): Promise<Crop[]> {
  let q = actor.db.from('crops').select(CROP_SELECT).order('category_id').order('name');
  if (!includeInactive) q = q.eq('is_active', true);
  const { data, error } = await q;
  if (error) throwDbError(error, 'Crops');
  return (data ?? []).map(toCrop);
}

export async function createCrop(actor: AuthContext, input: CreateCropInput): Promise<Crop> {
  await validateCropName(actor, input.name, input.categoryId, input.confirmCategory);
  const { data, error } = await actor.db
    .from('crops')
    .insert({
      category_id: input.categoryId,
      name: input.name,
    })
    .select(CROP_SELECT)
    .single();
  if (error) await throwTriggerDuplicate(actor, error, input.name);
  return toCrop(data);
}

export async function updateCrop(actor: AuthContext, id: string, patch: UpdateCropInput): Promise<Crop> {
  const { data: current, error: currentError } = await actor.db
    .from('crops').select('id,name,is_active,category_id').eq('id', id).maybeSingle();
  if (currentError) throwDbError(currentError, 'Crop');
  if (!current) throw new HttpError(404, 'NOT_FOUND', 'Crop not found.');

  if (patch.name !== undefined && patch.name !== current.name) {
    await validateCropName(actor, patch.name, current.category_id, patch.confirmCategory, id);
  } else if (patch.isActive === true && !current.is_active) {
    const duplicates = await findDuplicates(actor, current.name, id);
    if (duplicates.length > 0) throwDuplicate(current.name, duplicates);
  }

  const row: Record<string, unknown> = {};
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.isActive !== undefined) row.is_active = patch.isActive;

  const { data, error } = await actor.db.from('crops').update(row).eq('id', id).select(CROP_SELECT).maybeSingle();
  if (error) await throwTriggerDuplicate(actor, error, patch.name ?? current.name, id);
  if (!data) throw new HttpError(404, 'NOT_FOUND', 'Crop not found.');
  return toCrop(data);
}