/**
 * Course, teacher and lesson rules shared by the server and the admin forms in the browser.
 * The server always re-checks; the browser copy only decides what to show.
 */

import { cleanHttpsUrl } from './content-schema';
import { youtubeId, youtubeWatchUrl } from './youtube';

export type CourseKind = 'tajweed' | 'tahqiq' | 'nagham';
export type CourseStatus = 'open' | 'done' | 'unknown';
export type LessonKind = 'video' | 'text' | 'pdf';
export type FieldErrors = Record<string, string>;

export const KINDS: CourseKind[] = ['tajweed', 'tahqiq', 'nagham'];
export const STATUSES: CourseStatus[] = ['open', 'done', 'unknown'];
export const LESSON_KINDS: LessonKind[] = ['video', 'text', 'pdf'];

export const KIND_TAG: Record<CourseKind, string> = { tajweed: 'تجويد', tahqiq: 'قراءة تحقيقية', nagham: 'نغم' };
/** The line under a course's name when the admin leaves it empty. */
export const KIND_LINE: Record<CourseKind, string> = { tajweed: 'أحكام التلاوة والتجويد', tahqiq: 'القراءة التحقيقية', nagham: 'النغم القرآني' };
export const STATUS_NAME: Record<CourseStatus, string> = { open: 'قائمة', done: 'تخرّجت', unknown: 'غير مذكور' };
export const LESSON_KIND_LABEL: Record<LessonKind, string> = { video: 'فيديو يوتيوب', text: 'درس مكتوب', pdf: 'ملف PDF' };

export const LIMITS = { name: 120, kindLabel: 80, teacher: 200, place: 160, start: 60, schedule: 200, note: 200, graduates: 40, seats: 10000, teachers: 12 };

const line = (v: string) => v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
const latin = (v: string) => v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

export type CourseInput = {
  name: string;
  kind: string;
  kindLabel: string;
  teacher: string;
  teacherIds: string[];
  place: string;
  start: string;
  schedule: string;
  seats: string;
  status: string;
  note: string;
  graduates: string;
  /** Shown on the public site (column `visible`). */
  visible: boolean;
  registrationOpen: boolean;
  featured: boolean;
};

export type CleanCourse = {
  name: string;
  kind: CourseKind | null;
  kindLabel: string | null;
  teacher: string;
  teacherIds: number[];
  place: string | null;
  start: string | null;
  schedule: string | null;
  seats: number | null;
  status: CourseStatus;
  note: string | null;
  graduates: string | null;
  visible: boolean;
  registrationOpen: boolean;
  featured: boolean;
};

export function validateCourse(input: CourseInput) {
  const errors: FieldErrors = {};
  const opt = (key: keyof typeof LIMITS, value: string, label: string) => {
    const v = line(value);
    if (v.length > LIMITS[key]) errors[key] = `${label} أطول من ${LIMITS[key]} حرفاً.`;
    return v || null;
  };
  const name = line(input.name);
  if (name.length < 3) errors.name = 'اكتب اسم الدورة.';
  else if (name.length > LIMITS.name) errors.name = `الاسم أطول من ${LIMITS.name} حرفاً.`;

  const kind = input.kind === '' ? null : (KINDS.find((k) => k === input.kind) ?? undefined);
  if (kind === undefined) errors.kind = 'اختر نوع الدورة.';
  const status = STATUSES.find((s) => s === input.status);
  if (!status) errors.status = 'اختر حالة الدورة.';

  let seats: number | null = null;
  const seatsText = latin(input.seats.trim());
  if (seatsText) {
    seats = Number(seatsText);
    if (!Number.isInteger(seats) || seats < 1 || seats > LIMITS.seats) errors.seats = 'عدد المقاعد رقم صحيح من ١ فأكثر، أو اتركه فارغاً.';
  }

  const ids = [...new Set(input.teacherIds.map((v) => Number(v)))];
  if (ids.some((n) => !Number.isSafeInteger(n) || n <= 0)) errors.teacherIds = 'اختيار الأساتذة غير صالح.';
  else if (ids.length > LIMITS.teachers) errors.teacherIds = `الحد الأقصى ${LIMITS.teachers} أستاذاً للدورة.`;

  const clean: CleanCourse = {
    name,
    kind: kind ?? null,
    kindLabel: opt('kindLabel', input.kindLabel, 'السطر تحت الاسم'),
    teacher: opt('teacher', input.teacher, 'سطر الأستاذ') ?? '',
    teacherIds: ids,
    place: opt('place', input.place, 'المكان'),
    start: opt('start', input.start, 'تاريخ البداية'),
    schedule: opt('schedule', input.schedule, 'المواعيد'),
    seats,
    status: status ?? 'open',
    note: opt('note', input.note, 'الملاحظة'),
    graduates: opt('graduates', input.graduates, 'عدد المتخرجين'),
    visible: input.visible,
    registrationOpen: input.registrationOpen,
    featured: input.featured,
  };
  return { errors, clean };
}

const HONORIFICS = ['الشيخ', 'الأستاذ', 'الأستاذة', 'السيد', 'القارئ', 'المقرئ', 'الحاج', 'الدكتور', 'الشيخة'];

/**
 * «الشيخ قاسم الكناني، الأستاذ ضياء اللامي» from the chosen teachers: the first word of the title, when it is an honorific.
 * Never longer than a teacher line may be: teachers that do not fit are left out of the line (they stay linked).
 */
export function teacherLine(teachers: { name: string; title: string }[], max = LIMITS.teacher) {
  const parts = teachers.map((t) => {
    const first = t.title.trim().split(/\s+/)[0] ?? '';
    return HONORIFICS.includes(first) ? `${first} ${t.name}` : t.name;
  });
  while (parts.length > 1 && parts.join('، ').length > max) parts.pop();
  return parts.join('، ').slice(0, max);
}

export type TeacherInput = { name: string; title: string; specialty: string; published: boolean };

export function validateTeacher(input: TeacherInput) {
  const errors: FieldErrors = {};
  const name = line(input.name);
  const title = line(input.title);
  const specialty = line(input.specialty);
  if (name.length < 2) errors.name = 'اكتب اسم الأستاذ.';
  else if (name.length > 80) errors.name = 'الاسم أطول من ٨٠ حرفاً.';
  if (title.length > 80) errors.title = 'اللقب أطول من ٨٠ حرفاً.';
  if (specialty.length > 80) errors.specialty = 'التخصص أطول من ٨٠ حرفاً.';
  return { errors, clean: { name, title, specialty: specialty || null, published: input.published } };
}

export type LessonInput = { title: string; kind: string; body: string; url: string; published: boolean };
export type CleanLesson = { title: string; kind: LessonKind; body: string | null; mediaUrl: string | null; published: boolean };

export const MAX_LESSON_TEXT = 10000;

export function validateLesson(input: LessonInput) {
  const errors: FieldErrors = {};
  const title = line(input.title);
  if (title.length < 2) errors.title = 'اكتب عنوان الدرس.';
  else if (title.length > 120) errors.title = 'العنوان أطول من ١٢٠ حرفاً.';
  const kind = LESSON_KINDS.find((k) => k === input.kind);
  if (!kind) errors.kind = 'اختر نوع الدرس.';
  const body = input.body.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  if (body.length > MAX_LESSON_TEXT) errors.body = 'النص أطول من ١٠٠٠٠ حرف.';
  let mediaUrl: string | null = null;
  if (kind === 'video') {
    const id = youtubeId(input.url);
    if (!id) errors.url = 'الصق رابط فيديو من يوتيوب، مثل https://youtu.be/…';
    else mediaUrl = youtubeWatchUrl(id);
  } else if (kind === 'pdf') {
    mediaUrl = cleanHttpsUrl(input.url, 500);
    if (!mediaUrl) errors.url = 'الصق رابط الملف كاملاً، يبدأ بـ https://';
  } else if (kind === 'text' && !body) errors.body = 'اكتب نص الدرس.';
  const clean: CleanLesson = { title, kind: kind ?? 'text', body: body || null, mediaUrl, published: input.published };
  return { errors, clean };
}
