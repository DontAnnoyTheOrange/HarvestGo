import { Router } from 'express';
import { createCropRequestSchema, reviewCropRequestSchema } from '@harvestgo/shared';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';
import { validateBody } from '../middleware/validate.js';
import { createCropRequest, listCropRequests, listCropStock, reviewCropRequest } from '../services/cropRequestService.js';
import { parseUuid } from '../utils/ids.js';

export function createCropRequestsRouter() {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    res.json(await listCropRequests(req.auth!));
  });

  router.get('/stock', async (req, res) => {
    res.json(await listCropStock(req.auth!));
  });

  router.post('/', validateBody(createCropRequestSchema), async (req, res) => {
    res.status(201).json({ record: await createCropRequest(req.auth!, req.body) });
  });

  router.patch('/:id', requireRole('general_manager'), validateBody(reviewCropRequestSchema), async (req, res) => {
    res.json({ record: await reviewCropRequest(req.auth!, parseUuid(req.params.id, 'Crop request'), req.body.status) });
  });

  return router;
}
