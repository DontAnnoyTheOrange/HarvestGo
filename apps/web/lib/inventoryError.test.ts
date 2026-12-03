import { describe, expect, it } from 'vitest';
import { ApiRequestError } from './api';
import { inventoryErrorMessage } from './inventoryError';

describe('inventory action error messages', () => {
  it.each([
    [0, 'NETWORK', 'Network', 'Check your connection'],
    [400, 'VALIDATION_ERROR', 'Please correct the highlighted fields.', 'Please correct the highlighted fields.'],
    [401, 'UNAUTHENTICATED', 'Login required', 'Sign in again'],
    [403, 'FORBIDDEN', 'Forbidden', 'Ask the General Manager'],
    [404, 'NOT_FOUND', 'Missing', 'Refresh the list'],
    [409, 'CONFLICT', 'Stock changed', 'Refresh the list'],
    [429, 'RATE_LIMITED', 'Too many requests', 'Wait a moment'],
    [503, 'SERVICE_UNAVAILABLE', 'Unavailable', 'Ask the General Manager'],
  ])('provides a next step for HTTP status %i', (status, code, apiMessage, expected) => {
    const message = inventoryErrorMessage(new ApiRequestError(status, code, apiMessage), 'record a movement');
    expect(message).toContain(expected);
  });

  it('does not expose unknown exception details', () => {
    expect(inventoryErrorMessage(new Error('internal stack trace'), 'save a supply'))
      .toContain('Check your connection');
    expect(inventoryErrorMessage(new Error('internal stack trace'), 'save a supply'))
      .not.toContain('internal stack trace');
  });
});
