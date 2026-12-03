import { describe, expect, it, vi } from 'vitest';
import { createCropRequest, reviewCropRequest } from './services/cropRequestService.js';

function chain(result: unknown) {
  const c = new Proxy({}, {
    get: (_target, property) => property === 'then'
      ? (resolve: (value: unknown) => void) => resolve(result)
      : () => c,
  });
  return c;
}

const requestId = 'c4b96a58-035f-468a-8fd5-834115d9c6e2';
const requestRow = {
  id: requestId,
  crop_id: 'crop-1',
  quantity: '2',
  unit: 'kg',
  reason: 'Seedling request',
  status: 'approved',
  requested_by: 'staff-1',
  reviewed_at: '2026-11-30T00:00:00Z',
  created_at: '2026-11-29T00:00:00Z',
  crops: { name: 'Mushroom' },
  requester: { full_name: 'Staff Bee' },
  reviewer: { full_name: 'Manager Green' },
};

function actor(rpcResponse: unknown) {
  const from = vi.fn().mockReturnValue(chain({ data: requestRow, error: null }));
  const rpc = vi.fn().mockResolvedValue(rpcResponse);
  return { context: { userId: 'manager-1', role: 'general_manager', db: { from, rpc } } as never, from, rpc };
}

describe('crop request reviews', () => {
  it('uses the atomic approval RPC and returns the updated request with profile names', async () => {
    const db = actor({ data: requestId, error: null });
    const result = await reviewCropRequest(db.context, requestId, 'approved');
    expect(db.rpc).toHaveBeenCalledWith('review_crop_request', {
      p_request_id: requestId,
      p_status: 'approved',
    });
    expect(result).toMatchObject({
      cropName: 'Mushroom',
      requestedByName: 'Staff Bee',
      reviewedByName: 'Manager Green',
      status: 'approved',
    });
  });

  it('keeps an insufficient-stock approval pending and returns a conflict', async () => {
    const db = actor({ data: null, error: { code: 'HG422', message: 'INSUFFICIENT_CROP_STOCK' } });
    await expect(reviewCropRequest(db.context, requestId, 'approved'))
      .rejects.toMatchObject({ status: 409, code: 'INSUFFICIENT_STOCK' });
    expect(db.from).not.toHaveBeenCalled();
  });

  it('reports a request that no longer exists', async () => {
    const db = actor({ data: null, error: { code: 'HG404', message: 'REQUEST_NOT_FOUND' } });
    await expect(reviewCropRequest(db.context, requestId, 'rejected'))
      .rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });
});

describe('crop request stock checks', () => {
  const cropId = 'c0d0e08e-bb22-4e16-a3db-081845555555';
  const stockRows = [
    { crop_id: cropId, crop_name: 'Kamatis', category_name: 'Vegetables', is_active: true, stock_type: 'weight', available_quantity: 12500 },
    { crop_id: cropId, crop_name: 'Kamatis', category_name: 'Vegetables', is_active: true, stock_type: 'pieces', available_quantity: 0 },
  ];

  function createActor(stock: unknown[]) {
    const from = vi.fn()
      .mockReturnValueOnce(chain({ data: { id: cropId, is_active: true }, error: null }))
      .mockReturnValueOnce(chain({ data: stock, error: null }))
      .mockReturnValueOnce(chain({ data: { ...requestRow, crop_id: cropId, cropName: 'Kamatis' }, error: null }));
    return {
      context: { userId: 'staff-1', role: 'administrative_staff', db: { from } } as never,
      from,
    };
  }

  it('converts the weight balance to the requested unit before allowing a request', async () => {
    const db = createActor(stockRows);
    await createCropRequest(db.context, { cropId, quantity: 12.5, unit: 'kg', reason: null });
    expect(db.from).toHaveBeenCalledTimes(3);
    expect(db.from).toHaveBeenLastCalledWith('crop_requests');
  });

  it('returns a quantity field error when the requested unit has insufficient stock', async () => {
    const db = createActor(stockRows);
    await expect(createCropRequest(db.context, { cropId, quantity: 13000, unit: 'g', reason: null }))
      .rejects.toMatchObject({
        status: 400,
        details: { quantity: ['Only 12,500 g of Kamatis is available.'] },
      });
    expect(db.from).toHaveBeenCalledTimes(2);
  });
});
