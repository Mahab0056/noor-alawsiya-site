// The full admin panel on an in-memory PGlite database: courses, teachers, lessons, the site's texts and pictures,
// gallery replacement, the last-admin guard and the audit log. Invented data only (the school's public record aside).
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { createAdmin, getAdmin } from '@/lib/accounts';
import { reviewRequest } from '@/lib/admin';
import { ACTION_LABEL, listAudit } from '@/lib/audit';
import { getContent, saveContentSection } from '@/lib/content';
import { cleanLink, contactOf, CONTENT_SECTIONS, DEFAULT_CONTENT } from '@/lib/content-schema';
import { teacherLine, validateLesson, type CourseInput } from '@/lib/course-rules';
import {
  CourseError,
  deleteCourse,
  deleteLesson,
  deleteTeacher,
  getCourse,
  lessonsForStudent,
  listCourses,
  listLessons,
  listTeachers,
  moveCourse,
  moveLesson,
  moveTeacher,
  saveCourse,
  saveLesson,
  saveTeacher,
  setCourseFlag,
  setLessonPublished,
  setTeacherVisible,
} from '@/lib/courses';
import { COURSES, HOME_COURSES, TEACHERS } from '@/lib/data';
import { resetDbForTests, type Db } from '@/lib/db';
import { addGalleryImage, GalleryError, listGallery, getGalleryImage, MAX_IMAGE_BYTES, replaceGalleryImage } from '@/lib/gallery';
import { listOpenCourses, register, type RegistrationInput } from '@/lib/registration';
import { getSiteImageBytes, listSiteImages, resetSiteImage, setSiteImage, setSiteImageAlt } from '@/lib/site-images';
import { addTeamMember, listTeam, removeTeamMember, TeamError } from '@/lib/team';
import { youtubeEmbedUrl, youtubeId } from '@/lib/youtube';
import { JPEG, PNG, SVG } from './images';

let db: Db;
let adminId: number;

const YEAR = new Date().getFullYear();
const MIGRATIONS = path.join(process.cwd(), 'db', 'migrations');

const code = (p: Promise<unknown>, expected: string) =>
  assert.rejects(p, (e: Error) => (e instanceof GalleryError || e instanceof TeamError || e instanceof CourseError) && e.code === expected, `expected the error code ${expected}`);

const course = (over: Partial<CourseInput> = {}): CourseInput => ({
  name: 'دورة تجريبية', kind: 'tajweed', kindLabel: '', teacher: 'أستاذ تجريبي', teacherIds: [], place: 'جامع تجريبي', start: '١ كانون الثاني ٢٠٢٧',
  schedule: '', seats: '', status: 'open', note: '', graduates: '', visible: true, registrationOpen: true, featured: false,
  ...over,
});

const student = (name: string, phone: string, courseId: number): RegistrationInput => ({
  fullName: name, birthYear: String(YEAR - 30), phone, password: 'password-1', guardianName: '', guardianPhone: '', guardianConsent: false, courseId: String(courseId), answers: {},
});

/** The courses the code before migration 0007 opens for registration: what a rollback would expose. */
const oldCodeOpenCourses = async () => (await db.query<{ name: string }>(`select name from courses where published and status = 'open' order by id`)).map((r) => r.name);

const actions = async (prefix: string) => (await db.query<{ action: string }>(`select action from audit_log where action like $1 order by id`, [`${prefix}.%`])).map((r) => r.action);

before(async () => {
  db = await resetDbForTests();
  adminId = (await createAdmin(db, { name: 'مشرف تجريبي', email: 'panel@example.test' })).adminId;
});
after(async () => {
  await db.close();
});

// ---------------------------------------------------------------- migration 0007

test('migration 0007 copies the school record from lib/data.ts: same courses and teachers, shown, registration closed', async () => {
  const courses = await listCourses(db);
  assert.deepEqual(courses.map((c) => c.name), COURSES.map((c) => c.name));
  for (const [i, c] of COURSES.entries()) {
    const got = courses[i];
    assert.deepEqual(
      [got.kind, got.kindLabel, got.teacher, got.place, got.start, got.status, got.note, got.graduates],
      [c.kind, c.kindLabel, c.teacher, c.place, c.start, c.status, c.note, c.graduates],
      c.name
    );
    assert.equal(got.visible, true);
    assert.equal(got.registrationOpen, false, 'registration waits for an admin to open it');
  }
  assert.deepEqual(await oldCodeOpenCourses(), [], 'the code before 0007 would not open any of them either');
  // The home page shows them in the site order; before, two of them (الإمام الجواد and فاطمة الزهراء) were the other way round.
  assert.deepEqual(courses.filter((c) => c.featured).map((c) => c.name).sort(), HOME_COURSES.map((c) => c.name).sort());
  assert.deepEqual(await listOpenCourses(db), []);

  const teachers = await listTeachers(db);
  assert.deepEqual(teachers.map((t) => [t.name, t.title, t.specialty]), TEACHERS.map((t) => [t.name, t.title, t.specialty]));
  const nameOf = (id: number) => teachers.find((t) => t.id === id)?.name;
  assert.deepEqual(courses.find((c) => c.name === 'دورة أئمة البقيع (ع)')!.teacherIds.map(nameOf), ['أبو غزوان', 'سلام مجيد']);
  assert.deepEqual(courses.find((c) => c.name === 'دورة السيدة نرجس (ع)')!.teacherIds, [], 'a partial name («الأستاذ علاء») is not guessed');
});

test('migration 0007 on a database seeded the old way keeps every course as it was and adds nothing twice', async () => {
  const lite = await PGlite.create('memory://');
  try {
    const files = (await readdir(MIGRATIONS)).filter((f) => f.endsWith('.sql')).sort();
    for (const f of files.filter((f) => f < '0007')) await lite.exec(await readFile(path.join(MIGRATIONS, f), 'utf8'));
    // What `npm run seed` wrote before 0007, plus a course of the school's own.
    for (const c of COURSES) {
      await lite.query('insert into courses (name, kind, description, teacher, place, started_on, status, published) values ($1, $2, $3, $4, $5, $6, $7, true)', [
        c.name, c.kind, c.kindLabel, c.teacher, c.place, c.start, c.status,
      ]);
    }
    await lite.query(`insert into courses (name, kind, teacher, status, published) values ('دورة أضافتها المدرسة', 'nagham', 'أستاذ تجريبي', 'open', false)`);
    const before = (await lite.query<{ id: number; name: string }>('select id, name from courses order by id')).rows;

    await lite.exec(await readFile(path.join(MIGRATIONS, '0007_admin_content.sql'), 'utf8'));

    const rows = (await lite.query<{ id: number; name: string; description: string | null; published: boolean; registration_open: boolean; note: string | null; position: number }>(
      'select id, name, description, published, registration_open, note, position from courses order by position'
    )).rows;
    assert.deepEqual(rows.map((r) => [r.id, r.name]).sort(), before.map((r) => [r.id, r.name]).sort(), 'same rows, same ids, nothing added');
    assert.equal(rows.at(-1)!.name, 'دورة أضافتها المدرسة', 'a course outside the record goes last');
    assert.equal(rows.at(-1)!.published, false, 'its own settings are kept');
    const hasan = rows.find((r) => r.name === 'دورة الحسن المجتبى (ع)')!;
    assert.equal(hasan.note, 'تخرّجت في محفل ١٢ أيلول ٢٠٢٥', 'the new columns are filled from the record');
    assert.equal(hasan.description, 'أحكام التلاوة والتجويد');
    assert.ok(rows.every((r) => r.registration_open), 'courses that could take registrations before still can');
    const visible = (await lite.query<{ name: string; visible: boolean; published: boolean }>('select name, visible, published from courses')).rows;
    assert.ok(visible.every((r) => r.visible === r.published), 'shown on the site exactly as before');
  } finally {
    await lite.close();
  }
});

// ---------------------------------------------------------------- courses

test('a course is validated, added at the end, opened, closed, hidden, moved and deleted, each step in the audit log', async () => {
  const bad = await saveCourse(db, adminId, null, course({ name: ' ', seats: 'كثير', status: 'soon', kind: 'x' }));
  assert.ok(!bad.ok);
  assert.deepEqual(Object.keys(bad.errors).sort(), ['kind', 'name', 'seats', 'status']);
  const dup = await saveCourse(db, adminId, null, course({ name: 'دورة الإمام الجواد (ع)' }));
  assert.ok(!dup.ok && dup.errors.name);

  const [kanani, lami] = (await listTeachers(db)).filter((t) => ['قاسم الكناني', 'ضياء اللامي'].includes(t.name));
  const added = await saveCourse(db, adminId, null, course({ teacher: '', teacherIds: [String(kanani.id), String(lami.id)], seats: '٢', schedule: 'السبت بعد العشاء' }));
  assert.ok(added.ok);
  const c = (await getCourse(db, added.id))!;
  assert.equal(c.teacher, 'الشيخ قاسم الكناني، الأستاذ ضياء اللامي', 'the teacher line is built from the chosen teachers');
  assert.deepEqual([c.seats, c.schedule, c.canRegister], [2, 'السبت بعد العشاء', true]);
  assert.equal((await listCourses(db)).at(-1)!.id, added.id, 'a new course goes last');
  assert.ok((await listOpenCourses(db)).some((o) => o.id === added.id));

  await setCourseFlag(db, adminId, added.id, 'registration', false);
  assert.ok(!(await listOpenCourses(db)).some((o) => o.id === added.id));
  const closed = await register(db, student('طالب الدورة المغلقة', '07701110001', added.id));
  assert.ok(!closed.ok && closed.errors.courseId, 'a closed registration refuses new requests');
  await setCourseFlag(db, adminId, added.id, 'registration', true);

  // Two seats: once two students are accepted, the course is full and the picker leaves it out.
  for (const [i, phone] of ['07701110002', '07701110003'].entries()) {
    const r = await register(db, student(`طالب المقعد ${i + 1}`, phone, added.id));
    assert.ok(r.ok);
    await reviewRequest(db, adminId, r.registrationId, 'accepted', '');
  }
  const full = (await getCourse(db, added.id))!;
  assert.deepEqual([full.accepted, full.full, full.canRegister], [2, true, false]);
  assert.ok(!(await listOpenCourses(db)).some((o) => o.id === added.id));

  await setCourseFlag(db, adminId, added.id, 'visible', false);
  assert.ok(!(await listCourses(db, { publicOnly: true })).some((x) => x.id === added.id), 'a hidden course leaves the public pages');
  assert.equal((await getCourse(db, added.id))!.canRegister, false, 'and cannot be registered for, even with registration open');
  assert.ok((await listCourses(db)).some((x) => x.id === added.id), 'and stays in the panel');

  const order = async () => (await listCourses(db)).map((x) => x.id);
  const was = await order();
  await moveCourse(db, adminId, added.id, 'up');
  const now = await order();
  assert.equal(now.indexOf(added.id), was.indexOf(added.id) - 1);

  const edited = await saveCourse(db, adminId, added.id, course({ name: 'دورة تجريبية معدّلة', teacherIds: [String(lami.id)], teacher: 'الأستاذ ضياء اللامي', visible: false }));
  assert.ok(edited.ok);
  assert.deepEqual((await getCourse(db, added.id))!.teacherIds, [lami.id]);

  await code(deleteCourse(db, adminId, added.id), 'in-use');
  const empty = await saveCourse(db, adminId, null, course({ name: 'دورة للحذف' }));
  assert.ok(empty.ok);
  await deleteCourse(db, adminId, empty.id);
  assert.equal(await getCourse(db, empty.id), null);

  assert.deepEqual(await actions('course'), ['course.add', 'course.reg_close', 'course.reg_open', 'course.hide', 'course.move', 'course.edit', 'course.add', 'course.delete']);
});

test('a flag set to the value it already has changes nothing and logs nothing', async () => {
  const before = (await actions('course')).length;
  const [first] = await listCourses(db);
  await setCourseFlag(db, adminId, first.id, 'visible', true);
  assert.equal((await actions('course')).length, before);
});

// ---------------------------------------------------------------- teachers

test('teachers are added, renamed, hidden from the site, reordered and removed; a course keeps its teacher line', async () => {
  const dup = await saveTeacher(db, adminId, null, { name: 'قاسم الكناني', title: '', specialty: '', published: true });
  assert.ok(!dup.ok && dup.errors.name);
  const t = await saveTeacher(db, adminId, null, { name: '  أستاذ   تجريبي ', title: 'الأستاذ', specialty: 'النغم القرآني', published: true });
  assert.ok(t.ok);
  const listed = await listTeachers(db);
  assert.deepEqual([listed.at(-1)!.id, listed.at(-1)!.name], [t.id, 'أستاذ تجريبي']);
  assert.equal(teacherLine([{ name: 'أستاذ تجريبي', title: 'الأستاذ' }, { name: 'بلا لقب', title: 'قارئ' }]), 'الأستاذ أستاذ تجريبي، بلا لقب');

  assert.ok((await saveTeacher(db, adminId, t.id, { name: 'أستاذ تجريبي ثانٍ', title: 'الشيخ', specialty: '', published: true })).ok);
  await setTeacherVisible(db, adminId, t.id, false);
  assert.ok(!(await listTeachers(db, { publicOnly: true })).some((x) => x.id === t.id));
  await moveTeacher(db, adminId, t.id, 'up');
  assert.equal((await listTeachers(db)).at(-2)!.id, t.id);

  const withTeacher = await saveCourse(db, adminId, null, course({ name: 'دورة أستاذ للحذف', teacher: '', teacherIds: [String(t.id)] }));
  assert.ok(withTeacher.ok);
  await deleteTeacher(db, adminId, t.id);
  const after = (await getCourse(db, withTeacher.id))!;
  assert.deepEqual([after.teacher, after.teacherIds], ['الشيخ أستاذ تجريبي ثانٍ', []]);
  assert.deepEqual(await actions('teacher'), ['teacher.add', 'teacher.edit', 'teacher.hide', 'teacher.move', 'teacher.delete']);
});

// ---------------------------------------------------------------- lessons

test('YouTube links of every usual shape give the video id; the embed uses youtube-nocookie', () => {
  for (const url of ['https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10', 'youtube.com/shorts/dQw4w9WgXcQ', 'https://m.youtube.com/live/dQw4w9WgXcQ', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ']) {
    assert.equal(youtubeId(url), 'dQw4w9WgXcQ', url);
  }
  for (const url of ['https://vimeo.com/123', 'https://evil.example/watch?v=dQw4w9WgXcQ', 'javascript:alert(1)', 'https://youtu.be/short']) assert.equal(youtubeId(url), null, url);
  assert.equal(youtubeEmbedUrl('dQw4w9WgXcQ'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0');
  assert.ok(validateLesson({ title: 'درس', kind: 'pdf', body: '', url: 'http://example.com/a.pdf', published: true }).errors.url, 'a PDF link must be https');
  assert.ok(validateLesson({ title: 'درس', kind: 'text', body: '  ', url: '', published: true }).errors.body);
});

test('lessons are added, edited, hidden, reordered and deleted; only an accepted student sees the published ones', async () => {
  const c = await saveCourse(db, adminId, null, course({ name: 'دورة الدروس' }));
  assert.ok(c.ok);
  const video = await saveLesson(db, adminId, c.id, null, { title: 'الدرس الأول', kind: 'video', body: 'شرح قصير', url: 'https://youtu.be/dQw4w9WgXcQ?si=abc', published: true });
  const text = await saveLesson(db, adminId, c.id, null, { title: 'الدرس الثاني', kind: 'text', body: 'نص الدرس', url: 'https://ignored.example', published: true });
  const pdf = await saveLesson(db, adminId, c.id, null, { title: 'الدرس الثالث', kind: 'pdf', body: '', url: 'https://example.com/lesson.pdf', published: false });
  assert.ok(video.ok && text.ok && pdf.ok);
  let lessons = await listLessons(db, c.id);
  assert.deepEqual(lessons.map((l) => [l.title, l.mediaUrl]), [
    ['الدرس الأول', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
    ['الدرس الثاني', null],
    ['الدرس الثالث', 'https://example.com/lesson.pdf'],
  ]);
  assert.equal(lessons[0].videoId, 'dQw4w9WgXcQ');

  await moveLesson(db, adminId, c.id, pdf.id, 'up');
  await moveLesson(db, adminId, c.id, pdf.id, 'up');
  lessons = await listLessons(db, c.id);
  assert.deepEqual(lessons.map((l) => l.id), [pdf.id, video.id, text.id], 'positions are unique per course, and moving still works');
  assert.ok((await saveLesson(db, adminId, c.id, text.id, { title: 'الدرس الثاني معدّلاً', kind: 'text', body: 'نص جديد', url: '', published: true })).ok);
  const wrongCourse = await saveLesson(db, adminId, c.id + 999, text.id, { title: 'تلاعب', kind: 'text', body: 'نص', url: '', published: true });
  assert.ok(!wrongCourse.ok, 'a lesson is only edited through its own course');

  const r = await register(db, student('طالب الدروس', '07701110010', c.id));
  assert.ok(r.ok);
  assert.equal(await lessonsForStudent(db, r.studentId, c.id), null, 'a pending student sees no lessons');
  await reviewRequest(db, adminId, r.registrationId, 'accepted', '');
  assert.deepEqual((await lessonsForStudent(db, r.studentId, c.id))!.lessons.map((l) => l.id), [video.id, text.id], 'only published lessons');
  await setLessonPublished(db, adminId, c.id, video.id, false);
  assert.deepEqual((await lessonsForStudent(db, r.studentId, c.id))!.lessons.map((l) => l.id), [text.id]);
  await reviewRequest(db, adminId, r.registrationId, 'rejected', '');
  assert.equal(await lessonsForStudent(db, r.studentId, c.id), null, 'a later rejection takes the lessons away');

  await deleteLesson(db, adminId, c.id, pdf.id);
  assert.equal((await listLessons(db, c.id)).length, 2);
  assert.deepEqual(await actions('lesson'), ['lesson.add', 'lesson.add', 'lesson.add', 'lesson.move', 'lesson.move', 'lesson.edit', 'lesson.hide', 'lesson.delete']);
});

// ---------------------------------------------------------------- site content

test('the site texts start as the defaults and an admin changes one section at a time', async () => {
  assert.deepEqual(await getContent(db), DEFAULT_CONTENT);
  const hero = Object.fromEntries(CONTENT_SECTIONS.find((s) => s.id === 'hero')!.fields.map((f) => [f.key, DEFAULT_CONTENT[f.key]]));
  const r = await saveContentSection(db, adminId, 'hero', { ...hero, 'hero.title': '  تعلّم   القرآن معنا  ' });
  assert.ok(r.ok);
  assert.deepEqual(r.changed, ['hero.title']);
  assert.equal((await getContent(db))['hero.title'], 'تعلّم القرآن معنا');
  assert.equal((await db.query('select 1 from site_content')).length, 1, 'only what changed is stored');

  // Back to the default: the row goes, so a later change of the default in the code reaches the site.
  assert.ok((await saveContentSection(db, adminId, 'hero', hero)).ok);
  assert.equal((await db.query('select 1 from site_content')).length, 0);
  const [entry] = await db.query<{ detail: { keys: string[] } }>(`select detail from audit_log where action = 'content.update' order by id desc limit 1`);
  assert.deepEqual(entry.detail.keys, ['hero.title']);

  const required = await saveContentSection(db, adminId, 'hero', { ...hero, 'hero.title': ' ' });
  assert.ok(!required.ok && required.errors['hero.title']);
  assert.ok(!(await saveContentSection(db, adminId, 'nope', {})).ok);
});

test('contact details are checked: Iraqi phone numbers, https links only, and the announcement needs its text', async () => {
  const contact = Object.fromEntries(CONTENT_SECTIONS.find((s) => s.id === 'contact')!.fields.map((f) => [f.key, DEFAULT_CONTENT[f.key]]));
  const bad = await saveContentSection(db, adminId, 'contact', { ...contact, 'contact.phone': '12345', 'contact.facebook': 'javascript:alert(1)', 'contact.map': 'http://maps.example.com' });
  assert.ok(!bad.ok);
  assert.deepEqual(Object.keys(bad.errors).sort(), ['contact.facebook', 'contact.map', 'contact.phone']);
  assert.equal((await db.query('select 1 from site_content')).length, 0, 'nothing is stored when the form has an error');

  const good = await saveContentSection(db, adminId, 'contact', { ...contact, 'contact.whatsapp': '+964 770 123 4567', 'contact.tiktok': 'https://www.tiktok.com/@noor', 'contact.youtube': '' });
  assert.ok(good.ok);
  const info = contactOf(await getContent(db));
  assert.equal(info.whatsapp, 'https://wa.me/9647701234567');
  assert.equal(info.phone, '0770 289 7973');
  assert.deepEqual(info.social.map((s) => s.label), ['فيسبوك', 'إنستغرام', 'تيك توك'], 'an emptied account is not shown');

  const announce = { 'announce.show': 'on', 'announce.text': '', 'announce.link': '/register', 'announce.link_text': 'سجّل', 'strip.note': '' };
  const noText = await saveContentSection(db, adminId, 'announce', announce);
  assert.ok(!noText.ok && noText.errors['announce.text']);
  assert.ok((await saveContentSection(db, adminId, 'announce', { ...announce, 'announce.text': 'بدء التسجيل في دورة جديدة' })).ok);
  const c = await getContent(db);
  assert.deepEqual([c['announce.show'], c['announce.link'], c['strip.note']], ['1', '/register', '']);
  assert.equal(cleanLink('//evil.example'), null);
  assert.equal(cleanLink('/courses#x'), '/courses#x');
  assert.equal(cleanLink('https://user:pass@example.com'), null);
});

// ---------------------------------------------------------------- pictures

test('a site picture is uploaded, replaced with a new address, described, and reset to the original', async () => {
  assert.deepEqual(await listSiteImages(db), {});
  await setSiteImage(db, adminId, 'hero', { bytes: JPEG, width: 1200, height: 1500, alt: '  حلقة   تلاوة ' });
  const first = (await listSiteImages(db)).hero;
  assert.deepEqual([first.alt, first.width, first.height], ['حلقة تلاوة', 1200, 1500]);
  assert.match(first.url, /^\/site-image\/hero\?v=\d+$/);
  assert.equal((await getSiteImageBytes(db, 'hero'))?.mime, 'image/jpeg');

  await setSiteImage(db, adminId, 'hero', { bytes: PNG, width: 800, height: 800, alt: 'صورة جديدة' });
  const second = (await listSiteImages(db)).hero;
  assert.ok(second.version > first.version, 'a replaced picture gets a new address');
  assert.equal((await getSiteImageBytes(db, 'hero'))?.mime, 'image/png');

  await code(setSiteImage(db, adminId, 'about', { bytes: SVG, width: 10, height: 10, alt: '' }), 'bad-type');
  const huge = new Uint8Array(MAX_IMAGE_BYTES + 1);
  huge.set(JPEG);
  await code(setSiteImage(db, adminId, 'about', { bytes: huge, width: 10, height: 10, alt: '' }), 'too-big');
  await assert.rejects(setSiteImage(db, adminId, '../etc', { bytes: JPEG, width: 10, height: 10, alt: '' }));
  assert.equal(await getSiteImageBytes(db, 'nope'), null);

  await setSiteImageAlt(db, adminId, 'hero', 'مصحف في الجامع');
  assert.equal((await listSiteImages(db)).hero.alt, 'مصحف في الجامع');
  await resetSiteImage(db, adminId, 'hero');
  assert.equal((await listSiteImages(db)).hero, undefined);
  assert.deepEqual(await actions('image'), ['image.set', 'image.set', 'image.alt', 'image.reset']);
});

test('replacing a gallery picture keeps its caption and place and gives it a new address', async () => {
  const a = await addGalleryImage(db, adminId, { bytes: JPEG, caption: 'محفل', width: 1600, height: 1200 });
  const b = await addGalleryImage(db, adminId, { bytes: JPEG, caption: 'حلقة', width: 1600, height: 1200 });
  const before = await listGallery(db);
  assert.ok(await replaceGalleryImage(db, adminId, a, { bytes: PNG, width: 900, height: 900 }));
  const after = await listGallery(db);
  assert.deepEqual(after.map((g) => [g.id, g.caption]), before.map((g) => [g.id, g.caption]));
  assert.deepEqual([after[0].width, after[0].height], [900, 900]);
  assert.ok(after[0].version > before[0].version);
  assert.equal(after[1].version, before[1].version, 'the other pictures keep their address');
  assert.equal((await getGalleryImage(db, a))?.mime, 'image/png');
  assert.equal(await replaceGalleryImage(db, adminId, 999999, { bytes: PNG, width: 1, height: 1 }), false);
  await code(replaceGalleryImage(db, adminId, b, { bytes: SVG, width: 1, height: 1 }), 'bad-type');
  assert.deepEqual((await actions('gallery')).filter((x) => x === 'gallery.replace'), ['gallery.replace']);
});

// ---------------------------------------------------------------- audit log

test('the audit log reads as sentences, filters by admin and section, and every action has a label', async () => {
  const other = await addTeamMember(db, adminId, { name: 'مشرف آخر', email: 'other@example.test' });
  assert.equal((await getAdmin(db, other))?.role, 'owner', 'an admin added from the team page is a super admin');
  const theirs = await saveCourse(db, other, null, course({ name: 'دورة المشرف الآخر' }));
  assert.ok(theirs.ok, 'and can manage courses like everyone else');

  const mine = await listAudit(db, { adminId: other });
  assert.deepEqual(mine.map((e) => e.action), ['course.add']);
  assert.deepEqual([mine[0].adminName, mine[0].label, mine[0].targetText, mine[0].href], ['مشرف آخر', 'أضاف دورة', 'دورة المشرف الآخر', `/admin/courses/${theirs.id}`]);

  const team = await listAudit(db, { section: 'team' });
  assert.ok(team.length > 0 && team.every((e) => e.action.startsWith('admin.')));
  const content = await listAudit(db, { section: 'content' });
  assert.ok(content.length > 0 && content.every((e) => e.action.startsWith('content.') || e.action.startsWith('image.')));

  const page = await listAudit(db, { limit: 3 });
  const next = await listAudit(db, { limit: 3, before: page.at(-1)!.id });
  assert.ok(next.every((e) => e.id < page.at(-1)!.id), 'the next page starts after the last entry shown');

  const unlabelled = (await db.query<{ action: string }>('select distinct action from audit_log')).map((r) => r.action).filter((a) => !ACTION_LABEL[a]);
  assert.deepEqual(unlabelled, []);

  await deleteCourse(db, other, theirs.id);
  const gone = (await listAudit(db, { adminId: other })).find((e) => e.action === 'course.add')!;
  assert.deepEqual([gone.targetText, gone.href], ['دورة محذوفة', null]);
});

test('every admin Server Action checks the session itself, and so does every admin page', async () => {
  const files: string[] = [];
  const walk = async (dir: string) => {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) await walk(p);
      else if (e.name === 'actions.ts' || e.name === 'page.tsx') files.push(p);
    }
  };
  await walk(path.join(process.cwd(), 'app', 'admin'));
  const PUBLIC = new Set(['adminLoginAction', 'adminLogoutAction']);
  let checked = 0;
  for (const file of files) {
    const src = await readFile(file, 'utf8');
    if (file.endsWith('actions.ts')) {
      for (const m of src.matchAll(/export async function (\w+)\([^)]*\)[^{]*\{([\s\S]*?)\n\}/g)) {
        if (PUBLIC.has(m[1])) continue;
        assert.match(m[2], /await requireAdmin\(\)/, `${path.relative(process.cwd(), file)}: ${m[1]} must call requireAdmin()`);
        checked++;
      }
    } else if (!file.includes(`${path.sep}login${path.sep}`)) {
      assert.match(src, /await requireAdmin\(\)/, `${path.relative(process.cwd(), file)} must call requireAdmin()`);
    }
  }
  assert.ok(checked >= 20, `found ${checked} admin actions`);
});

// ---------------------------------------------------------------- the last admin

test('the last admin cannot be removed, and an admin who was just removed cannot remove anyone', async () => {
  const a = await addTeamMember(db, adminId, { name: 'مشرف أ', email: 'a@example.test' });
  const b = await addTeamMember(db, adminId, { name: 'مشرف ب', email: 'b@example.test' });
  await db.query('delete from admins where id not in ($1, $2)', [a, b]); // just these two left
  await removeTeamMember(db, b, a);
  // A's request arrives a moment later, from a session that was valid when it started.
  await code(removeTeamMember(db, a, b), 'gone');
  assert.deepEqual((await listTeam(db)).map((m) => m.id), [b]);
  await code(removeTeamMember(db, b, b), 'self');
  await code(removeTeamMember(db, b, 999999), 'last');
  await code(removeTeamMember(db, 999999, b), 'gone');
  assert.equal((await listTeam(db)).length, 1, 'the panel always keeps one admin');
});
