'use client';

import { useState } from 'react';
import { ROLE_LABELS } from '@harvestgo/shared';
import { ChangePasswordDialog } from './ChangePasswordDialog';
import { useCurrentUser } from './AppShell';
import { primaryButton } from './Dialog';

export function SettingsWorkspace() {
  const user = useCurrentUser();
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-bold text-leaf-700">Settings</h1>
      {notice && <p role="status" className="rounded-lg border-2 border-leaf-600 bg-leaf-50 p-3 text-sm font-medium text-leaf-900">{notice}</p>}
      <section aria-labelledby="settings-account" className="rounded-xl border-2 border-leaf-100 bg-white p-5">
        <h2 id="settings-account" className="text-xl font-semibold text-leaf-900">Account</h2>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-sm font-medium text-leaf-900/70">Full name</dt>
            <dd className="mt-1">{user.fullName}</dd>
          </div>
          <div>
            <dt className="text-sm font-medium text-leaf-900/70">Role</dt>
            <dd className="mt-1">{ROLE_LABELS[user.role]}</dd>
          </div>
        </dl>
      </section>
      <section aria-labelledby="settings-password" className="rounded-xl border-2 border-leaf-100 bg-white p-5">
        <h2 id="settings-password" className="text-xl font-semibold text-leaf-900">Password</h2>
        <p className="mt-2 text-sm text-leaf-900/70">Change the password used to sign in to HarvestGo.</p>
        <button
          type="button"
          onClick={() => { setNotice(null); setChangePasswordOpen(true); }}
          className={`${primaryButton} mt-4`}
        >
          Change password
        </button>
      </section>
      {changePasswordOpen && (
        <ChangePasswordDialog
          onClose={() => setChangePasswordOpen(false)}
          onSaved={() => {
            setChangePasswordOpen(false);
            setNotice('Your password has been changed.');
          }}
        />
      )}
    </div>
  );
}
