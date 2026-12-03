import { z } from 'zod';
import type {
  CreateCropRequestInput, CropRequestList, CropRequestRecord, CropRequestStatus,
} from '@harvestgo/shared';
import type { AuthContext } from '../types.js';
import { throwDbError } from '../utils/dbErrors.js';
import { HttpError } from '../utils/errors.js';
import { oneOf } from '../utils/embeds.js';
import { assertCropUsable } from '../utils/cropCheck.js';

const cropNameRow = z.object({ name: z.string() });
const cropEmbed = z.union([cropNameRow, z.array(cropNameRow)]).nullable();
const profileNameRow = z.object({ full_name: z.string() });
const profileEmbed = z.union([profileNameRow, z.array(profileNameRow)]).nullable();
const requestRow = z.object({
  id: z.string(),
  crop_id: z.string(),
  quantity: z.coerce.number(),
  unit: z.enum(['kg', 'g', 'pcs']),
  reason: z.string().nullable(),
  status: z.enum(['pending', 'approved', 'rejected']),
  requested_by: z.string(),
  reviewed_at: z.string().nullable(),
  created_at: z.string(),
  crops: cropEmbed,
  requester: profileEmbed,
  reviewer: profileEmbed,
});
const select =
  'id,crop_id,quantity,unit,reason,status,requested_by,reviewed_at,created_at,' +
  'crops(name),requester:profiles!crop_requests_requested_by_fkey(full_name),' +
  'reviewer:profiles!crop_requests_reviewed_by_fkey(full_name)';

function toRecord(raw: unknown): CropRequestRecord {
  const r = requestRow.parse(raw);
  return {
    id: r.id,
    cropId: r.crop_id,
    cropName: oneOf(r.crops)?.name ?? '(unknown crop)',
    quantity: r.quantity,
    unit: r.unit,
    reason: r.reason,
    status: r.status,
    requestedBy: r.requested_by,
    requestedByName: oneOf(r.requester)?.full_name ?? '',
    reviewedByName: oneOf(r.reviewer)?.full_name ?? null,
    reviewedAt: r.reviewed_at,
    createdAt: r.created_at,
  };
}

export async function listCropRequests(actor: AuthContext): Promise<CropRequestList> {
  const { data, error } = await actor.db.from('crop_requests').select(select).order('created_at', { ascending: false });
  if (error) throwDbError(error, 'Crop requests');
  return { records: (data ?? []).map(toRecord) };
}

export async function createCropRequest(actor: AuthContext, input: CreateCropRequestInput): Promise<CropRequestRecord> {
  await assertCropUsable(actor, input.cropId);
  const { data, error } = await actor.db.from('crop_requests').insert({
    crop_id: input.cropId,
    quantity: input.quantity,
    unit: input.unit,
    reason: input.reason,
    requested_by: actor.userId,
  }).select(select).single();
  if (error) throwDbError(error, 'Crop request');
  return toRecord(data);
}

export async function reviewCropRequest(
  actor: AuthContext,
  id: string,
  status: Exclude<CropRequestStatus, 'pending'>,
): Promise<CropRequestRecord> {
  const { data: reviewedId, error: reviewError } = await actor.db.rpc('review_crop_request', {
    p_request_id: id,
    p_status: status,
  });
  if (reviewError) {
    if (reviewError.code === '42501' || reviewError.message.includes('FORBIDDEN')) {
      throw new HttpError(403, 'FORBIDDEN', 'Only the General Manager can review crop requests.');
    }
    if (reviewError.message.includes('REQUEST_NOT_FOUND')) throw new HttpError(404, 'NOT_FOUND', 'Crop request not found.');
    if (reviewError.message.includes('ALREADY_REVIEWED')) {
      throw new HttpError(409, 'ALREADY_REVIEWED', 'This crop request has already been reviewed.');
    }
    if (reviewError.message.includes('CROP_STOCK_NOT_TRACKED')) {
      throw new HttpError(409, 'CROP_STOCK_NOT_TRACKED', 'Record a verified stock balance for this crop before approving requests.');
    }
    if (reviewError.message.includes('CROP_STOCK_UNIT_MISMATCH')) {
      throw new HttpError(409, 'CROP_STOCK_UNIT_MISMATCH', 'The request unit does not match the tracked crop-stock unit.');
    }
    if (reviewError.message.includes('INSUFFICIENT_CROP_STOCK')) {
      throw new HttpError(409, 'INSUFFICIENT_CROP_STOCK', 'There is not enough crop stock to approve this request.');
    }
    if (reviewError.message.includes('CROP_NOT_FOUND_OR_INACTIVE')) {
      throw new HttpError(409, 'CROP_NOT_AVAILABLE', 'This crop is switched off and cannot be approved.');
    }
    throwDbError(reviewError, 'Crop request review');
  }
  const confirmedId = z.string().uuid().parse(reviewedId);
  const { data, error } = await actor.db.from('crop_requests').select(select).eq('id', confirmedId).maybeSingle();
  if (error) throwDbError(error, 'Crop request');
  if (!data) throw new HttpError(503, 'REVIEW_RESULT_MISSING', 'The request was reviewed but its updated record could not be loaded.');
  return toRecord(data);
}
