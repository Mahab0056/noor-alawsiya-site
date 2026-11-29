'use client';

import { useActionState, useState } from 'react';
import { saveCollectionAction, type LibraryFormState } from '@/app/admin/library/actions';
import { LIBRARY_LIMITS } from '@/lib/library-rules';
import { Field, fieldProps } from '../Field';
import { FormErrors } from './FormErrors';

type Values = { id?: number; title: string; slug: string; description: string; credit: string; partsTotal: string; published: boolean };
const EMPTY: Values = { title: '', slug: '', description: '', credit: '', partsTotal: '', published: false };

/** Add a library collection, or edit one. A new collection starts hidden, so its videos can be added first. */
export function CollectionForm({ initial }: { initial?: Values }) {
  const [f, setF] = useState(initial ?? EMPTY);
  const [state, action, pending] = useActionState<LibraryFormState, FormData>(saveCollectionAction, undefined);
  const errors = state?.errors ?? {};
  const p = initial?.id ? `c${initial.id}-` : 'nc-';
  const set = (key: keyof Values) => (e: { target: { value: string } }) => setF({ ...f, [key]: e.target.value });

  return (
    <form action={action} noValidate>
      {initial?.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      <FormErrors errors={errors} />
      {state?.saved && !state.errors ? (
        <p className="alert ok" role="status">
          حُفظت المجموعة.
        </p>
      ) : null}
      <Field id={`${p}title`} label="اسم المجموعة" error={errors.title} required>
        <input {...fieldProps(`${p}title`, { error: errors.title, required: true })} name="title" value={f.title} onChange={set('title')} maxLength={LIBRARY_LIMITS.title} />
      </Field>
      <Field id={`${p}slug`} label="رابط الصفحة" hint={`عنوان الصفحة في الموقع: \u2066/library/${f.slug || '…'}\u2069. حروف إنجليزية صغيرة وأرقام وشرطات.`} error={errors.slug} required>
        <input {...fieldProps(`${p}slug`, { error: errors.slug, hint: true, required: true, ltr: true })} name="slug" value={f.slug} onChange={set('slug')} maxLength={LIBRARY_LIMITS.slug} autoCapitalize="off" spellCheck={false} />
      </Field>
      <Field id={`${p}description`} label="وصف قصير (اختياري)" error={errors.description}>
        <textarea {...fieldProps(`${p}description`, { error: errors.description })} name="description" value={f.description} onChange={set('description')} maxLength={LIBRARY_LIMITS.description} rows={3} />
      </Field>
      <Field id={`${p}credit`} label="سطر النسبة" hint="يظهر في الصفحة وتحت كل فيديو: من القارئ أو المحاضر، ومن أي قناة." error={errors.credit}>
        <input {...fieldProps(`${p}credit`, { error: errors.credit, hint: true })} name="credit" value={f.credit} onChange={set('credit')} maxLength={LIBRARY_LIMITS.credit} />
      </Field>
      <Field id={`${p}parts`} label="عدد الأجزاء (اختياري)" hint="لختمة كاملة ٣٠. كل جزء لم يُضف بعد أو أخفيته يظهر للزوار «قريباً». اتركه فارغاً لمجموعة غير مرقّمة." error={errors.partsTotal}>
        <input {...fieldProps(`${p}parts`, { error: errors.partsTotal, hint: true, ltr: true })} name="partsTotal" inputMode="numeric" value={f.partsTotal} onChange={set('partsTotal')} maxLength={4} style={{ maxWidth: 160 }} />
      </Field>
      <label className="opt" style={{ marginBottom: 14 }}>
        <input type="checkbox" name="published" checked={f.published} onChange={(e) => setF({ ...f, published: e.target.checked })} />
        منشورة: يراها كل زائر في صفحة المكتبة
      </label>
      <button className="btn k" type="submit" disabled={pending}>
        {pending ? 'جارٍ الحفظ…' : initial ? 'حفظ المجموعة' : 'إضافة المجموعة'}
      </button>
    </form>
  );
}
