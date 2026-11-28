import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { keyedHash } from './auth';
import type { Db } from './db';
import { normalizePhone } from './form-rules';
import { isFormToken, purgeOldResponses, recomputeResponses } from './forms';
import {
  answerText,
  formStatus,
  GRACE_MS,
  isAutoScored,
  isText,
  LIMITS,
  optionsOf,
  scoreAnswer,
  validateAnswers,
  type AnswerValue,
  type FieldErrors,
  type FormKind,
  type FormStatus,
  type ItemKind,
  type PublicItem,
  type RawAnswers,
} from './forms-rules';

/**
 * Surveys and exams, public side: what the person who opens /f/<token> sees and sends.
 * Nothing here returns another person's answers, and the correct answers leave the server only
 * inside the result of a response that has been handed in, when the form allows it.
 */

/** The timed attempt's secret in the browser. The cookie is scoped to the form's own path, so each form has its own. */
export const ATTEMPT_COOKIE = 'noor_fa';

export type PublicForm = {
  id: number;
  token: string;
  kind: FormKind;
  title: string;
  description: string;
  courseName: string | null;
  status: FormStatus;
  opensAt: Date | null;
  closesAt: Date | null;
  onePerPhone: boolean;
  anonymous: boolean;
  timeLimitMinutes: number | null;
  totalPoints: number;
  items: PublicItem[];
};

type FullForm = PublicForm & { isOpen: boolean; passPercent: number | null; showScore: boolean; showAnswers: boolean; correct: Map<number, string[]> };

async function loadForm(db: Db, token: string, now: Date): Promise<FullForm | null> {
  if (!isFormToken(token)) return null;
  const [f] = await db.query<{
    id: number; token: string; kind: FormKind; title: string; description: string; course_name: string | null; opens_at: Date | null; closes_at: Date | null;
    is_open: boolean; one_per_phone: boolean; anonymous: boolean; time_limit_minutes: number | null; pass_percent: number | null; show_score: boolean; show_answers: boolean;
  }>(
    `select f.id, f.token, f.kind, f.title, f.description, c.name as course_name, f.opens_at, f.closes_at, f.is_open, f.one_per_phone, f.anonymous,
            f.time_limit_minutes, f.pass_percent, f.show_score, f.show_answers
     from forms f left join courses c on c.id = f.course_id where f.token = $1`,
    [token]
  );
  if (!f) return null;
  const rows = await db.query<{ id: number; kind: ItemKind; label: string; options: string[]; required: boolean; correct: string[]; points: number }>(
    'select id, kind, label, options, required, correct, points from form_items where form_id = $1 order by position, id',
    [f.id]
  );
  const exam = f.kind === 'exam';
  const items: PublicItem[] = rows.map((r) => ({ id: Number(r.id), kind: r.kind, label: r.label, options: r.options ?? [], required: r.required, points: exam ? r.points : 0 }));
  const schedule = { isOpen: f.is_open, opensAt: f.opens_at ? new Date(f.opens_at) : null, closesAt: f.closes_at ? new Date(f.closes_at) : null };
  return {
    id: Number(f.id), token: f.token, kind: f.kind, title: f.title, description: f.description, courseName: f.course_name,
    status: items.length ? formStatus(schedule, now) : 'closed', ...schedule,
    onePerPhone: f.one_per_phone, anonymous: f.anonymous, timeLimitMinutes: exam ? f.time_limit_minutes : null,
    totalPoints: items.reduce((s, i) => s + (i.kind === 'rating' ? 0 : i.points), 0), items,
    passPercent: f.pass_percent, showScore: exam && f.show_score, showAnswers: exam && f.show_answers,
    correct: new Map(rows.map((r) => [Number(r.id), r.correct ?? []])),
  };
}

/** The form as the respondent may see it: no correct answers, no counts, nothing about other people. */
export async function getPublicForm(db: Db, token: string, now = new Date()): Promise<PublicForm | null> {
  const f = await loadForm(db, token, now);
  if (!f) return null;
  return {
    id: f.id, token: f.token, kind: f.kind, title: f.title, description: f.description, courseName: f.courseName, status: f.status,
    opensAt: f.opensAt, closesAt: f.closesAt, onePerPhone: f.onePerPhone, anonymous: f.anonymous, timeLimitMinutes: f.timeLimitMinutes,
    totalPoints: f.totalPoints, items: f.items,
  };
}

// ---------------------------------------------------------------- who is answering

export type Respondent = { name: string; phone: string };
export type SignedInStudent = { id: number; fullName: string; phone: string } | null;

const asksName = (f: { anonymous: boolean }) => !f.anonymous;
/** An anonymous survey asks for the phone only to keep to one response per phone; the number itself is never stored. */
const asksPhone = (f: { anonymous: boolean; onePerPhone: boolean }) => !f.anonymous || f.onePerPhone;

export function needsIdentity(f: { anonymous: boolean; onePerPhone: boolean }) {
  return { name: asksName(f), phone: asksPhone(f) };
}

function checkRespondent(f: FullForm, input: Respondent) {
  const errors: FieldErrors = {};
  let name: string | null = null;
  let phone: string | null = null;
  if (asksName(f)) {
    name = input.name.trim().replace(/\s+/g, ' ');
    if (name.length < 5 || name.split(' ').length < 2) errors.name = 'اكتب الاسم الثنائي على الأقل.';
    else if (name.length > LIMITS.name) errors.name = 'الاسم طويل جداً.';
  }
  if (asksPhone(f)) {
    phone = normalizePhone(input.phone.slice(0, 30));
    if (!phone) errors.phone = 'اكتب رقم هاتف عراقياً صحيحاً، مثل 07701234567.';
  }
  return { errors, name, phone, phoneKey: phone ? keyedHash('noor-form-phone', `${f.id}:${phone}`) : null };
}

// ---------------------------------------------------------------- throttling

const MAX_PER_IP_HOUR = 60; // a class on the school's Wi-Fi, or many phones behind one mobile carrier address
const MAX_PER_PHONE_HOUR = 8;

/** Counts one submission for this form and says whether it is still within the limits. */
export async function allowFormSubmit(db: Db, formId: number, ip: string, phoneKey: string | null) {
  const [row] = await db.query<{ by_ip: number; by_phone: number }>(
    `select count(*) filter (where ip = $2)::int as by_ip, count(*) filter (where $3::text is not null and phone_key = $3)::int as by_phone
     from form_submit_attempts where form_id = $1 and created_at > now() - interval '1 hour' and (ip = $2 or phone_key = $3)`,
    [formId, ip, phoneKey]
  );
  if (row.by_ip >= MAX_PER_IP_HOUR || row.by_phone >= MAX_PER_PHONE_HOUR) return false;
  await db.query('insert into form_submit_attempts (form_id, ip, phone_key) values ($1, $2, $3)', [formId, ip.slice(0, 64), phoneKey]);
  return true;
}

// ---------------------------------------------------------------- outcomes

export type ReviewItem = { label: string; given: string; correct: string; isCorrect: boolean; points: number; awarded: number };
export type PublicResult = {
  kind: FormKind;
  showScore: boolean;
  score?: number;
  maxScore?: number;
  percent?: number | null;
  passed?: boolean | null;
  needsGrading?: boolean;
  review?: ReviewItem[];
};

export type Refusal = 'invalid' | 'not-found' | 'closed' | 'duplicate' | 'throttled' | 'expired' | 'full' | 'no-attempt' | 'started-elsewhere';
export type SubmitOutcome = { ok: true; result: PublicResult } | { ok: false; reason: Refusal; errors?: FieldErrors };
export type StartOutcome = { ok: true; secret: string; deadline: Date } | { ok: false; reason: Refusal; errors?: FieldErrors };

export const REFUSAL_TEXT: Record<Refusal, string> = {
  invalid: 'بعض الحقول تحتاج تصحيحاً. راجع الملاحظات تحت كل حقل.',
  'not-found': 'هذا الرابط غير صحيح أو لم يعد موجوداً.',
  closed: 'هذا النموذج لا يستقبل إجابات الآن.',
  duplicate: 'سبق أن أُرسلت إجابة بهذا الرقم، والنموذج يقبل إجابة واحدة لكل رقم.',
  throttled: 'محاولات كثيرة في وقت قصير. انتظر قليلاً ثم حاول مرة أخرى.',
  expired: 'انتهى وقت الامتحان، فلم تُقبل الإجابات بعده.',
  full: 'اكتمل عدد الإجابات التي يقبلها هذا النموذج.',
  'no-attempt': 'لم نجد محاولتك. افتح الرابط من جديد وابدأ الامتحان.',
  'started-elsewhere': 'بدأ هذا الامتحان بهذا الرقم باسم آخر. تواصل مع إدارة المدرسة.',
};

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** Whether answers may still arrive now. Late by a few seconds over a slow network is forgiven. */
function accepting(f: FullForm, now: Date) {
  if (!f.isOpen || f.items.length === 0) return false;
  if (f.opensAt && now < f.opensAt) return false;
  if (f.closesAt && now.getTime() > f.closesAt.getTime() + GRACE_MS) return false;
  return true;
}

async function countResponses(db: Db, formId: number) {
  const [{ n }] = await db.query<{ n: number }>('select count(*)::int as n from form_responses where form_id = $1', [formId]);
  return n;
}

// ---------------------------------------------------------------- timed exams: starting

export type AttemptState = { responseId: number; name: string; deadline: Date; state: 'open' | 'expired' | 'submitted' };

/** The attempt behind the browser's cookie, if any. */
export async function findAttempt(db: Db, formId: number, secret: string | undefined, now = new Date()): Promise<AttemptState | null> {
  if (!secret || secret.length > 100) return null;
  const [r] = await db.query<{ id: number; respondent_name: string | null; deadline_at: Date | null; submitted_at: Date | null }>(
    'select id, respondent_name, deadline_at, submitted_at from form_responses where form_id = $1 and attempt_hash = $2',
    [formId, sha256(secret)]
  );
  if (!r || !r.deadline_at) return null;
  const deadline = new Date(r.deadline_at);
  const state = r.submitted_at ? 'submitted' : now.getTime() > deadline.getTime() + GRACE_MS ? 'expired' : 'open';
  return { responseId: Number(r.id), name: r.respondent_name ?? '', deadline, state };
}

/**
 * Starts a timed exam: the clock runs from this moment, kept on the server. The same person coming back
 * within the time (another browser, a lost cookie) continues the same attempt with the same deadline.
 */
export async function startAttempt(db: Db, token: string, input: Respondent & { ip: string; student: SignedInStudent }, now = new Date()): Promise<StartOutcome> {
  const f = await loadForm(db, token, now);
  if (!f) return { ok: false, reason: 'not-found' };
  if (!f.timeLimitMinutes || f.status !== 'open') return { ok: false, reason: 'closed' };
  const who = checkRespondent(f, input);
  if (!(await allowFormSubmit(db, f.id, input.ip, who.phoneKey))) return { ok: false, reason: 'throttled' };
  if (Object.keys(who.errors).length) return { ok: false, reason: 'invalid', errors: who.errors };

  const secret = randomBytes(24).toString('base64url');
  const previous = await db.query<{ id: number; respondent_name: string | null; deadline_at: Date | null; submitted_at: Date | null }>(
    'select id, respondent_name, deadline_at, submitted_at from form_responses where form_id = $1 and phone_key = $2 order by started_at desc',
    [f.id, who.phoneKey]
  );
  const running = previous.find((p) => !p.submitted_at && p.deadline_at && now.getTime() <= new Date(p.deadline_at).getTime() + GRACE_MS);
  if (running) {
    if (running.respondent_name !== who.name) return { ok: false, reason: 'started-elsewhere' };
    // A new secret: the browser that started first can no longer hand this attempt in.
    await db.query('update form_responses set attempt_hash = $2 where id = $1', [running.id, sha256(secret)]);
    return { ok: true, secret, deadline: new Date(running.deadline_at!) };
  }
  if (f.onePerPhone && previous.length > 0) return { ok: false, reason: 'duplicate' };
  if ((await countResponses(db, f.id)) >= LIMITS.responses) return { ok: false, reason: 'full' };

  let deadline = new Date(now.getTime() + f.timeLimitMinutes * 60_000);
  if (f.closesAt && f.closesAt < deadline) deadline = f.closesAt;
  if (deadline <= now) return { ok: false, reason: 'closed' };
  try {
    await db.query(
      `insert into form_responses (form_id, respondent_name, phone, phone_key, dedupe_key, student_id, attempt_hash, started_at, deadline_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [f.id, who.name, who.phone, who.phoneKey, f.onePerPhone ? who.phoneKey : null, studentLink(f, who, input.student), sha256(secret), now, deadline]
    );
  } catch (e) {
    if ((e as { code?: string }).code === '23505') return { ok: false, reason: 'duplicate' };
    throw e;
  }
  await purgeOldResponses(db);
  return { ok: true, secret, deadline };
}

/** A response is tied to the signed-in student's account only when it is in their own name and number. */
function studentLink(f: FullForm, who: { name: string | null; phone: string | null }, student: SignedInStudent) {
  if (!student || f.anonymous) return null;
  return who.name === student.fullName && who.phone === student.phone ? student.id : null;
}

// ---------------------------------------------------------------- handing in

/**
 * Hands in a response. Untimed forms take the name, phone and answers together; a timed exam takes the
 * answers of the attempt named by the browser's secret, until its deadline (plus a short grace).
 * auto: the page sent it by itself when the time ran out, so required questions left empty are allowed.
 */
export async function submitResponse(
  db: Db,
  token: string,
  input: Respondent & { answers: RawAnswers; ip: string; secret?: string; auto?: boolean; student: SignedInStudent },
  now = new Date()
): Promise<SubmitOutcome> {
  const f = await loadForm(db, token, now);
  if (!f) return { ok: false, reason: 'not-found' };

  if (f.timeLimitMinutes) {
    const attempt = await findAttempt(db, f.id, input.secret, now);
    if (!attempt) return { ok: false, reason: 'no-attempt' };
    if (attempt.state === 'submitted') return { ok: false, reason: 'duplicate' };
    if (attempt.state === 'expired') return { ok: false, reason: 'expired' };
    if (!f.isOpen) return { ok: false, reason: 'closed' };
    if (!(await allowFormSubmit(db, f.id, input.ip, null))) return { ok: false, reason: 'throttled' };
    const checked = validateAnswers(f.items, input.answers, { skipRequired: Boolean(input.auto) });
    if (Object.keys(checked.errors).length) return { ok: false, reason: 'invalid', errors: checked.errors };
    return db.tx(async (t) => {
      // Only one hand-in per attempt, even if two arrive at once.
      const done = await t.query('update form_responses set submitted_at = $2 where id = $1 and submitted_at is null returning id', [attempt.responseId, now]);
      if (!done.length) return { ok: false as const, reason: 'duplicate' as const };
      const marks = await storeAnswers(t, f, attempt.responseId, checked.clean);
      return { ok: true as const, result: await resultFor(t, f, attempt.responseId, checked.clean, marks) };
    });
  }

  if (!accepting(f, now)) return { ok: false, reason: 'closed' };
  const who = checkRespondent(f, input);
  if (!(await allowFormSubmit(db, f.id, input.ip, who.phoneKey))) return { ok: false, reason: 'throttled' };
  const checked = validateAnswers(f.items, input.answers);
  const errors = { ...who.errors, ...checked.errors };
  if (Object.keys(errors).length) return { ok: false, reason: 'invalid', errors };
  if (f.onePerPhone && who.phoneKey && (await db.query('select 1 from form_responses where form_id = $1 and phone_key = $2 limit 1', [f.id, who.phoneKey])).length) {
    return { ok: false, reason: 'duplicate' };
  }
  if ((await countResponses(db, f.id)) >= LIMITS.responses) return { ok: false, reason: 'full' };

  try {
    const outcome = await db.tx(async (t) => {
      const [row] = await t.query<{ id: number }>(
        `insert into form_responses (form_id, respondent_name, phone, phone_key, dedupe_key, student_id, started_at, submitted_at)
         values ($1, $2, $3, $4, $5, $6, $7, $7) returning id`,
        [f.id, f.anonymous ? null : who.name, f.anonymous ? null : who.phone, who.phoneKey, f.onePerPhone ? who.phoneKey : null, studentLink(f, who, input.student), now]
      );
      const id = Number(row.id);
      const marks = await storeAnswers(t, f, id, checked.clean);
      return { ok: true as const, result: await resultFor(t, f, id, checked.clean, marks) };
    });
    await purgeOldResponses(db);
    return outcome;
  } catch (e) {
    if ((e as { code?: string }).code === '23505') return { ok: false, reason: 'duplicate' };
    throw e;
  }
}

type Marks = Map<number, { isCorrect: boolean | null; points: number | null }>;

async function storeAnswers(t: Db, f: FullForm, responseId: number, clean: Map<number, AnswerValue>): Promise<Marks> {
  const marks: Marks = new Map();
  for (const item of f.items) {
    if (!clean.has(item.id)) continue;
    const value = clean.get(item.id)!;
    const mark = f.kind === 'exam' ? scoreAnswer({ kind: item.kind, points: item.points, correct: f.correct.get(item.id) ?? [] }, value) : { isCorrect: null, points: null };
    marks.set(item.id, mark);
    await t.query('insert into form_answers (response_id, form_id, item_id, answer, is_correct, points_awarded) values ($1, $2, $3, $4, $5, $6)', [
      responseId, f.id, item.id, JSON.stringify(value), mark.isCorrect, mark.points,
    ]);
  }
  if (f.kind === 'exam') await recomputeResponses(t, f.id, [responseId]);
  return marks;
}

/** What the respondent sees once the response is in: thanks, and for an exam the mark and the answers when allowed. */
async function resultFor(t: Db, f: FullForm, responseId: number, clean: Map<number, AnswerValue>, marks: Marks): Promise<PublicResult> {
  if (!f.showScore) return { kind: f.kind, showScore: false };
  const [r] = await t.query<{ score: number | null; max_score: number | null; needs_grading: boolean; passed: boolean | null }>(
    'select score, max_score, needs_grading, passed from form_responses where id = $1',
    [responseId]
  );
  const result: PublicResult = {
    kind: f.kind, showScore: true, score: r.score ?? 0, maxScore: r.max_score ?? 0,
    percent: r.max_score ? Math.round(((r.score ?? 0) / r.max_score) * 1000) / 10 : null, passed: r.passed, needsGrading: r.needs_grading,
  };
  if (f.showAnswers) {
    result.review = f.items
      .filter((i) => isAutoScored(i.kind) && i.points > 0)
      .map((i) => ({
        label: i.label,
        given: answerText(clean.get(i.id)),
        correct: answerText(optionsOf(i).filter((o) => (f.correct.get(i.id) ?? []).includes(o))),
        isCorrect: Boolean(marks.get(i.id)?.isCorrect),
        points: i.points,
        awarded: marks.get(i.id)?.points ?? 0,
      }));
  }
  return result;
}

export const hasManualMarks = (f: PublicForm) => f.kind === 'exam' && f.items.some((i) => isText(i.kind) && i.points > 0);
