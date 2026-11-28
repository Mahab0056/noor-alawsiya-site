import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { keyedHash } from './auth';
import type { Db } from './db';
import { normalizePhone } from './form-rules';
import { finalizeExpired, isFormToken, purgeOldResponses, recomputeResponses } from './forms';
import {
  answersRevealed,
  answerText,
  draftFromValues,
  formatDateTime,
  formStatus,
  GRACE_MS,
  isAutoScored,
  isText,
  LIMITS,
  minutesIfStartedNow,
  optionsOf,
  scoreAnswer,
  validateAnswers,
  type AnswerValue,
  type DraftAnswers,
  type FieldErrors,
  type FormKind,
  type FormStatus,
  type ItemKind,
  type PublicItem,
  type RawAnswers,
  type RunnerForm,
} from './forms-rules';

/**
 * Surveys and exams, public side: what the person who opens /f/<token> sees and sends.
 * Nothing here returns another person's answers. A timed exam's questions reach the browser only once its clock
 * runs, and the correct answers only inside the respondent's own result, after nobody can still sit the exam.
 */

/**
 * The browser's own secret for its attempt or response (a timed attempt while it runs, then the handed-in response,
 * so the page can show the result again). Only its sha256 is stored. Scoped to the form's path: one per form.
 */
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

export const hasManualMarks = (f: PublicForm) => f.kind === 'exam' && f.items.some((i) => isText(i.kind) && i.points > 0);

/**
 * What goes to the respondent's browser. withItems false (the start screen of a timed exam, a finished response)
 * sends no question at all, only how many there are.
 */
export function toRunnerForm(f: PublicForm, { withItems, now = new Date() }: { withItems: boolean; now?: Date }): RunnerForm {
  return {
    token: f.token, kind: f.kind, title: f.title, description: f.description, courseName: f.courseName,
    closesAt: f.closesAt ? formatDateTime(f.closesAt) : null,
    timeLimitMinutes: f.timeLimitMinutes,
    minutesIfStartedNow: minutesIfStartedNow(f.timeLimitMinutes, f.closesAt, now),
    totalPoints: f.totalPoints, manualMarks: hasManualMarks(f),
    itemCount: f.items.length, items: withItems ? f.items : [],
    asks: needsIdentity(f), anonymous: f.anonymous, onePerPhone: f.onePerPhone,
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

/**
 * Only accepted starts and hand-ins count (and refusals of a second response, which would otherwise let anyone
 * test which numbers have answered). A mistyped field does not count, and handing in a running attempt never
 * counts: its secret already proves it. The address limit is high because a whole class shares the school's
 * Wi-Fi, and many phones share one mobile carrier address; the per-phone limit stays tight.
 */
export const MAX_PER_IP_HOUR = 300;
export const MAX_PER_PHONE_HOUR = 8;
const clipIp = (ip: string) => ip.slice(0, 64);

/** Whether this address and phone may still send to this form. Also runs the forms housekeeping. */
export async function underLimits(db: Db, formId: number, ip: string, phoneKey: string | null) {
  await purgeOldResponses(db);
  const addr = clipIp(ip);
  const [row] = await db.query<{ by_ip: number; by_phone: number }>(
    `select count(*) filter (where ip = $2)::int as by_ip, count(*) filter (where $3::text is not null and phone_key = $3)::int as by_phone
     from form_submit_attempts where form_id = $1 and created_at > now() - interval '1 hour' and (ip = $2 or phone_key = $3)`,
    [formId, addr, phoneKey]
  );
  return row.by_ip < MAX_PER_IP_HOUR && row.by_phone < MAX_PER_PHONE_HOUR;
}

export async function countSubmit(db: Db, formId: number, ip: string, phoneKey: string | null) {
  await db.query('insert into form_submit_attempts (form_id, ip, phone_key) values ($1, $2, $3)', [formId, clipIp(ip), phoneKey]);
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
  /** The correct answers are kept back for now: shown after this time, or (null) after the exam is closed. */
  answersLater?: { at: string | null };
};

export type Refusal = 'invalid' | 'not-found' | 'closed' | 'duplicate' | 'throttled' | 'expired' | 'full' | 'no-attempt' | 'running-elsewhere';
export type SubmitOutcome = { ok: true; secret: string; result: PublicResult } | { ok: false; reason: Refusal; errors?: FieldErrors };
export type StartOutcome = { ok: true; secret: string; deadline: Date } | { ok: false; reason: Refusal; errors?: FieldErrors };

export const REFUSAL_TEXT: Record<Refusal, string> = {
  invalid: 'بعض الحقول تحتاج تصحيحاً. راجع الملاحظات تحت كل حقل.',
  'not-found': 'هذا الرابط غير صحيح أو لم يعد موجوداً.',
  closed: 'هذا النموذج لا يستقبل إجابات الآن.',
  duplicate: 'سبق أن أُرسلت إجابة بهذا الرقم، والنموذج يقبل إجابة واحدة لكل رقم.',
  throttled: 'محاولات كثيرة في وقت قصير. انتظر قليلاً ثم حاول مرة أخرى.',
  expired: 'انتهى وقت الامتحان، فلم تُقبل الإجابات بعده. ما حُفظ منها قبل نهاية الوقت سُلِّم.',
  full: 'اكتمل عدد الإجابات التي يقبلها هذا النموذج.',
  'no-attempt': 'لم نجد محاولتك. افتح الرابط من جديد وابدأ الامتحان.',
  'running-elsewhere': 'بدأ هذا الامتحان بهذا الاسم والرقم على متصفح آخر. أكمله من المتصفح نفسه، أو اطلب من إدارة المدرسة «إعادة المحاولة».',
};

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const newSecret = () => randomBytes(24).toString('base64url');
const pastGrace = (deadline: Date, now: Date) => now.getTime() > deadline.getTime() + GRACE_MS;

/** Whether an untimed form takes answers now. Late by a few seconds over a slow network is forgiven. */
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

async function countRunning(db: Db, formId: number, now: Date) {
  const [{ n }] = await db.query<{ n: number }>(
    'select count(*)::int as n from form_responses where form_id = $1 and submitted_at is null and deadline_at is not null and deadline_at > $2',
    [formId, new Date(now.getTime() - GRACE_MS)]
  );
  return n;
}

async function storedAnswers(db: Db, responseId: number) {
  const rows = await db.query<{ item_id: number; answer: AnswerValue; is_correct: boolean | null; points_awarded: number | null }>(
    'select item_id, answer, is_correct, points_awarded from form_answers where response_id = $1',
    [responseId]
  );
  return new Map(rows.map((r) => [Number(r.item_id), r]));
}

// ---------------------------------------------------------------- the browser's attempt or response

type AttemptRow = { id: number; respondent_name: string | null; deadline_at: Date | null; submitted_at: Date | null };

async function bySecret(db: Db, formId: number, secret: string | undefined): Promise<AttemptRow | null> {
  if (!secret || secret.length > 100) return null;
  const [r] = await db.query<AttemptRow>('select id, respondent_name, deadline_at, submitted_at from form_responses where form_id = $1 and attempt_hash = $2', [formId, sha256(secret)]);
  return r ?? null;
}

export type AttemptState = { responseId: number; name: string; deadline: Date | null; state: 'open' | 'expired' | 'submitted'; draft: DraftAnswers };

/**
 * The attempt or response behind the browser's cookie, if any. A timed attempt whose time ran out with saved
 * answers is handed in here, as it stood. draft: the answers saved so far, for a running attempt.
 */
export async function findAttempt(db: Db, formId: number, secret: string | undefined, now = new Date()): Promise<AttemptState | null> {
  let r = await bySecret(db, formId, secret);
  if (!r) return null;
  if (!r.submitted_at && r.deadline_at && pastGrace(new Date(r.deadline_at), now)) {
    await finalizeExpired(db, formId, now);
    r = (await bySecret(db, formId, secret))!;
  }
  const deadline = r.deadline_at ? new Date(r.deadline_at) : null;
  const state = r.submitted_at ? 'submitted' : deadline && !pastGrace(deadline, now) ? 'open' : 'expired';
  const draft = state === 'open' ? draftFromValues(new Map([...(await storedAnswers(db, Number(r.id)))].map(([id, a]) => [id, a.answer]))) : {};
  return { responseId: Number(r.id), name: r.respondent_name ?? '', deadline, state, draft };
}

/**
 * Starts a timed exam: the clock runs from this moment, kept on the server. A running attempt continues only in
 * the browser that started it, or for the signed-in student it belongs to; anyone else who knows the name and the
 * number is refused, and the school can reset the attempt from the results page.
 * With one response per phone turned off, attempts are told apart by name too, so siblings on one phone can sit it.
 */
export async function startAttempt(db: Db, token: string, input: Respondent & { ip: string; student: SignedInStudent; secret?: string }, now = new Date()): Promise<StartOutcome> {
  const f = await loadForm(db, token, now);
  if (!f) return { ok: false, reason: 'not-found' };
  if (!f.timeLimitMinutes) return { ok: false, reason: 'closed' };
  const who = checkRespondent(f, input);
  if (Object.keys(who.errors).length) return { ok: false, reason: 'invalid', errors: who.errors };

  const previous = await db.query<{ id: number; respondent_name: string | null; deadline_at: Date | null; submitted_at: Date | null; student_id: number | null; attempt_hash: string | null }>(
    'select id, respondent_name, deadline_at, submitted_at, student_id, attempt_hash from form_responses where form_id = $1 and phone_key = $2 order by started_at desc',
    [f.id, who.phoneKey]
  );
  const mine = f.onePerPhone ? previous : previous.filter((p) => p.respondent_name === who.name);
  const running = mine.find((p) => !p.submitted_at && p.deadline_at && !pastGrace(new Date(p.deadline_at), now));
  if (running) {
    const deadline = new Date(running.deadline_at!);
    if (input.secret && running.attempt_hash === sha256(input.secret)) return { ok: true, secret: input.secret, deadline };
    if (input.student && running.student_id !== null && Number(running.student_id) === input.student.id) {
      const secret = newSecret(); // the student's own account on another device; the first browser loses the attempt
      await db.query('update form_responses set attempt_hash = $2 where id = $1', [running.id, sha256(secret)]);
      return { ok: true, secret, deadline };
    }
    // counted like a duplicate refusal, so nobody can probe without limit which name+phone has an exam running
    if (!(await underLimits(db, f.id, input.ip, who.phoneKey))) return { ok: false, reason: 'throttled' };
    await countSubmit(db, f.id, input.ip, who.phoneKey);
    return { ok: false, reason: 'running-elsewhere' };
  }

  if (f.status !== 'open') return { ok: false, reason: 'closed' };
  if (!(await underLimits(db, f.id, input.ip, who.phoneKey))) return { ok: false, reason: 'throttled' };
  if (f.onePerPhone && previous.length > 0) {
    await countSubmit(db, f.id, input.ip, who.phoneKey);
    return { ok: false, reason: 'duplicate' };
  }
  if ((await countResponses(db, f.id)) >= LIMITS.responses) return { ok: false, reason: 'full' };

  let deadline = new Date(now.getTime() + f.timeLimitMinutes * 60_000);
  if (f.closesAt && f.closesAt < deadline) deadline = f.closesAt;
  if (deadline <= now) return { ok: false, reason: 'closed' };
  const secret = newSecret();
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
  await countSubmit(db, f.id, input.ip, who.phoneKey);
  return { ok: true, secret, deadline };
}

/** A response is tied to the signed-in student's account only when it is in their own name and number. */
function studentLink(f: FullForm, who: { name: string | null; phone: string | null }, student: SignedInStudent) {
  if (!student || f.anonymous) return null;
  return who.name === student.fullName && who.phone === student.phone ? student.id : null;
}

/**
 * Saves the answers of a running timed attempt as they stand, so a reload or a dropped connection loses nothing,
 * and so they are handed in when the time runs out even if the page is closed. Invalid values are left out.
 */
export async function saveDraft(db: Db, token: string, secret: string | undefined, raw: RawAnswers, now = new Date()) {
  const f = await loadForm(db, token, now);
  if (!f?.timeLimitMinutes) return false;
  const r = await bySecret(db, f.id, secret);
  if (!r || r.submitted_at || !r.deadline_at || pastGrace(new Date(r.deadline_at), now)) return false;
  const { clean } = validateAnswers(f.items, raw, { skipRequired: true });
  return db.tx(async (t) => {
    const live = await t.query('select 1 from form_responses where id = $1 and submitted_at is null for update', [r.id]);
    if (!live.length) return false;
    await t.query('delete from form_answers where response_id = $1', [r.id]);
    for (const [itemId, value] of clean) {
      await t.query('insert into form_answers (response_id, form_id, item_id, answer) values ($1, $2, $3, $4)', [r.id, f.id, itemId, JSON.stringify(value)]);
    }
    return true;
  });
}

// ---------------------------------------------------------------- handing in

/**
 * Hands in a response. Untimed forms take the name, phone and answers together; a timed exam takes the answers of
 * the attempt named by the browser's secret, until its own deadline (plus a short grace), even if the form was
 * closed meanwhile: closing stops new starts, not running attempts.
 * auto: the page sent it by itself when the time ran out, so required questions left empty are allowed.
 * The returned secret stays in the browser so the page can show this result again.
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
    const r = await bySecret(db, f.id, input.secret);
    if (!r || !r.deadline_at) return { ok: false, reason: 'no-attempt' };
    if (r.submitted_at) return { ok: false, reason: 'duplicate' };
    if (pastGrace(new Date(r.deadline_at), now)) {
      await finalizeExpired(db, f.id, now); // what was saved before the end is handed in
      return { ok: false, reason: 'expired' };
    }
    const checked = validateAnswers(f.items, input.answers, { skipRequired: Boolean(input.auto) });
    if (Object.keys(checked.errors).length) return { ok: false, reason: 'invalid', errors: checked.errors };
    return db.tx(async (t) => {
      // Only one hand-in per attempt, even if two arrive at once.
      const done = await t.query('update form_responses set submitted_at = $2 where id = $1 and submitted_at is null returning id', [r.id, now]);
      if (!done.length) return { ok: false as const, reason: 'duplicate' as const };
      await t.query('delete from form_answers where response_id = $1', [r.id]); // the saved draft gives way to what was handed in
      await storeAnswers(t, f, Number(r.id), checked.clean);
      return { ok: true as const, secret: input.secret!, result: await resultFor(t, f, Number(r.id), now) };
    });
  }

  if (!accepting(f, now)) return { ok: false, reason: 'closed' };
  const who = checkRespondent(f, input);
  const checked = validateAnswers(f.items, input.answers);
  const errors = { ...who.errors, ...checked.errors };
  if (Object.keys(errors).length) return { ok: false, reason: 'invalid', errors };
  if (!(await underLimits(db, f.id, input.ip, who.phoneKey))) return { ok: false, reason: 'throttled' };
  if (f.onePerPhone && who.phoneKey && (await db.query('select 1 from form_responses where form_id = $1 and phone_key = $2 limit 1', [f.id, who.phoneKey])).length) {
    await countSubmit(db, f.id, input.ip, who.phoneKey);
    return { ok: false, reason: 'duplicate' };
  }
  if ((await countResponses(db, f.id)) >= LIMITS.responses) return { ok: false, reason: 'full' };

  const secret = newSecret();
  try {
    const outcome = await db.tx(async (t) => {
      const [row] = await t.query<{ id: number }>(
        `insert into form_responses (form_id, respondent_name, phone, phone_key, dedupe_key, student_id, attempt_hash, started_at, submitted_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $8) returning id`,
        [f.id, f.anonymous ? null : who.name, f.anonymous ? null : who.phone, who.phoneKey, f.onePerPhone ? who.phoneKey : null, studentLink(f, who, input.student), sha256(secret), now]
      );
      const id = Number(row.id);
      await storeAnswers(t, f, id, checked.clean);
      return { ok: true as const, secret, result: await resultFor(t, f, id, now) };
    });
    await countSubmit(db, f.id, input.ip, who.phoneKey);
    return outcome;
  } catch (e) {
    if ((e as { code?: string }).code === '23505') return { ok: false, reason: 'duplicate' };
    throw e;
  }
}

async function storeAnswers(t: Db, f: FullForm, responseId: number, clean: Map<number, AnswerValue>) {
  for (const item of f.items) {
    if (!clean.has(item.id)) continue;
    const value = clean.get(item.id)!;
    const mark = f.kind === 'exam' ? scoreAnswer({ kind: item.kind, points: item.points, correct: f.correct.get(item.id) ?? [] }, value) : { isCorrect: null, points: null };
    await t.query('insert into form_answers (response_id, form_id, item_id, answer, is_correct, points_awarded) values ($1, $2, $3, $4, $5, $6)', [
      responseId, f.id, item.id, JSON.stringify(value), mark.isCorrect, mark.points,
    ]);
  }
  if (f.kind === 'exam') await recomputeResponses(t, f.id, [responseId]);
}

/**
 * What the respondent sees of their own handed-in response: thanks, and for an exam the mark when allowed.
 * The correct answers are added only once answersRevealed() says nobody can still sit the exam.
 */
async function resultFor(db: Db, f: FullForm, responseId: number, now: Date): Promise<PublicResult> {
  if (!f.showScore) return { kind: f.kind, showScore: false };
  const [r] = await db.query<{ score: number | null; max_score: number | null; needs_grading: boolean; passed: boolean | null }>(
    'select score, max_score, needs_grading, passed from form_responses where id = $1',
    [responseId]
  );
  const result: PublicResult = {
    kind: f.kind, showScore: true, score: r.score ?? 0, maxScore: r.max_score ?? 0,
    percent: r.max_score ? Math.round(((r.score ?? 0) / r.max_score) * 1000) / 10 : null, passed: r.passed, needsGrading: r.needs_grading,
  };
  if (!f.showAnswers) return result;
  if (!answersRevealed(f, await countRunning(db, f.id, now), now)) {
    result.answersLater = { at: f.closesAt ? formatDateTime(f.closesAt) : null };
    return result;
  }
  const stored = await storedAnswers(db, responseId);
  result.review = f.items
    .filter((i) => isAutoScored(i.kind) && i.points > 0)
    .map((i) => {
      const a = stored.get(i.id);
      return {
        label: i.label,
        given: answerText(a?.answer),
        correct: answerText(optionsOf(i).filter((o) => (f.correct.get(i.id) ?? []).includes(o))),
        isCorrect: Boolean(a?.is_correct),
        points: i.points,
        awarded: a?.points_awarded ?? 0,
      };
    });
  return result;
}

/** The result of the browser's own handed-in response, for showing it again when the link is reopened. */
export async function resultOfResponse(db: Db, token: string, responseId: number, now = new Date()) {
  const f = await loadForm(db, token, now);
  return f ? resultFor(db, f, responseId, now) : null;
}
