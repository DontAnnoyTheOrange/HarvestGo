import { z } from 'zod';
import type {
  CreateCropRequestInput, CropRequestList, CropRequestRecord, CropRequestStatus, CropStockList, CropStockRecord,
} from '@harvestgo/shared';
import type { AuthContext } from '../types.js';
import { rpcResult, throwDbError } from '../utils/dbErrors.js';
import { HttpError, ServiceUnavailableError } from '../utils/errors.js';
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
const cropStockRow = z.object({
  crop_id: z.string(),
  crop_name: z.string(),
  category_name: z.string(),
  is_active: z.boolean(),
  stock_type: z.enum(['weight', 'pieces']),
  available_quantity: z.coerce.number(),
});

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

export async function listCropStock(actor: AuthContext): Promise<CropStockList> {
  const { data, error } = await actor.db.from('crop_stock')
    .select('crop_id,crop_name,category_name,is_active,stock_type,available_quantity')
    .order('crop_name');
  if (error) throwDbError(error, 'Crop stock');
  const stocks = new Map<string, CropStockRecord & { isActive: boolean }>();
  for (const raw of data ?? []) {
    const row = cropStockRow.parse(raw);
    const record = stocks.get(row.crop_id) ?? {
      cropId: row.crop_id,
      cropName: row.crop_name,
      categoryName: row.category_name,
      isActive: row.is_active,
      availableGrams: 0,
      availablePieces: 0,
    };
    if (row.stock_type === 'weight') record.availableGrams = row.available_quantity;
    else record.availablePieces = row.available_quantity;
    stocks.set(row.crop_id, record);
  }
  return { records: [...stocks.values()] };
}

export async function createCropRequest(actor: AuthContext, input: CreateCropRequestInput): Promise<CropRequestRecord> {
  await assertCropUsable(actor, input.cropId);
  const stock = (await listCropStock(actor)).records.find((record) => record.cropId === input.cropId);
  if (!stock) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Please correct the highlighted fields.', {
      cropId: ['Choose a crop with available stock.'],
    });
  }
  const available = input.unit === 'pcs'
    ? stock.availablePieces
    : stock.availableGrams / (input.unit === 'kg' ? 1000 : 1);
  if (input.quantity > available) {
    const amount = Math.max(0, available).toLocaleString('en-PH', { maximumFractionDigits: 3 });
    const message = `Only ${amount} ${input.unit} of ${stock.cropName} is available.`;
    throw new HttpError(400, 'VALIDATION_ERROR', 'Please correct the highlighted fields.', {
      quantity: [message],
    });
  }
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
  const reviewedId = await rpcResult(actor.db.rpc('review_crop_request', {
    p_request_id: id,
    p_status: status,
  }), 'Crop request review');
  const confirmedId = z.string().uuid().safeParse(reviewedId);
  if (!confirmedId.success) throw new ServiceUnavailableError('Crop request review returned an invalid request id.');
  const { data, error } = await actor.db.from('crop_requests').select(select).eq('id', confirmedId.data).maybeSingle();
  if (error) throwDbError(error, 'Crop request');
  if (!data) throw new HttpError(503, 'REVIEW_RESULT_MISSING', 'The request was reviewed but its updated record could not be loaded.');
  return toRecord(data);
}
