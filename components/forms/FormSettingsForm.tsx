'use client';

import { useActionState, useState } from 'react';
import { saveSettingsAction, type SettingsState } from '@/app/admin/forms/actions';
import { arCount, LIMITS, NOUN, type FormKind } from '@/lib/forms-rules';
import { Field, fieldProps } from '../Field';

export type SettingsValues = {
  kind: FormKind;
  title: string;
  description: string;
  courseId: string;
  opensAt: string;
  closesAt: string;
  onePerPhone: boolean;
  anonymous: boolean;
  passPercent: string;
  timeLimit: string;
  showScore: boolean;
  showAnswers: boolean;
};

/**
 * locked: answers have arrived, so the type and the anonymity stay as they are.
 * running: timed attempts in progress, during which the time limit stays as it is.
 */
export function FormSettingsForm({ formId, initial, courses, locked, running = 0 }: { formId: number; initial: SettingsValues; courses: { id: number; name: string; teacher: string; visible?: boolean }[]; locked: boolean; running?: number }) {
  const [v, setV] = useState(initial);
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveSettingsAction, undefined);
  const errors = state?.errors ?? {};
  const set = <K extends keyof SettingsValues>(key: K, value: SettingsValues[K]) => setV((old) => ({ ...old, [key]: value }));
  const exam = v.kind === 'exam';

  return (
    <form action={action} noValidate>
      <input type="hidden" name="formId" value={formId} />
      {state?.error || Object.keys(errors).length ? (
        <p className="alert bad" role="alert">
          {state?.error ?? 'بعض الحقول تحتاج تصحيحاً. راجع الملاحظات تحت كل حقل.'}
        </p>
      ) : state?.saved ? (
        <p className="alert ok" role="status">
          حُفظت الإعدادات.
        </p>
      ) : null}

      <div className="fgrid">
        <div>
          <fieldset className="field">
            <legend className="lbl">النوع</legend>
            <div className="opts c2">
              {(['survey', 'exam'] as const).map((k) => (
                <label className="opt" key={k}>
                  <input type="radio" name={locked ? undefined : 'kind'} value={k} checked={v.kind === k} onChange={() => set('kind', k)} disabled={locked} />
                  {k === 'exam' ? 'امتحان' : 'استبيان'}
                </label>
              ))}
            </div>
            {locked ? <span className="hint">وصلت إجابات، فلا يتغيّر النوع. انسخ النموذج لعمل نسخة من نوع آخر.</span> : null}
          </fieldset>
          {locked ? <input type="hidden" name="kind" value={v.kind} /> : null}

          <Field id="title" label="العنوان" error={errors.title} required>
            <input {...fieldProps('title', { error: errors.title, required: true })} value={v.title} onChange={(e) => set('title', e.target.value)} maxLength={LIMITS.title} />
          </Field>
          <Field id="description" label="الوصف" hint="تعليمات قصيرة تظهر للطالب تحت العنوان. اختياري." error={errors.description}>
            <textarea {...fieldProps('description', { error: errors.description, hint: true })} rows={3} value={v.description} onChange={(e) => set('description', e.target.value)} maxLength={LIMITS.description} />
          </Field>
          <Field id="courseId" label="الدورة المرتبطة" hint="تظهر قائمة طلابها المقبولين في صفحة «الإرسال». اختياري." error={errors.courseId}>
            <select {...fieldProps('courseId', { error: errors.courseId, hint: true })} value={v.courseId} onChange={(e) => set('courseId', e.target.value)}>
              <option value="">بلا دورة</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.teacher}
                  {c.visible === false ? ' (مخفية في الموقع)' : ''}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div>
          <div className="two">
            <Field id="opensAt" label="يبدأ في" hint="بتوقيت بغداد. فارغ: من لحظة الفتح." error={errors.opensAt}>
              <input {...fieldProps('opensAt', { error: errors.opensAt, hint: true, ltr: true })} type="datetime-local" value={v.opensAt} onChange={(e) => set('opensAt', e.target.value)} />
            </Field>
            <Field id="closesAt" label="ينتهي في" hint="بتوقيت بغداد. فارغ: حتى تغلقه." error={errors.closesAt}>
              <input {...fieldProps('closesAt', { error: errors.closesAt, hint: true, ltr: true })} type="datetime-local" value={v.closesAt} onChange={(e) => set('closesAt', e.target.value)} />
            </Field>
          </div>

          <label className="opt">
            <input type="checkbox" name="onePerPhone" checked={v.onePerPhone} onChange={(e) => set('onePerPhone', e.target.checked)} />
            <span>
              إجابة واحدة لكل رقم هاتف
              <small className="hint d">الإخوة المسجّلون على رقم ولي أمر واحد لا يجيب منهم إلا واحد؛ أطفئ الخيار إن كان هذا حالهم.</small>
            </span>
          </label>

          {!exam ? (
            <label className="opt">
              <input type="checkbox" name={locked ? undefined : 'anonymous'} checked={v.anonymous} onChange={(e) => set('anonymous', e.target.checked)} disabled={locked} />
              <span>
                استبيان مجهول الهوية
                <small className="hint d">
                  لا يُطلب الاسم، ولا يظهر رقم الهاتف للإدارة. إن كان خيار «إجابة واحدة لكل رقم» مفعّلاً يُطلب الرقم لمنع التكرار فقط، ويُحفظ بصمةً مشفّرة تُمحى عند إغلاق الاستبيان.
                  {locked ? ' وصلت إجابات، فلا يتغيّر هذا الخيار.' : ''}
                </small>
              </span>
            </label>
          ) : null}
          {locked && v.anonymous && !exam ? <input type="hidden" name="anonymous" value="on" /> : null}

          {exam ? (
            <>
              <div className="two" style={{ marginTop: 14 }}>
                <Field id="passPercent" label="درجة النجاح (٪)" hint="نسبة من مجموع الدرجات." error={errors.passPercent}>
                  <input {...fieldProps('passPercent', { error: errors.passPercent, hint: true, ltr: true })} inputMode="numeric" value={v.passPercent} onChange={(e) => set('passPercent', e.target.value)} maxLength={3} />
                </Field>
                <Field
                  id="timeLimit"
                  label="مدة الامتحان (دقيقة)"
                  hint={running ? `يمتحن الآن ${arCount(running, NOUN.person)}: لا تتغيّر المدة حتى تنتهي المحاولات الجارية.` : 'فارغ: بلا وقت محدد.'}
                  error={errors.timeLimit}
                >
                  <input {...fieldProps('timeLimit', { error: errors.timeLimit, hint: true, ltr: true })} inputMode="numeric" value={v.timeLimit} onChange={(e) => set('timeLimit', e.target.value)} maxLength={3} readOnly={running > 0} />
                </Field>
              </div>
              <label className="opt">
                <input type="checkbox" name="showScore" checked={v.showScore} onChange={(e) => set('showScore', e.target.checked)} />
                يرى الطالب درجته بعد التسليم
              </label>
              <label className="opt">
                <input type="checkbox" name="showAnswers" checked={v.showScore && v.showAnswers} onChange={(e) => set('showAnswers', e.target.checked)} disabled={!v.showScore} />
                <span>
                  يرى الطالب الإجابات الصحيحة
                  <small className="hint d">تظهر له بعد موعد الانتهاء، أو بعد إغلاق الامتحان إن لم يُحدَّد موعد، حتى لا تصل إلى من لم يمتحن بعد. الدرجة تظهر فور التسليم.</small>
                </span>
              </label>
            </>
          ) : null}
        </div>
      </div>

      <button className="btn k" type="submit" disabled={pending} style={{ marginTop: 16 }}>
        {pending ? 'جارٍ الحفظ…' : 'حفظ الإعدادات'}
      </button>
    </form>
  );
}
