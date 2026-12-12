import { Router } from 'express';
import { createExpenseSchema, listExpensesQuery, updateExpenseSchema } from '@harvestgo/shared';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';
import { parseQuery, validateBody } from '../middleware/validate.js';
import { archiveExpense, createExpense, listExpenses, unarchiveExpense, updateExpense } from '../services/expenseService.js';
import { parseUuid } from '../utils/ids.js';

export function createExpensesRouter() {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    res.json(await listExpenses(req.auth!, parseQuery(listExpensesQuery, req.query)));
  });

  router.post('/', validateBody(createExpenseSchema), async (req, res) => {
    res.status(201).json({ record: await createExpense(req.auth!, req.body) });
  });

  // PUT = send the whole record again (edit form)
  router.put('/:id', validateBody(updateExpenseSchema), async (req, res) => {
    res.json({ record: await updateExpense(req.auth!, parseUuid(req.params.id, 'Expense'), req.body) });
  });

  router.patch('/:id/archive', requireRole('general_manager'), async (req, res) => {
    res.json({ record: await archiveExpense(req.auth!, parseUuid(req.params.id, 'Expense')) });
  });

  router.patch('/:id/unarchive', requireRole('general_manager'), async (req, res) => {
    res.json({ record: await unarchiveExpense(req.auth!, parseUuid(req.params.id, 'Expense')) });
  });

  return router;
}