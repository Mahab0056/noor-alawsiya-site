/**
 * Surveys and exams sent by link: rules shared by the server and the browser.
 * No database and no server-only code here. The server re-checks everything it is sent.
 */

import { NO, YES } from './form-rules';

export { NO, YES } from './form-rules';

export type FormKind = 'survey' | 'exam';
export type ItemKind = 'single' | 'multi' | 'yes_no' | 'short_text' | 'long_text' | 'rating';
export type AnswerValue = string | string[] | number;
export type RawAnswers = Record<string, string | string[] | undefined>;
export type FieldErrors = Record<string, string>;

export const FORM_KINDS: FormKind[] = ['survey', 'exam'];
export const ITEM_KINDS: ItemKind[] = ['single', 'multi', 'yes_no', 'short_text', 'long_text', 'rating'];

export const FORM_KIND_LABEL: Record<FormKind, string> = { survey: 'استبيان', exam: 'امتحان' };
export const ITEM_KIND_LABEL: Record<ItemKind, string> = {
  single: 'اختيار إجابة واحدة',
  multi: 'اختيار أكثر من إجابة',
  yes_no: 'نعم أو لا',
  short_text: 'إجابة قصيرة',
  long_text: 'إجابة طويلة',
  rating: 'تقييم من ١ إلى ٥',
};

export const LIMITS = {
  title: 120,
  description: 1000,
  label: 300,
  option: 120,
  options: 12,
  items: 60,
  shortAnswer: 200,
  longAnswer: 2000,
  points: 100,
  timeLimit: 300, // minutes
  forms: 500,
  responses: 5000, // per form
  name: 80,
} as const;

/** A timed exam still accepts the answers this long after its deadline: the page sends them itself at zero, over a slow phone network. */
export const GRACE_MS = 30_000;
export const RATING_MAX = 5;
export const RATING_ENDS = ['ضعيف', 'ممتاز'] as const;
/** Responses are deleted automatically this long after they were started (stated on /privacy). */
export const RETENTION_DAYS = 365;

/** A row number from the address bar, or null. */
export const parseId = (s: unknown) => (typeof s === 'string' && /^\d{1,12}$/.test(s) ? Number(s) : null);

export const isChoice = (k: ItemKind) => k === 'single' || k === 'multi';
export const isText = (k: ItemKind) => k === 'short_text' || k === 'long_text';
/** Kinds the server marks by itself in an exam. Text answers are marked by an admin; ratings carry no marks. */
export const isAutoScored = (k: ItemKind) => k === 'single' || k === 'multi' || k === 'yes_no';
export const canCarryPoints = (k: ItemKind) => k !== 'rating';

export type ItemShape = { kind: ItemKind; options: string[] };
export const optionsOf = (item: ItemShape) => (item.kind === 'yes_no' ? [YES, NO] : isChoice(item.kind) ? item.options : []);

// ---------------------------------------------------------------- status

export type FormStatus = 'closed' | 'scheduled' | 'ended' | 'open';
export const STATUS_LABEL: Record<FormStatus, string> = { closed: 'مغلق', scheduled: 'لم يبدأ بعد', ended: 'انتهى موعده', open: 'مفتوح' };
export const STATUS_TAG: Record<FormStatus, string> = { closed: 'bad', scheduled: 'warn', ended: '', open: 'ok' };

export type Schedule = { isOpen: boolean; opensAt: Date | null; closesAt: Date | null };

export function formStatus(f: Schedule, now = new Date()): FormStatus {
  if (!f.isOpen) return 'closed';
  if (f.opensAt && now < f.opensAt) return 'scheduled';
  if (f.closesAt && now >= f.closesAt) return 'ended';
  return 'open';
}

// ---------------------------------------------------------------- the question editor

export type ItemInput = { kind: ItemKind; label: string; options: string[]; required: boolean; correct: string[]; points: number };

/** Checks one question and returns it cleaned, or the first problem in words the admin understands. */
export function validateItem(input: ItemInput, formKind: FormKind): { error: string } | { item: ItemInput } {
  if (!ITEM_KINDS.includes(input.kind)) return { error: 'اختر نوع السؤال.' };
  const label = input.label.trim().replace(/[ \t]+/g, ' ');
  if (label.length < 2) return { error: 'اكتب نص السؤال.' };
  if (label.length > LIMITS.label) return { error: `نص السؤال أطول من ${arNum(LIMITS.label)} حرف.` };

  let options: string[] = [];
  if (isChoice(input.kind)) {
    options = input.options.map((o) => o.trim().replace(/\s+/g, ' ')).filter(Boolean);
    if (options.length < 2) return { error: 'أضف خيارين على الأقل، كل خيار في سطر.' };
    if (options.length > LIMITS.options) return { error: `الحد الأقصى ${arNum(LIMITS.options)} خياراً.` };
    if (new Set(options).size !== options.length) return { error: 'يوجد خيار مكرر.' };
    if (options.some((o) => o.length > LIMITS.option)) return { error: `أحد الخيارات أطول من ${arNum(LIMITS.option)} حرف.` };
  }

  let points = 0;
  let correct: string[] = [];
  if (formKind === 'exam' && canCarryPoints(input.kind)) {
    points = Number.isInteger(input.points) ? input.points : NaN;
    if (!(points >= 0 && points <= LIMITS.points)) return { error: `درجة السؤال عدد صحيح من ٠ إلى ${arNum(LIMITS.points)}.` };
    if (isAutoScored(input.kind) && points > 0) {
      const offered = optionsOf({ kind: input.kind, options });
      correct = [...new Set(input.correct.map((c) => c.trim().replace(/\s+/g, ' ')))].filter((c) => offered.includes(c));
      if (correct.length === 0) return { error: 'حدّد الإجابة الصحيحة.' };
      if (input.kind !== 'multi' && correct.length > 1) return { error: 'لهذا النوع إجابة صحيحة واحدة.' };
      correct = offered.filter((o) => correct.includes(o)); // keep the options' own order
    }
  }
  return { item: { kind: input.kind, label, options, required: Boolean(input.required), correct, points } };
}

// ---------------------------------------------------------------- the form settings

export type SettingsInput = {
  kind: FormKind;
  title: string;
  description: string;
  courseId: number | null;
  opensAt: string; // datetime-local in Baghdad time, or ''
  closesAt: string;
  onePerPhone: boolean;
  anonymous: boolean;
  passPercent: string;
  timeLimit: string;
  showScore: boolean;
  showAnswers: boolean;
};

export type CleanSettings = {
  kind: FormKind;
  title: string;
  description: string;
  courseId: number | null;
  opensAt: Date | null;
  closesAt: Date | null;
  onePerPhone: boolean;
  anonymous: boolean;
  passPercent: number | null;
  timeLimitMinutes: number | null;
  showScore: boolean;
  showAnswers: boolean;
};

const latin = (s: string) => s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

export function validateSettings(input: SettingsInput): { errors: FieldErrors; clean: CleanSettings } {
  const errors: FieldErrors = {};
  const kind: FormKind = FORM_KINDS.includes(input.kind) ? input.kind : 'survey';
  const title = input.title.trim().replace(/\s+/g, ' ');
  if (title.length < 3) errors.title = 'اكتب عنواناً من ثلاثة أحرف على الأقل.';
  else if (title.length > LIMITS.title) errors.title = `العنوان أطول من ${arNum(LIMITS.title)} حرف.`;
  const description = input.description.trim().replace(/\r\n/g, '\n');
  if (description.length > LIMITS.description) errors.description = `الوصف أطول من ${arNum(LIMITS.description)} حرف.`;

  const opensAt = fromBaghdadInput(input.opensAt);
  const closesAt = fromBaghdadInput(input.closesAt);
  if (opensAt === 'invalid') errors.opensAt = 'التاريخ غير صحيح.';
  if (closesAt === 'invalid') errors.closesAt = 'التاريخ غير صحيح.';
  if (opensAt instanceof Date && closesAt instanceof Date && closesAt <= opensAt) errors.closesAt = 'موعد الإغلاق يجب أن يأتي بعد موعد الفتح.';

  let passPercent: number | null = null;
  let timeLimitMinutes: number | null = null;
  if (kind === 'exam') {
    const p = latin(input.passPercent.trim());
    passPercent = p === '' ? 50 : Number(p);
    if (!Number.isInteger(passPercent) || passPercent < 1 || passPercent > 100) errors.passPercent = 'درجة النجاح نسبة من ١ إلى ١٠٠.';
    const t = latin(input.timeLimit.trim());
    timeLimitMinutes = t === '' ? null : Number(t);
    if (timeLimitMinutes !== null && (!Number.isInteger(timeLimitMinutes) || timeLimitMinutes < 1 || timeLimitMinutes > LIMITS.timeLimit))
      errors.timeLimit = `المدة بالدقائق، من ١ إلى ${arNum(LIMITS.timeLimit)}، أو اتركها فارغة.`;
  }

  return {
    errors,
    clean: {
      kind,
      title,
      description,
      courseId: input.courseId,
      opensAt: opensAt instanceof Date ? opensAt : null,
      closesAt: closesAt instanceof Date ? closesAt : null,
      onePerPhone: Boolean(input.onePerPhone),
      anonymous: kind === 'survey' && Boolean(input.anonymous),
      passPercent: Number.isInteger(passPercent) ? passPercent : null,
      timeLimitMinutes: Number.isInteger(timeLimitMinutes) ? timeLimitMinutes : null,
      showScore: kind === 'exam' && Boolean(input.showScore),
      showAnswers: kind === 'exam' && Boolean(input.showScore) && Boolean(input.showAnswers), // the answers are shown with the score, never alone
    },
  };
}

// ---------------------------------------------------------------- Baghdad time (UTC+3 all year; Iraq dropped daylight saving in 2008)

const BAGHDAD_MS = 3 * 3600_000;

/** A date as the value of an <input type="datetime-local"> read in Baghdad, e.g. "2026-12-01T18:30". */
export function toBaghdadInput(d: Date | null): string {
  if (!d) return '';
  return new Date(d.getTime() + BAGHDAD_MS).toISOString().slice(0, 16);
}

export function fromBaghdadInput(s: string): Date | null | 'invalid' {
  const v = latin(s.trim());
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v);
  if (!m) return 'invalid';
  const [, y, mo, da, h, mi] = m.map(Number);
  const utc = Date.UTC(y, mo - 1, da, h, mi) - BAGHDAD_MS;
  const back = new Date(utc + BAGHDAD_MS);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== da || y < 2020 || y > 2100) return 'invalid';
  return new Date(utc);
}

const DATE_TIME = new Intl.DateTimeFormat('ar-IQ-u-nu-arab-ca-gregory', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Baghdad' });
export const formatDateTime = (d: Date) => DATE_TIME.format(d);

const AR = new Intl.NumberFormat('ar-EG', { useGrouping: false });
export const arNum = (n: number) => AR.format(n);

export type Noun = { one: string; two: string; few: string; many: string; single: string };

/** A number with its noun as Arabic counts it: «سؤال واحد»، «سؤالان»، «٣ أسئلة»، «١١ سؤالاً»، «١٠٠ سؤال». */
export function arCount(n: number, w: Noun) {
  if (n === 1) return w.one;
  if (n === 2) return w.two;
  const r = n % 100;
  return `${AR.format(n)} ${r >= 3 && r <= 10 ? w.few : r >= 11 ? w.many : w.single}`;
}

export const NOUN = {
  form: { one: 'نموذج واحد', two: 'نموذجان', few: 'نماذج', many: 'نموذجاً', single: 'نموذج' },
  question: { one: 'سؤال واحد', two: 'سؤالان', few: 'أسئلة', many: 'سؤالاً', single: 'سؤال' },
  point: { one: 'درجة واحدة', two: 'درجتان', few: 'درجات', many: 'درجة', single: 'درجة' },
  minute: { one: 'دقيقة واحدة', two: 'دقيقتان', few: 'دقائق', many: 'دقيقة', single: 'دقيقة' },
  response: { one: 'إجابة واحدة', two: 'إجابتان', few: 'إجابات', many: 'إجابة', single: 'إجابة' },
  person: { one: 'شخص واحد', two: 'شخصان', few: 'أشخاص', many: 'شخصاً', single: 'شخص' },
} satisfies Record<string, Noun>;

/** Minutes and seconds left, in Arabic-Indic digits: «١٢:٠٥», «٩:٥٨». */
export function clock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const two = (n: number) => AR.format(n).padStart(2, '٠');
  return h > 0 ? `${AR.format(h)}:${two(m)}:${two(sec)}` : `${AR.format(m)}:${two(sec)}`;
}

// ---------------------------------------------------------------- answering

export type PublicItem = { id: number; kind: ItemKind; label: string; options: string[]; required: boolean; points: number };

export const answerKey = (id: number) => `q${id}`;

/**
 * Checks a respondent's answers against the questions and returns only what should be stored.
 * skipRequired: a timed exam sent by the page itself at zero keeps whatever was answered.
 */
export function validateAnswers(items: PublicItem[], raw: RawAnswers, { skipRequired = false } = {}) {
  const errors: FieldErrors = {};
  const clean = new Map<number, AnswerValue>();
  for (const item of items) {
    const key = answerKey(item.id);
    const value = raw[key];
    const list = Array.isArray(value) ? value : value === undefined ? [] : [value];
    const trimmed = list.map((v) => v.trim()).filter(Boolean);
    if (trimmed.length === 0) {
      if (item.required && !skipRequired) errors[key] = 'هذا السؤال مطلوب.';
      continue;
    }
    if (item.kind === 'multi') {
      const offered = optionsOf(item);
      if (trimmed.length > offered.length || !trimmed.every((v) => offered.includes(v))) errors[key] = 'اختر من الخيارات المعروضة.';
      else clean.set(item.id, offered.filter((o) => trimmed.includes(o)));
    } else if (trimmed.length > 1) {
      errors[key] = 'إجابة غير صالحة.';
    } else if (item.kind === 'single' || item.kind === 'yes_no') {
      if (!optionsOf(item).includes(trimmed[0])) errors[key] = 'اختر من الخيارات المعروضة.';
      else clean.set(item.id, trimmed[0]);
    } else if (item.kind === 'rating') {
      const n = Number(latin(trimmed[0]));
      if (!Number.isInteger(n) || n < 1 || n > RATING_MAX) errors[key] = 'اختر رقماً من ١ إلى ٥.';
      else clean.set(item.id, n);
    } else {
      const max = item.kind === 'short_text' ? LIMITS.shortAnswer : LIMITS.longAnswer;
      const text = (typeof value === 'string' ? value : trimmed[0]).trim().replace(/\r\n/g, '\n');
      if (text.length > max) errors[key] = `الإجابة أطول من ${arNum(max)} حرف.`;
      else clean.set(item.id, text);
    }
  }
  return { errors, clean };
}

// ---------------------------------------------------------------- marking

export type ScoredItem = { kind: ItemKind; correct: string[]; points: number };

/** Marks one answer. Text answers wait for an admin (null); a question worth nothing is not marked. */
export function scoreAnswer(item: ScoredItem, answer: AnswerValue | undefined): { isCorrect: boolean | null; points: number | null } {
  if (item.points <= 0 || !canCarryPoints(item.kind)) return { isCorrect: null, points: null };
  if (isText(item.kind)) return { isCorrect: null, points: null };
  if (answer === undefined) return { isCorrect: false, points: 0 };
  // multi: every correct option and nothing else. single and yes/no: the one correct option.
  const given = Array.isArray(answer) ? [...answer].sort() : [String(answer)];
  const want = [...item.correct].sort();
  const right = given.length === want.length && given.every((g, i) => g === want[i]);
  return { isCorrect: right, points: right ? item.points : 0 };
}

export type Totals = { score: number; maxScore: number; needsGrading: boolean; passed: boolean | null; percent: number | null };

/**
 * Adds up a response from the marks stored on its answers. passed stays null while a text answer waits
 * for marking, or when nothing in the form carries marks. A question left unanswered counts as zero.
 */
export function totals(items: (ScoredItem & { id: number })[], awarded: Map<number, number | null>, passPercent: number | null): Totals {
  let score = 0;
  let maxScore = 0;
  let needsGrading = false;
  for (const item of items) {
    if (item.points <= 0 || !canCarryPoints(item.kind)) continue;
    maxScore += item.points;
    if (!awarded.has(item.id)) continue;
    const points = awarded.get(item.id);
    if (points == null) needsGrading = needsGrading || isText(item.kind);
    else score += points;
  }
  const percent = maxScore > 0 ? Math.round((score / maxScore) * 1000) / 10 : null;
  const passed = needsGrading || maxScore === 0 || passPercent == null ? null : score * 100 >= passPercent * maxScore;
  return { score, maxScore, needsGrading, passed, percent };
}

/** How an answer reads in the results and the export. */
export function answerText(value: AnswerValue | undefined): string {
  if (value === undefined || value === null) return '';
  if (Array.isArray(value)) return value.join('، ');
  return String(value);
}

// ---------------------------------------------------------------- what the respondent's browser receives

/**
 * The form as sent to the respondent's page. A timed exam sends its questions only once the clock is running
 * (items is empty on the start screen); itemCount still tells how many there are.
 */
export type RunnerForm = {
  token: string;
  kind: FormKind;
  title: string;
  description: string;
  courseName: string | null;
  closesAt: string | null; // already formatted on the server
  timeLimitMinutes: number | null;
  minutesIfStartedNow: number | null; // less than the limit when the exam closes sooner
  totalPoints: number;
  manualMarks: boolean;
  itemCount: number;
  items: PublicItem[];
  asks: { name: boolean; phone: boolean };
  anonymous: boolean;
  onePerPhone: boolean;
};

/** A draft the page restores: the answers as the form fields hold them. */
export type DraftAnswers = Record<string, string | string[]>;

export const draftFromValues = (values: Map<number, AnswerValue>): DraftAnswers =>
  Object.fromEntries([...values].map(([id, v]) => [answerKey(id), Array.isArray(v) ? v : String(v)]));

/**
 * When the page hands a timed exam in by itself: only when the clock reached zero while the page was open,
 * or when there are answers to keep. A page opened after the deadline never sends an empty exam.
 */
export const shouldAutoSubmit = (s: { left: number | null; sawTimeLeft: boolean; hasAnswers: boolean; busy: boolean }) =>
  s.left !== null && s.left <= 0 && !s.busy && (s.sawTimeLeft || s.hasAnswers);

/**
 * The correct answers are shown only when nobody can still sit the exam with them in hand: after the closing time
 * plus the hand-in grace with no attempt still running (an admin may move the closing time earlier while students
 * are answering), or, with no closing time, once the form is closed and no attempt is still running.
 */
export function answersRevealed(f: { showAnswers: boolean; isOpen: boolean; closesAt: Date | null }, running: number, now = new Date()) {
  if (!f.showAnswers) return false;
  if (f.closesAt) return now.getTime() >= f.closesAt.getTime() + GRACE_MS && running === 0;
  return !f.isOpen && running === 0;
}

/** Minutes a student starting now really has: the limit, or less when the exam closes sooner. */
export function minutesIfStartedNow(limit: number | null, closesAt: Date | null, now = new Date()) {
  if (!limit) return null;
  if (!closesAt) return limit;
  return Math.max(0, Math.min(limit, Math.floor((closesAt.getTime() - now.getTime()) / 60_000)));
}
