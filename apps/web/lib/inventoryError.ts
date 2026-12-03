import { ApiRequestError } from './api';

export function inventoryErrorMessage(error: unknown, action: string): string {
  if (!(error instanceof ApiRequestError)) {
    return `Could not ${action}. Check your connection and try again.`;
  }
  if (error.status === 0) return 'Cannot reach the server. Check your connection and try again.';
  switch (error.status) {
    case 400:
      return error.message;
    case 401:
      return 'Your session has expired. Sign in again, then retry.';
    case 403:
      return 'You do not have permission to do that. Ask the General Manager to complete this action.';
    case 404:
      return 'This record is no longer available. Refresh the list and try again.';
    case 409:
      return `${error.message} Refresh the list before trying again.`;
    case 429:
      return 'There have been too many requests. Wait a moment, then try again.';
    case 503:
      return 'The service is temporarily unavailable. Try again shortly; ask the General Manager if it continues.';
    default:
      return `Could not ${action}. Try again, and ask the General Manager if the problem continues.`;
  }
}
