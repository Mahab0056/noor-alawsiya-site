'use client';

import { useActionState, useState } from 'react';
import { createFormAction, type CreateState } from '@/app/admin/forms/actions';
import { LIMITS, type FormKind } from '@/lib/forms-rules';
import { Field, fieldProps } from '../Field';

export function NewFormForm() {
  const [kind, setKind] = useState<FormKind>('survey');
  const [title, setTitle] = useState('');
  const [state, action, pending] = useActionState<CreateState, FormData>(createFormAction, undefined);

  return (
    <form action={action} noValidate>
      {state?.error ? (
        <p className="alert bad" role="alert">
          {state.error}
        </p>
      ) : null}
      <fieldset className="field">
        <legend className="lbl">النوع</legend>
        <div className="opts c2">
          <label className="opt">
            <input type="radio" name="kind" value="survey" checked={kind === 'survey'} onChange={() => setKind('survey')} />
            استبيان
          </label>
          <label className="opt">
            <input type="radio" name="kind" value="exam" checked={kind === 'exam'} onChange={() => setKind('exam')} />
            امتحان
          </label>
        </div>
        <span className="hint">{kind === 'exam' ? 'أسئلة لها إجابات صحيحة ودرجات، ونتيجة نجاح أو رسوب.' : 'أسئلة رأي أو معلومات، بلا درجات.'}</span>
      </fieldset>
      <Field id="title" label="العنوان" hint="يظهر للطالب في أعلى الصفحة وفي رسالة واتساب." required>
        <input {...fieldProps('title', { hint: true, required: true })} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={LIMITS.title} autoComplete="off" />
      </Field>
      <button className="btn k" type="submit" disabled={pending}>
        {pending ? 'جارٍ الإنشاء…' : 'إنشاء النموذج'}
      </button>
      <p className="hint" style={{ marginTop: 10 }}>
        يُنشأ النموذج مغلقاً. أضف الأسئلة ثم افتحه حين تريد استقبال الإجابات.
      </p>
    </form>
  );
}
