import { describe, expect, it, vi } from 'vitest';
import { createCrop, updateCrop } from './services/cropService.js';

function chain(result: unknown) {
  const c = new Proxy({}, {
    get: (_target, property) => property === 'then'
      ? (resolve: (value: unknown) => void) => resolve(result)
      : () => c,
  });
  return c;
}

const cropId = 'c0d0e08e-bb22-4e16-a3db-081845555555';
const vegetables = { id: 2, name: 'Vegetables' };
const cropRow = {
  id: cropId,
  name: 'Amaranth',
  is_active: true,
  category_id: 2,
  crop_categories: { name: 'Vegetables' },
};

function actor(results: unknown[]) {
  const from = vi.fn();
  for (const result of results) from.mockReturnValueOnce(chain(result));
  return {
    context: { userId: 'gm-1', role: 'general_manager', db: { from } } as never,
    from,
  };
}

describe('crop category and duplicate validation', () => {
  it('rejects a known crop in a category with the wrong name', async () => {
    const db = actor([{ data: { id: 1, name: 'Rice' }, error: null }, { data: [], error: null }]);
    await expect(createCrop(db.context, { categoryId: 1, name: 'Dragonfruit' }))
      .rejects.toMatchObject({
        status: 400,
        details: { categoryId: ['Dragonfruit is a fruit. Choose Fruits.'] },
      });
    expect(db.from).toHaveBeenCalledTimes(2);
  });

  it('finds normalized duplicates across categories and gives a name field error', async () => {
    const db = actor([
      { data: vegetables, error: null },
      { data: [{
        id: 'existing',
        name: 'Mushroom',
        category_id: 2,
        crop_categories: { name: 'Vegetables' },
      }], error: null },
    ]);
    await expect(createCrop(db.context, { categoryId: 2, name: 'Mushrooms' }))
      .rejects.toMatchObject({
        status: 409,
        details: { name: ['Mushrooms already exists in Vegetables.'] },
      });
  });

  it('requires explicit category confirmation for unlisted crops', async () => {
    const db = actor([{ data: vegetables, error: null }, { data: [], error: null }]);
    await expect(createCrop(db.context, { categoryId: 2, name: 'Amaranth' }))
      .rejects.toMatchObject({
        status: 400,
        details: { categoryId: ['Confirm that Amaranth belongs in Vegetables.'] },
      });
    expect(db.from).toHaveBeenCalledTimes(2);
  });

  it('creates a confirmed unlisted crop without writing legacy manual inventory', async () => {
    const db = actor([
      { data: vegetables, error: null },
      { data: [], error: null },
      { data: cropRow, error: null },
    ]);
    const result = await createCrop(db.context, { categoryId: 2, name: 'Amaranth', confirmCategory: true });
    expect(result).toMatchObject({ name: 'Amaranth', categoryName: 'Vegetables' });
    expect(db.from).toHaveBeenNthCalledWith(3, 'crops');
  });

  it('validates renamed crops against duplicates in other categories', async () => {
    const db = actor([
      { data: { id: cropId, name: 'Amaranth', is_active: true, category_id: 2 }, error: null },
      { data: vegetables, error: null },
      { data: [{
        id: 'other',
        name: 'Mushroom',
        category_id: 6,
        crop_categories: { name: 'Others' },
      }], error: null },
    ]);
    await expect(updateCrop(db.context, cropId, { name: 'Mushrooms' }))
      .rejects.toMatchObject({ status: 409, details: { name: expect.any(Array) } });
  });
});
