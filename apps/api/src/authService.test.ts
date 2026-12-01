import { beforeEach, describe, expect, it, vi } from 'vitest';

const signInWithPassword = vi.hoisted(() => vi.fn());
const createUserClient = vi.hoisted(() => vi.fn());
const updateUser = vi.hoisted(() => vi.fn());
vi.mock('./supabase.js', () => ({
  createAnonClient: () => ({ auth: { signInWithPassword } }),
  createUserClient,
}));

import { changeOwnPassword, signIn } from './services/authService.js';
import { ServiceUnavailableError } from './utils/errors.js';
import type { AuthContext } from './types.js';

beforeEach(() => vi.clearAllMocks());

describe('signIn', () => {
  it('returns null when Supabase refuses the login (wrong password)', async () => {
    signInWithPassword.mockResolvedValue({ data: {}, error: { status: 400, code: 'invalid_credentials', message: 'x' } });
    expect(await signIn('a@b.ph', 'bad')).toBeNull();
  });

  describe('changeOwnPassword', () => {
    const actor = {
      userId: 'u1', email: 'a@b.ph', fullName: 'Farm Staff', role: 'administrative_staff' as const,
      accessToken: 'old-access', db: {},
    } as AuthContext;
    const session = { access_token: 'fresh-access', refresh_token: 'fresh-refresh', expires_in: 3600 };
    const input = { currentPassword: 'CurrentPassword123', newPassword: 'NewPassword123' };

    it('rejects an incorrect current password without attempting an update', async () => {
      signInWithPassword.mockResolvedValue({ data: {}, error: { status: 400, code: 'invalid_credentials', message: 'x' } });
      await expect(changeOwnPassword(actor, input)).rejects.toMatchObject({ code: 'CURRENT_PASSWORD_INCORRECT' });
      expect(createUserClient).not.toHaveBeenCalled();
    });

    it('updates only the authenticated caller password and returns the fresh session', async () => {
      signInWithPassword.mockResolvedValue({ data: { session, user: { id: 'u1' } }, error: null });
      createUserClient.mockReturnValue({ auth: { updateUser } });
      updateUser.mockResolvedValue({ data: { session: null }, error: null });
      await expect(changeOwnPassword(actor, input)).resolves.toEqual(session);
      expect(createUserClient).toHaveBeenCalledWith('fresh-access');
      expect(updateUser).toHaveBeenCalledWith({ password: input.newPassword });
    });

    it('does not update a session belonging to another user', async () => {
      signInWithPassword.mockResolvedValue({ data: { session, user: { id: 'other-user' } }, error: null });
      await expect(changeOwnPassword(actor, input)).rejects.toMatchObject({ code: 'CURRENT_PASSWORD_INCORRECT' });
      expect(createUserClient).not.toHaveBeenCalled();
    });
  });

  it('throws "unavailable" when Supabase cannot be reached, instead of blaming the password', async () => {
    signInWithPassword.mockResolvedValue({ data: {}, error: { status: 0, message: 'fetch failed' } });
    await expect(signIn('a@b.ph', 'x')).rejects.toBeInstanceOf(ServiceUnavailableError);
  });

  it('returns the session on success', async () => {
    const session = { access_token: 'a', refresh_token: 'r', expires_in: 3600 };
    signInWithPassword.mockResolvedValue({ data: { session, user: { id: 'u' } }, error: null });
    expect((await signIn('a@b.ph', 'ok'))?.session).toEqual(session);
  });
});
