import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCESS_COOKIE, CSRF_HEADER, CSRF_VALUE } from '@harvestgo/shared';

const fake = vi.hoisted(() => ({
  resolveSession: vi.fn(),
  createCrop: vi.fn(), listCategories: vi.fn(), listCrops: vi.fn(), updateCrop: vi.fn(),
  createCropRequest: vi.fn(), listCropRequests: vi.fn(), listCropStock: vi.fn(), reviewCropRequest: vi.fn(),
  createFarmSupply: vi.fn(), listFarmSupplies: vi.fn(), recordFarmSupplyMovement: vi.fn(), updateFarmSupply: vi.fn(),
  dashboardAnalytics: vi.fn(), dashboardLatestRecords: vi.fn(), dashboardSummary: vi.fn(), dashboardSupplyAlerts: vi.fn(),
}));

vi.mock('./services/authService.js', () => ({
  signIn: vi.fn(), resolveSession: fake.resolveSession, resolveAfterLogin: fake.resolveSession, refreshSession: vi.fn(),
}));
vi.mock('./services/cropService.js', () => ({
  createCrop: fake.createCrop, listCategories: fake.listCategories, listCrops: fake.listCrops, updateCrop: fake.updateCrop,
}));
vi.mock('./services/cropRequestService.js', () => ({
  createCropRequest: fake.createCropRequest,
  listCropRequests: fake.listCropRequests,
  listCropStock: fake.listCropStock,
  reviewCropRequest: fake.reviewCropRequest,
}));
vi.mock('./services/farmSupplyService.js', () => ({
  createFarmSupply: fake.createFarmSupply,
  listFarmSupplies: fake.listFarmSupplies,
  recordFarmSupplyMovement: fake.recordFarmSupplyMovement,
  updateFarmSupply: fake.updateFarmSupply,
}));
vi.mock('./services/dashboardService.js', () => ({
  dashboardAnalytics: fake.dashboardAnalytics,
  dashboardLatestRecords: fake.dashboardLatestRecords,
  dashboardSummary: fake.dashboardSummary,
  dashboardSupplyAlerts: fake.dashboardSupplyAlerts,
}));

import { createApp } from './app.js';
import { HttpError } from './utils/errors.js';

const base = { userId: 'user-1', email: 'user@farm.ph', fullName: 'Farm User', accessToken: 'token', db: {} };
const gm = { ...base, role: 'general_manager' };
const staff = { ...base, role: 'administrative_staff' };
const app = () => request(createApp());
const as = (test: request.Test, role: 'gm' | 'staff' = 'staff') =>
  test.set('Cookie', `${ACCESS_COOKIE}=${role}`).set(CSRF_HEADER, CSRF_VALUE);
const cropId = 'c0d0e08e-bb22-4e16-a3db-081845555555';
const recordId = 'd0d0e08e-bb22-4e16-a3db-081845555555';

beforeEach(() => {
  vi.clearAllMocks();
  fake.resolveSession.mockImplementation(async (token: string) => token === 'gm' ? gm : staff);
});

describe('crop inventory routes', () => {
  it('requires authentication and exposes stock to both roles', async () => {
    expect((await app().get('/api/v1/crop-requests/stock')).status).toBe(401);
    fake.listCropStock.mockResolvedValue({ records: [] });
    expect((await as(app().get('/api/v1/crop-requests/stock'))).status).toBe(200);
    expect((await as(app().get('/api/v1/crop-requests/stock'), 'gm')).status).toBe(200);
    expect(fake.listCropStock).toHaveBeenCalledTimes(2);
  });

  it('keeps crop creation GM-only and passes confirmation through validation', async () => {
    expect((await as(app().post('/api/v1/crops').send({ categoryId: 2, name: 'Amaranth', confirmCategory: true }))).status).toBe(403);
    expect(fake.createCrop).not.toHaveBeenCalled();
    fake.createCrop.mockResolvedValue({ id: cropId });
    const response = await as(app().post('/api/v1/crops').send({
      categoryId: 2, name: 'Amaranth', confirmCategory: true,
    }), 'gm');
    expect(response.status).toBe(201);
    expect(fake.createCrop).toHaveBeenCalledWith(gm, { categoryId: 2, name: 'Amaranth', confirmCategory: true });
  });

  it('validates crop request fields before the service is called', async () => {
    const response = await as(app().post('/api/v1/crop-requests').send({
      cropId, quantity: 0, unit: 'kg', reason: '',
    }));
    expect(response.status).toBe(400);
    expect(response.body.error.details.quantity).toBeDefined();
    expect(fake.createCropRequest).not.toHaveBeenCalled();
  });

  it('allows both roles to submit a valid crop request', async () => {
    fake.createCropRequest.mockResolvedValue({ id: recordId });
    const response = await as(app().post('/api/v1/crop-requests').send({
      cropId, quantity: 1.5, unit: 'kg', reason: 'Seedling use',
    }));
    expect(response.status).toBe(201);
    expect(fake.createCropRequest).toHaveBeenCalledWith(staff, {
      cropId, quantity: 1.5, unit: 'kg', reason: 'Seedling use',
    });
  });
});

describe('farm supply routes', () => {
  it('allows supply metadata changes only for the General Manager', async () => {
    const body = { name: 'Seeds', unit: null, lowStockThreshold: null };
    expect((await as(app().post('/api/v1/farm-supplies').send(body))).status).toBe(403);
    fake.createFarmSupply.mockResolvedValue({ id: recordId });
    const response = await as(app().post('/api/v1/farm-supplies').send(body), 'gm');
    expect(response.status).toBe(201);
    expect(fake.createFarmSupply).toHaveBeenCalledWith(gm, body);
  });

  it('requires a reason before submitting any movement', async () => {
    const response = await as(app().post(`/api/v1/farm-supplies/${recordId}/movements`).send({
      type: 'restock', quantity: 5, movementDate: '2026-12-01', reason: '',
    }));
    expect(response.status).toBe(400);
    expect(response.body.error.details.reason).toBeDefined();
    expect(fake.recordFarmSupplyMovement).not.toHaveBeenCalled();
  });

  it('returns the service permission error for a staff adjustment', async () => {
    fake.recordFarmSupplyMovement.mockRejectedValue(
      new HttpError(403, 'FORBIDDEN', 'Only the General Manager can make stock adjustments.'),
    );
    const response = await as(app().post(`/api/v1/farm-supplies/${recordId}/movements`).send({
      type: 'adjustment',
      quantity: 1,
      movementDate: '2026-12-01',
      reason: 'Physical count',
      adjustmentDirection: 'increase',
    }));
    expect(response.status).toBe(403);
    expect(fake.recordFarmSupplyMovement).toHaveBeenCalledWith(staff, recordId, expect.objectContaining({ type: 'adjustment' }));
  });
});

describe('dashboard supply alerts route', () => {
  it('returns the role-filtered alert service response to signed-in users', async () => {
    fake.dashboardSupplyAlerts.mockResolvedValue({ supplies: [] });
    const response = await as(app().get('/api/v1/dashboard/supply-alerts'));
    expect(response.status).toBe(200);
    expect(fake.dashboardSupplyAlerts).toHaveBeenCalledWith(staff);
  });
});
