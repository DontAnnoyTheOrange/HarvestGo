import { Router } from 'express';
import { createFarmSupplySchema, farmSupplyMovementSchema, updateFarmSupplySchema } from '@harvestgo/shared';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';
import { validateBody } from '../middleware/validate.js';
import {
  createFarmSupply, listFarmSupplies, recordFarmSupplyMovement, updateFarmSupply,
} from '../services/farmSupplyService.js';
import { parseUuid } from '../utils/ids.js';

export function createFarmSuppliesRouter() {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    res.json(await listFarmSupplies(req.auth!));
  });

  router.post('/', requireRole('general_manager'), validateBody(createFarmSupplySchema), async (req, res) => {
    res.status(201).json({ supply: await createFarmSupply(req.auth!, req.body) });
  });

  router.patch('/:id', requireRole('general_manager'), validateBody(updateFarmSupplySchema), async (req, res) => {
    res.json({ supply: await updateFarmSupply(req.auth!, parseUuid(req.params.id, 'Farm supply'), req.body) });
  });

  router.post('/:id/movements', validateBody(farmSupplyMovementSchema), async (req, res) => {
    res.status(201).json({
      movement: await recordFarmSupplyMovement(req.auth!, parseUuid(req.params.id, 'Farm supply'), req.body),
    });
  });

  return router;
}
