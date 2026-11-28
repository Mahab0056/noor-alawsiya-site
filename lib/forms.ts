import 'server-only';
import { randomBytes } from 'node:crypto';
import { spacedPhone, toCsv } from './csv';
import type { Db } from './db';
import { isMinor } from './form-rules';
import {
  answerText,
  FORM_KIND_LABEL,
  GRACE_MS,
  isAutoScored,
  isChoice,
  isText,
  LIMITS,
  optionsOf,
  RATING_MAX,
  RETENTION_DAYS,
  scoreAnswer,
  totals,
  validateItem,
  type AnswerValue,
  type CleanSettings,
  type FormKind,
  type ItemInput,
  type ItemKind,
} from './forms-rules';

/**
 * Surveys and exams, admin side: building a form, sending it to a course, and reading the results.
 * Callers must have checked the admin session first (lib/session.ts requireAdmin).
 * Every change goes to audit_log by reference only (form:12, form_response:40), never with a name or phone.
 */

export type FormErrorCode =
  | 'not-found' | 'too-many-forms' | 'too-many-items' | 'no-items' | 'has-responses' | 'item-has-answers' | 'locked' | 'course' | 'title' | 'invalid' | 'student'
  | 'scored-locked' | 'options-locked' | 'attempts-running';

/** A refusal the admin can act on. For 'invalid' the message is already the sentence to show. */
export class FormError extends Error {
  constructor(
    public code: FormErrorCode,
    message?: string
  ) {
    super(message ?? code);
  }
}

async function audit(db: Db, adminId: number, action: string, target: string, detail?: Record<string, unknown>) {
  await db.query('insert into audit_log (admin_id, action, target, detail) values ($1, $2, $3, $4)', [adminId, action, target, detail ? JSON.stringify(detail) : null]);
}

/** 128 random bits in the link. The form's number never appears in it. */
export const newFormToken = () => randomBytes(16).toString('base64url');
export const isFormToken = (s: string) => /^[A-Za-z0-9_-]{20,64}$/.test(s);

// ---------------------------------------------------------------- reading forms

export type FormSummary = {
  id: number;
  token: string;
  kind: FormKind;
  title: string;
  courseId: number | null;
  courseName: string | null;
  isOpen: boolean;
  opensAt: Date | null;
  closesAt: Date | null;
  responses: number;
  createdAt: Date;
};

export type AdminItem = { id: number; kind: ItemKind; label: string; options: string[]; required: boolean; correct: string[]; points: number; position: number; answers: number };

export type FormDetail = FormSummary & {
  description: string;
  onePerPhone: boolean;
  anonymous: boolean;
  passPercent: number | null;
  timeLimitMinutes: number | null;
  showScore: boolean;
  showAnswers: boolean;
  started: number; // every response row, including timed attempts not handed in
  running: number; // timed attempts whose clock is still running (deadline plus the grace)
  items: AdminItem[];
};

type FormRow = {
  id: number; token: string; kind: FormKind; title: string; description: string; course_id: number | null; course_name: string | null;
  opens_at: Date | null; closes_at: Date | null; is_open: boolean; one_per_phone: boolean; anonymous: boolean; pass_percent: number | null;
  time_limit_minutes: number | null; show_score: boolean; show_answers: boolean; created_at: Date; responses: number; started: number; running: number;
};

/** SQL for «this attempt's clock is still running», with the same grace the hand-in gets. */
const running = (r: string) => `${r}.submitted_at is null and ${r}.deadline_at is not null and ${r}.deadline_at > now() - interval '${GRACE_MS / 1000} seconds'`;

const FORM_SELECT = `
  select f.id, f.token, f.kind, f.title, f.description, f.course_id, c.name as course_name, f.opens_at, f.closes_at, f.is_open,
         f.one_per_phone, f.anonymous, f.pass_percent, f.time_limit_minutes, f.show_score, f.show_answers, f.created_at,
         (select count(*)::int from form_responses r where r.form_id = f.id and r.submitted_at is not null) as responses,
         (select count(*)::int from form_responses r where r.form_id = f.id) as started,
         (select count(*)::int from form_responses r where r.form_id = f.id and ${running('r')}) as running
  from forms f left join courses c on c.id = f.course_id`;

const date = (d: Date | null) => (d ? new Date(d) : null);

const toSummary = (r: FormRow): FormSummary => ({
  id: Number(r.id), token: r.token, kind: r.kind, title: r.title, courseId: r.course_id === null ? null : Number(r.course_id), courseName: r.course_name,
  isOpen: r.is_open, opensAt: date(r.opens_at), closesAt: date(r.closes_at), responses: Number(r.responses), createdAt: new Date(r.created_at),
});

export async function listForms(db: Db): Promise<FormSummary[]> {
  const rows = await db.query<FormRow>(`${FORM_SELECT} order by f.created_at desc, f.id desc limit ${LIMITS.forms}`);
  return rows.map(toSummary);
}

type ItemRow = { id: number; kind: ItemKind; label: string; options: string[]; required: boolean; correct: string[]; points: number; position: number; answers: number };

async function listItems(db: Db, formId: number): Promise<AdminItem[]> {
  const rows = await db.query<ItemRow>(
    `select i.id, i.kind, i.label, i.options, i.required, i.correct, i.points, i.position,
            (select count(*)::int from form_answers a where a.item_id = i.id) as answers
     from form_items i where i.form_id = $1 order by i.position, i.id`,
    [formId]
  );
  return rows.map((r) => ({ ...r, id: Number(r.id), options: r.options ?? [], correct: r.correct ?? [], answers: Number(r.answers) }));
}

export async function getForm(db: Db, id: number): Promise<FormDetail | null> {
  await finalizeExpired(db, id);
  const [r] = await db.query<FormRow>(`${FORM_SELECT} where f.id = $1`, [id]);
  if (!r) return null;
  return {
    ...toSummary(r),
    description: r.description, onePerPhone: r.one_per_phone, anonymous: r.anonymous, passPercent: r.pass_percent, timeLimitMinutes: r.time_limit_minutes,
    showScore: r.show_score, showAnswers: r.show_answers, started: Number(r.started), running: Number(r.running), items: await listItems(db, id),
  };
}

/** Courses for the form settings: those shown on the site first, in site order. A hidden course can still be linked. */
export async function listCourses(db: Db) {
  const rows = await db.query<{ id: number; name: string; teacher: string; visible: boolean }>('select id, name, teacher, visible from courses order by visible desc, position nulls last, id');
  return rows.map((r) => ({ id: Number(r.id), name: r.name, teacher: r.teacher, visible: r.visible }));
}

// ---------------------------------------------------------------- creating and changing forms

export async function createForm(db: Db, adminId: number, input: { kind: FormKind; title: string }) {
  const title = input.title.trim().replace(/\s+/g, ' ');
  if (title.length < 3 || title.length > LIMITS.title) throw new FormError('title');
  if (input.kind !== 'survey' && input.kind !== 'exam') throw new FormError('invalid');
  return db.tx(async (t) => {
    const [{ n }] = await t.query<{ n: number }>('select count(*)::int as n from forms');
    if (n >= LIMITS.forms) throw new FormError('too-many-forms');
    const exam = input.kind === 'exam';
    const [row] = await t.query<{ id: number }>(
      `insert into forms (token, kind, title, pass_percent, show_score, created_by) values ($1, $2, $3, $4, $5, $6) returning id`,
      [newFormToken(), input.kind, title, exam ? 50 : null, exam, adminId]
    );
    await audit(t, adminId, 'form.create', `form:${row.id}`, { kind: input.kind });
    return Number(row.id);
  });
}

async function lockForm(t: Db, id: number) {
  const [f] = await t.query<{ id: number; kind: FormKind; anonymous: boolean; pass_percent: number | null; time_limit_minutes: number | null; started: number; handed_in: number; running: number }>(
    `select id, kind, anonymous, pass_percent, time_limit_minutes,
            (select count(*)::int from form_responses r where r.form_id = forms.id) as started,
            (select count(*)::int from form_responses r where r.form_id = forms.id and r.submitted_at is not null) as handed_in,
            (select count(*)::int from form_responses r where r.form_id = forms.id and ${running('r')}) as running
     from forms where id = $1 for update`,
    [id]
  );
  if (!f) throw new FormError('not-found');
  return { ...f, started: Number(f.started), handedIn: Number(f.handed_in), running: Number(f.running) };
}

/** Saves the settings. Once anyone has answered, the type and the anonymity can no longer change. */
export async function updateFormSettings(db: Db, adminId: number, id: number, s: CleanSettings) {
  await db.tx(async (t) => {
    const f = await lockForm(t, id);
    if (f.started > 0 && (s.kind !== f.kind || s.anonymous !== f.anonymous)) throw new FormError('locked');
    // A running attempt keeps the deadline it started with; changing the rules under it would lock its student out.
    const limit = s.kind === 'exam' ? s.timeLimitMinutes : null;
    if (f.running > 0 && limit !== f.time_limit_minutes) throw new FormError('attempts-running');
    if (s.courseId !== null && (await t.query('select 1 from courses where id = $1', [s.courseId])).length === 0) throw new FormError('course');
    await t.query(
      `update forms set kind = $2, title = $3, description = $4, course_id = $5, opens_at = $6, closes_at = $7, one_per_phone = $8, anonymous = $9,
              pass_percent = $10, time_limit_minutes = $11, show_score = $12, show_answers = $13, updated_at = now()
       where id = $1`,
      [id, s.kind, s.title, s.description, s.courseId, s.opensAt, s.closesAt, s.onePerPhone, s.anonymous, s.kind === 'exam' ? s.passPercent : null, s.kind === 'exam' ? s.timeLimitMinutes : null, s.showScore, s.showAnswers]
    );
    // A survey carries no marks: turning an exam (with no answers yet) into a survey clears them.
    if (s.kind === 'survey') await t.query(`update form_items set points = 0, correct = '[]' where form_id = $1`, [id]);
    await audit(t, adminId, 'form.update', `form:${id}`);
    if (s.kind === 'exam' && s.passPercent !== f.pass_percent) await recomputeForm(t, id);
  });
}

/** Opens or closes the form to answers. A form with no questions cannot be opened. */
export async function setFormOpen(db: Db, adminId: number, id: number, open: boolean) {
  await db.tx(async (t) => {
    await lockForm(t, id);
    if (open) {
      const [{ n }] = await t.query<{ n: number }>('select count(*)::int as n from form_items where form_id = $1', [id]);
      if (n === 0) throw new FormError('no-items');
    }
    await t.query('update forms set is_open = $2, updated_at = now() where id = $1', [id, open]);
    // An anonymous survey keeps the phone fingerprint only while it can still be answered.
    if (!open) await t.query('update form_responses r set phone_key = null, dedupe_key = null from forms f where f.id = r.form_id and f.id = $1 and f.anonymous and r.phone_key is not null', [id]);
    await audit(t, adminId, open ? 'form.open' : 'form.close', `form:${id}`);
  });
}

/** A closed copy with the same settings and questions, a new link, and no answers. */
export async function duplicateForm(db: Db, adminId: number, id: number) {
  return db.tx(async (t) => {
    const [{ n }] = await t.query<{ n: number }>('select count(*)::int as n from forms');
    if (n >= LIMITS.forms) throw new FormError('too-many-forms');
    const [src] = await t.query<{ title: string }>('select title from forms where id = $1', [id]);
    if (!src) throw new FormError('not-found');
    const suffix = ' (نسخة)';
    const title = src.title.slice(0, LIMITS.title - suffix.length) + suffix;
    const [row] = await t.query<{ id: number }>(
      `insert into forms (token, kind, title, description, course_id, opens_at, closes_at, is_open, one_per_phone, anonymous, pass_percent, time_limit_minutes, show_score, show_answers, created_by)
       select $2, kind, $3, description, course_id, opens_at, closes_at, false, one_per_phone, anonymous, pass_percent, time_limit_minutes, show_score, show_answers, $4
       from forms where id = $1 returning id`,
      [id, newFormToken(), title, adminId]
    );
    await t.query(
      `insert into form_items (form_id, kind, label, options, required, position, correct, points)
       select $2, kind, label, options, required, position, correct, points from form_items where form_id = $1 order by position, id`,
      [id, row.id]
    );
    await audit(t, adminId, 'form.duplicate', `form:${row.id}`, { from: id });
    return Number(row.id);
  });
}

/** Deletes a form that nobody has answered yet (a draft or a mistake). A form with answers is closed instead. */
export async function deleteForm(db: Db, adminId: number, id: number) {
  await db.tx(async (t) => {
    const f = await lockForm(t, id);
    if (f.started > 0) throw new FormError('has-responses');
    await t.query('delete from forms where id = $1', [id]);
    await audit(t, adminId, 'form.delete', `form:${id}`);
  });
}

// ---------------------------------------------------------------- questions

/**
 * Adds a question (itemId null) or changes one.
 * - A question that has answers keeps its type, and its options can only be corrected in place or added to
 *   (the stored answers follow a corrected option, so fixing a typo never turns right answers wrong).
 * - Once an exam has handed-in responses, no question carrying marks is added or deleted and no points change,
 *   so nobody's result changes after the fact. Correcting the answer key is still allowed and re-marks.
 */
export async function saveItem(db: Db, adminId: number, formId: number, itemId: number | null, input: ItemInput) {
  return db.tx(async (t) => {
    const f = await lockForm(t, formId);
    const checked = validateItem(input, f.kind);
    if ('error' in checked) throw new FormError('invalid', checked.error);
    const it = checked.item;
    const marksFrozen = f.kind === 'exam' && f.handedIn > 0;
    let id = itemId;
    if (id === null) {
      if (marksFrozen && it.points > 0) throw new FormError('scored-locked');
      const [{ n, next }] = await t.query<{ n: number; next: number }>('select count(*)::int as n, coalesce(max(position), 0) + 1 as next from form_items where form_id = $1', [formId]);
      if (n >= LIMITS.items) throw new FormError('too-many-items');
      const [row] = await t.query<{ id: number }>(
        'insert into form_items (form_id, kind, label, options, required, position, correct, points) values ($1, $2, $3, $4, $5, $6, $7, $8) returning id',
        [formId, it.kind, it.label, JSON.stringify(it.options), it.required, next, JSON.stringify(it.correct), it.points]
      );
      id = Number(row.id);
      await audit(t, adminId, 'form.item.add', `form_item:${id}`, { form: formId });
    } else {
      const [old] = await t.query<{ kind: ItemKind; options: string[]; points: number; answers: number }>(
        'select kind, options, points, (select count(*)::int from form_answers a where a.item_id = form_items.id) as answers from form_items where id = $1 and form_id = $2',
        [id, formId]
      );
      if (!old) throw new FormError('not-found');
      const answered = Number(old.answers) > 0;
      if (answered && old.kind !== it.kind) throw new FormError('item-has-answers');
      if (marksFrozen && it.points !== old.points) throw new FormError('scored-locked');
      if (answered && isChoice(it.kind)) await followRenamedOptions(t, id, old.options ?? [], it.options);
      await t.query('update form_items set kind = $3, label = $4, options = $5, required = $6, correct = $7, points = $8 where id = $1 and form_id = $2', [
        id, formId, it.kind, it.label, JSON.stringify(it.options), it.required, JSON.stringify(it.correct), it.points,
      ]);
      await audit(t, adminId, 'form.item.update', `form_item:${id}`, { form: formId });
      if (f.kind === 'exam' && answered) await rescoreItem(t, id, it);
    }
    if (f.kind === 'exam' && f.handedIn > 0) await recomputeForm(t, formId);
    return id;
  });
}

/** Moves a question one place, then renumbers the whole form so ties cannot build up. */
export async function moveItem(db: Db, adminId: number, formId: number, itemId: number, direction: 'up' | 'down') {
  await db.tx(async (t) => {
    const order = (await t.query<{ id: number }>('select id from form_items where form_id = $1 order by position, id', [formId])).map((r) => Number(r.id));
    const from = order.indexOf(itemId);
    const to = from + (direction === 'up' ? -1 : 1);
    if (from < 0 || to < 0 || to >= order.length) return;
    [order[from], order[to]] = [order[to], order[from]];
    for (const [i, id] of order.entries()) await t.query('update form_items set position = $2 where id = $1', [id, i + 1]);
    await audit(t, adminId, 'form.item.move', `form_item:${itemId}`, { form: formId, direction });
  });
}

/** Deletes a question nobody has answered. One with answers stays, so no answer is lost. */
export async function deleteItem(db: Db, adminId: number, formId: number, itemId: number) {
  await db.tx(async (t) => {
    const f = await lockForm(t, formId);
    const [row] = await t.query<{ answers: number; points: number }>('select points, (select count(*)::int from form_answers a where a.item_id = form_items.id) as answers from form_items where id = $1 and form_id = $2', [itemId, formId]);
    if (!row) return;
    if (Number(row.answers) > 0) throw new FormError('item-has-answers');
    if (f.kind === 'exam' && f.handedIn > 0 && row.points > 0) throw new FormError('scored-locked');
    await t.query('delete from form_items where id = $1 and form_id = $2', [itemId, formId]);
    await audit(t, adminId, 'form.item.delete', `form_item:${itemId}`, { form: formId });
  });
}

/**
 * For a question that already has answers: options may be corrected where they stand, or added at the end.
 * Removing or reordering is refused, because the stored answers could no longer be matched to what was asked.
 * The stored answers are rewritten to the corrected text in the same transaction.
 */
async function followRenamedOptions(t: Db, itemId: number, before: string[], after: string[]) {
  if (after.length < before.length) throw new FormError('options-locked');
  const renamed = new Map<string, string>();
  for (const [i, old] of before.entries()) {
    if (after[i] === old) continue;
    if (before.includes(after[i])) throw new FormError('options-locked'); // an existing option moved: a reorder, not a correction
    renamed.set(old, after[i]);
  }
  if (after.slice(before.length).some((o) => before.includes(o))) throw new FormError('options-locked'); // an old option moved to the end
  if (!renamed.size) return;
  const rows = await t.query<{ response_id: number; answer: AnswerValue }>('select response_id, answer from form_answers where item_id = $1', [itemId]);
  for (const r of rows) {
    const value = Array.isArray(r.answer) ? r.answer.map((v) => renamed.get(v) ?? v) : typeof r.answer === 'string' ? (renamed.get(r.answer) ?? r.answer) : r.answer;
    await t.query('update form_answers set answer = $3 where item_id = $1 and response_id = $2', [itemId, r.response_id, JSON.stringify(value)]);
  }
}

// ---------------------------------------------------------------- marks

/** Marks every stored answer to a question again, after its correct answer or its points changed. */
async function rescoreItem(t: Db, itemId: number, item: ItemInput) {
  if (isText(item.kind)) {
    // Admin marks stay, but never above the question's new worth; a question worth nothing is not marked.
    if (item.points <= 0) await t.query('update form_answers set points_awarded = null, is_correct = null where item_id = $1', [itemId]);
    else await t.query('update form_answers set points_awarded = least(points_awarded, $2), is_correct = (least(points_awarded, $2) = $2) where item_id = $1 and points_awarded is not null', [itemId, item.points]);
    return;
  }
  const rows = await t.query<{ response_id: number; answer: AnswerValue }>('select response_id, answer from form_answers where item_id = $1', [itemId]);
  for (const r of rows) {
    const mark = scoreAnswer(item, r.answer);
    await t.query('update form_answers set is_correct = $3, points_awarded = $4 where item_id = $1 and response_id = $2', [itemId, r.response_id, mark.isCorrect, mark.points]);
  }
}

/** Stores a response's totals from the marks on its answers and the form's current questions. */
export async function recomputeResponses(t: Db, formId: number, responseIds: number[] | null) {
  const [form] = await t.query<{ pass_percent: number | null }>('select pass_percent from forms where id = $1', [formId]);
  if (!form) return;
  const items = (await t.query<{ id: number; kind: ItemKind; correct: string[]; points: number }>('select id, kind, correct, points from form_items where form_id = $1', [formId])).map((i) => ({ ...i, id: Number(i.id) }));
  const answers = await t.query<{ response_id: number; item_id: number; points_awarded: number | null }>(
    `select a.response_id, a.item_id, a.points_awarded from form_answers a join form_responses r on r.id = a.response_id
     where a.form_id = $1 and r.submitted_at is not null ${responseIds ? 'and a.response_id = any($2)' : ''}`,
    responseIds ? [formId, responseIds] : [formId]
  );
  const ids = responseIds ?? (await t.query<{ id: number }>('select id from form_responses where form_id = $1 and submitted_at is not null', [formId])).map((r) => Number(r.id));
  const byResponse = new Map<number, Map<number, number | null>>(ids.map((id) => [id, new Map()]));
  for (const a of answers) byResponse.get(Number(a.response_id))?.set(Number(a.item_id), a.points_awarded);
  for (const [id, awarded] of byResponse) {
    const sum = totals(items, awarded, form.pass_percent);
    await t.query('update form_responses set score = $2, max_score = $3, needs_grading = $4, passed = $5 where id = $1 and submitted_at is not null', [id, sum.score, sum.maxScore, sum.needsGrading, sum.passed]);
  }
}

const recomputeForm = (t: Db, formId: number) => recomputeResponses(t, formId, null);

/** An admin's marks for the text answers of one response: item id → points (null clears the mark). */
export async function gradeResponse(db: Db, adminId: number, formId: number, responseId: number, grades: Map<number, number | null>) {
  await db.tx(async (t) => {
    const [r] = await t.query('select 1 from form_responses where id = $1 and form_id = $2 and submitted_at is not null for update', [responseId, formId]);
    if (!r) throw new FormError('not-found');
    const items = await t.query<{ id: number; kind: ItemKind; points: number }>('select id, kind, points from form_items where form_id = $1', [formId]);
    let changed = 0;
    for (const [itemId, points] of grades) {
      const item = items.find((i) => Number(i.id) === itemId);
      if (!item || !isText(item.kind) || item.points <= 0) continue;
      if (points !== null && !(Number.isInteger(points) && points >= 0 && points <= item.points)) throw new FormError('invalid');
      const rows = await t.query('update form_answers set points_awarded = $3, is_correct = $4 where response_id = $1 and item_id = $2 returning item_id', [
        responseId, itemId, points, points === null ? null : points === item.points,
      ]);
      changed += rows.length;
    }
    await recomputeResponses(t, formId, [responseId]);
    await audit(t, adminId, 'form.response.grade', `form_response:${responseId}`, { form: formId, marked: changed });
  });
}

/**
 * «إعادة المحاولة»: removes a timed attempt that was not handed in (still running, or ended empty), so its
 * student can start again from any browser. A handed-in response is removed with deleteResponse instead.
 */
export async function resetAttempt(db: Db, adminId: number, formId: number, responseId: number) {
  return db.tx(async (t) => {
    const rows = await t.query('delete from form_responses where id = $1 and form_id = $2 and submitted_at is null returning id', [responseId, formId]);
    if (rows.length) await audit(t, adminId, 'form.response.reset', `form_response:${responseId}`, { form: formId });
    return rows.length > 0;
  });
}

export async function deleteResponse(db: Db, adminId: number, formId: number, responseId: number) {
  await db.tx(async (t) => {
    const rows = await t.query('delete from form_responses where id = $1 and form_id = $2 returning id', [responseId, formId]);
    if (rows.length) await audit(t, adminId, 'form.response.delete', `form_response:${responseId}`, { form: formId });
  });
}

/**
 * Housekeeping, run whenever forms are used (admin pages, the public throttle check):
 * - answers older than the retention period on /privacy are deleted, and throttle records after a day;
 * - an anonymous survey that no longer takes answers forgets its phone fingerprints;
 * - a timed attempt whose time ran out with saved answers is handed in as it stood.
 */
export async function purgeOldResponses(db: Db, now = new Date()) {
  await db.query(`delete from form_responses where started_at < now() - interval '${RETENTION_DAYS} days'`);
  await db.query(`delete from form_submit_attempts where created_at < now() - interval '1 day'`);
  await db.query(
    `update form_responses r set phone_key = null, dedupe_key = null from forms f
     where f.id = r.form_id and f.anonymous and r.phone_key is not null and (not f.is_open or f.closes_at <= $1)`,
    [now]
  );
  await finalizeExpired(db, null, now);
}

/**
 * Hands in timed attempts whose deadline (plus the grace) has passed and that have saved answers: the start
 * screen promises the answers are sent when the time runs out, even with the page closed. Attempts with nothing
 * saved stay as «انتهى الوقت دون تسليم».
 */
export async function finalizeExpired(db: Db, formId: number | null, now = new Date()) {
  const cutoff = new Date(now.getTime() - GRACE_MS);
  const due = await db.query<{ id: number; form_id: number }>(
    `select r.id, r.form_id from form_responses r
     where r.submitted_at is null and r.deadline_at is not null and r.deadline_at < $1 ${formId ? 'and r.form_id = $2' : ''}
       and exists (select 1 from form_answers a where a.response_id = r.id)`,
    formId ? [cutoff, formId] : [cutoff]
  );
  for (const r of due) {
    await db.tx(async (t) => {
      const done = await t.query('update form_responses set submitted_at = deadline_at where id = $1 and submitted_at is null returning id', [r.id]);
      if (!done.length) return;
      const [form] = await t.query<{ kind: FormKind }>('select kind from forms where id = $1', [r.form_id]);
      if (form.kind !== 'exam') return;
      const items = await t.query<{ id: number; kind: ItemKind; correct: string[]; points: number }>('select id, kind, correct, points from form_items where form_id = $1', [r.form_id]);
      const answers = await t.query<{ item_id: number; answer: AnswerValue }>('select item_id, answer from form_answers where response_id = $1', [r.id]);
      for (const a of answers) {
        const item = items.find((i) => Number(i.id) === Number(a.item_id));
        const mark = item ? scoreAnswer(item, a.answer) : { isCorrect: null, points: null };
        await t.query('update form_answers set is_correct = $3, points_awarded = $4 where response_id = $1 and item_id = $2', [r.id, a.item_id, mark.isCorrect, mark.points]);
      }
      await recomputeResponses(t, Number(r.form_id), [Number(r.id)]);
    });
  }
}

// ---------------------------------------------------------------- sending to a course

export type CourseStudent = { id: number; name: string; to: 'student' | 'guardian'; phone: string; sentAt: Date | null; responded: boolean | null };

/** The course's accepted students, with whom to message (the guardian for a minor) and whether they answered. */
export async function listCourseStudents(db: Db, formId: number, now = new Date()): Promise<CourseStudent[]> {
  const [form] = await db.query<{ course_id: number | null; anonymous: boolean }>('select course_id, anonymous from forms where id = $1', [formId]);
  if (!form?.course_id) return [];
  const rows = await db.query<{ id: number; full_name: string; birth_year: number; phone: string; guardian_phone: string | null; sent_at: Date | null; responded: boolean }>(
    `select s.id, s.full_name, s.birth_year, s.phone, s.guardian_phone, i.sent_at,
            exists (select 1 from form_responses r where r.form_id = $1 and r.submitted_at is not null
                    and (r.student_id = s.id or (r.respondent_name = s.full_name and (r.phone = s.phone or r.phone = s.guardian_phone)))) as responded
     from registrations g join students s on s.id = g.student_id
     left join form_invites i on i.form_id = $1 and i.student_id = s.id
     where g.course_id = $2 and g.status = 'accepted'
     order by s.full_name, s.id`,
    [formId, form.course_id]
  );
  return rows.map((r) => {
    const guardian = isMinor(r.birth_year, now) && Boolean(r.guardian_phone);
    return {
      id: Number(r.id), name: r.full_name, to: guardian ? 'guardian' : 'student', phone: guardian ? r.guardian_phone! : r.phone,
      sentAt: r.sent_at ? new Date(r.sent_at) : null, responded: form.anonymous ? null : r.responded,
    };
  });
}

/** The «أُرسل» tick. Only for an accepted student of the form's own course. */
export async function setInviteSent(db: Db, adminId: number, formId: number, studentId: number, sent: boolean) {
  await db.tx(async (t) => {
    const ok = await t.query(
      `select 1 from forms f join registrations g on g.course_id = f.course_id and g.status = 'accepted' where f.id = $1 and g.student_id = $2`,
      [formId, studentId]
    );
    if (!ok.length) throw new FormError('student');
    if (sent) await t.query('insert into form_invites (form_id, student_id, sent_by) values ($1, $2, $3) on conflict (form_id, student_id) do update set sent_at = now(), sent_by = $3', [formId, studentId, adminId]);
    else await t.query('delete from form_invites where form_id = $1 and student_id = $2', [formId, studentId]);
    await audit(t, adminId, sent ? 'form.invite.sent' : 'form.invite.unsent', `form:${formId}`, { student: studentId });
  });
}

// ---------------------------------------------------------------- results

export type ResponseRow = {
  id: number; name: string | null; phone: string | null; startedAt: Date; deadlineAt: Date | null; submittedAt: Date | null;
  score: number | null; maxScore: number | null; needsGrading: boolean; passed: boolean | null; fromAccount: boolean;
};

type ResponseDbRow = { id: number; respondent_name: string | null; phone: string | null; started_at: Date; deadline_at: Date | null; submitted_at: Date | null; score: number | null; max_score: number | null; needs_grading: boolean; passed: boolean | null; from_account: boolean };

const toResponse = (r: ResponseDbRow): ResponseRow => ({
  id: Number(r.id), name: r.respondent_name, phone: r.phone, startedAt: new Date(r.started_at), deadlineAt: date(r.deadline_at), submittedAt: date(r.submitted_at),
  score: r.score, maxScore: r.max_score, needsGrading: r.needs_grading, passed: r.passed, fromAccount: r.from_account,
});

const RESPONSE_SELECT = 'select id, respondent_name, phone, started_at, deadline_at, submitted_at, score, max_score, needs_grading, passed, (student_id is not null) as from_account from form_responses';

export const MAX_LISTED = 1000;

export async function listResponses(db: Db, formId: number): Promise<ResponseRow[]> {
  await finalizeExpired(db, formId);
  const rows = await db.query<ResponseDbRow>(`${RESPONSE_SELECT} where form_id = $1 order by coalesce(submitted_at, started_at) desc, id desc limit ${MAX_LISTED}`, [formId]);
  return rows.map(toResponse);
}

export type ItemSummary = {
  id: number; kind: ItemKind; label: string; answered: number;
  options: { label: string; count: number; percent: number; correct: boolean }[];
  average: number | null; // ratings
  samples: string[]; // latest text answers
  correctCount: number | null; // exams: how many got it right
};

/** Per-question summary of the handed-in responses. Choice percentages are of those who answered that question. */
export async function summarize(db: Db, formId: number, items: AdminItem[]): Promise<ItemSummary[]> {
  const counts = await db.query<{ item_id: number; value: string; n: number }>(
    `select a.item_id, v.value, count(*)::int as n
     from form_answers a join form_responses r on r.id = a.response_id and r.submitted_at is not null
     cross join lateral jsonb_array_elements_text(case when jsonb_typeof(a.answer) = 'array' then a.answer else jsonb_build_array(a.answer) end) v
     where a.form_id = $1 group by a.item_id, v.value`,
    [formId]
  );
  const answered = await db.query<{ item_id: number; n: number; right: number }>(
    `select a.item_id, count(*)::int as n, count(*) filter (where a.is_correct)::int as right
     from form_answers a join form_responses r on r.id = a.response_id and r.submitted_at is not null
     where a.form_id = $1 group by a.item_id`,
    [formId]
  );
  const samples = await db.query<{ item_id: number; answer: string }>(
    `select item_id, answer from (
       select a.item_id, a.answer #>> '{}' as answer, row_number() over (partition by a.item_id order by r.submitted_at desc) as k
       from form_answers a join form_responses r on r.id = a.response_id and r.submitted_at is not null
       join form_items i on i.id = a.item_id and i.kind in ('short_text', 'long_text')
       where a.form_id = $1) x
     where k <= 5`,
    [formId]
  );
  return items.map((item) => {
    const mine = counts.filter((c) => Number(c.item_id) === item.id);
    const total = Number(answered.find((a) => Number(a.item_id) === item.id)?.n ?? 0);
    const right = answered.find((a) => Number(a.item_id) === item.id)?.right ?? 0;
    const pct = (n: number) => (total ? Math.round((n / total) * 1000) / 10 : 0);
    let options: ItemSummary['options'] = [];
    let average: number | null = null;
    if (item.kind === 'rating') {
      options = Array.from({ length: RATING_MAX }, (_, i) => {
        const n = Number(mine.find((c) => c.value === String(i + 1))?.n ?? 0);
        return { label: String(i + 1), count: n, percent: pct(n), correct: false };
      });
      const sum = options.reduce((s, o, i) => s + o.count * (i + 1), 0);
      average = total ? Math.round((sum / total) * 10) / 10 : null;
    } else if (!isText(item.kind)) {
      options = optionsOf(item).map((o) => {
        const n = Number(mine.find((c) => c.value === o)?.n ?? 0);
        return { label: o, count: n, percent: pct(n), correct: item.correct.includes(o) };
      });
    }
    const scored = isAutoScored(item.kind) && item.points > 0;
    return {
      id: item.id, kind: item.kind, label: item.label, answered: total, options, average,
      samples: samples.filter((s) => Number(s.item_id) === item.id).map((s) => s.answer),
      correctCount: scored ? Number(right) : null,
    };
  });
}

export type ResponseDetail = ResponseRow & {
  answers: { itemId: number; kind: ItemKind; label: string; points: number; correct: string[]; answer: AnswerValue | undefined; isCorrect: boolean | null; awarded: number | null }[];
};

export async function getResponse(db: Db, formId: number, responseId: number): Promise<ResponseDetail | null> {
  const [r] = await db.query<ResponseDbRow>(`${RESPONSE_SELECT} where id = $1 and form_id = $2`, [responseId, formId]);
  if (!r) return null;
  const items = await listItems(db, formId);
  const answers = await db.query<{ item_id: number; answer: AnswerValue; is_correct: boolean | null; points_awarded: number | null }>(
    'select item_id, answer, is_correct, points_awarded from form_answers where response_id = $1',
    [responseId]
  );
  return {
    ...toResponse(r),
    answers: items.map((item) => {
      const a = answers.find((x) => Number(x.item_id) === item.id);
      return { itemId: item.id, kind: item.kind, label: item.label, points: item.points, correct: item.correct, answer: a?.answer, isCorrect: a?.is_correct ?? null, awarded: a?.points_awarded ?? null };
    }),
  };
}

// ---------------------------------------------------------------- export

const DT = new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Baghdad' });
/** «2026-11-28 21:05», Baghdad time: Excel sorts it and reads it the same in any language. */
const csvDate = (d: Date | null) => {
  if (!d) return '';
  const p = Object.fromEntries(DT.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
};

/** Every handed-in response as CSV for Excel. The export itself is recorded in the audit log. */
export async function exportResponsesCsv(db: Db, adminId: number, formId: number) {
  await finalizeExpired(db, formId);
  const form = await getForm(db, formId);
  if (!form) throw new FormError('not-found');
  const responses = await db.query<ResponseDbRow>(`${RESPONSE_SELECT} where form_id = $1 and submitted_at is not null order by submitted_at, id`, [formId]);
  const answers = await db.query<{ response_id: number; item_id: number; answer: AnswerValue; points_awarded: number | null }>(
    `select a.response_id, a.item_id, a.answer, a.points_awarded from form_answers a join form_responses r on r.id = a.response_id
     where a.form_id = $1 and r.submitted_at is not null`,
    [formId]
  );
  const exam = form.kind === 'exam';
  const head = ['رقم الإجابة', ...(form.anonymous ? [] : ['الاسم', 'رقم الهاتف']), 'وقت البدء', 'وقت التسليم'];
  if (exam) head.push('الدرجة', 'من', 'النسبة ٪', 'النتيجة');
  for (const item of form.items) {
    head.push(item.label);
    if (exam && item.points > 0) head.push(`درجة: ${item.label}`);
  }
  const rows: (string | number | null)[][] = [head];
  for (const r of responses) {
    const mine = answers.filter((a) => Number(a.response_id) === Number(r.id));
    const row: (string | number | null)[] = [Number(r.id), ...(form.anonymous ? [] : [r.respondent_name, spacedPhone(r.phone)]), csvDate(date(r.started_at)), csvDate(date(r.submitted_at))];
    if (exam) {
      const percent = r.max_score ? Math.round(((r.score ?? 0) / r.max_score) * 1000) / 10 : null;
      row.push(r.score, r.max_score, percent, r.needs_grading ? 'بانتظار التصحيح' : r.passed === null ? '' : r.passed ? 'ناجح' : 'راسب');
    }
    for (const item of form.items) {
      const a = mine.find((x) => Number(x.item_id) === item.id);
      row.push(answerText(a?.answer));
      if (exam && item.points > 0) row.push(a?.points_awarded ?? (a ? '' : 0));
    }
    rows.push(row);
  }
  await audit(db, adminId, 'form.export', `form:${formId}`, { rows: responses.length });
  const stamp = csvDate(new Date()).slice(0, 10);
  return { csv: toCsv(rows), filename: `${FORM_KIND_LABEL[form.kind]}-${formId}-${stamp}.csv` };
}
