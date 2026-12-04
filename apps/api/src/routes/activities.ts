import { Router } from 'express';
import { createActivitySchema, listActivitiesQuery, updateActivitySchema } from '@harvestgo/shared';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';
import { parseQuery, validateBody } from '../middleware/validate.js';
import {
  archiveActivity, createActivity, getActivity, listActivities, unarchiveActivity, updateActivity,
} from '../services/activityService.js';
import { parseUuid } from '../utils/ids.js';

export function createActivitiesRouter() {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    res.json(await listActivities(req.auth!, parseQuery(listActivitiesQuery, req.query)));
  });

  router.get('/:id', async (req, res) => {
    res.json({ record: await getActivity(req.auth!, parseUuid(req.params.id, 'Activity')) });
  });

  router.post('/', validateBody(createActivitySchema), async (req, res) => {
    res.status(201).json({ record: await createActivity(req.auth!, req.body) });
  });

  // PUT = send the whole activity again (including its head-counts)
  router.put('/:id', validateBody(updateActivitySchema), async (req, res) => {
    res.json({ record: await updateActivity(req.auth!, parseUuid(req.params.id, 'Activity'), req.body) });
  });

  router.patch('/:id/archive', requireRole('general_manager'), async (req, res) => {
    res.json({ record: await archiveActivity(req.auth!, parseUuid(req.params.id, 'Activity')) });
  });

  router.patch('/:id/unarchive', requireRole('general_manager'), async (req, res) => {
    res.json({ record: await unarchiveActivity(req.auth!, parseUuid(req.params.id, 'Activity')) });
  });

  return router;
}