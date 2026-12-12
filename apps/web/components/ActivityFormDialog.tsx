'use client';

import { Button } from './Button';
import { useRef, useState, type FormEvent } from 'react';
import { z } from 'zod';
import {
  SERVICE_TYPES, SERVICE_TYPE_LABELS, createActivitySchema, todayInManila, updateActivitySchema,
  type ActivityRecord, type ServiceType,
} from '@harvestgo/shared';
import { ApiRequestError, apiFetch } from '@/lib/api';
import { Dialog, inputClass } from './Dialog';

type Field = 'serviceType' | 'title' | 'activityDate' | 'description' | 'scope' | 'attendance';
type AttendanceDraft = {
  key: string;
  participantTypeId: number | null;
  originalName: string | null;
  name: string;
  male: string;
  female: string;
};

const toNumber = (text: string) => (text.trim() === '' ? 0 : Number(text.trim()));
const countValue = (text: string) => (/^\d*$/.test(text) ? toNumber(text) : 0);

export function ActivityFormDialog({ record, onSaved, onClose }: {
  record?: ActivityRecord; onSaved: (message: string) => void; onClose: () => void;
}) {
  const editing = !!record;
  const [serviceType, setServiceType] = useState<ServiceType>(record?.serviceType ?? 'training');
  const [title, setTitle] = useState(record?.title ?? '');
  const [activityDate, setActivityDate] = useState(record?.activityDate ?? todayInManila());
  const [description, setDescription] = useState(record?.description ?? '');
  const [scope, setScope] = useState(record?.scope ?? '');
  const nextRow = useRef(0);
  const [rows, setRows] = useState<AttendanceDraft[]>(() => (record?.attendance ?? []).map((a, index) => ({
    key: `saved-${a.participantTypeId ?? index}`,
    participantTypeId: a.participantTypeId,
    originalName: a.participantTypeName,
    name: a.participantTypeName,
    male: String(a.male),
    female: String(a.female),
  })));
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState(false);
  const [busy, setBusy] = useState(false);

  const updateRow = (key: string, field: 'name' | 'male' | 'female', value: string) => {
    setRows((current) => current.map((row) => row.key === key ? { ...row, [field]: value } : row));
    setErrors((current) => ({ ...current, attendance: undefined }));
  };
  const addRow = () => {
    nextRow.current += 1;
    setRows((current) => [...current, {
      key: `new-${nextRow.current}`, participantTypeId: null, originalName: null, name: '', male: '', female: '',
    }]);
  };
  const removeRow = (key: string) => {
    setRows((current) => current.filter((row) => row.key !== key));
    setErrors((current) => ({ ...current, attendance: undefined }));
  };

  const maleTotal = rows.reduce((total, row) => total + countValue(row.male), 0);
  const femaleTotal = rows.reduce((total, row) => total + countValue(row.female), 0);

  async function save(confirmDuplicate: boolean) {
    setFormError(null);
    const names = rows.map((row) => row.name.trim().toLocaleLowerCase());
    if (new Set(names).size !== names.length) {
      setErrors((current) => ({ ...current, attendance: 'Each participant type can appear only once.' }));
      return;
    }

    const attendance = rows.map((row) => {
      const name = row.name.trim();
      const unchangedReference = row.participantTypeId !== null
        && row.originalName?.toLocaleLowerCase() === name.toLocaleLowerCase();
      return unchangedReference
        ? { participantTypeId: row.participantTypeId!, male: toNumber(row.male), female: toNumber(row.female) }
        : { participantTypeName: name, male: toNumber(row.male), female: toNumber(row.female) };
    });
    const payload = { serviceType, title, activityDate, description, scope, attendance };

    const check = editing
      ? updateActivitySchema.safeParse(payload)
      : createActivitySchema.safeParse(confirmDuplicate ? { ...payload, confirmDuplicate: true } : payload);
    if (!check.success) {
      const f = z.flattenError(check.error).fieldErrors as Record<string, string[] | undefined>;
      setErrors(Object.fromEntries((Object.keys(f) as Field[]).map((k) => [k, f[k]?.[0]])));
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      if (editing) await apiFetch(`/activities/${record.id}`, { method: 'PUT', json: check.data });
      else await apiFetch('/activities', { method: 'POST', json: check.data });
      onSaved(editing ? 'Activity updated.' : 'Activity recorded.');
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'DUPLICATE_SUSPECTED') setDuplicate(true);
      else if (err instanceof ApiRequestError) {
        const d = err.details ?? {};
        setErrors(Object.fromEntries(Object.keys(d).map((k) => [k, d[k]?.[0]])));
        setFormError(err.message);
      } else setFormError('Something went wrong. Please try again.');
      setBusy(false);
    }
  }

  const a11y = (id: Field) => ({ 'aria-invalid': !!errors[id], 'aria-describedby': errors[id] ? `${id}-error` : undefined });
  const err = (id: Field) => (errors[id] ? <p id={`${id}-error`} className="mt-1 text-sm text-red-700">{errors[id]}</p> : null);
  const countInput = (row: AttendanceDraft, field: 'male' | 'female') => (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      aria-label={`${row.name || 'Participant'}, ${field}`}
      value={row[field]}
      onChange={(event) => {
        const value = event.target.value;
        if (/^\d*$/.test(value)) updateRow(row.key, field, value);
      }}
      className={`${inputClass} !mt-0 !px-2 !py-1`}
      autoComplete="off"
      {...a11y('attendance')}
    />
  );
  const participantInput = (row: AttendanceDraft) => (
    <input
      type="text"
      maxLength={80}
      aria-label="Participant type"
      placeholder="e.g. Agricultural Students"
      value={row.name}
      onChange={(event) => updateRow(row.key, 'name', event.target.value)}
      className={`${inputClass} !mt-0`}
      autoComplete="off"
      {...a11y('attendance')}
    />
  );

  return (
    <Dialog title={editing ? 'Edit activity' : 'Record an activity'} onClose={onClose} className="max-w-3xl">
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); setDuplicate(false); void save(false); }} noValidate className="space-y-4">
        {formError && <p role="alert" className="rounded-lg border-2 border-red-600 bg-red-50 p-3 text-sm font-medium text-red-900">{formError}</p>}
        {duplicate && (
          <div role="alert" className="rounded-lg border-2 border-amber-500 bg-amber-50 p-3 text-sm text-amber-900">
            <p className="font-semibold">This looks like a duplicate.</p>
            <p>An activity with the same title, type and date is already recorded. Save it anyway?</p>
            <div className="mt-2 flex gap-2">
              <Button type="button" onClick={() => { setDuplicate(false); void save(true); }} variant="primary">Save anyway</Button>
              <Button type="button" onClick={() => setDuplicate(false)} variant="secondary">Go back and check</Button>
            </div>
          </div>
        )}

        <div>
          <label htmlFor="serviceType" className="block text-sm font-semibold">Kind of service *</label>
          <select id="serviceType" value={serviceType} onChange={(e) => setServiceType(e.target.value as ServiceType)} className={inputClass} {...a11y('serviceType')}>
            {SERVICE_TYPES.map((t) => <option key={t} value={t}>{SERVICE_TYPE_LABELS[t]}</option>)}
          </select>
          {err('serviceType')}
        </div>
        <div>
          <label htmlFor="title" className="block text-sm font-semibold">Title *</label>
          <input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Mushroom Cultivation Seminar" className={inputClass} autoComplete="off" {...a11y('title')} />
          {err('title')}
        </div>
        <div>
          <label htmlFor="activityDate" className="block text-sm font-semibold">Date *</label>
          <input id="activityDate" type="date" value={activityDate} max={todayInManila()} onChange={(e) => setActivityDate(e.target.value)} className={inputClass} {...a11y('activityDate')} />
          {err('activityDate')}
        </div>
        <div>
          <label htmlFor="description" className="block text-sm font-semibold">Description (optional)</label>
          <textarea id="description" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} {...a11y('description')} />
          {err('description')}
        </div>
        <div>
          <label htmlFor="scope" className="block text-sm font-semibold">Scope (optional)</label>
          <input id="scope" value={scope} onChange={(e) => setScope(e.target.value)} placeholder="e.g. Open to farmers of Amadeo" className={inputClass} autoComplete="off" {...a11y('scope')} />
          {err('scope')}
        </div>

        <fieldset>
          <legend className="text-sm font-semibold">Participants and head-counts</legend>
          <p className="mt-1 text-xs text-leaf-900/70">
            Add the participant categories that attended. Blank counts are zero; totals are calculated automatically.
          </p>
          <div className="mt-3 hidden overflow-x-auto rounded-lg border-2 border-leaf-100 sm:block">
            <table className="w-full min-w-[35rem] text-left text-sm">
              <caption className="sr-only">Head-count by participant type</caption>
              <thead className="bg-leaf-50">
                <tr>
                  <th scope="col" className="p-2">Participant type</th>
                  <th scope="col" className="w-24 p-2">Male</th>
                  <th scope="col" className="w-24 p-2">Female</th>
                  <th scope="col" className="w-20 p-2 text-right">Total</th>
                  <th scope="col" className="w-24 p-2"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key} className="border-t border-leaf-100">
                    <td className="p-2">{participantInput(row)}</td>
                    <td className="p-2">{countInput(row, 'male')}</td>
                    <td className="p-2">{countInput(row, 'female')}</td>
                    <td className="p-2 text-right">{countValue(row.male) + countValue(row.female)}</td>
                    <td className="p-2 text-right">
                      <Button type="button" onClick={() => removeRow(row.key)} variant="danger" aria-label={`Remove ${row.name || 'participant'} row`}>Remove</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-leaf-100 bg-leaf-50 font-semibold">
                <tr>
                  <th scope="row" className="p-2">Grand total</th>
                  <td className="p-2">{maleTotal}</td>
                  <td className="p-2">{femaleTotal}</td>
                  <td className="p-2 text-right">{maleTotal + femaleTotal}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="mt-3 space-y-3 sm:hidden">
            {rows.map((row) => (
              <article key={row.key} className="space-y-3 rounded-lg border-2 border-leaf-100 bg-white p-3">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <label className="block text-sm font-medium">Participant type</label>
                    {participantInput(row)}
                  </div>
                  <Button type="button" onClick={() => removeRow(row.key)} variant="danger" aria-label={`Remove ${row.name || 'participant'} row`}>Remove</Button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-sm font-medium">Male{countInput(row, 'male')}</label>
                  <label className="block text-sm font-medium">Female{countInput(row, 'female')}</label>
                </div>
                <p className="text-right text-sm font-semibold">Total: {countValue(row.male) + countValue(row.female)}</p>
              </article>
            ))}
            <div className="grid grid-cols-3 gap-2 rounded-lg bg-leaf-50 p-3 text-center text-sm font-semibold">
              <p>Male<br />{maleTotal}</p>
              <p>Female<br />{femaleTotal}</p>
              <p>Grand total<br />{maleTotal + femaleTotal}</p>
            </div>
          </div>
          {err('attendance')}
          <Button type="button" onClick={addRow} variant="primary" className="mt-3">Add participant</Button>
        </fieldset>

        <div className="flex flex-col-reverse justify-end gap-3 pt-2 sm:flex-row">
          <Button type="button" onClick={onClose} variant="secondary">Cancel</Button>
          <Button type="submit" disabled={busy} variant="primary">{busy ? 'Saving...' : 'Save'}</Button>
        </div>
      </form>
    </Dialog>
  );
}
