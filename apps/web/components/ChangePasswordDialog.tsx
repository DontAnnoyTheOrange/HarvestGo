'use client';

import { useState, type FormEvent } from 'react';
import { changeOwnPasswordSchema } from '@harvestgo/shared';
import { ApiRequestError, apiFetch } from '@/lib/api';
import { Dialog, inputClass, primaryButton, secondaryButton } from './Dialog';

export function ChangePasswordDialog({ onSaved, onClose }: { onSaved: () => void; onClose: () => void }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match.');
      return;
    }
    const parsed = changeOwnPasswordSchema.safeParse({ currentPassword, newPassword });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter a valid password.');
      return;
    }

    setBusy(true);
    try {
      await apiFetch('/auth/password', { method: 'PUT', json: parsed.data });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiRequestError ? (err.details?.newPassword?.[0] ?? err.message) : 'Could not change your password.');
      setBusy(false);
    }
  }

  return (
    <Dialog title="Change your password" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-600">Confirm your current password before choosing a new one. Use at least 10 characters with a letter and a number.</p>
        <label htmlFor="current-password" className="block text-sm font-semibold">
          Current password
          <input
            id="current-password"
            type={showPasswords ? 'text' : 'password'}
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            className={inputClass}
          />
        </label>
        <label htmlFor="new-password" className="block text-sm font-semibold">
          New password
          <input
            id="new-password"
            type={showPasswords ? 'text' : 'password'}
            autoComplete="new-password"
            required
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            className={inputClass}
          />
        </label>
        <label htmlFor="confirm-new-password" className="block text-sm font-semibold">
          Confirm new password
          <input
            id="confirm-new-password"
            type={showPasswords ? 'text' : 'password'}
            autoComplete="new-password"
            required
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            className={inputClass}
          />
        </label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showPasswords} onChange={(event) => setShowPasswords(event.target.checked)} /> Show passwords</label>
        {error && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButton}>Cancel</button>
          <button type="submit" disabled={busy} className={primaryButton}>{busy ? 'Saving...' : 'Change password'}</button>
        </div>
      </form>
    </Dialog>
  );
}
