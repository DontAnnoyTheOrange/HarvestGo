import { Router } from 'express';
import { createHarvestSchema, listHarvestsQuery, updateHarvestSchema } from '@harvestgo/shared';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';
import { parseQuery, validateBody } from '../middleware/validate.js';
import { archiveHarvest, createHarvest, getHarvest, listHarvests, unarchiveHarvest, updateHarvest } from '../services/harvestService.js';
import { parseUuid } from '../utils/ids.js';

export function createHarvestsRouter() {
  const router = Router();
  router.use(requireAuth); // everything here needs a login

  router.get('/', async (req, res) => {
    res.json(await listHarvests(req.auth!, parseQuery(listHarvestsQuery, req.query)));
  });

  router.get('/:id', async (req, res) => {
    res.json({ record: await getHarvest(req.auth!, parseUuid(req.params.id, 'Harvest record')) });
  });

  router.post('/', validateBody(createHarvestSchema), async (req, res) => {
    res.status(201).json({ record: await createHarvest(req.auth!, req.body) });
  });

  router.patch('/:id', validateBody(updateHarvestSchema), async (req, res) => {
    res.json({ record: await updateHarvest(req.auth!, parseUuid(req.params.id, 'Harvest record'), req.body) });
  });

  router.patch('/:id/archive', requireRole('general_manager'), async (req, res) => {
    res.json({ record: await archiveHarvest(req.auth!, parseUuid(req.params.id, 'Harvest record')) });
  });

  router.patch('/:id/unarchive', requireRole('general_manager'), async (req, res) => {
    res.json({ record: await unarchiveHarvest(req.auth!, parseUuid(req.params.id, 'Harvest record')) });
  });

  return router;
}