'use client';

import { Button } from './Button';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { z } from 'zod';
import { MAX_UPLOAD_BYTES, activityListSchema, todayInManila, uploadFieldsSchema } from '@harvestgo/shared';
import { ApiRequestError } from '@/lib/api';
import { apiUpload } from '@/lib/apiUpload';
import { showDate } from '@/lib/format';
import { useApi } from '@/lib/useApi';
import { Dialog, inputClass } from './Dialog';

type Field = 'file' | 'caption' | 'documentDate' | 'activityId';
const mb = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} MB`;

/** A quick look at the file's name/type to help the person early. The server checks the real contents. */
function isSupportedImage(file: File): boolean {
  const name = file.name.toLowerCase();
  return ['image/jpeg', 'image/png'].includes(file.type) || /\.(jpe?g|png)$/.test(name);
}

export function DocumentUploadDialog({ onSaved, onClose }: { onSaved: (message: string) => void; onClose: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [documentDate, setDocumentDate] = useState(todayInManila());
  const [activityId, setActivityId] = useState('');
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const activities = useApi('/activities?pageSize=100&status=all&sort=date_desc', activityListSchema);

  const previewUrl = useMemo(() => (file && isSupportedImage(file) ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const next: Partial<Record<Field, string>> = {};
    if (!file) next.file = 'Choose a photo to upload.';
    else if (!isSupportedImage(file)) next.file = 'Choose a JPEG or PNG photo.';
    else if (file.size > MAX_UPLOAD_BYTES) next.file = `That file is too large. The limit is ${mb(MAX_UPLOAD_BYTES)}.`;

    const fields = uploadFieldsSchema.safeParse({ kind: 'photo', caption, documentDate, activityId });
    if (!fields.success) {
      const f = z.flattenError(fields.error).fieldErrors as Record<string, string[] | undefined>;
      for (const k of ['caption', 'documentDate', 'activityId'] as const) if (f[k]?.[0]) next[k] = f[k][0];
    }
    setErrors(next);
    if (Object.keys(next).length > 0 || !file || !fields.success) return;

    const form = new FormData();
    form.append('kind', fields.data.kind);
    form.append('caption', fields.data.caption ?? '');
    form.append('documentDate', fields.data.documentDate);
    form.append('activityId', fields.data.activityId ?? '');
    form.append('file', file);
    setBusy(true);
    try {
      await apiUpload('/documents', form);
      onSaved('Photo uploaded (shrunk to save space).');
    } catch (err) {
      if (err instanceof ApiRequestError) {
        const d = err.details ?? {};
        setErrors({ file: d.file?.[0], caption: d.caption?.[0], documentDate: d.documentDate?.[0], activityId: d.activityId?.[0] });
        setFormError(err.message);
      } else setFormError('Something went wrong. Please try again.');
      setBusy(false);
    }
  }

  const a11y = (id: Field) => ({ 'aria-invalid': !!errors[id], 'aria-describedby': errors[id] ? `${id}-error` : undefined });
  const err = (id: Field) => (errors[id] ? <p id={`${id}-error`} className="mt-1 text-sm text-red-700">{errors[id]}</p> : null);

  return (
    <Dialog title="Upload a photo" onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {formError && <p role="alert" className="rounded-lg border-2 border-red-600 bg-red-50 p-3 text-sm font-medium text-red-900">{formError}</p>}

        <div>
          <label htmlFor="file" className="block text-sm font-semibold">Photo *</label>
          <input
            id="file" type="file" accept="image/jpeg,image/png,.jpg,.jpeg,.png"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setErrors((previous) => ({ ...previous, file: undefined }));
            }}
            className={`${inputClass} file:mr-3 file:rounded-md file:border-0 file:bg-leaf-100 file:px-3 file:py-1 file:font-semibold`} {...a11y('file')}
          />
          <p className="mt-1 text-xs text-leaf-900/70">JPEG or PNG only (up to {mb(MAX_UPLOAD_BYTES)}; images are shrunk automatically).</p>
          {err('file')}
          {previewUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previewUrl} alt="Preview of the chosen photo" className="mt-2 max-h-40 rounded-lg border-2 border-leaf-100" />
          )}
        </div>

        <p className="rounded-lg bg-leaf-50 p-3 text-sm">
          <span className="font-semibold">What is it?</span> Photo (for the report)
        </p>

        <div>
          <label htmlFor="caption" className="block text-sm font-semibold">Caption (optional)</label>
          <input id="caption" value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="e.g. Mushroom Cultivation Seminar, group photo" className={inputClass} autoComplete="off" {...a11y('caption')} />
          {err('caption')}
        </div>

        <div>
          <label htmlFor="documentDate" className="block text-sm font-semibold">Date *</label>
          <input id="documentDate" type="date" value={documentDate} max={todayInManila()} onChange={(e) => setDocumentDate(e.target.value)} className={inputClass} {...a11y('documentDate')} />
          {err('documentDate')}
        </div>

        <div>
          <label htmlFor="activityId" className="block text-sm font-semibold">Linked activity (optional)</label>
          <select id="activityId" value={activityId} onChange={(e) => setActivityId(e.target.value)} className={inputClass} {...a11y('activityId')}>
            <option value="">No linked activity</option>
            {activities.state.status === 'ready' && activities.state.data.records.map((a) => (
              <option key={a.id} value={a.id}>{a.title} ({showDate(a.activityDate)})</option>
            ))}
          </select>
          {err('activityId')}
        </div>

        <p role="note" className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
          Photos can show identifiable people. Make sure the people shown agree to it before you upload.
        </p>

        <div className="flex flex-col-reverse justify-end gap-3 pt-2 sm:flex-row">
          <Button type="button" onClick={onClose} variant="secondary">Cancel</Button>
          <Button type="submit" disabled={busy} variant="primary">{busy ? 'Uploading...' : 'Upload'}</Button>
        </div>
      </form>
    </Dialog>
  );
}
