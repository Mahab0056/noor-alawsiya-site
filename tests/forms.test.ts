// Surveys and exams sent by link, on an in-memory PGlite database. Invented data only.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createAdmin } from '@/lib/accounts';
import { ACTION_LABEL, listAudit } from '@/lib/audit';
import { BOM, csvCell, spacedPhone } from '@/lib/csv';
import { ar } from '@/lib/data';
import { resetDbForTests, type Db } from '@/lib/db';
import { countSubmit, findAttempt, getPublicForm, MAX_PER_IP_HOUR, MAX_PER_PHONE_HOUR, resultOfResponse, saveDraft, startAttempt, submitResponse, toRunnerForm, underLimits } from '@/lib/form-public';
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
  resetAttempt,
  saveItem,
  setFormOpen,
  setInviteSent,
  summarize,
  updateFormSettings,
} from '@/lib/forms';
import { answersRevealed, arCount, clock, fromBaghdadInput, GRACE_MS, NO, NOUN, scoreAnswer, shouldAutoSubmit, toBaghdadInput, totals, validateAnswers, validateItem, validateSettings, YES, type ItemInput, type SettingsInput } from '@/lib/forms-rules';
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
  await setFormOpen(db, adminId, s.id, false); // review 13: closed, it forgets the fingerprints
  assert.deepEqual(await db.query('select phone_key, dedupe_key from form_responses where form_id = $1', [s.id]), [{ phone_key: null, dedupe_key: null }]);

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
  assert.equal(r.result.review, undefined, 'the correct answers wait until the exam is closed');
  assert.deepEqual(r.result.answersLater, { at: null });
  await setFormOpen(db, adminId, e.id, false);
  const shown = await resultOfResponse(db, e.token, (await findAttempt(db, e.id, r.secret))!.responseId);
  assert.deepEqual(shown?.review?.map((x) => [x.isCorrect, x.correct]), [[true, 'إقلاب'], [true, 'ق، ط، د'], [false, YES]]);
  await setFormOpen(db, adminId, e.id, true);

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

  // The same browser pressing start again keeps its attempt, its secret and its deadline.
  const again = await startAttempt(db, e.token, { ...who('طالب مؤقت', p), secret: start.secret }, new Date(t0.getTime() + 5 * 60_000));
  assert.ok(again.ok);
  assert.equal(again.secret, start.secret);
  assert.equal(again.deadline.getTime(), start.deadline.getTime());

  const late = new Date(start.deadline.getTime() + GRACE_MS + 1000);
  assert.deepEqual(await submitResponse(db, e.token, { ...who(), secret: start.secret, answers: answer(e.q, { single: 'إقلاب' }) }, late), { ok: false, reason: 'expired' });
  assert.equal((await findAttempt(db, e.id, start.secret, late))?.state, 'expired', 'nothing was saved, so nothing is handed in');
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

test('review 1: a timed exam sends no question before its clock starts', async () => {
  const e = await exam({ timeLimit: '20' });
  const f = (await getPublicForm(db, e.token))!;
  const startScreen = toRunnerForm(f, { withItems: false });
  assert.deepEqual([startScreen.items.length, startScreen.itemCount], [0, 4]);
  const sent = JSON.stringify(startScreen);
  for (const text of ['حكم النون', 'إقلاب', 'إظهار', 'الإظهار الحلقي', 'الهمزة', 'عرّف الإخفاء']) assert.ok(!sent.includes(text), `«${text}» is not sent before the start`);
  assert.equal(toRunnerForm(f, { withItems: true }).items.length, 4, 'and all of them once the clock runs');
});

test('review 15: the start screen gives the real minutes when the exam closes sooner', async () => {
  const closes = new Date(Date.now() + 2 * 3600_000);
  const e = await exam({ timeLimit: '60', closesAt: toBaghdadInput(closes) });
  const f = (await getPublicForm(db, e.token))!;
  const at = (minutesBefore: number) => toRunnerForm(f, { withItems: false, now: new Date(f.closesAt!.getTime() - minutesBefore * 60_000) }).minutesIfStartedNow;
  assert.deepEqual([at(90), at(25), at(0)], [60, 25, 0]);
});

test('review 2: a timed exam keeps its answers, restores them, hands them in when time runs out, and never sends an empty exam by itself', async () => {
  const e = await exam({ timeLimit: '20' });
  const t0 = new Date();
  const s = await startAttempt(db, e.token, who('طالب المسودة'), t0);
  assert.ok(s.ok);
  const minute = (n: number) => new Date(t0.getTime() + n * 60_000);
  assert.ok(await saveDraft(db, e.token, s.secret, answer(e.q, { single: 'إقلاب', multi: ['ق', 'ط', 'د'], yesno: 'ربما' }), minute(1)));
  const back = await findAttempt(db, e.id, s.secret, minute(2));
  assert.deepEqual(back?.draft, { [`q${e.q.single}`]: 'إقلاب', [`q${e.q.multi}`]: ['ق', 'ط', 'د'] }, 'restored after a reload; an invalid value is left out');
  assert.equal(await saveDraft(db, e.token, 'another-browser', answer(e.q, { single: 'إظهار' }), minute(2)), false);
  assert.equal((await getForm(db, e.id))?.responses, 0, 'a draft is not a handed-in response');
  assert.equal((await summarize(db, e.id, (await getForm(db, e.id))!.items))[0].answered, 0, 'nor part of the summary');

  // The page was closed. After the deadline the saved answers are handed in as they stood.
  const after = new Date(s.deadline.getTime() + GRACE_MS + 1000);
  assert.equal((await findAttempt(db, e.id, s.secret, after))?.state, 'submitted');
  const [row] = (await listResponses(db, e.id)).filter((x) => x.name === 'طالب المسودة');
  assert.deepEqual([row.score, row.maxScore, row.submittedAt?.getTime()], [5, 10, s.deadline.getTime()]);
  assert.equal(await saveDraft(db, e.token, s.secret, answer(e.q, { single: 'إظهار' }), after), false, 'no saving after the end');

  // An attempt with nothing saved is not handed in.
  const empty = await startAttempt(db, e.token, who('طالب بلا إجابات'), t0);
  assert.ok(empty.ok);
  assert.equal((await findAttempt(db, e.id, empty.secret, after))?.state, 'expired');

  // The page's own rule for handing in at zero.
  assert.equal(shouldAutoSubmit({ left: -5000, sawTimeLeft: false, hasAnswers: false, busy: false }), false, 'opened after the deadline with nothing: never an empty exam');
  assert.equal(shouldAutoSubmit({ left: -5000, sawTimeLeft: false, hasAnswers: true, busy: false }), true, 'opened late with saved answers: hand them in');
  assert.equal(shouldAutoSubmit({ left: 0, sawTimeLeft: true, hasAnswers: false, busy: false }), true, 'the clock reached zero on screen');
  assert.equal(shouldAutoSubmit({ left: 0, sawTimeLeft: true, hasAnswers: true, busy: true }), false, 'not while a hand-in is on its way');
  assert.equal(shouldAutoSubmit({ left: 1000, sawTimeLeft: true, hasAnswers: true, busy: false }), false);
});

test('review 3 and 16: a class on one Wi-Fi is not stopped; only accepted starts count against the address', async () => {
  const e = await exam({ timeLimit: '30' });
  const ip = '10.20.30.40';
  for (let i = 0; i < 65; i++) {
    const typo = await startAttempt(db, e.token, { name: 'علي', phone: '123', ip, student: nobody });
    assert.equal(typo.ok, false);
    const s = await startAttempt(db, e.token, { name: `طالب الصف ${i + 1}`, phone: phone(), ip, student: nobody });
    assert.ok(s.ok, `start ${i + 1}`);
    const r = await submitResponse(db, e.token, { ...who(), ip, secret: s.secret, answers: answer(e.q, { single: 'إقلاب' }) });
    assert.ok(r.ok, `hand-in ${i + 1}`);
  }
  const counted = async (addr: string) => (await db.query<{ n: number }>('select count(*)::int as n from form_submit_attempts where form_id = $1 and ip = $2', [e.id, addr]))[0].n;
  assert.equal(await counted(ip), 65, 'starts only: no typo, no hand-in');

  // The address cap still exists, higher; the phone cap stays tight.
  for (let i = 65; i < MAX_PER_IP_HOUR; i++) await countSubmit(db, e.id, ip, null);
  assert.deepEqual(await startAttempt(db, e.token, { name: 'طالب متأخر', phone: phone(), ip, student: nobody }), { ok: false, reason: 'throttled' });
  for (let i = 0; i < MAX_PER_PHONE_HOUR; i++) await countSubmit(db, e.id, '10.1.1.1', 'one-phone');
  assert.equal(await underLimits(db, e.id, '10.1.1.2', 'one-phone'), false);

  // A long address is cut once, the same way for the count and the record.
  const long = `2001:db8:${'a'.repeat(120)}`;
  assert.ok((await startAttempt(db, e.token, { name: 'طالب العنوان الطويل', phone: phone(), ip: long, student: nobody })).ok);
  assert.equal(await counted(long.slice(0, 64)), 1);
  for (let i = 1; i < MAX_PER_IP_HOUR; i++) await countSubmit(db, e.id, long, null);
  assert.equal(await underLimits(db, e.id, long, null), false, 'the long address is recognised again');
});

test('review 4 and 10: a running attempt continues only in its own browser or account; siblings on one phone; the school can reset it', async () => {
  const e = await exam({ timeLimit: '20' });
  const p = phone();
  const s = await startAttempt(db, e.token, who('طالب المحاولة', p));
  assert.ok(s.ok);
  assert.deepEqual(await startAttempt(db, e.token, who('طالب المحاولة', p)), { ok: false, reason: 'running-elsewhere' }, 'name and phone alone do not take it over');
  assert.equal((await findAttempt(db, e.id, s.secret))?.state, 'open', 'and the first browser keeps it');

  // The signed-in student's own account may continue on another device; the old browser then loses it.
  const [st] = await db.query<{ id: number }>(`insert into students (full_name, birth_year, phone, password_hash) values ('طالب بحساب', 1990, $1, 'x') returning id`, [phone()]);
  const [acc] = await db.query<{ phone: string }>('select phone from students where id = $1', [st.id]);
  const me = { id: Number(st.id), fullName: 'طالب بحساب', phone: acc.phone };
  const mine = await startAttempt(db, e.token, { ...who('طالب بحساب', me.phone), student: me });
  assert.ok(mine.ok);
  const other = await startAttempt(db, e.token, { ...who('طالب بحساب', me.phone), student: me });
  assert.ok(other.ok && other.secret !== mine.secret);
  assert.equal(await findAttempt(db, e.id, mine.secret), null);
  assert.deepEqual(await startAttempt(db, e.token, { ...who('طالب بحساب', me.phone), student: { ...me, id: me.id + 999 } }), { ok: false, reason: 'running-elsewhere' }, 'another account is refused');

  // «إعادة المحاولة»: the school removes the stuck attempt, and the student starts again from any browser.
  const id = (await findAttempt(db, e.id, s.secret))!.responseId;
  assert.ok(await resetAttempt(db, adminId, e.id, id));
  const fresh = await startAttempt(db, e.token, who('طالب المحاولة', p));
  assert.ok(fresh.ok);
  assert.ok((await submitResponse(db, e.token, { ...who(), secret: fresh.secret, answers: answer(e.q, { single: 'إقلاب' }) })).ok);
  assert.equal(await resetAttempt(db, adminId, e.id, (await findAttempt(db, e.id, fresh.secret))!.responseId), false, 'a handed-in response is deleted, not reset');
  assert.equal((await db.query(`select 1 from audit_log where action = 'form.response.reset' and target = $1`, [`form_response:${id}`])).length, 1);

  // Siblings on one guardian phone sit the exam when one-response-per-phone is off.
  const family = await exam({ timeLimit: '20', onePerPhone: false });
  const shared = phone();
  assert.ok((await startAttempt(db, family.token, who('الأخ الأول', shared))).ok);
  assert.ok((await startAttempt(db, family.token, who('الأخ الثاني', shared))).ok);
  assert.deepEqual(await startAttempt(db, family.token, who('الأخ الأول', shared)), { ok: false, reason: 'running-elsewhere' });
});

test('review 5: correcting an answered option in place moves its answers with it; removing or reordering is refused', async () => {
  const e = await exam();
  for (let i = 0; i < 3; i++) assert.ok((await submitResponse(db, e.token, { ...who(`مجيب الخيار ${i + 1}`), answers: answer(e.q, { single: 'إقلاب' }) })).ok);
  const edit = (options: string[], correct: string[]) =>
    saveItem(db, adminId, e.id, e.q.single, item({ kind: 'single', label: 'حكم النون الساكنة قبل الباء', options, correct, points: 2, required: true }));

  await edit(['إظهار', 'الإقلاب', 'إدغام'], ['الإقلاب']); // a typo fixed where it stands
  const rows = await listResponses(db, e.id);
  assert.deepEqual(rows.map((r) => r.score), [2, 2, 2], 'nobody loses a mark');
  const stored = await db.query<{ answer: string }>('select answer from form_answers where item_id = $1', [e.q.single]);
  assert.ok(stored.every((a) => a.answer === 'الإقلاب'));
  const form = (await getForm(db, e.id))!;
  assert.equal((await summarize(db, e.id, form.items)).find((x) => x.id === e.q.single)!.options.find((o) => o.label === 'الإقلاب')!.count, 3);

  for (const [options, why] of [
    [['إظهار', 'الإقلاب'], 'an option removed'],
    [['الإقلاب', 'إظهار', 'إدغام'], 'options reordered'],
    [['إظهار', 'إقلاب جديد', 'إدغام', 'الإقلاب'], 'an option moved to the end'],
  ] as const) {
    await assert.rejects(edit([...options], ['إظهار']), (x: FormError) => x.code === 'options-locked', why);
  }
  await edit(['إظهار', 'الإقلاب', 'إدغام', 'إخفاء'], ['الإقلاب']); // adding at the end is fine
  assert.deepEqual((await listResponses(db, e.id)).map((r) => r.score), [2, 2, 2]);
});

test('review 6: after the first hand-in, marked questions are not added, deleted or re-weighted', async () => {
  const e = await exam();
  assert.ok((await submitResponse(db, e.token, { ...who(), answers: answer(e.q, { single: 'إقلاب', yesno: YES }) })).ok);
  const frozen = (p: Promise<unknown>) => assert.rejects(p, (x: FormError) => x.code === 'scored-locked');
  await frozen(saveItem(db, adminId, e.id, null, item({ kind: 'yes_no', label: 'سؤال جديد بدرجة', correct: [YES], points: 1 })));
  await frozen(deleteItem(db, adminId, e.id, e.q.text)); // no answers on it, but it carries 4 marks
  await frozen(saveItem(db, adminId, e.id, e.q.single, item({ kind: 'single', label: 'حكم النون الساكنة قبل الباء', options: ['إظهار', 'إقلاب', 'إدغام'], correct: ['إقلاب'], points: 5, required: true })));
  assert.ok(await saveItem(db, adminId, e.id, null, item({ kind: 'long_text', label: 'ملاحظة بلا درجة', points: 0 })), 'an unmarked question may still be added');
  // Correcting the answer key is still allowed, and re-marks.
  await saveItem(db, adminId, e.id, e.q.yesno, item({ kind: 'yes_no', label: 'هل المد الطبيعي حركتان؟', correct: [NO], points: 1 }));
  const [row] = await listResponses(db, e.id);
  assert.deepEqual([row.score, row.maxScore], [2, 10]);
});

test('review 7: the time limit does not change while an attempt is running', async () => {
  const e = await exam({ timeLimit: '20' });
  const s = await startAttempt(db, e.token, who('طالب يمتحن'));
  assert.ok(s.ok);
  const change = (timeLimit: string, title = 'امتحان تجريبي') => updateFormSettings(db, adminId, e.id, validateSettings(settings({ kind: 'exam', title, passPercent: '60', showScore: true, timeLimit })).clean);
  for (const t of ['30', '']) await assert.rejects(change(t), (x: FormError) => x.code === 'attempts-running', `limit «${t}»`);
  await change('20', 'عنوان جديد'); // the rest of the settings still save
  assert.ok((await submitResponse(db, e.token, { ...who(), secret: s.secret, answers: {} , auto: true })).ok);
  await change('30');
  assert.equal((await getForm(db, e.id))?.timeLimitMinutes, 30);
});

test('review 8: closing the form stops new starts, not the attempts already running', async () => {
  const closes = new Date(Date.now() + 5 * 60_000);
  const e = await exam({ timeLimit: '60', closesAt: toBaghdadInput(closes) });
  const start = await startAttempt(db, e.token, who('طالب الإغلاق'));
  assert.ok(start.ok);
  assert.ok(Math.abs(start.deadline.getTime() - closes.getTime()) < 60_000, 'capped at the closing minute');
  await setFormOpen(db, adminId, e.id, false);
  assert.equal((await getForm(db, e.id))?.running, 1, 'the close button shows who is still answering');
  assert.deepEqual(await startAttempt(db, e.token, who('طالب جديد')), { ok: false, reason: 'closed' });
  const r = await submitResponse(db, e.token, { ...who(), secret: start.secret, answers: answer(e.q, { single: 'إقلاب' }) });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal((await getForm(db, e.id))?.running, 0);
});

test('review 9: the correct answers are shown only once nobody can still sit the exam', async () => {
  const inTen = new Date(Date.now() + 10 * 60_000);
  const dated = await exam({ closesAt: toBaghdadInput(inTen) });
  const r1 = await submitResponse(db, dated.token, { ...who(), answers: answer(dated.q, { single: 'إقلاب' }) });
  assert.ok(r1.ok);
  assert.equal(r1.result.review, undefined, 'not at hand-in');
  assert.ok(r1.result.answersLater?.at, 'the page says when');
  assert.equal(r1.result.score, 2, 'the score shows at once');
  const id1 = (await findAttempt(db, dated.id, r1.secret))!.responseId;
  assert.equal((await resultOfResponse(db, dated.token, id1, new Date(inTen.getTime() + 60_000)))?.review?.length, 3, 'after the closing time');

  const undated = await exam({ timeLimit: '20' });
  const done = await startAttempt(db, undated.token, who('طالب سلّم'));
  const still = await startAttempt(db, undated.token, who('طالب ما زال يمتحن'));
  assert.ok(done.ok && still.ok);
  const r2 = await submitResponse(db, undated.token, { ...who(), secret: done.secret, answers: answer(undated.q, { single: 'إقلاب' }) });
  assert.ok(r2.ok);
  assert.deepEqual(r2.result.answersLater, { at: null });
  const id2 = (await findAttempt(db, undated.id, done.secret))!.responseId;
  await setFormOpen(db, adminId, undated.id, false);
  assert.equal((await resultOfResponse(db, undated.token, id2))?.review, undefined, 'closed, but someone is still sitting it');
  assert.ok((await submitResponse(db, undated.token, { ...who(), secret: still.secret, answers: {}, auto: true })).ok);
  assert.equal((await resultOfResponse(db, undated.token, id2))?.review?.length, 3, 'closed and nobody left');
});

test('review 14: the throttle check also runs the housekeeping', async () => {
  const s = await survey();
  await db.query(`insert into form_submit_attempts (form_id, ip, created_at) values ($1, '10.3.3.3', now() - interval '2 days')`, [s.id]);
  await db.query(`insert into form_responses (form_id, respondent_name, phone, started_at, submitted_at) values ($1, 'مجيب قديم جداً', '07801234000', now() - interval '400 days', now() - interval '400 days')`, [s.id]);
  assert.ok((await submitResponse(db, s.token, { ...who(), answers: answer(s.q, { single: 'مبتدئ' }) })).ok);
  assert.equal((await db.query(`select 1 from form_submit_attempts where ip = '10.3.3.3'`)).length, 0, 'throttle records older than a day');
  assert.equal((await db.query(`select 1 from form_responses where respondent_name = 'مجيب قديم جداً'`)).length, 0, 'responses past the retention period');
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
  assert.ok((await submitResponse(db, s.token, { ...who('طالب صغير', '07803333333'), answers: answer(s.q, { single: 'مبتدئ' }) })).ok);
  assert.equal((await listCourseStudents(db, s.id)).find((x) => x.id === minor)!.responded, true, 'review 12: answered on the guardian phone, in the student name');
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
  assert.deepEqual((await listResponses(db, s.id)).map((r) => r.fromAccount).sort(), [false, true], 'review 11: tagged «من حساب الطالب»');
  await db.query('delete from students where id = $1', [me.id]);
  assert.equal((await listResponses(db, s.id)).length, 1, 'deleting the account deletes the responses tied to it');
});

test('every admin change is in the audit log, by reference only', async () => {
  const actions = new Set((await db.query<{ action: string }>(`select distinct action from audit_log where action like 'form.%'`)).map((r) => r.action));
  for (const a of ['form.create', 'form.update', 'form.open', 'form.close', 'form.duplicate', 'form.delete', 'form.item.add', 'form.item.update', 'form.item.move', 'form.item.delete', 'form.response.grade', 'form.response.delete', 'form.response.reset', 'form.invite.sent', 'form.invite.unsent', 'form.export']) {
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

  // «إعادة المحاولة» removes an attempt that was not handed in; the entry names the exam and opens its results.
  const timed = await exam({ timeLimit: '20' });
  const started = await startAttempt(db, timed.token, who('طالب السجل'));
  assert.ok(started.ok);
  assert.ok(await resetAttempt(db, other, timed.id, (await findAttempt(db, timed.id, started.secret))!.responseId));
  line = await read();
  assert.deepEqual(line('form.response.reset'), ['مشرف السجل', 'أعاد المحاولة لطالب في نموذج', title, `/admin/forms/${timed.id}/results`]);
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

test('correct answers stay hidden while anyone can still sit the exam, even after a closing time moved earlier', () => {
  const closesAt = new Date('2026-11-29T10:00:00Z');
  const f = { showAnswers: true, isOpen: true, closesAt };
  const at = (ms: number) => new Date(closesAt.getTime() + ms);
  assert.equal(answersRevealed(f, 0, at(-1000)), false, 'before the close');
  assert.equal(answersRevealed(f, 0, at(1000)), false, 'inside the hand-in grace');
  assert.equal(answersRevealed(f, 1, at(GRACE_MS + 60_000)), false, 'an attempt is still running after the close');
  assert.equal(answersRevealed(f, 0, at(GRACE_MS)), true, 'after the grace with nobody running');
  assert.equal(answersRevealed({ ...f, showAnswers: false }, 0, at(GRACE_MS + 1)), false, 'show answers off');
  assert.equal(answersRevealed({ showAnswers: true, isOpen: false, closesAt: null }, 1, at(0)), false, 'closed form, attempt running');
  assert.equal(answersRevealed({ showAnswers: true, isOpen: false, closesAt: null }, 0, at(0)), true, 'closed form, nobody running');
});
