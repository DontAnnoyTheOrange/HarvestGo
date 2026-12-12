'use client';

import { Button } from './Button';
import { useState } from 'react';
import type { Crop } from '@harvestgo/shared';
import { useCategories, useCrops } from '@/lib/useCrops';

import { CropFormDialog } from './CropFormDialog';

type Open = { kind: 'none' } | { kind: 'create' } | { kind: 'edit'; crop: Crop };
const CATEGORY_ICONS: Record<string, string> = {
  rice: '🌾',
  vegetables: '🥬',
  fruits: '🍎',
  poultry: '🐓',
  livestock: '🐄',
  others: '🌱',
};

export function CropsManager() {
  const crops = useCrops(true);
  const categories = useCategories();
  const [open, setOpen] = useState<Open>({ kind: 'none' });
  const [notice, setNotice] = useState<string | null>(null);

  const close = () => setOpen({ kind: 'none' });
  function saved(message: string) {
    close();
    setNotice(message);
    void crops.reload();
  }

  const ready = crops.state.status === 'ready' && categories.state.status === 'ready';
  const failed = crops.state.status === 'error' || categories.state.status === 'error';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-leaf-700">Crop Management</h1>
          <p className="text-leaf-900/70">The list of crops and products that harvests, expenses and sales are recorded against.</p>
        </div>
        <Button onClick={() => setOpen({ kind: 'create' })} disabled={!ready} variant="primary">Add crop</Button>
      </div>

      {notice && <p role="status" className="rounded-lg border-2 border-leaf-600 bg-leaf-50 p-3 font-medium">{notice}</p>}
      {!ready && !failed && <p role="status" className="text-leaf-900/70">Loading crops...</p>}
      {failed && (
        <div role="alert" className="rounded-lg border-2 border-red-600 bg-red-50 p-4 text-red-900">
          Could not load the crop list.
          <Button onClick={() => { void crops.reload(); void categories.reload(); }} variant="secondary" className="ml-4">Try again</Button>
        </div>
      )}

      {ready && crops.state.status === 'ready' && categories.state.status === 'ready' && (
        crops.state.items.length === 0 ? (
          <p className="rounded-xl border-2 border-dashed border-leaf-100 bg-white p-6 text-center">
            No crops yet. Click <strong>Add crop</strong> to add the first one, for example Mushroom under Vegetables.
          </p>
        ) : (
            <>
              <div className="hidden overflow-x-auto rounded-xl border-2 border-leaf-100 bg-white xl:block">
                <table className="w-full min-w-[32rem] text-left text-sm">
                  <caption className="sr-only">Crop list</caption>
                  <thead className="bg-leaf-50">
                    <tr>
                      <th scope="col" className="p-3">Crop</th>
                      <th scope="col" className="p-3">Category</th>
                      <th scope="col" className="p-3">Status</th>
                      <th scope="col" className="p-3"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {crops.state.items.map((c) => (
                      <tr key={c.id} className="border-t border-leaf-100">
                        <td className="p-3 font-medium">{c.name}</td>
                        <td className="p-3">
                          <span aria-hidden="true" className="mr-2">{CATEGORY_ICONS[c.categoryName.toLocaleLowerCase()] ?? '🌱'}</span>
                          {c.categoryName}
                        </td>
                        <td className="p-3"><span className={c.isActive ? 'font-semibold text-leaf-700' : 'font-semibold text-red-700'}>{c.isActive ? 'In use' : 'Switched off'}</span></td>
                        <td className="p-3 text-right">
                          <Button onClick={() => setOpen({ kind: 'edit', crop: c })} variant="outline" aria-label={`Edit ${c.name}`}>Edit</Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul aria-label="Crop list" className="grid gap-3 xl:hidden">
                {crops.state.items.map((c) => (
                  <li key={c.id} className="space-y-3 rounded-xl border-2 border-leaf-100 bg-white p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="break-words font-semibold">{c.name}</p>
                        <p className="mt-1 flex items-center gap-2 text-sm text-leaf-900/70">
                          <span aria-hidden="true">{CATEGORY_ICONS[c.categoryName.toLocaleLowerCase()] ?? '🌱'}</span>
                          {c.categoryName}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-leaf-900/60">Status</p>
                        <p className={c.isActive ? 'font-semibold text-leaf-700' : 'font-semibold text-red-700'}>{c.isActive ? 'In use' : 'Switched off'}</p>
                      </div>
                  </div>
                    <div className="flex justify-end border-t border-leaf-100 pt-3">
                      <Button onClick={() => setOpen({ kind: 'edit', crop: c })} variant="outline" aria-label={`Edit ${c.name}`}>Edit</Button>
                  </div>
                  </li>
                ))}
              </ul>
          </>
        )
      )}

      {open.kind !== 'none' && categories.state.status === 'ready' && (
        <CropFormDialog
          crop={open.kind === 'edit' ? open.crop : undefined}
          categories={categories.state.items}
          onSaved={saved}
          onClose={close}
        />
      )}
    </div>
  );
}
