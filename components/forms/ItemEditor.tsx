'use client';

import Link from 'next/link';
import { useActionState, useState } from 'react';
import { saveItemAction, type ItemState } from '@/app/admin/forms/actions';
import { arNum, canCarryPoints, isAutoScored, isChoice, isText, ITEM_KIND_LABEL, ITEM_KINDS, LIMITS, NO, YES, type FormKind, type ItemKind } from '@/lib/forms-rules';
import { Field, fieldProps } from '../Field';

export type EditableItem = { id: number; kind: ItemKind; label: string; options: string[]; required: boolean; correct: string[]; points: number };

type Draft = { kind: ItemKind; label: string; options: string; required: boolean; correct: string[]; points: string };

const empty = (exam: boolean): Draft => ({ kind: 'single', label: '', options: '', required: true, correct: [], points: exam ? '1' : '0' });
const fromItem = (i: EditableItem): Draft => ({ kind: i.kind, label: i.label, options: i.options.join('\n'), required: i.required, correct: i.correct, points: String(i.points) });

/**
 * Adds a question, or edits one (item given). For an exam the admin also marks the correct answer
 * among the options typed above, live, and gives the question its points.
 * locked: the question already has answers, so its type stays and its options can only be corrected or added to.
 * marksFrozen: an exam with handed-in responses, so no points change and no marked question is added.
 */
export function ItemEditor({ formId, formKind, item, locked, marksFrozen = false }: { formId: number; formKind: FormKind; item: EditableItem | null; locked: boolean; marksFrozen?: boolean }) {
  const exam = formKind === 'exam';
  const [d, setD] = useState<Draft>(item ? fromItem(item) : empty(exam && !marksFrozen));
  const [state, action, pending] = useActionState(async (prev: ItemState, form: FormData) => {
    const result = await saveItemAction(prev, form);
    if (result && !result.error) setD(empty(exam && !marksFrozen));
    return result;
  }, undefined);

  const options = isChoice(d.kind) ? [...new Set(d.options.split(/\r?\n/).map((o) => o.trim().replace(/\s+/g, ' ')).filter(Boolean))] : d.kind === 'yes_no' ? [YES, NO] : [];
  const correct = d.correct.filter((c) => options.includes(c));
  const points = Number(d.points.replace(/[٠-٩]/g, (x) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(x))));
  const marked = exam && canCarryPoints(d.kind);
  const set = (patch: Partial<Draft>) => setD((old) => ({ ...old, ...patch }));
  const toggleCorrect = (o: string, checked: boolean) => set({ correct: d.kind === 'multi' ? (checked ? [...correct, o] : correct.filter((c) => c !== o)) : [o] });

  return (
    <form action={action} noValidate>
      <input type="hidden" name="formId" value={formId} />
      {item ? <input type="hidden" name="itemId" value={item.id} /> : null}
      {state?.error ? (
        <p className="alert bad" role="alert">
          {state.error}
        </p>
      ) : null}
      {state?.saved && !state.error ? (
        <p className="alert ok" role="status">
          أُضيف السؤال إلى آخر النموذج.
        </p>
      ) : null}

      <Field id="kind" label="نوع السؤال" hint={locked ? 'على السؤال إجابات، فلا يتغيّر نوعه.' : undefined} required>
        <select {...fieldProps('kind', { required: true, hint: locked })} value={d.kind} onChange={(e) => set({ kind: e.target.value as ItemKind, correct: [] })} disabled={locked}>
          {ITEM_KINDS.map((k) => (
            <option key={k} value={k}>
              {ITEM_KIND_LABEL[k]}
            </option>
          ))}
        </select>
      </Field>
      {locked ? <input type="hidden" name="kind" value={d.kind} /> : null}

      <Field id="label" label="نص السؤال" required>
        <textarea {...fieldProps('label', { required: true })} rows={2} value={d.label} onChange={(e) => set({ label: e.target.value })} maxLength={LIMITS.label} />
      </Field>

      {isChoice(d.kind) ? (
        <Field
          id="options"
          label="الخيارات"
          hint={locked ? 'على السؤال إجابات: صحّح نص الخيار في سطره، أو أضف خيارات في الآخر. لا يُحذف خيار ولا يتغيّر الترتيب.' : `كل خيار في سطر، من خيارين إلى ${arNum(LIMITS.options)} خياراً.`}
          required
        >
          <textarea {...fieldProps('options', { hint: true, required: true })} rows={4} value={d.options} onChange={(e) => set({ options: e.target.value })} maxLength={3000} />
        </Field>
      ) : null}

      {marked ? (
        <div className="two">
          <Field
            id="points"
            label="درجة السؤال"
            hint={marksFrozen ? 'وصلت إجابات مسلَّمة: لا تتغيّر الدرجات ولا يُضاف سؤال بدرجة. انسخ النموذج للتعديل.' : isText(d.kind) ? 'يصحّحه المشرف من صفحة النتائج.' : 'صفر: سؤال بلا درجة.'}
          >
            <input {...fieldProps('points', { hint: true, ltr: true })} inputMode="numeric" value={d.points} onChange={(e) => set({ points: e.target.value })} maxLength={3} readOnly={marksFrozen} />
          </Field>
        </div>
      ) : exam && d.kind === 'rating' ? (
        <p className="hint" style={{ marginBottom: 16 }}>
          سؤال التقييم لا يُصحَّح ولا درجة له.
        </p>
      ) : null}

      {marked && isAutoScored(d.kind) && points > 0 ? (
        <fieldset className="field">
          <legend className="lbl">
            {d.kind === 'multi' ? 'الإجابات الصحيحة' : 'الإجابة الصحيحة'}
            <em className="req" aria-hidden="true">
              {' '}
              *
            </em>
          </legend>
          {options.length < 2 ? (
            <span className="hint">اكتب الخيارات أولاً، ثم اختر الصحيح منها هنا.</span>
          ) : (
            <div className={`opts${options.length === 2 ? ' c2' : ''}`}>
              {options.map((o) => (
                <label className="opt" key={o}>
                  <input type={d.kind === 'multi' ? 'checkbox' : 'radio'} name="correct" value={o} checked={correct.includes(o)} onChange={(e) => toggleCorrect(o, e.target.checked)} />
                  {o}
                </label>
              ))}
            </div>
          )}
          {d.kind === 'multi' ? <span className="hint">تُحسب الدرجة كاملة لمن يختار كل الإجابات الصحيحة ولا شيء غيرها.</span> : null}
        </fieldset>
      ) : null}

      <label className="opt">
        <input type="checkbox" name="required" checked={d.required} onChange={(e) => set({ required: e.target.checked })} />
        سؤال مطلوب
      </label>
      {exam && item ? <p className="hint" style={{ marginTop: 10 }}>تعديل الإجابة الصحيحة أو الدرجة يعيد تصحيح الإجابات التي وصلت.</p> : null}

      <div className="facts">
        <button className="btn k" type="submit" disabled={pending}>
          {pending ? 'جارٍ الحفظ…' : item ? 'حفظ التعديل' : 'إضافة السؤال'}
        </button>
        {item ? (
          <Link className="btn w" href={`/admin/forms/${formId}#items`}>
            إلغاء
          </Link>
        ) : null}
      </div>
    </form>
  );
}
