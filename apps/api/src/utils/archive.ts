import { z } from 'zod';
import type { PostgrestError } from '@supabase/supabase-js';
import type { AuthContext } from '../types.js';
import { throwDbError } from './dbErrors.js';
import { HttpError } from './errors.js';

type ArchiveTable =
  | 'harvest_records'
  | 'expenses'
  | 'sales_records'
  | 'operational_issues'
  | 'documents'
  | 'reports';

const archiveFields = z.object({
  archived_at: z.string().nullable(),
});

export function ensureRecordActive(archivedAt: string | null, label: string): void {
  if (archivedAt !== null) {
    throw new HttpError(409, 'RECORD_ARCHIVED', `Restore this ${label.toLowerCase()} before editing it.`);
  }
}

export async function setRecordArchived<T>(
  actor: AuthContext,
  table: ArchiveTable,
  id: string,
  select: string,
  label: string,
  archived: boolean,
  toRecord: (raw: unknown) => T,
  onWriteError?: (error: PostgrestError) => never,
): Promise<T> {
  const { data: current, error: readError } = await actor.db.from(table).select(select).eq('id', id).maybeSingle();
  if (readError) throwDbError(readError, label);
  if (!current) throw new HttpError(404, 'NOT_FOUND', `${label} not found.`);

  const previous = archiveFields.parse(current).archived_at;
  if ((previous !== null) === archived) return toRecord(current);

  let update = actor.db.from(table)
    .update({
      archived_at: archived ? new Date().toISOString() : null,
      archived_by: archived ? actor.userId : null,
    })
    .eq('id', id);
  update = previous === null ? update.is('archived_at', null) : update.eq('archived_at', previous);

  const { data, error } = await update.select(select).maybeSingle();
  if (error) {
    if (onWriteError) onWriteError(error);
    throwDbError(error, label);
  }
  if (data) return toRecord(data);

  const { data: latest, error: latestError } = await actor.db.from(table).select(select).eq('id', id).maybeSingle();
  if (latestError) throwDbError(latestError, label);
  if (!latest) throw new HttpError(404, 'NOT_FOUND', `${label} not found.`);
  if ((archiveFields.parse(latest).archived_at !== null) === archived) return toRecord(latest);
  throw new HttpError(409, 'RECORD_CHANGED', `This ${label.toLowerCase()} changed while it was being updated. Please try again.`);
}
