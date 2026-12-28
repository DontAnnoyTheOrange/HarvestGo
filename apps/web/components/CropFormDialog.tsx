'use client';

import { useState, type FormEvent } from 'react';
import { z } from 'zod';
import {
  CROP_CATEGORY_BY_NAME, createCropSchema, normalizeCropName, updateCropSchema,
  type Crop, type CropCategory,
} from '@harvestgo/shared';
import { ApiRequestError, apiFetch } from '@/lib/api';
import { Dialog, inputClass, primaryButton, secondaryButton } from './Dialog';

const CATEGORY_DISPLAY_ORDER = ['Rice', 'Vegetables', 'Fruits', 'Poultry', 'Livestock', 'Root Crops', 'Others'];

export function CropFormDialog({
  crop, categories, onSaved, onClose,
}: {
  crop?: Crop;
  categories: CropCategory[];
  onSaved: (message: string) => void;
  onClose: () => void;
}) {
  const orderedCategories = [...categories].sort((a, b) => {
    const aOrder = CATEGORY_DISPLAY_ORDER.indexOf(a.name);
    const bOrder = CATEGORY_DISPLAY_ORDER.indexOf(b.name);
    return (aOrder < 0 ? CATEGORY_DISPLAY_ORDER.length : aOrder)
      - (bOrder < 0 ? CATEGORY_DISPLAY_ORDER.length : bOrder);
  });
  const editing = !!crop;
  const [categoryId, setCategoryId] = useState<number>(crop?.categoryId ?? orderedCategories[0]?.id ?? 0);
  const [name, setName] = useState(crop?.name ?? '');
  const [isActive, setIsActive] = useState(crop?.isActive ?? true);
  const [confirmCategory, setConfirmCategory] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; categoryId?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const selectedCategory = categories.find((category) => category.id === categoryId);
  const isUnlistedCrop = name.trim() !== '' && !CROP_CATEGORY_BY_NAME[normalizeCropName(name)];

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const check = editing
      ? updateCropSchema.safeParse({
        name,
        isActive,
        ...(isUnlistedCrop ? { confirmCategory } : {}),
      })
      : createCropSchema.safeParse({
        categoryId,
        name,
        ...(isUnlistedCrop ? { confirmCategory } : {}),
      });
    if (!check.success) {
      const f = z.flattenError(check.error).fieldErrors as Record<string, string[] | undefined>;
      setErrors({
        name: f.name?.[0],
        categoryId: f.categoryId?.[0],
      });
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      if (editing) await apiFetch(`/crops/${crop.id}`, { method: 'PATCH', json: check.data });
      else await apiFetch('/crops', { method: 'POST', json: check.data });
      onSaved(editing ? `Saved changes to ${name.trim()}.` : `${name.trim()} added to the crop list.`);
    } catch (err) {
      if (err instanceof ApiRequestError && err.details) {
        setErrors({
          name: err.details.name?.[0],
          categoryId: err.details.categoryId?.[0],
        });
        if (!err.details.name && !err.details.categoryId) setFormError(err.message);
      } else if (err instanceof ApiRequestError) setFormError(err.message);
      else setFormError('Could not save this crop. Check your connection and try again.');
      setBusy(false);
    }
  }

  return (
    <Dialog title={editing ? 'Edit crop' : 'Add a crop'} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {formError && <p role="alert" className="rounded-lg border-2 border-red-600 bg-red-50 p-3 text-sm font-medium text-red-900">{formError}</p>}

        <div>
          <label htmlFor="category" className="block text-sm font-semibold">Category *</label>
          <select
            id="category"
            value={categoryId}
            onChange={(e) => { setCategoryId(Number(e.target.value)); setConfirmCategory(false); setErrors((previous) => ({ ...previous, categoryId: undefined })); }}
            disabled={editing}
            className={`${inputClass} disabled:bg-leaf-50`}
            aria-invalid={!!errors.categoryId}
            aria-describedby={errors.categoryId ? 'category-error' : undefined}
          >
            {orderedCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {editing && <p className="mt-1 text-xs text-leaf-900/60">The category cannot be changed, so past reports stay correct.</p>}
          {isUnlistedCrop && selectedCategory && (
            <label className="mt-2 flex items-start gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={confirmCategory}
                onChange={(event) => { setConfirmCategory(event.target.checked); setErrors((previous) => ({ ...previous, categoryId: undefined })); }}
                aria-invalid={!!errors.categoryId}
                aria-describedby={errors.categoryId ? 'category-error' : undefined}
                className="mt-0.5"
              />
              <span>Confirm that {name.trim()} belongs in {selectedCategory.name}</span>
            </label>
          )}
          {errors.categoryId && <p id="category-error" className="mt-1 text-sm text-red-700">{errors.categoryId}</p>}
        </div>

        <div>
          <label htmlFor="cropName" className="block text-sm font-semibold">Crop name *</label>
          <input
            id="cropName"
            value={name}
            onChange={(e) => { setName(e.target.value); setErrors((previous) => ({ ...previous, name: undefined, categoryId: undefined })); }}
            className={inputClass}
            autoComplete="off"
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? 'cropName-error' : undefined}
          />
          {errors.name && <p id="cropName-error" className="mt-1 text-sm text-red-700">{errors.name}</p>}
        </div>

        <p className="text-xs text-leaf-900/60">Available stock is calculated from recorded harvests, approved requests, and linked sales.</p>

        {editing && (
          <div>
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> Crop is in use
            </label>
            {!isActive && <p role="note" className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">Switched-off crops disappear from the harvest form. Existing records keep them.</p>}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} className={secondaryButton}>Cancel</button>
          <button type="submit" disabled={busy} className={primaryButton}>{busy ? 'Saving...' : 'Save'}</button>
        </div>
      </form>
    </Dialog>
  );
}