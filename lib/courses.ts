import 'server-only';
import { audit } from './audit';
import {
  KIND_LINE,
  teacherLine,
  validateCourse,
  validateLesson,
  validateTeacher,
  type CourseInput,
  type CourseKind,
  type CourseStatus,
  type FieldErrors,
  type LessonInput,
  type LessonKind,
  type TeacherInput,
} from './course-rules';
import { COURSES, HOME_COURSES, TEACHERS } from './data';
import type { Db } from './db';
import { youtubeId } from './youtube';

/**
 * Courses, their teachers and lessons, as the admin panel manages them and the public pages read them.
 * Callers of the save functions must have checked the admin session first (lib/session.ts requireAdmin).
 * Every change is written to audit_log.
 */

export type Course = {
  id: number;
  name: string;
  kind: CourseKind | null;
  /** The short line under the name, e.g. «أحكام التلاوة والتجويد» (column description). */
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
  /** Shown on the public site (column `visible`; see migration 0007 for why it is not `published`). */
  visible: boolean;
  registrationOpen: boolean;
  featured: boolean;
  accepted: number;
  pending: number;
  lessons: number;
  /** Every seat taken by an accepted student. */
  full: boolean;
  /** Shown, running, registration open and not full: the public «سجّل» button and the course picker in /register. */
  canRegister: boolean;
};

export class CourseError extends Error {
  constructor(public code: 'in-use') {
    super(code);
  }
}

/** The line under the name on the public card. */
export const kindLineOf = (c: Pick<Course, 'kind' | 'kindLabel'>) => c.kindLabel ?? (c.kind ? KIND_LINE[c.kind] : null);

type CourseRow = {
  id: string; name: string; kind: CourseKind | null; description: string | null; teacher: string; place: string | null; started_on: string | null; schedule: string | null;
  seats: number | null; status: CourseStatus; note: string | null; graduates: string | null; visible: boolean; registration_open: boolean; featured: boolean;
  accepted: number; pending: number; lessons: number;
};

const ORDER = 'order by c.position nulls last, c.id';

/** All courses in site order. `publicOnly` leaves out the hidden ones. */
export async function listCourses(db: Db, { publicOnly = false } = {}): Promise<Course[]> {
  const rows = await db.query<CourseRow>(
    `select c.id, c.name, c.kind, c.description, c.teacher, c.place, c.started_on, c.schedule, c.seats, c.status, c.note, c.graduates,
            c.visible, c.registration_open, c.featured,
            (select count(*)::int from registrations r where r.course_id = c.id and r.status = 'accepted') as accepted,
            (select count(*)::int from registrations r where r.course_id = c.id and r.status = 'pending') as pending,
            (select count(*)::int from lessons l where l.course_id = c.id) as lessons
     from courses c where (not $1::boolean or c.visible) ${ORDER}`,
    [publicOnly]
  );
  const links = await db.query<{ course_id: string; teacher_id: string }>('select course_id, teacher_id from course_teachers order by course_id, position, teacher_id');
  const byCourse = new Map<number, number[]>();
  for (const l of links) {
    const list = byCourse.get(Number(l.course_id)) ?? [];
    list.push(Number(l.teacher_id));
    byCourse.set(Number(l.course_id), list);
  }
  return rows.map((r) => {
    const full = r.seats !== null && r.accepted >= r.seats;
    return {
      id: Number(r.id), name: r.name, kind: r.kind, kindLabel: r.description, teacher: r.teacher, teacherIds: byCourse.get(Number(r.id)) ?? [],
      place: r.place, start: r.started_on, schedule: r.schedule, seats: r.seats, status: r.status, note: r.note, graduates: r.graduates,
      visible: r.visible, registrationOpen: r.registration_open, featured: r.featured,
      accepted: r.accepted, pending: r.pending, lessons: r.lessons,
      full, canRegister: r.visible && r.status === 'open' && r.registration_open && !full,
    };
  });
}

export async function getCourse(db: Db, id: number): Promise<Course | null> {
  return (await listCourses(db)).find((c) => c.id === id) ?? null;
}

export type SaveResult = { ok: true; id: number } | { ok: false; errors: FieldErrors };

/** Adds a course (id null) or updates one. The teacher line is built from the chosen teachers when left empty. */
export async function saveCourse(db: Db, adminId: number, id: number | null, input: CourseInput): Promise<SaveResult> {
  const { errors, clean } = validateCourse(input);
  if (Object.keys(errors).length) return { ok: false, errors };
  return db.tx(async (t): Promise<SaveResult> => {
    const found = clean.teacherIds.length
      ? await t.query<{ id: string; name: string; title: string }>('select id, name, title from teachers where id = any($1::bigint[])', [`{${clean.teacherIds.join(',')}}`])
      : [];
    const chosen = clean.teacherIds.map((tid) => found.find((f) => Number(f.id) === tid)).filter((f) => f !== undefined);
    if (chosen.length !== clean.teacherIds.length) errors.teacherIds = 'أحد الأساتذة المختارين لم يعد في القائمة. حدّث الصفحة.';
    const teacher = clean.teacher || teacherLine(chosen);
    if (!teacher) errors.teacher = 'اكتب اسم الأستاذ، أو اختره من قائمة الأساتذة.';
    const dup = await t.query('select 1 from courses where name = $1 and ($2::bigint is null or id <> $2)', [clean.name, id]);
    if (dup.length) errors.name = 'توجد دورة بهذا الاسم. اختر اسماً آخر.';
    if (Object.keys(errors).length) return { ok: false as const, errors };

    // published keeps the meaning older code gives it («takes registrations»): see migration 0007.
    const values = [
      clean.name, clean.kind, clean.kindLabel, teacher, clean.place, clean.start, clean.schedule, clean.seats, clean.status, clean.note, clean.graduates,
      clean.visible, clean.registrationOpen, clean.featured, clean.visible && clean.registrationOpen,
    ];
    let courseId: number;
    if (id === null) {
      const [row] = await t.query<{ id: string }>(
        `insert into courses (name, kind, description, teacher, place, started_on, schedule, seats, status, note, graduates, visible, registration_open, featured, published, position)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, (select coalesce(max(position), 0) + 1 from courses)) returning id`,
        values
      );
      courseId = Number(row.id);
      await audit(t, adminId, 'course.add', `course:${courseId}`);
    } else {
      const rows = await t.query<{ id: string }>(
        `update courses set name = $2, kind = $3, description = $4, teacher = $5, place = $6, started_on = $7, schedule = $8, seats = $9, status = $10,
           note = $11, graduates = $12, visible = $13, registration_open = $14, featured = $15, published = $16, updated_at = now()
         where id = $1 returning id`,
        [id, ...values]
      );
      if (!rows.length) return { ok: false as const, errors: { form: 'لم تعد هذه الدورة موجودة.' } };
      courseId = id;
      await audit(t, adminId, 'course.edit', `course:${courseId}`);
    }
    await t.query('delete from course_teachers where course_id = $1', [courseId]);
    for (const [i, tid] of clean.teacherIds.entries()) {
      await t.query('insert into course_teachers (course_id, teacher_id, position) values ($1, $2, $3)', [courseId, tid, i + 1]);
    }
    return { ok: true as const, id: courseId };
  });
}

const FLAGS = {
  visible: { column: 'visible', on: 'course.show', off: 'course.hide' },
  registration: { column: 'registration_open', on: 'course.reg_open', off: 'course.reg_close' },
  featured: { column: 'featured', on: 'course.feature', off: 'course.unfeature' },
} as const;
export type CourseFlag = keyof typeof FLAGS;
export const isCourseFlag = (v: string): v is CourseFlag => Object.hasOwn(FLAGS, v);

/** Shows or hides a course, opens or closes its registration, or puts it on the home page. */
export async function setCourseFlag(db: Db, adminId: number, id: number, flag: CourseFlag, on: boolean) {
  const f = FLAGS[flag];
  // On the right of SET, columns are read before the update, so the new value is written in where it changes.
  const visible = flag === 'visible' ? '$2::boolean' : 'visible';
  const registration = flag === 'registration' ? '$2::boolean' : 'registration_open';
  await db.tx(async (t) => {
    const rows = await t.query(
      `update courses set ${f.column} = $2::boolean, published = (${visible} and ${registration}), updated_at = now()
       where id = $1 and ${f.column} <> $2::boolean returning id`,
      [id, on]
    );
    if (rows.length) await audit(t, adminId, on ? f.on : f.off, `course:${id}`);
  });
}

/** Moves a row one place up or down in its list, then renumbers the list so ties cannot build up. */
async function move(t: Db, table: 'courses' | 'teachers', id: number, direction: 'up' | 'down') {
  const order = (await t.query<{ id: string }>(`select id from ${table} order by position nulls last, id`)).map((r) => Number(r.id));
  const from = order.indexOf(id);
  const to = from + (direction === 'up' ? -1 : 1);
  if (from < 0 || to < 0 || to >= order.length) return false;
  [order[from], order[to]] = [order[to], order[from]];
  for (const [i, rowId] of order.entries()) await t.query(`update ${table} set position = $2 where id = $1`, [rowId, i + 1]);
  return true;
}

export async function moveCourse(db: Db, adminId: number, id: number, direction: 'up' | 'down') {
  await db.tx(async (t) => {
    if (await move(t, 'courses', id, direction)) await audit(t, adminId, 'course.move', `course:${id}`, { direction });
  });
}

/** How many registrations, lessons, exams and exam questions hang on a course. Only a course at 0 can be deleted. */
export async function courseUsage(db: Db, id: number) {
  const [use] = await db.query<{ n: number }>(
    `select (select count(*) from registrations where course_id = $1) + (select count(*) from lessons where course_id = $1)
          + (select count(*) from exams where course_id = $1) + (select count(*) from questions where course_id = $1) as n`,
    [id]
  );
  return Number(use.n);
}

/**
 * Deletes a course nobody depends on yet: no registration, lesson or exam. Anything else is hidden instead,
 * so students' records keep their course.
 */
export async function deleteCourse(db: Db, adminId: number, id: number) {
  await db.tx(async (t) => {
    await t.query('select 1 from courses where id = $1 for update', [id]);
    if ((await courseUsage(t, id)) > 0) throw new CourseError('in-use');
    const rows = await t.query('delete from courses where id = $1 returning id', [id]);
    if (rows.length) await audit(t, adminId, 'course.delete', `course:${id}`);
  });
}

// ---------------------------------------------------------------- teachers

export type Teacher = { id: number; name: string; title: string; specialty: string | null; published: boolean; courses: number };

export async function listTeachers(db: Db, { publicOnly = false } = {}): Promise<Teacher[]> {
  const rows = await db.query<{ id: string; name: string; title: string; specialty: string | null; published: boolean; courses: number }>(
    `select t.id, t.name, t.title, t.specialty, t.published, (select count(*)::int from course_teachers ct where ct.teacher_id = t.id) as courses
     from teachers t where (not $1::boolean or t.published) order by t.position, t.id`,
    [publicOnly]
  );
  return rows.map((r) => ({ id: Number(r.id), name: r.name, title: r.title, specialty: r.specialty, published: r.published, courses: r.courses }));
}

export async function saveTeacher(db: Db, adminId: number, id: number | null, input: TeacherInput): Promise<SaveResult> {
  const { errors, clean } = validateTeacher(input);
  if (Object.keys(errors).length) return { ok: false, errors };
  return db.tx(async (t): Promise<SaveResult> => {
    const dup = await t.query('select 1 from teachers where name = $1 and ($2::bigint is null or id <> $2)', [clean.name, id]);
    if (dup.length) return { ok: false as const, errors: { name: 'يوجد أستاذ بهذا الاسم في القائمة.' } };
    if (id === null) {
      const [row] = await t.query<{ id: string }>(
        'insert into teachers (name, title, specialty, published, position) values ($1, $2, $3, $4, (select coalesce(max(position), 0) + 1 from teachers)) returning id',
        [clean.name, clean.title, clean.specialty, clean.published]
      );
      await audit(t, adminId, 'teacher.add', `teacher:${row.id}`);
      return { ok: true as const, id: Number(row.id) };
    }
    const rows = await t.query('update teachers set name = $2, title = $3, specialty = $4, published = $5, updated_at = now() where id = $1 returning id', [
      id, clean.name, clean.title, clean.specialty, clean.published,
    ]);
    if (!rows.length) return { ok: false as const, errors: { form: 'لم يعد هذا الأستاذ في القائمة.' } };
    await audit(t, adminId, 'teacher.edit', `teacher:${id}`);
    return { ok: true as const, id };
  });
}

export async function setTeacherVisible(db: Db, adminId: number, id: number, visible: boolean) {
  await db.tx(async (t) => {
    const rows = await t.query('update teachers set published = $2, updated_at = now() where id = $1 and published <> $2 returning id', [id, visible]);
    if (rows.length) await audit(t, adminId, visible ? 'teacher.show' : 'teacher.hide', `teacher:${id}`);
  });
}

export async function moveTeacher(db: Db, adminId: number, id: number, direction: 'up' | 'down') {
  await db.tx(async (t) => {
    if (await move(t, 'teachers', id, direction)) await audit(t, adminId, 'teacher.move', `teacher:${id}`, { direction });
  });
}

/** Removes a teacher from the list. Their courses keep the teacher line they show; only the link goes. */
export async function deleteTeacher(db: Db, adminId: number, id: number) {
  await db.tx(async (t) => {
    const rows = await t.query('delete from teachers where id = $1 returning id', [id]);
    if (rows.length) await audit(t, adminId, 'teacher.delete', `teacher:${id}`);
  });
}

// ---------------------------------------------------------------- lessons

export type Lesson = { id: number; courseId: number; title: string; kind: LessonKind; body: string | null; mediaUrl: string | null; videoId: string | null; published: boolean };

export async function listLessons(db: Db, courseId: number, { publishedOnly = false } = {}): Promise<Lesson[]> {
  const rows = await db.query<{ id: string; course_id: string; title: string; kind: LessonKind; body: string | null; media_url: string | null; published: boolean }>(
    `select id, course_id, title, kind, body, media_url, published from lessons where course_id = $1 and (not $2::boolean or published) order by position, id`,
    [courseId, publishedOnly]
  );
  return rows.map((r) => ({
    id: Number(r.id), courseId: Number(r.course_id), title: r.title, kind: r.kind, body: r.body, mediaUrl: r.media_url,
    videoId: r.kind === 'video' && r.media_url ? youtubeId(r.media_url) : null, published: r.published,
  }));
}

export async function saveLesson(db: Db, adminId: number, courseId: number, id: number | null, input: LessonInput): Promise<SaveResult> {
  const { errors, clean } = validateLesson(input);
  if (Object.keys(errors).length) return { ok: false, errors };
  return db.tx(async (t): Promise<SaveResult> => {
    // Locking the course row makes two lessons added at once take turns, so they never pick the same position.
    const course = await t.query('select 1 from courses where id = $1 for update', [courseId]);
    if (!course.length) return { ok: false as const, errors: { form: 'لم تعد هذه الدورة موجودة.' } };
    if (id === null) {
      const [row] = await t.query<{ id: string }>(
        `insert into lessons (course_id, title, kind, body, media_url, published, position)
         values ($1, $2, $3, $4, $5, $6, (select coalesce(max(position), 0) + 1 from lessons where course_id = $1)) returning id`,
        [courseId, clean.title, clean.kind, clean.body, clean.mediaUrl, clean.published]
      );
      await audit(t, adminId, 'lesson.add', `lesson:${row.id}`, { course: courseId });
      return { ok: true as const, id: Number(row.id) };
    }
    const rows = await t.query('update lessons set title = $3, kind = $4, body = $5, media_url = $6, published = $7 where id = $1 and course_id = $2 returning id', [
      id, courseId, clean.title, clean.kind, clean.body, clean.mediaUrl, clean.published,
    ]);
    if (!rows.length) return { ok: false as const, errors: { form: 'لم يعد هذا الدرس موجوداً.' } };
    await audit(t, adminId, 'lesson.edit', `lesson:${id}`, { course: courseId });
    return { ok: true as const, id };
  });
}

export async function setLessonPublished(db: Db, adminId: number, courseId: number, id: number, published: boolean) {
  await db.tx(async (t) => {
    const rows = await t.query('update lessons set published = $3 where id = $1 and course_id = $2 and published <> $3 returning id', [id, courseId, published]);
    if (rows.length) await audit(t, adminId, published ? 'lesson.show' : 'lesson.hide', `lesson:${id}`, { course: courseId });
  });
}

/** Lesson positions are unique per course, so the list is first moved out of the way (negative), then renumbered. */
export async function moveLesson(db: Db, adminId: number, courseId: number, id: number, direction: 'up' | 'down') {
  await db.tx(async (t) => {
    await t.query('select 1 from courses where id = $1 for update', [courseId]); // one reorder or addition at a time per course
    const order = (await t.query<{ id: string }>('select id from lessons where course_id = $1 order by position, id', [courseId])).map((r) => Number(r.id));
    const from = order.indexOf(id);
    const to = from + (direction === 'up' ? -1 : 1);
    if (from < 0 || to < 0 || to >= order.length) return;
    [order[from], order[to]] = [order[to], order[from]];
    await t.query('update lessons set position = -position where course_id = $1', [courseId]);
    for (const [i, lessonId] of order.entries()) await t.query('update lessons set position = $2 where id = $1', [lessonId, i + 1]);
    await audit(t, adminId, 'lesson.move', `lesson:${id}`, { course: courseId, direction });
  });
}

/** Deletes a lesson and the students' «done» marks on it. */
export async function deleteLesson(db: Db, adminId: number, courseId: number, id: number) {
  await db.tx(async (t) => {
    const rows = await t.query('delete from lessons where id = $1 and course_id = $2 returning id', [id, courseId]);
    if (rows.length) await audit(t, adminId, 'lesson.delete', `lesson:${id}`, { course: courseId });
  });
}

/** The published lessons of a course, for a student whose registration in it was accepted. Null for anyone else. */
export async function lessonsForStudent(db: Db, studentId: number, courseId: number) {
  const [enrolled] = await db.query<{ name: string; teacher: string }>(
    `select c.name, c.teacher from enrollments e join courses c on c.id = e.course_id where e.student_id = $1 and e.course_id = $2`,
    [studentId, courseId]
  );
  if (!enrolled) return null;
  return { course: enrolled, lessons: await listLessons(db, courseId, { publishedOnly: true }) };
}

// ---------------------------------------------------------------- when the database cannot be read

/**
 * The school record from lib/data.ts in the shape the public pages use, for when the database cannot be read:
 * the site still shows its courses, and every card offers «اسأل» on WhatsApp since nothing can be registered.
 */
export function recordCourses(): Course[] {
  const home = new Set(HOME_COURSES.map((c) => c.name));
  return COURSES.map((c, i) => ({
    id: -(i + 1), name: c.name, kind: c.kind, kindLabel: c.kindLabel, teacher: c.teacher, teacherIds: [], place: c.place, start: c.start,
    schedule: null, seats: null, status: c.status, note: c.note, graduates: c.graduates, visible: true, registrationOpen: false,
    featured: home.has(c.name), accepted: 0, pending: 0, lessons: 0, full: false, canRegister: false,
  }));
}

export function recordTeachers(): Teacher[] {
  return TEACHERS.map((t, i) => ({ id: -(i + 1), name: t.name, title: t.title, specialty: t.specialty, published: true, courses: 0 }));
}
