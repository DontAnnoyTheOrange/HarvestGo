'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { MAX_UPLOAD_BYTES } from '@harvestgo/shared';
import { ApiRequestError } from '@/lib/api';
import { apiUpload } from '@/lib/apiUpload';
import type { DocumentRecord } from '@harvestgo/shared';
import { Dialog, inputClass, primaryButton, secondaryButton } from './Dialog';

const isImage = (file: File) =>
  ['image/jpeg', 'image/png'].includes(file.type) || /\.(jpe?g|png)$/i.test(file.name);

export function DocumentReplaceDialog({ record, onSaved, onClose }: {
  record: DocumentRecord; onSaved: (message: string) => void; onClose: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const previewUrl = useMemo(() => file && isImage(file) ? URL.createObjectURL(file) : null, [file]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!file) {
      setError('Choose a replacement photo.');
      return;
    }
    if (!isImage(file)) {
      setError('Choose a JPEG or PNG photo.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('That photo is too large. The upload limit is 10 MB.');
      return;
    }

    const form = new FormData();
    form.append('file', file);
    setBusy(true);
    try {
      await apiUpload(`/documents/${record.id}/file`, form, 'PUT');
      onSaved('Photo replaced.');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Could not replace the photo.');
      setBusy(false);
    }
  }

  return (
    <Dialog title={`Replace photo: ${record.caption || record.originalName}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-600">The caption, date, linked activity, and uploader stay unchanged. JPEG and PNG files are resized before private storage.</p>
        <label htmlFor="replacement-photo" className="block text-sm font-semibold">
          Replacement photo
          <input
            id="replacement-photo"
            type="file"
            accept="image/jpeg,image/png,.jpg,.jpeg,.png"
            onChange={(event) => { setFile(event.target.files?.[0] ?? null); setError(null); }}
            className={inputClass}
          />
        </label>
        {previewUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={previewUrl} alt="Replacement photo preview" className="max-h-48 rounded-lg border border-leaf-100" />
        )}
        {error && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButton}>Cancel</button>
          <button type="submit" disabled={busy} className={primaryButton}>{busy ? 'Replacing...' : 'Replace photo'}</button>
        </div>
      </form>
    </Dialog>
  );
}
