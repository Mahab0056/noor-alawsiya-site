// Surveys and exams sent by link, on an in-memory PGlite database. Invented data only.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createAdmin } from '@/lib/accounts';
import { ACTION_LABEL, listAudit } from '@/lib/audit';
import { BOM, csvCell, spacedPhone } from '@/lib/csv';
import { ar } from '@/lib/data';
import { resetDbForTests, type Db } from '@/lib/db';
import { allowFormSubmit, findAttempt, getPublicForm, startAttempt, submitResponse } from '@/lib/form-public';
import {
  createForm,
  deleteForm,
  deleteItem,
  deleteResponse,
  duplicateForm,
  exportResponsesCsv,
  FormError,
  getForm,
  getResponse,
  gradeResponse,
  isFormToken,
  listCourseStudents,
  listResponses,
  moveItem,
  saveItem,
  setFormOpen,
  setInviteSent,
  summarize,
  updateFormSettings,
} from '@/lib/forms';
import { arCount, clock, fromBaghdadInput, GRACE_MS, NO, NOUN, scoreAnswer, toBaghdadInput, totals, validateAnswers, validateItem, validateSettings, YES, type ItemInput, type SettingsInput } from '@/lib/forms-rules';
import { qrMatrix, qrSvg } from '@/lib/qr';
import { formMessage, whatsappLink, whatsappNumber } from '@/lib/whatsapp';

let db: Db;
let adminId: number;
let courseId: number;
let n = 0;
const IP = '127.0.0.1';
const nobody = null;

before(async () => {
  db = await resetDbForTests();
  adminId = (await createAdmin(db, { name: 'مشرف تجريبي', email: 'forms@example.test' })).adminId;
  const [c] = await db.query<{ id: number }>(`insert into courses (name, kind, teacher, published) values ('دورة تجريبية', 'tajweed', 'أستاذ تجريبي', true) returning id`);
  courseId = Number(c.id);
});
after(async () => {
  await db.close();
});

const settings = (over: Partial<SettingsInput> = {}): SettingsInput => ({
  kind: 'survey', title: 'استبيان تجريبي', description: '', courseId: null, opensAt: '', closesAt: '', onePerPhone: true, anonymous: false,
  passPercent: '', timeLimit: '', showScore: false, showAnswers: false, ...over,
});
const item = (over: Partial<ItemInput>): ItemInput => ({ kind: 'single', label: 'سؤال تجريبي', options: [], required: false, correct: [], points: 0, ...over });
/** A fresh Iraqi mobile number for each respondent. */
const phone = () => `0770${String(1000000 + ++n).slice(-7)}`;
const tokenOf = async (id: number) => (await getForm(db, id))!.token;

async function survey(over: Partial<SettingsInput> = {}) {
  const id = await createForm(db, adminId, { kind: 'survey', title: 'استبيان تجريبي' });
  const s = validateSettings(settings(over));
  assert.deepEqual(s.errors, {});
  await updateFormSettings(db, adminId, id, s.clean);
  const q = {
    single: await saveItem(db, adminId, id, null, item({ kind: 'single', label: 'ما مستواك؟', options: ['مبتدئ', 'متوسط', 'متقدم'], required: true })),
    multi: await saveItem(db, adminId, id, null, item({ kind: 'multi', label: 'الأيام المناسبة', options: ['السبت', 'الأحد', 'الاثنين'] })),
    rating: await saveItem(db, adminId, id, null, item({ kind: 'rating', label: 'قيّم الدورة' })),
    text: await saveItem(db, adminId, id, null, item({ kind: 'long_text', label: 'ملاحظاتك' })),
  };
  await setFormOpen(db, adminId, id, true);
  return { id, token: await tokenOf(id), q };
}

async function exam(over: Partial<SettingsInput> = {}) {
  const id = await createForm(db, adminId, { kind: 'exam', title: 'امتحان تجريبي' });
  const s = validateSettings(settings({ kind: 'exam', title: 'امتحان تجريبي', passPercent: '60', showScore: true, showAnswers: true, ...over }));
  assert.deepEqual(s.errors, {});
  await updateFormSettings(db, adminId, id, s.clean);
  const q = {
    single: await saveItem(db, adminId, id, null, item({ kind: 'single', label: 'حكم النون الساكنة قبل الباء', options: ['إظهار', 'إقلاب', 'إدغام'], correct: ['إقلاب'], points: 2, required: true })),
    multi: await saveItem(db, adminId, id, null, item({ kind: 'multi', label: 'حروف القلقلة منها', options: ['ق', 'ط', 'س', 'د'], correct: ['ق', 'ط', 'د'], points: 3 })),
    yesno: await saveItem(db, adminId, id, null, item({ kind: 'yes_no', label: 'هل المد الطبيعي حركتان؟', correct: [YES], points: 1 })),
    text: await saveItem(db, adminId, id, null, item({ kind: 'short_text', label: 'عرّف الإدغام', points: 4 })),
  };
  await setFormOpen(db, adminId, id, true);
  return { id, token: await tokenOf(id), q };
}

const answer = (q: Record<string, number>, values: Record<string, string | string[]>) => Object.fromEntries(Object.entries(values).map(([k, v]) => [`q${q[k]}`, v]));
const who = (name = 'مجيب تجريبي', p = phone()) => ({ name, phone: p, ip: IP, student: nobody });

// ---------------------------------------------------------------- tokens and the public view

test('the link carries a long random token, and a wrong or malformed token finds nothing', async () => {
  const s = await survey();
  assert.ok(isFormToken(s.token) && s.token.length >= 22);
  assert.ok(!s.token.includes(String(s.id)) || s.token.length >= 22);
  assert.equal((await getPublicForm(db, s.token))?.id, s.id);
  assert.equal(await getPublicForm(db, 'x'.repeat(22)), null);
  assert.equal(await getPublicForm(db, String(s.id)), null, 'the form number is not a way in');
  assert.equal(await getPublicForm(db, "' or 1=1 --"), null);
  const other = await survey();
  assert.notEqual(other.token, s.token);
});

test('the public view of an exam holds no correct answers', async () => {
  const e = await exam();
  const shown = await getPublicForm(db, e.token);
  assert.ok(shown);
  const text = JSON.stringify(shown);
  assert.ok(!text.includes('correct'), 'no correct field');
  assert.ok(!text.includes('إقلاب') || shown.items[0].options.includes('إقلاب'), 'options are shown, but not which is right');
  assert.ok(!('showAnswers' in shown) && !('passPercent' in shown));
  assert.equal(shown.totalPoints, 10);
});

// ---------------------------------------------------------------- answering a survey

test('a survey response is stored with its answers, and the admin sees the summary', async () => {
  const s = await survey();
  for (const [level, days, rating] of [['مبتدئ', ['السبت'], '5'], ['مبتدئ', ['السبت', 'الأحد'], '4'], ['متقدم', [], '3']] as const) {
    const r = await submitResponse(db, s.token, { ...who(), answers: answer(s.q, { single: level, multi: [...days], rating, text: ' جيد ' }) });
    assert.ok(r.ok, JSON.stringify(r));
    assert.deepEqual(r.result, { kind: 'survey', showScore: false });
  }
  const form = (await getForm(db, s.id))!;
  assert.equal(form.responses, 3);
  const sum = await summarize(db, s.id, form.items);
  const single = sum.find((x) => x.id === s.q.single)!;
  assert.deepEqual(single.options.map((o) => [o.label, o.count, o.percent]), [['مبتدئ', 2, 66.7], ['متوسط', 0, 0], ['متقدم', 1, 33.3]]);
  assert.deepEqual(sum.find((x) => x.id === s.q.multi)!.options.map((o) => o.count), [2, 1, 0]);
  assert.equal(sum.find((x) => x.id === s.q.rating)!.average, 4);
  assert.deepEqual(sum.find((x) => x.id === s.q.text)!.samples, ['جيد', 'جيد', 'جيد']);
});

test('answers are validated: required, offered options only, lengths and ratings', async () => {
  const s = await survey();
  const bad = await submitResponse(db, s.token, { ...who('علي', '123'), answers: answer(s.q, { multi: ['الجمعة'], rating: '9', text: 'ط'.repeat(2001) }) });
  assert.ok(!bad.ok && bad.reason === 'invalid');
  assert.deepEqual(Object.keys(bad.errors!).sort(), ['name', 'phone', `q${s.q.single}`, `q${s.q.multi}`, `q${s.q.rating}`, `q${s.q.text}`].sort());
  const forged = await submitResponse(db, s.token, { ...who(), answers: { ...answer(s.q, { single: 'مبتدئ' }), q999999: 'سؤال غير موجود' } });
  assert.ok(forged.ok, 'an answer to a question not in the form is ignored');
  assert.equal((await db.query('select 1 from form_answers where item_id = 999999')).length, 0);
  const { clean } = validateAnswers([{ id: 1, kind: 'single', label: 'س', options: ['أ', 'ب'], required: true, points: 0 }], { q1: ['أ', 'ب'] });
  assert.equal(clean.size, 0, 'two values for a single-choice question are refused');
});

test('an anonymous survey stores no name and no phone, yet keeps to one response per phone', async () => {
  const s = await survey({ anonymous: true });
  const p = phone();
  const first = await submitResponse(db, s.token, { name: '', phone: p, ip: IP, student: nobody, answers: answer(s.q, { single: 'متوسط' }) });
  assert.ok(first.ok);
  const [row] = await db.query<{ respondent_name: string | null; phone: string | null; phone_key: string }>('select respondent_name, phone, phone_key from form_responses where form_id = $1', [s.id]);
  assert.equal(row.respondent_name, null);
  assert.equal(row.phone, null);
  assert.ok(row.phone_key && !row.phone_key.includes(p.slice(1)));
  const again = await submitResponse(db, s.token, { name: '', phone: p, ip: IP, student: nobody, answers: answer(s.q, { single: 'متوسط' }) });
  assert.ok(!again.ok && again.reason === 'duplicate');

  // Without the one-response rule, an anonymous survey asks nothing personal at all.
  const open = await survey({ anonymous: true, onePerPhone: false });
  for (let i = 0; i < 2; i++) assert.ok((await submitResponse(db, open.token, { name: '', phone: '', ip: IP, student: nobody, answers: answer(open.q, { single: 'متقدم' }) })).ok);
  assert.ok(validateSettings(settings({ kind: 'exam', anonymous: true })).clean.anonymous === false, 'an exam is never anonymous');
});

// ---------------------------------------------------------------- one response per phone

test('one response per phone: a second one is refused, another phone is fine, and the rule can be turned off', async () => {
  const s = await survey();
  const p = phone();
  const body = (name: string, ph: string) => ({ ...who(name, ph), answers: answer(s.q, { single: 'مبتدئ' }) });
  assert.ok((await submitResponse(db, s.token, body('مجيب أول', p))).ok);
  const twice = await submitResponse(db, s.token, body('اسم مختلف', `+964 ${p.slice(1)}`));
  assert.ok(!twice.ok && twice.reason === 'duplicate', 'the same number written differently is the same phone');
  assert.ok((await submitResponse(db, s.token, body('مجيب ثانٍ', phone()))).ok);

  const free = await survey({ onePerPhone: false });
  for (let i = 0; i < 2; i++) assert.ok((await submitResponse(db, free.token, { ...who('مجيب مكرر', p), answers: answer(free.q, { single: 'مبتدئ' }) })).ok);
  assert.equal((await listResponses(db, free.id)).length, 2);
});

test('two submissions from the same phone at once leave one response', async () => {
  const s = await survey();
  const p = phone();
  const results = await Promise.all([1, 2].map(() => submitResponse(db, s.token, { ...who('مجيب متزامن', p), answers: answer(s.q, { single: 'مبتدئ' }) })));
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal((await listResponses(db, s.id)).length, 1);
});

// ---------------------------------------------------------------- closed, not yet open, ended

test('a closed, not yet open or ended form refuses answers', async () => {
  const s = await survey();
  const send = () => submitResponse(db, s.token, { ...who(), answers: answer(s.q, { single: 'مبتدئ' }) });
  await setFormOpen(db, adminId, s.id, false);
  assert.equal((await getPublicForm(db, s.token))?.status, 'closed');
  assert.deepEqual(await send(), { ok: false, reason: 'closed' });
  await setFormOpen(db, adminId, s.id, true);

  const later = new Date(Date.now() + 3600_000);
  await db.query('update forms set opens_at = $2 where id = $1', [s.id, later]);
  assert.equal((await getPublicForm(db, s.token))?.status, 'scheduled');
  assert.deepEqual(await send(), { ok: false, reason: 'closed' });

  await db.query('update forms set opens_at = null, closes_at = $2 where id = $1', [s.id, new Date(Date.now() - 60_000)]);
  assert.equal((await getPublicForm(db, s.token))?.status, 'ended');
  assert.deepEqual(await send(), { ok: false, reason: 'closed' });

  // A few seconds late over a slow network is forgiven.
  await db.query('update forms set closes_at = $2 where id = $1', [s.id, new Date(Date.now() - GRACE_MS / 2)]);
  assert.ok((await send()).ok);
  assert.equal((await listResponses(db, s.id)).length, 1);
});

test('a form with no questions cannot be opened, and an empty open form shows as closed', async () => {
  const id = await createForm(db, adminId, { kind: 'survey', title: 'بلا أسئلة' });
  await assert.rejects(setFormOpen(db, adminId, id, true), (e: FormError) => e.code === 'no-items');
  await db.query('update forms set is_open = true where id = $1', [id]);
  assert.equal((await getPublicForm(db, await tokenOf(id)))?.status, 'closed');
});

// ---------------------------------------------------------------- exams: scoring

test('scoring: choice and yes/no are marked by the server, multi needs exactly the right set', () => {
  const single = { kind: 'single' as const, correct: ['إقلاب'], points: 2 };
  assert.deepEqual(scoreAnswer(single, 'إقلاب'), { isCorrect: true, points: 2 });
  assert.deepEqual(scoreAnswer(single, 'إظهار'), { isCorrect: false, points: 0 });
  assert.deepEqual(scoreAnswer(single, undefined), { isCorrect: false, points: 0 });
  const multi = { kind: 'multi' as const, correct: ['ق', 'ط', 'د'], points: 3 };
  assert.equal(scoreAnswer(multi, ['د', 'ق', 'ط']).points, 3, 'order does not matter');
  assert.equal(scoreAnswer(multi, ['ق', 'ط']).points, 0, 'missing one');
  assert.equal(scoreAnswer(multi, ['ق', 'ط', 'د', 'س']).points, 0, 'one too many');
  assert.deepEqual(scoreAnswer({ kind: 'yes_no', correct: [NO], points: 1 }, NO), { isCorrect: true, points: 1 });
  assert.deepEqual(scoreAnswer({ kind: 'short_text', correct: [], points: 4 }, 'نص'), { isCorrect: null, points: null }, 'text waits for an admin');
  assert.deepEqual(scoreAnswer({ kind: 'single', correct: ['أ'], points: 0 }, 'أ'), { isCorrect: null, points: null }, 'a question worth nothing is not marked');

  const items = [
    { id: 1, kind: 'single' as const, correct: ['أ'], points: 2 },
    { id: 2, kind: 'short_text' as const, correct: [], points: 3 },
    { id: 3, kind: 'rating' as const, correct: [], points: 0 },
  ];
  assert.deepEqual(totals(items, new Map([[1, 2], [2, null]]), 50), { score: 2, maxScore: 5, needsGrading: true, passed: null, percent: 40 });
  assert.deepEqual(totals(items, new Map([[1, 2], [2, 1]]), 50), { score: 3, maxScore: 5, needsGrading: false, passed: true, percent: 60 });
  assert.deepEqual(totals(items, new Map([[1, 0]]), 50), { score: 0, maxScore: 5, needsGrading: false, passed: false, percent: 0 }, 'an unanswered text question is zero, not pending');
});

test('an exam is marked on hand-in; text answers wait for the admin, then pass or fail is decided', async () => {
  const e = await exam();
  const r = await submitResponse(db, e.token, { ...who('طالب الامتحان'), answers: answer(e.q, { single: 'إقلاب', multi: ['ق', 'ط', 'د'], yesno: NO, text: 'إدخال حرف في حرف' }) });
  assert.ok(r.ok);
  assert.equal(r.result.score, 5);
  assert.equal(r.result.maxScore, 10);
  assert.equal(r.result.needsGrading, true);
  assert.equal(r.result.passed, null);
  assert.deepEqual(r.result.review?.map((x) => [x.isCorrect, x.correct]), [[true, 'إقلاب'], [true, 'ق، ط، د'], [false, YES]]);

  const [row] = await listResponses(db, e.id);
  await assert.rejects(gradeResponse(db, adminId, e.id, row.id, new Map([[e.q.text, 5]])), (x: FormError) => x.code === 'invalid', 'not above the question worth');
  await gradeResponse(db, adminId, e.id, row.id, new Map([[e.q.text, 1], [e.q.single, 0]]));
  let detail = (await getResponse(db, e.id, row.id))!;
  assert.deepEqual([detail.score, detail.maxScore, detail.needsGrading, detail.passed], [6, 10, false, true]);
  assert.equal(detail.answers.find((a) => a.itemId === e.q.single)!.awarded, 2, 'an admin mark cannot change an auto-marked question');

  // Correcting the answer key afterwards re-marks the answers already in.
  await saveItem(db, adminId, e.id, e.q.yesno, item({ kind: 'yes_no', label: 'هل المد الطبيعي حركتان؟', correct: [NO], points: 1 }));
  detail = (await getResponse(db, e.id, row.id))!;
  assert.equal(detail.score, 7);
});

test('hiding the score shows only thanks; the exam pass mark is a percentage', async () => {
  const e = await exam({ showScore: false, showAnswers: false });
  const r = await submitResponse(db, e.token, { ...who(), answers: answer(e.q, { single: 'إظهار' }) });
  assert.ok(r.ok);
  assert.deepEqual(r.result, { kind: 'exam', showScore: false });
  const [row] = await listResponses(db, e.id);
  assert.deepEqual([row.score, row.maxScore, row.passed], [0, 10, false]);
  assert.ok(validateSettings(settings({ kind: 'exam', passPercent: '0' })).errors.passPercent);
  assert.ok(validateSettings(settings({ kind: 'exam', passPercent: '١٠١' })).errors.passPercent);
});

test('the question editor refuses a missing correct answer, bad points and duplicate options', () => {
  assert.ok('error' in validateItem(item({ kind: 'single', options: ['أ', 'ب'], points: 1 }), 'exam'));
  assert.ok('error' in validateItem(item({ kind: 'single', options: ['أ', 'ب'], correct: ['ج'], points: 1 }), 'exam'));
  assert.ok('error' in validateItem(item({ kind: 'single', options: ['أ', 'ب'], correct: ['أ', 'ب'], points: 1 }), 'exam'));
  assert.ok('error' in validateItem(item({ kind: 'single', options: ['أ', 'أ'] }), 'survey'));
  assert.ok('error' in validateItem(item({ kind: 'single', options: ['أ'] }), 'survey'));
  assert.ok('error' in validateItem(item({ kind: 'yes_no', correct: [YES], points: 101 }), 'exam'));
  assert.ok('error' in validateItem(item({ kind: 'single', options: Array.from({ length: 13 }, (_, i) => `خيار ${i}`) }), 'survey'));
  const ok = validateItem(item({ kind: 'multi', label: '  سؤال   صالح ', options: [' أ ', 'ب', '', 'ج'], correct: ['ج', 'أ'], points: 2 }), 'exam');
  assert.ok('item' in ok);
  assert.deepEqual([ok.item.label, ok.item.options, ok.item.correct], ['سؤال صالح', ['أ', 'ب', 'ج'], ['أ', 'ج']]);
  const survey = validateItem(item({ kind: 'single', options: ['أ', 'ب'], correct: ['أ'], points: 5 }), 'survey');
  assert.ok('item' in survey && survey.item.points === 0 && survey.item.correct.length === 0, 'a survey carries no marks');
});

// ---------------------------------------------------------------- exams: the time limit

test('a timed exam: the clock runs on the server from the start, and late answers are refused', async () => {
  const e = await exam({ timeLimit: '20' });
  const t0 = new Date();
  const p = phone();
  const blank = await submitResponse(db, e.token, { ...who('طالب مؤقت', p), answers: answer(e.q, { single: 'إقلاب' }) }, t0);
  assert.deepEqual(blank, { ok: false, reason: 'no-attempt' }, 'a timed exam cannot be handed in without starting it');

  const start = await startAttempt(db, e.token, who('طالب مؤقت', p), t0);
  assert.ok(start.ok);
  assert.equal(start.deadline.getTime(), t0.getTime() + 20 * 60_000);
  assert.equal((await findAttempt(db, e.id, start.secret, t0))?.state, 'open');
  assert.equal(await findAttempt(db, e.id, 'not-the-secret', t0), null);
  const [stored] = await db.query<{ attempt_hash: string }>('select attempt_hash from form_responses where form_id = $1', [e.id]);
  assert.notEqual(stored.attempt_hash, start.secret, 'only a hash of the secret is stored');

  // Starting again with the same name and phone continues the same attempt and the same deadline; the first browser loses it.
  const again = await startAttempt(db, e.token, who('طالب مؤقت', p), new Date(t0.getTime() + 5 * 60_000));
  assert.ok(again.ok);
  assert.equal(again.deadline.getTime(), start.deadline.getTime());
  assert.equal(await findAttempt(db, e.id, start.secret, t0), null);
  assert.deepEqual(await startAttempt(db, e.token, who('اسم آخر تماماً', p), t0), { ok: false, reason: 'started-elsewhere' });

  const late = new Date(start.deadline.getTime() + GRACE_MS + 1000);
  assert.deepEqual(await submitResponse(db, e.token, { ...who(), secret: again.secret, answers: answer(e.q, { single: 'إقلاب' }) }, late), { ok: false, reason: 'expired' });
  assert.equal((await findAttempt(db, e.id, again.secret, late))?.state, 'expired');
  assert.deepEqual(await startAttempt(db, e.token, who('طالب مؤقت', p), late), { ok: false, reason: 'duplicate' }, 'one attempt per phone');

  // Another student hands in just inside the grace after the deadline; the page sent it at zero, so empty required questions are fine.
  const other = await startAttempt(db, e.token, who('طالب آخر', phone()), t0);
  assert.ok(other.ok);
  const justIn = new Date(other.deadline.getTime() + GRACE_MS - 1000);
  const r = await submitResponse(db, e.token, { ...who(), secret: other.secret, auto: true, answers: answer(e.q, { yesno: YES }) }, justIn);
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.result.score, 1);
  assert.deepEqual(await submitResponse(db, e.token, { ...who(), secret: other.secret, answers: answer(e.q, { single: 'إقلاب' }) }, justIn), { ok: false, reason: 'duplicate' }, 'handed in once');

  const rows = await listResponses(db, e.id);
  assert.equal(rows.length, 2);
  assert.equal(rows.filter((x) => x.submittedAt).length, 1);
});

test('the deadline never runs past the closing time, and an admin closing the form stops hand-ins', async () => {
  const closes = new Date(Date.now() + 5 * 60_000);
  const e = await exam({ timeLimit: '60', closesAt: toBaghdadInput(closes) });
  const start = await startAttempt(db, e.token, who('طالب الإغلاق'));
  assert.ok(start.ok);
  assert.ok(Math.abs(start.deadline.getTime() - closes.getTime()) < 60_000, 'capped at the closing minute');
  await setFormOpen(db, adminId, e.id, false);
  assert.deepEqual(await submitResponse(db, e.token, { ...who(), secret: start.secret, answers: {} }), { ok: false, reason: 'closed' });
});

// ---------------------------------------------------------------- throttling

test('submissions are limited per address and per phone', async () => {
  const s = await survey({ onePerPhone: false });
  for (let i = 0; i < 8; i++) assert.ok(await allowFormSubmit(db, s.id, '10.9.9.9', 'same-phone'));
  assert.equal(await allowFormSubmit(db, s.id, '10.9.9.8', 'same-phone'), false, 'per phone');
  for (let i = 0; i < 60; i++) await db.query(`insert into form_submit_attempts (form_id, ip) values ($1, '10.7.7.7')`, [s.id]);
  const r = await submitResponse(db, s.token, { ...who(), ip: '10.7.7.7', answers: answer(s.q, { single: 'مبتدئ' }) });
  assert.deepEqual(r, { ok: false, reason: 'throttled' });
});

// ---------------------------------------------------------------- the admin side

test('questions are reordered; one with answers keeps its type and cannot be deleted', async () => {
  const s = await survey();
  const order = async () => (await getForm(db, s.id))!.items.map((i) => i.id);
  await moveItem(db, adminId, s.id, s.q.multi, 'up');
  assert.deepEqual((await order()).slice(0, 2), [s.q.multi, s.q.single]);
  assert.ok((await submitResponse(db, s.token, { ...who(), answers: answer(s.q, { single: 'مبتدئ' }) })).ok);
  await assert.rejects(deleteItem(db, adminId, s.id, s.q.single), (e: FormError) => e.code === 'item-has-answers');
  await assert.rejects(saveItem(db, adminId, s.id, s.q.single, item({ kind: 'long_text', label: 'تغيير النوع' })), (e: FormError) => e.code === 'item-has-answers');
  await deleteItem(db, adminId, s.id, s.q.rating);
  assert.ok(!(await order()).includes(s.q.rating));
  await assert.rejects(updateFormSettings(db, adminId, s.id, validateSettings(settings({ anonymous: true })).clean), (e: FormError) => e.code === 'locked');
  await assert.rejects(deleteForm(db, adminId, s.id), (e: FormError) => e.code === 'has-responses');
});

test('a duplicate is closed, has a new link and the same questions, and no answers', async () => {
  const e = await exam();
  assert.ok((await submitResponse(db, e.token, { ...who(), answers: answer(e.q, { single: 'إقلاب' }) })).ok);
  const copyId = await duplicateForm(db, adminId, e.id);
  const [src, copy] = [(await getForm(db, e.id))!, (await getForm(db, copyId))!];
  assert.notEqual(copy.token, src.token);
  assert.equal(copy.isOpen, false);
  assert.equal(copy.responses, 0);
  assert.match(copy.title, /\(نسخة\)$/);
  assert.deepEqual(copy.items.map((i) => [i.kind, i.label, i.correct, i.points]), src.items.map((i) => [i.kind, i.label, i.correct, i.points]));
  await deleteForm(db, adminId, copyId);
  assert.equal(await getForm(db, copyId), null);
});

test('deleting one response removes its answers and lets that phone answer again', async () => {
  const s = await survey();
  const p = phone();
  assert.ok((await submitResponse(db, s.token, { ...who('مجيب للحذف', p), answers: answer(s.q, { single: 'مبتدئ', text: 'نص' }) })).ok);
  const [row] = await listResponses(db, s.id);
  await deleteResponse(db, adminId, s.id, row.id);
  assert.equal((await db.query('select 1 from form_answers where response_id = $1', [row.id])).length, 0);
  assert.ok((await submitResponse(db, s.token, { ...who('مجيب للحذف', p), answers: answer(s.q, { single: 'متقدم' }) })).ok);
  await deleteResponse(db, adminId, 999999, row.id); // wrong form: nothing happens
});

test('CSV export: BOM for Excel, quoted cells, formulas defused, and no names in an anonymous survey', async () => {
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell('+9647701234567'), `"'+9647701234567"`);
  assert.equal(csvCell('سطر "مقتبس"، وفاصلة,'), `"سطر ""مقتبس""، وفاصلة,"`);
  assert.equal(spacedPhone('07701234567'), '0770 123 4567');

  const e = await exam();
  assert.ok((await submitResponse(db, e.token, { ...who('طالب التصدير', '07712345678'), answers: answer(e.q, { single: 'إقلاب', multi: ['ق', 'د'], text: '=1+1' }) })).ok);
  const { csv, filename } = await exportResponsesCsv(db, adminId, e.id);
  assert.ok(csv.startsWith(BOM));
  assert.match(filename, /^امتحان-\d+-\d{4}-\d{2}-\d{2}\.csv$/);
  const lines = csv.slice(1).trimEnd().split('\r\n');
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^"رقم الإجابة","الاسم","رقم الهاتف","وقت البدء","وقت التسليم","الدرجة","من","النسبة ٪","النتيجة","حكم النون الساكنة قبل الباء","درجة: حكم النون الساكنة قبل الباء"/);
  assert.ok(lines[1].includes('"طالب التصدير","0771 234 5678"'));
  assert.ok(lines[1].includes(`"ق، د"`));
  assert.ok(lines[1].includes(`"'=1+1"`));
  assert.ok(lines[1].includes('"بانتظار التصحيح"'));

  const s = await survey({ anonymous: true });
  assert.ok((await submitResponse(db, s.token, { name: '', phone: phone(), ip: IP, student: nobody, answers: answer(s.q, { single: 'مبتدئ' }) })).ok);
  const anon = (await exportResponsesCsv(db, adminId, s.id)).csv;
  assert.ok(!anon.includes('الاسم') && !anon.includes('رقم الهاتف'));
  const log = await db.query<{ action: string }>(`select action from audit_log where action = 'form.export'`);
  assert.equal(log.length, 2);
});

test('sending to a course: accepted students only, the guardian for a minor, and the «sent» tick', async () => {
  const year = new Date().getFullYear();
  const student = async (name: string, birth: number, ph: string, status: 'accepted' | 'pending', guardian?: string) => {
    const [s] = await db.query<{ id: number }>(
      `insert into students (full_name, birth_year, phone, password_hash, guardian_name, guardian_phone, guardian_consent_at) values ($1, $2, $3, 'x', $4, $5, $6) returning id`,
      [name, birth, ph, guardian ? 'ولي أمر تجريبي' : null, guardian ?? null, guardian ? new Date() : null]
    );
    await db.query('insert into registrations (student_id, course_id, status) values ($1, $2, $3)', [s.id, courseId, status]);
    return Number(s.id);
  };
  const adult = await student('طالب بالغ', year - 30, '07801111111', 'accepted');
  const minor = await student('طالب صغير', year - 12, '07802222222', 'accepted', '07803333333');
  const waiting = await student('طالب معلّق', year - 30, '07804444444', 'pending');

  const s = await survey({ courseId });
  const list = await listCourseStudents(db, s.id);
  assert.deepEqual(list.map((x) => [x.name, x.to, x.phone]).sort(), [['طالب بالغ', 'student', '07801111111'], ['طالب صغير', 'guardian', '07803333333']].sort());
  assert.ok(list.every((x) => x.sentAt === null && x.responded === false));

  await setInviteSent(db, adminId, s.id, minor, true);
  await assert.rejects(setInviteSent(db, adminId, s.id, waiting, true), (e: FormError) => e.code === 'student', 'not an accepted student of this course');
  assert.ok((await submitResponse(db, s.token, { ...who('طالب بالغ', '07801111111'), answers: answer(s.q, { single: 'مبتدئ' }) })).ok);
  const after = await listCourseStudents(db, s.id);
  assert.ok(after.find((x) => x.id === minor)!.sentAt);
  assert.equal(after.find((x) => x.id === adult)!.responded, true);
  await setInviteSent(db, adminId, s.id, minor, false);
  assert.equal((await listCourseStudents(db, s.id)).find((x) => x.id === minor)!.sentAt, null);
});

test('a signed-in student’s response is tied to their account only in their own name and number, and leaves with the account', async () => {
  const [st] = await db.query<{ id: number }>(`insert into students (full_name, birth_year, phone, password_hash) values ('طالب مسجّل', 1990, '07805555555', 'x') returning id`);
  const me = { id: Number(st.id), fullName: 'طالب مسجّل', phone: '07805555555' };
  const s = await survey({ onePerPhone: false });
  assert.ok((await submitResponse(db, s.token, { name: 'طالب مسجّل', phone: '0780 555 5555', ip: IP, student: me, answers: answer(s.q, { single: 'مبتدئ' }) })).ok);
  assert.ok((await submitResponse(db, s.token, { name: 'أخوه الصغير', phone: '07805555555', ip: IP, student: me, answers: answer(s.q, { single: 'مبتدئ' }) })).ok);
  const rows = await db.query<{ student_id: number | null }>('select student_id from form_responses where form_id = $1 order by id', [s.id]);
  assert.deepEqual(rows.map((r) => (r.student_id === null ? null : Number(r.student_id))), [me.id, null]);
  await db.query('delete from students where id = $1', [me.id]);
  assert.equal((await listResponses(db, s.id)).length, 1, 'deleting the account deletes the responses tied to it');
});

test('every admin change is in the audit log, by reference only', async () => {
  const actions = new Set((await db.query<{ action: string }>(`select distinct action from audit_log where action like 'form.%'`)).map((r) => r.action));
  for (const a of ['form.create', 'form.update', 'form.open', 'form.close', 'form.duplicate', 'form.delete', 'form.item.add', 'form.item.update', 'form.item.move', 'form.item.delete', 'form.response.grade', 'form.response.delete', 'form.invite.sent', 'form.invite.unsent', 'form.export']) {
    assert.ok(actions.has(a), a);
  }
  const all = JSON.stringify(await db.query(`select target, detail from audit_log where action like 'form.%'`));
  assert.ok(!/طالب|0770|0780/.test(all), 'no names or phones');
});

test('the log page reads every form action as a sentence, linked to the form, and never names who answered', async () => {
  const unlabelled = (await db.query<{ action: string }>('select distinct action from audit_log')).map((r) => r.action).filter((a) => !ACTION_LABEL[a]);
  assert.deepEqual(unlabelled, []);
  const forms = await listAudit(db, { section: 'forms', limit: 200 });
  assert.ok(forms.length > 0 && forms.every((e) => e.action.startsWith('form.') && e.label !== e.action));

  const other = (await createAdmin(db, { name: 'مشرف السجل', email: 'log@example.test' })).adminId;
  const e = await exam();
  assert.ok((await submitResponse(db, e.token, { ...who('طالب السجل'), answers: answer(e.q, { single: 'إقلاب', text: 'نص' }) })).ok);
  const [row] = await listResponses(db, e.id);
  await gradeResponse(db, other, e.id, row.id, new Map([[e.q.text, 1]]));
  await setFormOpen(db, other, e.id, false);
  await saveItem(db, other, e.id, e.q.text, item({ kind: 'short_text', label: 'عرّف الإظهار', points: 4 }));
  const copy = await duplicateForm(db, other, e.id);
  await deleteForm(db, other, copy);

  const title = '«امتحان تجريبي»'; // the title already says «امتحان», so the kind is not repeated
  const read = async () => {
    const entries = await listAudit(db, { adminId: other });
    assert.ok(!entries.some((x) => /طالب السجل|07\d{9}/.test(x.targetText ?? '')), 'no names or phones on the page');
    return (action: string) => {
      const x = entries.find((y) => y.action === action)!;
      return [x.adminName, x.label, x.targetText, x.href];
    };
  };
  let line = await read();
  assert.deepEqual(line('form.close'), ['مشرف السجل', 'أغلق نموذجاً أمام الإجابات', title, `/admin/forms/${e.id}`]);
  assert.deepEqual(line('form.item.update'), ['مشرف السجل', 'عدّل سؤالاً في نموذج', `«عرّف الإظهار» في ${title}`, `/admin/forms/${e.id}#items`]);
  assert.deepEqual(line('form.response.grade'), ['مشرف السجل', 'صحّح إجابة في نموذج', `الإجابة رقم ${ar(row.id)} في ${title}`, `/admin/forms/${e.id}/results?r=${row.id}#response`]);
  assert.deepEqual(line('form.duplicate'), ['مشرف السجل', 'نسخ نموذجاً', 'نموذج محذوف', null], 'a deleted form is not linked');
  assert.deepEqual(line('form.delete'), ['مشرف السجل', 'حذف نموذجاً', 'نموذج محذوف', null]);

  await deleteResponse(db, other, e.id, row.id);
  line = await read();
  assert.deepEqual(line('form.response.grade').slice(2), [`إجابة محذوفة في ${title}`, `/admin/forms/${e.id}/results`]);
  assert.deepEqual(line('form.response.delete').slice(1), ['حذف إجابة من نموذج', `إجابة محذوفة في ${title}`, `/admin/forms/${e.id}/results`]);

  const named = await createForm(db, other, { kind: 'exam', title: 'أحكام النون الساكنة' });
  line = await read();
  assert.deepEqual(line('form.create').slice(1), ['أنشأ نموذجاً', 'امتحان «أحكام النون الساكنة»', `/admin/forms/${named}`], 'otherwise the kind comes first');
});

// ---------------------------------------------------------------- links, QR, dates

test('Baghdad times round-trip through the date fields', () => {
  const d = fromBaghdadInput('2026-12-01T18:30');
  assert.ok(d instanceof Date);
  assert.equal(d.toISOString(), '2026-12-01T15:30:00.000Z');
  assert.equal(toBaghdadInput(d), '2026-12-01T18:30');
  assert.equal(fromBaghdadInput('٢٠٢٦-١٢-٠١T١٨:٣٠')?.toString(), d.toString());
  assert.equal(fromBaghdadInput('2026-02-30T10:00'), 'invalid');
  assert.equal(fromBaghdadInput(''), null);
  assert.ok(validateSettings(settings({ opensAt: '2026-12-02T10:00', closesAt: '2026-12-01T10:00' })).errors.closesAt);
});

test('counts read as Arabic counts them, in Arabic-Indic digits', () => {
  assert.deepEqual([1, 2, 3, 10, 11, 99, 100, 103].map((n) => arCount(n, NOUN.question)), ['سؤال واحد', 'سؤالان', '٣ أسئلة', '١٠ أسئلة', '١١ سؤالاً', '٩٩ سؤالاً', '١٠٠ سؤال', '١٠٣ أسئلة']);
  assert.equal(arCount(2, NOUN.point), 'درجتان');
  assert.equal(arCount(10, NOUN.minute), '١٠ دقائق');
  assert.equal(clock(9 * 60_000 + 58_000), '٩:٥٨');
  assert.equal(clock(65 * 60_000), '١:٠٥:٠٠');
  assert.equal(clock(-5), '٠:٠٠');
  const tooLong = validateItem(item({ kind: 'single', options: ['أ', 'ب'], label: 'ط'.repeat(301) }), 'survey');
  assert.ok('error' in tooLong && !/\d/.test(tooLong.error), 'limits are written in Arabic-Indic digits');
});

test('WhatsApp: Iraqi numbers in the wa.me form, and a message with the title and the link only', () => {
  assert.equal(whatsappNumber('0770 123 4567'), '9647701234567');
  assert.equal(whatsappNumber('12345'), null);
  const msg = formMessage({ kind: 'exam', title: 'امتحان التجويد', closesAt: null }, 'https://noor-alawsiya.com/f/abc', { name: 'طالب صغير', guardian: true });
  assert.match(msg, /^السلام عليكم/);
  assert.match(msg, /ولي أمر الطالب طالب صغير/);
  assert.match(msg, /أداء امتحان «امتحان التجويد»/);
  assert.ok(msg.endsWith('https://noor-alawsiya.com/f/abc'));
  const url = new URL(whatsappLink('9647701234567', 'نص & #؟'));
  assert.equal(url.pathname, '/9647701234567');
  assert.equal(url.searchParams.get('text'), 'نص & #؟');
  assert.equal(new URL(whatsappLink(null, 'x')).pathname, '/');
});

test('the QR code is drawn here, as SVG, for ASCII links only', () => {
  const m = qrMatrix('https://noor-alawsiya.com/f/AbCdEfGhIjKlMnOpQrStUv');
  assert.ok(m.length >= 21 && m.every((row) => row.length === m.length));
  assert.ok(m[0][0] && m[0][6] && !m[0][7], 'finder pattern in the corner');
  const svg = qrSvg('https://noor-alawsiya.com/f/x');
  assert.match(svg, /^<\?xml[^>]+>\n<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.ok(!svg.includes('<script'));
  assert.throws(() => qrMatrix('رابط عربي'));
});
