'use client';

import { useActionState, useState } from 'react';
import { saveTeacherAction, type FormState } from '@/app/admin/courses/actions';
import { Field, fieldProps } from '../Field';
import { FormErrors } from './FormErrors';

type Values = { id?: number; name: string; title: string; specialty: string; published: boolean };
const EMPTY: Values = { name: '', title: '', specialty: '', published: true };

/** Add a teacher (no initial) or edit one. Field ids carry the teacher's id so several forms can share a page. */
export function TeacherForm({ initial }: { initial?: Values }) {
  const [f, setF] = useState(initial ?? EMPTY);
  const [state, action, pending] = useActionState(async (prev: FormState, form: FormData) => {
    const result = await saveTeacherAction(prev, form);
    if (!initial && result && !result.errors) setF(EMPTY);
    return result;
  }, undefined);
  const errors = state?.errors ?? {};
  const p = initial?.id ? `t${initial.id}-` : 'new-';
  const props = (key: 'name' | 'title' | 'specialty', opts: { hint?: boolean; required?: boolean } = {}) => ({
    ...fieldProps(`${p}${key}`, { error: errors[key], ...opts }),
    name: key,
    value: f[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [key]: e.target.value }),
    maxLength: 80,
  });

  return (
    <form action={action} noValidate>
      {initial?.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      <FormErrors errors={errors} />
      {state?.saved && !state.errors ? (
        <p className="alert ok" role="status">
          {initial ? 'حُفظت بيانات الأستاذ.' : 'أُضيف الأستاذ إلى آخر القائمة.'}
        </p>
      ) : null}
      <Field id={`${p}name`} label="الاسم" hint="بلا لقب، مثل «قاسم الكناني»." error={errors.name} required>
        <input {...props('name', { hint: true, required: true })} autoComplete="off" />
      </Field>
      <Field id={`${p}title`} label="اللقب والصفة" hint="مثل «الشيخ المقرئ · مدير المدرسة». أول كلمة منه تسبق الاسم في سطر الدورة." error={errors.title}>
        <input {...props('title', { hint: true })} autoComplete="off" />
      </Field>
      <Field id={`${p}specialty`} label="التخصص" hint="اختياري، مثل «النغم القرآني»." error={errors.specialty}>
        <input {...props('specialty', { hint: true })} autoComplete="off" />
      </Field>
      <label className="opt" style={{ marginBottom: 14 }}>
        <input type="checkbox" name="published" checked={f.published} onChange={(e) => setF({ ...f, published: e.target.checked })} />
        ظاهر في الموقع
      </label>
      <button className="btn k" type="submit" disabled={pending}>
        {pending ? 'جارٍ الحفظ…' : initial ? 'حفظ' : 'إضافة الأستاذ'}
      </button>
    </form>
  );
}
