'use client';

import { useActionState, useState } from 'react';
import { saveLessonAction, type FormState } from '@/app/admin/courses/actions';
import { LESSON_KIND_LABEL, LESSON_KINDS, MAX_LESSON_TEXT, type LessonKind } from '@/lib/course-rules';
import { youtubeEmbedUrl, youtubeId } from '@/lib/youtube';
import { Field, fieldProps } from '../Field';
import { FormErrors } from './FormErrors';

type Values = { id?: number; title: string; kind: LessonKind; body: string; url: string; published: boolean };
const EMPTY: Values = { title: '', kind: 'video', body: '', url: '', published: true };

/** Add a lesson to a course, or edit one. A video link shows a preview as soon as it is recognised. */
export function LessonForm({ courseId, initial }: { courseId: number; initial?: Values }) {
  const [f, setF] = useState(initial ?? EMPTY);
  const [state, action, pending] = useActionState(async (prev: FormState, form: FormData) => {
    const result = await saveLessonAction(prev, form);
    if (!initial && result && !result.errors) setF(EMPTY);
    return result;
  }, undefined);
  const errors = state?.errors ?? {};
  const p = initial?.id ? `l${initial.id}-` : 'nl-';
  const video = f.kind === 'video' ? youtubeId(f.url) : null;

  return (
    <form action={action} noValidate>
      <input type="hidden" name="courseId" value={courseId} />
      {initial?.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      <FormErrors errors={errors} />
      {state?.saved && !state.errors ? (
        <p className="alert ok" role="status">
          {initial ? 'حُفظ الدرس.' : 'أُضيف الدرس إلى آخر القائمة.'}
        </p>
      ) : null}
      <Field id={`${p}title`} label="عنوان الدرس" error={errors.title} required>
        <input {...fieldProps(`${p}title`, { error: errors.title, required: true })} name="title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={120} />
      </Field>
      <fieldset className="field">
        <legend className="lbl">نوع الدرس</legend>
        <div className="chips">
          {LESSON_KINDS.map((k) => (
            <label className="opt chip" key={k}>
              <input type="radio" name="kind" value={k} checked={f.kind === k} onChange={() => setF({ ...f, kind: k })} />
              {LESSON_KIND_LABEL[k]}
            </label>
          ))}
        </div>
      </fieldset>
      {f.kind !== 'text' ? (
        <Field
          id={`${p}url`}
          label={f.kind === 'video' ? 'رابط الفيديو على يوتيوب' : 'رابط ملف PDF'}
          hint={f.kind === 'video' ? 'ارفع الفيديو على يوتيوب «غير مدرج»، ثم الصق رابطه هنا.' : 'رابط كامل يبدأ بـ https://، مثل رابط مشاركة من Google Drive.'}
          error={errors.url}
          required
        >
          <input {...fieldProps(`${p}url`, { error: errors.url, hint: true, required: true, ltr: true })} name="url" type="url" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} maxLength={500} />
        </Field>
      ) : null}
      {video ? (
        <div className="vid sm">
          <iframe src={youtubeEmbedUrl(video)} title={`معاينة: ${f.title || 'الفيديو'}`} loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" />
        </div>
      ) : null}
      <Field
        id={`${p}body`}
        label={f.kind === 'text' ? 'نص الدرس' : 'شرح مرافق (اختياري)'}
        hint="اترك سطراً فارغاً بين الفقرات."
        error={errors.body}
        required={f.kind === 'text'}
      >
        <textarea {...fieldProps(`${p}body`, { error: errors.body, hint: true, required: f.kind === 'text' })} name="body" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} maxLength={MAX_LESSON_TEXT} rows={f.kind === 'text' ? 8 : 3} />
      </Field>
      <label className="opt" style={{ marginBottom: 14 }}>
        <input type="checkbox" name="published" checked={f.published} onChange={(e) => setF({ ...f, published: e.target.checked })} />
        منشور للطلاب المقبولين في الدورة
      </label>
      <button className="btn k" type="submit" disabled={pending}>
        {pending ? 'جارٍ الحفظ…' : initial ? 'حفظ الدرس' : 'إضافة الدرس'}
      </button>
    </form>
  );
}
