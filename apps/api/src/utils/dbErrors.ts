import type { PostgrestError } from '@supabase/supabase-js';
import { HttpError, ServiceUnavailableError } from './errors.js';

/** Turns a database complaint into a clear message for the person (or a "system problem" notice). */
export function throwDbError(error: PostgrestError, what: string): never {
  switch (error.code) {
    case 'HG400':
      throw new HttpError(400, 'INVALID_DATA', 'Some values are not allowed.');
    case 'HG403':
    case '42501':
      throw new HttpError(403, 'FORBIDDEN', 'You are not allowed to do that.');
    case 'HG404':
      throw new HttpError(404, 'NOT_FOUND', 'The requested record could not be found.');
    case 'HG409':
      throw new HttpError(409, 'ALREADY_REVIEWED', 'This crop request has already been reviewed.');
    case 'HG422':
      throw new HttpError(409, 'INSUFFICIENT_STOCK', 'There is not enough available stock for this movement.');
    case 'HG460':
      throw new HttpError(409, 'ALREADY_EXISTS', 'A crop with this normalized name already exists.');
    case 'HG461':
      throw new HttpError(409, 'INSUFFICIENT_STOCK', 'There is not enough farm supply stock for this movement.');
    case 'HG462':
      throw new HttpError(403, 'FORBIDDEN', 'Only the General Manager can make this stock adjustment.');
    case '23505':
      throw new HttpError(409, 'ALREADY_EXISTS', `${what} already exists.`);
    case '23503':
      throw new HttpError(400, 'INVALID_REFERENCE', 'One of the chosen items does not exist.');
    case '23514':
    case '22P02':
    case '22003':
      throw new HttpError(400, 'INVALID_DATA', 'Some values are not allowed.');
    default:
      throw new ServiceUnavailableError(`${what}: ${error.code} ${error.message}`);
  }
}

export async function rpcResult<T>(
  request: PromiseLike<{ data: T; error: PostgrestError | null }>,
  what: string,
): Promise<T> {
  let response: { data: T; error: PostgrestError | null };
  try {
    response = await request;
  } catch (error) {
    throw new ServiceUnavailableError(
      `${what}: ${error instanceof Error ? error.message : 'the database request failed'}`,
    );
  }
  if (response.error) throwDbError(response.error, what);
  return response.data;
}