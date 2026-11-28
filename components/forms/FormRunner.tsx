'use client';

import { useActionState, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { startExamAction, submitFormAction, type RunnerState } from '@/app/f/actions';
import type { PublicResult } from '@/lib/form-public';
import { answerKey, arCount, arNum, clock, FORM_KIND_LABEL, isText, LIMITS, NOUN, optionsOf, RATING_ENDS, RATING_MAX, type FieldErrors, type FormKind, type PublicItem } from '@/lib/forms-rules';
import { Field, fieldProps } from '../Field';
import { Icon } from '../Icon';

export type RunnerForm = {
  token: string;
  kind: FormKind;
  title: string;
  description: string;
  courseName: string | null;
  closesAt: string | null; // already formatted on the server
  timeLimitMinutes: number | null;
  totalPoints: number;
  manualMarks: boolean;
  items: PublicItem[];
  asks: { name: boolean; phone: boolean };
  anonymous: boolean;
};

type Prefill = { name: string; phone: string } | null;
type Attempt = { name: string; deadline: number; serverNow: number };
type Answers = Record<string, string | string[]>;

/**
 * The form a respondent fills in at /f/<token>.
 * fill: untimed, everything on one page. start: a timed exam before its clock starts (questions not shown yet).
 * timed: the clock is running on the server; the page counts down and hands the answers in by itself at zero.
 */
export function FormRunner({ form, mode, prefill, attempt, expired, submitted }: { form: RunnerForm; mode: 'fill' | 'start' | 'timed'; prefill: Prefill; attempt?: Attempt; expired?: boolean; submitted?: boolean }) {
  return (
    <>
      <Head form={form} />
      {mode === 'start' ? <StartExam form={form} prefill={prefill} expired={expired} submitted={submitted} /> : <Answer form={form} prefill={prefill} attempt={mode === 'timed' ? attempt : undefined} />}
    </>
  );
}

function Head({ form }: { form: RunnerForm }) {
  const n = form.items.length;
  return (
    <div className="card fp-head">
      <div className="fp-tags">
        <span className="tag y">{FORM_KIND_LABEL[form.kind]}</span>
        {form.courseName ? <span className="tag">{form.courseName}</span> : null}
      </div>
      <h1>{form.title}</h1>
      {form.description ? <p className="fp-desc">{form.description}</p> : null}
      <ul className="fp-facts">
        <li>
          <Icon name="list" size="s" />
          {arCount(n, NOUN.question)}
        </li>
        {form.kind === 'exam' && form.totalPoints > 0 ? (
          <li>
            <Icon name="star" size="s" />
            الدرجة الكلية {arNum(form.totalPoints)}
          </li>
        ) : null}
        {form.timeLimitMinutes ? (
          <li>
            <Icon name="clock" size="s" />
            المدة: {arCount(form.timeLimitMinutes, NOUN.minute)}
          </li>
        ) : null}
        {form.closesAt ? (
          <li>
            <Icon name="cal" size="s" />
            آخر موعد {form.closesAt}
          </li>
        ) : null}
        {form.anonymous ? (
          <li>
            <Icon name="shield" size="s" />
            مجهول الهوية
          </li>
        ) : null}
      </ul>
    </div>
  );
}

/** Name and phone, prefilled for a signed-in student. An anonymous survey asks the phone only to stop repeats, or nothing. */
function Identity({ form, prefill, name, phone, setName, setPhone, errors }: { form: RunnerForm; prefill: Prefill; name: string; phone: string; setName: (v: string) => void; setPhone: (v: string) => void; errors: Record<string, string> }) {
  if (!form.asks.name && !form.asks.phone) {
    return (
      <p className="alert info">
        <Icon name="shield" size="s" /> استبيان مجهول الهوية: لا نطلب اسمك ولا رقمك.
      </p>
    );
  }
  return (
    <div className="card q">
      <h2 className="qh">{form.asks.name ? 'بياناتك' : 'رقم الهاتف'}</h2>
      {prefill ? <p className="h">عبّأنا الاسم والرقم من حسابك في الموقع، ويمكنك تعديلهما.</p> : null}
      {form.asks.name ? (
        <Field id="name" label="الاسم الكامل" error={errors.name} required>
          <input {...fieldProps('name', { error: errors.name, required: true })} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={LIMITS.name} />
        </Field>
      ) : null}
      {form.asks.phone ? (
        <Field
          id="phone"
          label="رقم الهاتف"
          hint={form.anonymous ? 'لمنع تكرار الإجابة فقط: لا يُحفظ الرقم ولا يظهر للإدارة.' : 'رقم عراقي، مثل 07701234567. للقاصر رقم ولي الأمر.'}
          error={errors.phone}
          required
        >
          <input {...fieldProps('phone', { error: errors.phone, hint: true, required: true, ltr: true })} value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel" maxLength={20} />
        </Field>
      ) : null}
    </div>
  );
}

/** False in the server HTML and until React has taken over the page, then true. */
const noop = () => () => {};
function useHydrated() {
  return useSyncExternalStore(noop, () => true, () => false);
}

const without = (errors: FieldErrors, key: string) => (errors[key] ? Object.fromEntries(Object.entries(errors).filter(([k]) => k !== key)) : errors);

function useFocusFirstError(state: RunnerState, root: RefObject<HTMLElement | null>, top: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!state || state.result) return;
    const bad = root.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    (bad ?? top.current)?.focus();
  }, [state, root, top]);
}

function StartExam({ form, prefill, expired, submitted }: { form: RunnerForm; prefill: Prefill; expired?: boolean; submitted?: boolean }) {
  const [name, setName] = useState(prefill?.name ?? '');
  const [phone, setPhone] = useState(prefill?.phone ?? '');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [state, action, pending] = useActionState(async (prev: RunnerState, form: FormData) => {
    const result = await startExamAction(prev, form);
    setErrors(result?.errors ?? {});
    return result;
  }, undefined);
  const root = useRef<HTMLFormElement>(null);
  const top = useRef<HTMLParagraphElement>(null);
  const ready = useHydrated();
  useFocusFirstError(state, root, top);

  return (
    <form action={action} ref={root} noValidate>
      <input type="hidden" name="token" value={form.token} />
      {state?.message ? (
        <p className="alert bad" role="alert" ref={top} tabIndex={-1}>
          {state.message}
        </p>
      ) : submitted ? (
        <p className="alert ok">سلّمت هذا الامتحان من هذا المتصفح. شكراً لك.</p>
      ) : expired ? (
        <p className="alert bad">انتهى وقت محاولتك السابقة قبل التسليم.</p>
      ) : null}
      <Identity
        form={form}
        prefill={prefill}
        name={name}
        phone={phone}
        setName={(v) => (setName(v), setErrors((e) => without(e, 'name')))}
        setPhone={(v) => (setPhone(v), setErrors((e) => without(e, 'phone')))}
        errors={errors}
      />
      <div className="card q fp-rules">
        <h2 className="qh">قبل أن تبدأ</h2>
        <ul>
          <li>يبدأ العدّ حين تضغط «ابدأ الامتحان»، ومدته {arCount(form.timeLimitMinutes ?? 0, NOUN.minute)}، ولا يتوقف إذا أغلقت الصفحة.</li>
          <li>إذا انقطع الاتصال فافتح الرابط نفسه وأدخل الاسم والرقم نفسيهما لتكمل في الوقت الباقي.</li>
          <li>تُرسل إجاباتك تلقائياً عند انتهاء الوقت.</li>
        </ul>
      </div>
      <button className="btn k fp-go" type="submit" disabled={pending || !ready}>
        {!ready ? 'جارٍ تحميل الصفحة…' : pending ? 'جارٍ البدء…' : 'ابدأ الامتحان'}
      </button>
    </form>
  );
}

function Answer({ form, prefill, attempt }: { form: RunnerForm; prefill: Prefill; attempt?: Attempt }) {
  const [name, setName] = useState(prefill?.name ?? '');
  const [phone, setPhone] = useState(prefill?.phone ?? '');
  const [answers, setAnswers] = useState<Answers>({});
  const [errors, setErrors] = useState<FieldErrors>({});
  const [state, action, pending] = useActionState(async (prev: RunnerState, form: FormData) => {
    const result = await submitFormAction(prev, form);
    setErrors(result?.errors ?? {});
    return result;
  }, undefined);
  const root = useRef<HTMLFormElement>(null);
  const top = useRef<HTMLParagraphElement>(null);
  const auto = useRef<HTMLInputElement>(null);
  const ready = useHydrated();
  useFocusFirstError(state, root, top);
  const exam = form.kind === 'exam';

  const left = useCountdown(attempt);
  const fired = useRef(false);
  useEffect(() => {
    if (left === null || left > 0 || fired.current || state?.result) return;
    fired.current = true;
    if (auto.current) auto.current.value = '1';
    root.current?.requestSubmit();
  }, [left, state]);

  if (state?.result) return <Result form={form} result={state.result} />;

  const set = (item: PublicItem, value: string | string[]) => {
    setAnswers((old) => ({ ...old, [answerKey(item.id)]: value }));
    setErrors((e) => without(e, answerKey(item.id)));
  };
  const count = Object.keys(errors).length;

  return (
    <form action={action} ref={root} noValidate>
      <input type="hidden" name="token" value={form.token} />
      <input type="hidden" name="auto" value="0" ref={auto} />
      {left !== null ? (
        <div className={`fp-timer${left <= 60_000 ? ' low' : ''}`} role="timer" aria-label="الوقت المتبقي">
          <Icon name="clock" size="s" />
          الوقت المتبقي <b className="num">{clock(left)}</b>
          {left <= 0 ? <span>· جارٍ التسليم…</span> : null}
        </div>
      ) : null}
      {state?.message ? (
        <p className="alert bad" role="alert" ref={top} tabIndex={-1}>
          {state.message}
          {count > 1 ? ` (${arNum(count)})` : ''}
        </p>
      ) : null}

      {attempt ? (
        <p className="alert info">
          تجيب باسم <b>{attempt.name}</b>.
        </p>
      ) : (
        <Identity
          form={form}
          prefill={prefill}
          name={name}
          phone={phone}
          setName={(v) => (setName(v), setErrors((e) => without(e, 'name')))}
          setPhone={(v) => (setPhone(v), setErrors((e) => without(e, 'phone')))}
          errors={errors}
        />
      )}

      {form.items.map((item, i) => (
        <Question key={item.id} item={item} n={i + 1} exam={exam} value={answers[answerKey(item.id)]} onChange={(v) => set(item, v)} error={errors[answerKey(item.id)]} />
      ))}

      {exam && form.manualMarks ? <p className="hint fp-note">الإجابات المكتوبة يصحّحها الأستاذ، فقد تتغيّر الدرجة بعد التصحيح.</p> : null}
      <button className="btn k fp-go" type="submit" disabled={pending || !ready}>
        {!ready ? 'جارٍ تحميل الصفحة…' : pending ? 'جارٍ الإرسال…' : exam ? 'تسليم الامتحان' : 'إرسال الإجابات'}
      </button>
    </form>
  );
}

/** Time left on a timed attempt, from the server's deadline and clock. Null for an untimed form. */
function useCountdown(attempt?: Attempt) {
  const [left, setLeft] = useState<number | null>(attempt ? attempt.deadline - attempt.serverNow : null);
  useEffect(() => {
    if (!attempt) return;
    const offset = attempt.serverNow - Date.now(); // this device's clock may be wrong; the server's is not
    const tick = () => setLeft(attempt.deadline - (Date.now() + offset));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [attempt]);
  return left;
}

function Question({ item, n, exam, value, onChange, error }: { item: PublicItem; n: number; exam: boolean; value: string | string[] | undefined; onChange: (v: string | string[]) => void; error?: string }) {
  const key = answerKey(item.id);
  const invalid = error ? true : undefined;
  const options = optionsOf(item);
  const list = Array.isArray(value) ? value : [];
  return (
    <fieldset className="card q" aria-describedby={error ? `${key}-err` : undefined}>
      <legend className="qh">
        <span className="qn">{arNum(n)}</span>
        <span>
          {item.label}
          {item.required ? <em aria-hidden="true"> *</em> : null}
          {item.required ? <span className="vh"> (مطلوب)</span> : null}
        </span>
        {exam && item.points > 0 ? <span className="pts">{arCount(item.points, NOUN.point)}</span> : null}
      </legend>
      {isText(item.kind) ? (
        item.kind === 'short_text' ? (
          <input className="inp" name={key} aria-label={item.label} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value)} maxLength={LIMITS.shortAnswer} aria-invalid={invalid} aria-required={item.required || undefined} />
        ) : (
          <textarea className="inp" name={key} aria-label={item.label} rows={4} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value)} maxLength={LIMITS.longAnswer} aria-invalid={invalid} aria-required={item.required || undefined} />
        )
      ) : item.kind === 'rating' ? (
        <>
          <div className="rate">
            {Array.from({ length: RATING_MAX }, (_, i) => String(i + 1)).map((v, i) => (
              <label className="opt" key={v}>
                <input type="radio" name={key} value={v} checked={value === v} onChange={() => onChange(v)} aria-invalid={i === 0 ? invalid : undefined} />
                <span>{arNum(i + 1)}</span>
              </label>
            ))}
          </div>
          <div className="rate-ends" aria-hidden="true">
            <span>{RATING_ENDS[0]}</span>
            <span>{RATING_ENDS[1]}</span>
          </div>
          <span className="vh">
            ١ {RATING_ENDS[0]} و٥ {RATING_ENDS[1]}
          </span>
        </>
      ) : (
        <>
          <p className="h">{item.kind === 'multi' ? 'يمكن اختيار أكثر من إجابة' : 'اختر إجابة واحدة'}</p>
          <div className={`opts${options.length === 2 ? ' c2' : ''}`}>
            {options.map((o, k) =>
              item.kind === 'multi' ? (
                <label className="opt" key={o}>
                  <input type="checkbox" name={key} value={o} checked={list.includes(o)} onChange={(e) => onChange(e.target.checked ? [...list, o] : list.filter((x) => x !== o))} aria-invalid={k === 0 ? invalid : undefined} />
                  {o}
                </label>
              ) : (
                <label className="opt" key={o}>
                  <input type="radio" name={key} value={o} checked={value === o} onChange={() => onChange(o)} aria-invalid={k === 0 ? invalid : undefined} />
                  {o}
                </label>
              )
            )}
          </div>
        </>
      )}
      {error ? (
        <span className="err" id={`${key}-err`}>
          {error}
        </span>
      ) : null}
    </fieldset>
  );
}

function Result({ form, result }: { form: RunnerForm; result: PublicResult }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
    window.scrollTo({ top: 0 });
  }, []);
  const exam = form.kind === 'exam';
  if (!result.showScore) {
    return (
      <div className="card fp-done" role="status">
        <span className="ic">
          <Icon name="check" size="l" />
        </span>
        <h2 ref={heading} tabIndex={-1}>
          شكراً لك، وصلت إجابتك
        </h2>
        <p>{exam ? 'سلّمت الامتحان. تعلن إدارة المدرسة النتيجة.' : 'نشكر وقتك. إجابتك تساعد المدرسة على تحسين دوراتها.'}</p>
      </div>
    );
  }
  const status = result.needsGrading ? { cls: 'warn', text: 'بانتظار تصحيح الإجابات المكتوبة' } : result.passed === null ? null : result.passed ? { cls: 'ok', text: 'ناجح' } : { cls: 'bad', text: 'لم تبلغ درجة النجاح' };
  return (
    <>
      <div className="card fp-done" role="status">
        <span className="ic">
          <Icon name="cert" size="l" />
        </span>
        <h2 ref={heading} tabIndex={-1}>
          سلّمت الامتحان
        </h2>
        <p className="score">
          <b>{arNum(result.score ?? 0)}</b> من {arNum(result.maxScore ?? 0)}
          {result.percent != null ? <span> ({arNum(result.percent)}٪)</span> : null}
        </p>
        {status ? <span className={`tag ${status.cls}`}>{status.text}</span> : null}
        {result.needsGrading ? <p className="mute">الدرجة الحالية للأسئلة المصحَّحة تلقائياً. يصحّح الأستاذ الإجابات المكتوبة، وتعلن الإدارة النتيجة النهائية.</p> : null}
      </div>
      {result.review?.length ? (
        <div className="card q">
          <h2 className="qh">الإجابات الصحيحة</h2>
          <ol className="review">
            {result.review.map((r, i) => (
              <li key={i} className={r.isCorrect ? 'ok' : 'bad'}>
                <b>
                  {arNum(i + 1)}. {r.label}
                </b>
                <span>
                  إجابتك: {r.given || <span className="na">بلا إجابة</span>}
                  <em>{r.isCorrect ? ` · صحيحة (${arNum(r.awarded)} من ${arNum(r.points)})` : ' · خاطئة'}</em>
                </span>
                {r.isCorrect ? null : <span>الصحيح: {r.correct}</span>}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </>
  );
}
