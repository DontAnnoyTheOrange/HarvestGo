import { z } from 'zod';

export const recordStatusSchema = z.enum(['active', 'archived']);
export type RecordStatus = z.infer<typeof recordStatusSchema>;

export const recordStatusFilterSchema = z.enum(['active', 'archived', 'all']).default('active');
export type RecordStatusFilter = z.infer<typeof recordStatusFilterSchema>;
