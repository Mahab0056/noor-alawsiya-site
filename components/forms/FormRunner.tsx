'use client';

import { useActionState, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { newResponseAction, saveDraftAction, startExamAction, submitFormAction, type RunnerState } from '@/app/f/actions';
import type { PublicResult } from '@/lib/form-public';
import {
  answerKey,
  arCount,
  arNum,
  clock,
  FORM_KIND_LABEL,
  isText,
  LIMITS,
  NOUN,
  optionsOf,
  RATING_ENDS,
  RATING_MAX,
  shouldAutoSubmit,
  type DraftAnswers,
  type FieldErrors,
  type PublicItem,
  type RunnerForm,
} from '@/lib/forms-rules';
import { Field, fieldProps } from '../Field';
import { Icon } from '../Icon';

type Prefill = { name: string; phone: string } | null;
type Attempt = { id: number; name: string; deadline: number; serverNow: number; draft: DraftAnswers };
type Answers = DraftAnswers;
type Mode = 'fill' | 'start' | 'timed' | 'done';

/**
 * The form a respondent fills in at /f/<token>.
 * fill: untimed, everything on one page. start: a timed exam before its clock starts (its questions are not even sent).
 * timed: the clock is running on the server; answers are saved as they are given, and handed in by the page at zero.
 * done: this browser's handed-in response, with its result.
 */
export function FormRunner({
  form,
  mode,
  prefill,
  attempt,
  expired,
  result,
  canAnswerAgain,
}: {
  form: RunnerForm;
  mode: Mode;
  prefill: Prefill;
  attempt?: Attempt;
  expired?: boolean;
  result?: PublicResult;
  canAnswerAgain?: boolean;
}) {
  return (
    <>
      <Head form={form} />
      {mode === 'done' && result ? (
        <Result form={form} result={result} canAnswerAgain={Boolean(canAnswerAgain)} />
      ) : mode === 'start' ? (
        <StartExam form={form} prefill={prefill} expired={expired} />
      ) : (
        <Answer form={form} prefill={prefill} attempt={mode === 'timed' ? attempt : undefined} />
      )}
    </>
  );
}

function Head({ form }: { form: RunnerForm }) {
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
          {arCount(form.itemCount, NOUN.question)}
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
          hint={form.anonymous ? 'لمنع تكرار الإجابة فقط: لا يظهر الرقم للإدارة.' : 'رقم عراقي، مثل 07701234567. للقاصر رقم ولي الأمر.'}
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
    if (!state?.message) return;
    const bad = root.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    (bad ?? top.current)?.focus();
  }, [state, root, top]);
}

function StartExam({ form, prefill, expired }: { form: RunnerForm; prefill: Prefill; expired?: boolean }) {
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
  const minutes = form.minutesIfStartedNow ?? form.timeLimitMinutes ?? 0;
  const shortened = form.timeLimitMinutes !== null && minutes < form.timeLimitMinutes;

  return (
    <form action={action} ref={root} noValidate>
      <input type="hidden" name="token" value={form.token} />
      {state?.message ? (
        <p className="alert bad" role="alert" ref={top} tabIndex={-1}>
          {state.message}
        </p>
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
        {shortened ? (
          <p className="alert info">
            يُغلق الامتحان في {form.closesAt}، فإن بدأت الآن فلديك {arCount(minutes, NOUN.minute)} فقط، لا {arCount(form.timeLimitMinutes ?? 0, NOUN.minute)}.
          </p>
        ) : null}
        <ul>
          <li>يبدأ العدّ حين تضغط «ابدأ الامتحان»، ومدته {arCount(minutes, NOUN.minute)}، ولا يتوقف إذا أغلقت الصفحة.</li>
          <li>تُحفظ إجاباتك أولاً بأول. إذا انقطع الاتصال فافتح الرابط نفسه من المتصفح نفسه لتكمل في الوقت الباقي.</li>
          <li>تُرسل إجاباتك المحفوظة تلقائياً عند انتهاء الوقت.</li>
        </ul>
      </div>
      <button className="btn k fp-go" type="submit" disabled={pending || !ready || minutes <= 0}>
        {!ready ? 'جارٍ تحميل الصفحة…' : pending ? 'جارٍ البدء…' : 'ابدأ الامتحان'}
      </button>
    </form>
  );
}

const SAVE_AFTER_MS = 1200;

/**
 * Saves a running attempt's answers: at once in this browser, and on the server shortly after each change.
 * onRestore merges what this browser kept (after a reload or a dropped connection) and returns the result,
 * which is then saved to the server too.
 */
function useDraft(token: string, attempt: Attempt | undefined, onRestore: (kept: Answers) => Answers | null) {
  const key = attempt ? `noor-form:${token}:${attempt.id}` : null;
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'offline'>('idle');
  const timer = useRef<number | null>(null);
  const latest = useRef<Answers>({});
  const onRestoreRef = useRef(onRestore);
  const queueRef = useRef<(next: Answers) => void>(() => {});
  const flushRef = useRef<() => void>(() => {});

  const flush = async () => {
    timer.current = null;
    setStatus('saving');
    try {
      setStatus((await saveDraftAction(token, latest.current)) ? 'saved' : 'offline');
    } catch {
      setStatus('offline');
    }
  };

  const queue = (next: Answers) => {
    if (!key) return;
    latest.current = next;
    try {
      window.localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // private mode or full storage: the server copy still works
    }
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, SAVE_AFTER_MS);
  };

  const forget = () => {
    if (!key) return;
    try {
      window.localStorage.removeItem(key);
    } catch {
      // nothing to do
    }
  };

  useEffect(() => {
    onRestoreRef.current = onRestore;
    queueRef.current = queue;
    flushRef.current = () => void flush();
  });

  // Back from a reload or a dropped connection: what this browser kept is at least as new as the server's copy.
  useEffect(() => {
    if (!key) return;
    let kept: unknown = null;
    try {
      kept = JSON.parse(window.localStorage.getItem(key) ?? 'null');
    } catch {
      kept = null;
    }
    if (!kept || typeof kept !== 'object' || Array.isArray(kept)) return;
    const merged = onRestoreRef.current(kept as Answers);
    if (merged) queueRef.current(merged);
  }, [key]);

  // Leaving the page or switching apps: save now rather than in a moment.
  useEffect(() => {
    if (!key) return;
    const onHide = () => {
      if (document.visibilityState !== 'hidden' || !timer.current) return;
      window.clearTimeout(timer.current);
      flushRef.current();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [key]);

  return { status, queue, forget };
}

function Answer({ form, prefill, attempt }: { form: RunnerForm; prefill: Prefill; attempt?: Attempt }) {
  const [name, setName] = useState(prefill?.name ?? '');
  const [phone, setPhone] = useState(prefill?.phone ?? '');
  const [answers, setAnswers] = useState<Answers>(attempt?.draft ?? {});
  const [errors, setErrors] = useState<FieldErrors>({});
  const known = new Set(form.items.map((i) => answerKey(i.id)));
  const draft = useDraft(form.token, attempt, (kept) => {
    const valid = Object.fromEntries(Object.entries(kept).filter(([k, v]) => known.has(k) && (typeof v === 'string' || (Array.isArray(v) && v.every((x) => typeof x === 'string')))));
    if (!Object.keys(valid).length) return null;
    const merged = { ...answers, ...valid };
    setAnswers(merged);
    return merged;
  });
  const [state, action, pending] = useActionState(async (prev: RunnerState, data: FormData) => {
    const result = await submitFormAction(prev, data);
    setErrors(result?.errors ?? {});
    if (!result?.message) draft.forget();
    return result;
  }, undefined);
  const root = useRef<HTMLFormElement>(null);
  const top = useRef<HTMLParagraphElement>(null);
  const auto = useRef<HTMLInputElement>(null);
  const ready = useHydrated();
  useFocusFirstError(state, root, top);
  const exam = form.kind === 'exam';

  // Hand in at zero, but only if the clock reached zero while the page was open, or there are answers to keep:
  // a page opened after the deadline never sends an empty exam.
  const left = useCountdown(attempt);
  const sawTimeLeft = useRef(false);
  const fired = useRef(false);
  const hasAnswers = Object.keys(answers).length > 0;
  useEffect(() => {
    if (left !== null && left > 0) sawTimeLeft.current = true;
    if (fired.current || !shouldAutoSubmit({ left, sawTimeLeft: sawTimeLeft.current, hasAnswers, busy: pending })) return;
    fired.current = true;
    if (auto.current) auto.current.value = '1';
    root.current?.requestSubmit();
  }, [left, hasAnswers, pending]);

  const set = (item: PublicItem, value: string | string[]) => {
    const next = { ...answers, [answerKey(item.id)]: value };
    setAnswers(next);
    setErrors((e) => without(e, answerKey(item.id)));
    draft.queue(next);
  };
  const count = Object.keys(errors).length;
  const late = left !== null && left <= 0;

  return (
    <form action={action} ref={root} noValidate>
      <input type="hidden" name="token" value={form.token} />
      <input type="hidden" name="auto" value="0" ref={auto} />
      {left !== null ? (
        <div className={`fp-timer${left <= 60_000 ? ' low' : ''}`} role="timer" aria-label="الوقت المتبقي">
          <Icon name="clock" size="s" />
          {late ? (
            <span>{pending ? 'انتهى الوقت · جارٍ التسليم…' : 'انتهى الوقت. سلّم الآن ما أجبت عنه.'}</span>
          ) : (
            <>
              الوقت المتبقي <b className="num">{clock(left)}</b>
            </>
          )}
        </div>
      ) : null}
      {state?.message ? (
        <p className="alert bad" role="alert" ref={top} tabIndex={-1}>
          {state.message}
          {count > 1 ? ` (${arNum(count)})` : ''}
        </p>
      ) : null}

      {attempt ? (
        <p className="alert info fp-who">
          <span>
            تجيب باسم <b>{attempt.name}</b>.
          </span>
          <span className="fp-saved" role="status">
            {draft.status === 'saving' ? 'جارٍ الحفظ…' : draft.status === 'saved' ? 'حُفظت إجاباتك' : draft.status === 'offline' ? 'لم تُحفظ: تحقق من الاتصال' : ''}
          </span>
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

function AnswerAgain({ token }: { token: string }) {
  const ready = useHydrated();
  return (
    <form action={newResponseAction} className="fp-again">
      <input type="hidden" name="token" value={token} />
      <button className="btn w" type="submit" disabled={!ready}>
        إجابة جديدة باسم آخر
      </button>
      <span className="hint">لشخص آخر يستعمل هذا الجهاز نفسه.</span>
    </form>
  );
}

function Result({ form, result, canAnswerAgain }: { form: RunnerForm; result: PublicResult; canAnswerAgain: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const exam = form.kind === 'exam';
  if (!result.showScore) {
    return (
      <>
        <div className="card fp-done" role="status">
          <span className="ic">
            <Icon name="check" size="l" />
          </span>
          <h2 ref={heading} tabIndex={-1}>
            شكراً لك، وصلت إجابتك
          </h2>
          <p>{exam ? 'سلّمت الامتحان. تعلن إدارة المدرسة النتيجة.' : 'نشكر وقتك. إجابتك تساعد المدرسة على تحسين دوراتها.'}</p>
        </div>
        {canAnswerAgain ? <AnswerAgain token={form.token} /> : null}
      </>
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
      {result.answersLater ? (
        <p className="alert info">
          {result.answersLater.at
            ? `تظهر الإجابات الصحيحة هنا بعد انتهاء موعد الامتحان في ${result.answersLater.at}، حتى لا تصل إلى من لم يمتحن بعد. افتح الرابط نفسه من هذا المتصفح.`
            : 'تظهر الإجابات الصحيحة هنا بعد إغلاق الامتحان، حتى لا تصل إلى من لم يمتحن بعد. افتح الرابط نفسه من هذا المتصفح.'}
        </p>
      ) : null}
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
      {canAnswerAgain ? <AnswerAgain token={form.token} /> : null}
    </>
  );
}
