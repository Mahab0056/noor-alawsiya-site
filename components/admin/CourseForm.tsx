'use client';

import { useActionState, useState } from 'react';
import { saveCourseAction, type FormState } from '@/app/admin/courses/actions';
import { KIND_LINE, KIND_TAG, KINDS, LIMITS, STATUS_NAME, STATUSES, teacherLine, type CourseKind } from '@/lib/course-rules';
import { Field, fieldProps } from '../Field';
import { FormErrors } from './FormErrors';

export type CourseValues = {
  id?: number;
  name: string;
  kind: string;
  kindLabel: string;
  teacher: string;
  teacherIds: number[];
  place: string;
  start: string;
  schedule: string;
  seats: string;
  status: string;
  note: string;
  graduates: string;
  published: boolean;
  registrationOpen: boolean;
  featured: boolean;
};

type TeacherOption = { id: number; name: string; title: string; published: boolean };
type TextKey = 'name' | 'kindLabel' | 'teacher' | 'place' | 'start' | 'schedule' | 'note' | 'graduates';

/** Add or edit a course. Ticking teachers fills the teacher line, unless the admin wrote their own. */
export function CourseForm({ initial, teachers }: { initial: CourseValues; teachers: TeacherOption[] }) {
  const [f, setF] = useState(initial);
  const [state, action, pending] = useActionState<FormState, FormData>(saveCourseAction, undefined);
  const errors = state?.errors ?? {};
  const set = <K extends keyof CourseValues>(key: K, value: CourseValues[K]) => setF((v) => ({ ...v, [key]: value }));

  const lineFor = (ids: number[]) => teacherLine(ids.map((id) => teachers.find((t) => t.id === id)).filter((t) => t !== undefined));
  const toggleTeacher = (id: number, on: boolean) =>
    setF((v) => {
      const ids = on ? [...v.teacherIds, id] : v.teacherIds.filter((x) => x !== id);
      const auto = v.teacher.trim() === '' || v.teacher === lineFor(v.teacherIds);
      return { ...v, teacherIds: ids, teacher: auto ? lineFor(ids) : v.teacher };
    });

  const input = (key: TextKey, max: number, opts: { hint?: boolean; required?: boolean } = {}) => (
    <input {...fieldProps(key, { error: errors[key], ...opts })} value={f[key]} onChange={(e) => set(key, e.target.value)} maxLength={max} />
  );
  const kindHint = f.kind ? `اتركه فارغاً ليظهر «${KIND_LINE[f.kind as CourseKind]}».` : 'مثل «أحكام التلاوة والتجويد».';

  return (
    <form action={action} noValidate className="cform">
      {f.id ? <input type="hidden" name="id" value={f.id} /> : null}
      <FormErrors errors={errors} />
      {state?.saved && !state.errors ? (
        <p className="alert ok" role="status">
          حُفظت التعديلات وظهرت في الموقع.
        </p>
      ) : null}

      <Field id="name" label="اسم الدورة" error={errors.name} required>
        {input('name', LIMITS.name, { required: true })}
      </Field>
      <div className="two">
        <Field id="kind" label="نوع الدورة" error={errors.kind}>
          <select {...fieldProps('kind', { error: errors.kind })} value={f.kind} onChange={(e) => set('kind', e.target.value)}>
            <option value="">غير مذكور</option>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_TAG[k]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="kindLabel" label="السطر تحت الاسم" hint={kindHint} error={errors.kindLabel}>
          {input('kindLabel', LIMITS.kindLabel, { hint: true })}
        </Field>
      </div>

      <fieldset className="field">
        <legend className="lbl">أساتذة الدورة</legend>
        {teachers.length === 0 ? (
          <p className="hint">لا أساتذة في القائمة بعد. أضفهم من صفحة الأساتذة، أو اكتب الاسم في الحقل التالي.</p>
        ) : (
          <div className="chips">
            {teachers.map((t) => (
              <label className="opt chip" key={t.id}>
                <input type="checkbox" name="teacherIds" value={t.id} checked={f.teacherIds.includes(t.id)} onChange={(e) => toggleTeacher(t.id, e.target.checked)} />
                <span>
                  {t.name}
                  {t.published ? null : <small className="mute"> (مخفي)</small>}
                </span>
              </label>
            ))}
          </div>
        )}
        {errors.teacherIds ? <span className="err">{errors.teacherIds}</span> : null}
      </fieldset>
      <Field id="teacher" label="سطر الأستاذ كما يظهر في الموقع" hint="يُكتب تلقائياً من الأساتذة المختارين، ويمكنك تعديله." error={errors.teacher} required>
        {input('teacher', LIMITS.teacher, { hint: true, required: true })}
      </Field>

      <div className="two">
        <Field id="place" label="المكان" error={errors.place}>
          {input('place', LIMITS.place)}
        </Field>
        <Field id="start" label="تاريخ البداية" hint="كما تريد أن يظهر، مثل «٢٦ أيلول ٢٠٢٦»." error={errors.start}>
          {input('start', LIMITS.start, { hint: true })}
        </Field>
      </div>
      <div className="two">
        <Field id="schedule" label="المواعيد" hint="مثل «السبت والثلاثاء بعد صلاة العشاء». اختياري." error={errors.schedule}>
          {input('schedule', LIMITS.schedule, { hint: true })}
        </Field>
        <Field id="seats" label="عدد المقاعد" hint="حين يكتمل بالطلاب المقبولين يُغلق التسجيل تلقائياً. اتركه فارغاً بلا حد." error={errors.seats}>
          <input {...fieldProps('seats', { error: errors.seats, hint: true })} inputMode="numeric" value={f.seats} onChange={(e) => set('seats', e.target.value)} maxLength={6} />
        </Field>
      </div>
      <div className="two">
        <Field id="status" label="حالة الدورة" error={errors.status} required>
          <select {...fieldProps('status', { error: errors.status, required: true })} value={f.status} onChange={(e) => set('status', e.target.value)}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s === 'open' ? 'قائمة الآن' : STATUS_NAME[s]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="graduates" label="عدد المتخرجين" hint="كما في السجل، مثل «٥» أو «٥ مجازين»." error={errors.graduates}>
          {input('graduates', LIMITS.graduates, { hint: true })}
        </Field>
      </div>
      <Field id="note" label="ملاحظة تحت الحالة" hint="مثل «تخرّجت في محفل ١٢ أيلول ٢٠٢٥». الدورة التي تذكر «محفل» تظهر في بطاقة محفل التخرّج." error={errors.note}>
        {input('note', LIMITS.note, { hint: true })}
      </Field>

      <fieldset className="field">
        <legend className="lbl">الظهور والتسجيل</legend>
        <label className="opt">
          <input type="checkbox" name="published" checked={f.published} onChange={(e) => set('published', e.target.checked)} />
          ظاهرة في الموقع
        </label>
        <label className="opt">
          <input type="checkbox" name="registrationOpen" checked={f.registrationOpen} onChange={(e) => set('registrationOpen', e.target.checked)} />
          التسجيل مفتوح من الموقع (للدورات القائمة فقط)
        </label>
        <label className="opt">
          <input type="checkbox" name="featured" checked={f.featured} onChange={(e) => set('featured', e.target.checked)} />
          تظهر في الصفحة الرئيسية
        </label>
      </fieldset>

      <button className="btn k" type="submit" disabled={pending}>
        {pending ? 'جارٍ الحفظ…' : f.id ? 'حفظ التعديلات' : 'إضافة الدورة'}
      </button>
    </form>
  );
}
