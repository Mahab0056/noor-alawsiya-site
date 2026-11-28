// Rollback safety, the public site without a database, and the hidden data in uploaded pictures. PGlite, invented data.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createAdmin } from '@/lib/accounts';
import { getRequest, overviewCounts, reviewRequest } from '@/lib/admin';
import { saveContentSection } from '@/lib/content';
import { CONTENT_SECTIONS, DEFAULT_CONTENT } from '@/lib/content-schema';
import { LIMITS, teacherLine, type CourseInput } from '@/lib/course-rules';
import { isCourseFlag, listCourses, recordCourses, recordTeachers, saveCourse, setCourseFlag } from '@/lib/courses';
import { COURSES, TEACHERS } from '@/lib/data';
import { resetDbForTests, type Db } from '@/lib/db';
import { orFallback } from '@/lib/fallback';
import { addGalleryImage, checkImage, GalleryError, getGalleryImage, replaceGalleryImage } from '@/lib/gallery';
import { stripMetadata } from '@/lib/image-meta';
import { register } from '@/lib/registration';
import { getSiteImageBytes, setSiteImage } from '@/lib/site-images';
import { contains, JFIF_SEGMENT, jpeg, jpegComment, jpegExif, jpegIcc, jpegXmp, png, pngChunk, pngText, VP8, vp8x, webp, webpChunk } from './images';

let db: Db;
let adminId: number;

before(async () => {
  db = await resetDbForTests();
  adminId = (await createAdmin(db, { name: 'مشرف تجريبي', email: 'hardening@example.test' })).adminId;
});
after(async () => {
  await db.close();
});

const course = (over: Partial<CourseInput> = {}): CourseInput => ({
  name: 'دورة تجريبية', kind: 'tajweed', kindLabel: '', teacher: 'أستاذ تجريبي', teacherIds: [], place: '', start: '', schedule: '', seats: '',
  status: 'open', note: '', graduates: '', visible: true, registrationOpen: true, featured: false,
  ...over,
});

/** What the code before migration 0007 opens for registration: a rollback, or an old instance during a deploy. */
const oldCodeOpen = async () => (await db.query<{ name: string }>(`select name from courses where published and status = 'open' order by id`)).map((r) => r.name);

// ---------------------------------------------------------------- 1. rollback

test('older code never opens registration on a course the panel keeps closed or hidden', async () => {
  assert.deepEqual(await oldCodeOpen(), [], 'right after the migration: nothing');
  const [first] = await listCourses(db);
  await setCourseFlag(db, adminId, first.id, 'registration', true);
  assert.deepEqual(await oldCodeOpen(), [first.name], 'opened in the panel: open for older code too');
  await setCourseFlag(db, adminId, first.id, 'visible', false);
  assert.deepEqual(await oldCodeOpen(), [], 'hidden in the panel: closed for older code');
  await setCourseFlag(db, adminId, first.id, 'visible', true);
  await setCourseFlag(db, adminId, first.id, 'registration', false);
  assert.deepEqual(await oldCodeOpen(), []);

  const closed = await saveCourse(db, adminId, null, course({ name: 'دورة مغلقة', registrationOpen: false }));
  const hidden = await saveCourse(db, adminId, null, course({ name: 'دورة مخفية', visible: false }));
  const open = await saveCourse(db, adminId, null, course({ name: 'دورة مفتوحة' }));
  assert.ok(closed.ok && hidden.ok && open.ok);
  assert.deepEqual(await oldCodeOpen(), ['دورة مفتوحة']);
  assert.ok((await saveCourse(db, adminId, open.id, course({ name: 'دورة مفتوحة', registrationOpen: false }))).ok);
  assert.deepEqual(await oldCodeOpen(), []);
});

test('course flags are looked up as own keys only', () => {
  assert.equal(isCourseFlag('visible'), true);
  assert.equal(isCourseFlag('registration'), true);
  assert.equal(isCourseFlag('toString'), false);
  assert.equal(isCourseFlag('__proto__'), false);
  assert.equal(isCourseFlag('published'), false);
});

// ---------------------------------------------------------------- 2. no database

test('when the database cannot be read, the public pages get the built-in copy and the error is logged', async () => {
  const logged: unknown[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => void logged.push(args);
  try {
    const content = await orFallback('the site texts', async () => Promise.reject(new Error('connect ECONNREFUSED')), () => ({ ...DEFAULT_CONTENT }));
    assert.deepEqual(content, DEFAULT_CONTENT);
    assert.equal(logged.length, 1);
    assert.equal(await orFallback('x', async () => 7, () => 0), 7, 'a working read is returned as it is');
  } finally {
    console.error = original;
  }
  const record = recordCourses();
  assert.deepEqual(record.map((c) => c.name), COURSES.map((c) => c.name));
  assert.ok(record.every((c) => !c.canRegister && c.visible), 'shown, but nothing can be registered for without the database');
  assert.deepEqual(recordTeachers().map((t) => t.name), TEACHERS.map((t) => t.name));
});

// ---------------------------------------------------------------- 3. nits around courses

test('the teacher line built from many teachers stays within its limit', () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ name: `أستاذ تجريبي باسم طويل جداً رقم ${i + 1}`, title: 'الأستاذ' }));
  const line = teacherLine(many);
  assert.ok(line.length <= LIMITS.teacher, `${line.length} characters`);
  assert.ok(line.startsWith('الأستاذ أستاذ تجريبي باسم طويل جداً رقم 1، '), 'whole names, from the first');
  assert.ok(!line.endsWith('، '));
});

test('a full course: not counted as open on the panel home, and the request page warns before accepting more', async () => {
  const before = (await overviewCounts(db)).registrationOpen;
  const c = await saveCourse(db, adminId, null, course({ name: 'دورة بمقعد واحد', seats: '1' }));
  assert.ok(c.ok);
  assert.equal((await overviewCounts(db)).registrationOpen, before + 1);
  const year = new Date().getFullYear();
  const input = (name: string, phone: string) => ({ fullName: name, birthYear: String(year - 30), phone, password: 'password-1', guardianName: '', guardianPhone: '', guardianConsent: false, courseId: String(c.id), answers: {} });
  const first = await register(db, input('طالب المقعد الأول', '07702220001'));
  const second = await register(db, input('طالب المقعد الثاني', '07702220002'));
  assert.ok(first.ok && second.ok);
  await reviewRequest(db, adminId, first.registrationId, 'accepted', '');
  assert.equal((await overviewCounts(db)).registrationOpen, before, 'a full course is not «open» any more');
  const waiting = (await getRequest(db, second.registrationId))!;
  assert.deepEqual([waiting.courseSeats, waiting.courseAccepted], [1, 1]);
});

test('a saved text section comes back cleaned, for the form to show what was stored', async () => {
  const contact = Object.fromEntries(CONTENT_SECTIONS.find((s) => s.id === 'contact')!.fields.map((f) => [f.key, DEFAULT_CONTENT[f.key]]));
  const r = await saveContentSection(db, adminId, 'contact', { ...contact, 'contact.whatsapp': '+964 770 333 4444', 'contact.address': '  بغداد   ·  البلديات ' });
  assert.ok(r.ok);
  assert.equal(r.values['contact.whatsapp'], '07703334444');
  assert.equal(r.values['contact.address'], 'بغداد · البلديات');
});

test('the default texts do not say registration is open', () => {
  for (const key of ['strip.note', 'cta.title', 'cta.text']) assert.doesNotMatch(DEFAULT_CONTENT[key], /التسجيل مفتوح/, key);
});

// ---------------------------------------------------------------- 4. hidden data in pictures

test('Exif, XMP, comments and a trailer are removed from a JPEG; the colour profile and the image stay', () => {
  const dirty = jpeg([JFIF_SEGMENT, jpegExif('GPSLatitude 33.3128 GPSLongitude 44.3615 Make=Phone'), jpegXmp('<x:xmpmeta>Author</x:xmpmeta>'), jpegComment('secret note'), jpegIcc()], [...Buffer.from('TRAILER GPS')]);
  const clean = stripMetadata(dirty, 'image/jpeg')!;
  for (const leak of ['Exif', 'GPS', 'xmpmeta', 'secret', 'TRAILER']) assert.ok(!contains(clean, leak), leak);
  assert.ok(contains(clean, 'JFIF') && contains(clean, 'ICC_PROFILE'));
  assert.deepEqual(Array.from(clean), Array.from(jpeg([JFIF_SEGMENT, jpegIcc()])), 'exactly the clean file, image data untouched');
  assert.equal(stripMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00]), 'image/jpeg'), null, 'a broken file is refused, not stored');
});

test('PNG text, eXIf and tIME chunks and WebP EXIF and XMP chunks are removed', () => {
  const dirtyPng = png([pngText('Comment', 'GPS 33.3,44.3'), pngChunk('eXIf', [...Buffer.from('MM GPS')]), pngChunk('tIME', [7, 234, 11, 28, 10, 0, 0])], [...Buffer.from('after-end GPS')]);
  const cleanPng = stripMetadata(dirtyPng, 'image/png')!;
  assert.ok(!contains(cleanPng, 'GPS') && !contains(cleanPng, 'tIME'));
  assert.deepEqual(Array.from(cleanPng), Array.from(png()));

  const dirtyWebp = webp([vp8x(0x0c | 0x10), VP8, webpChunk('EXIF', [...Buffer.from('MM GPS!')]), webpChunk('XMP ', [...Buffer.from('<xmp>GPS</xmp>')])]);
  const cleanWebp = stripMetadata(dirtyWebp, 'image/webp')!;
  assert.ok(!contains(cleanWebp, 'GPS') && !contains(cleanWebp, 'EXIF') && !contains(cleanWebp, 'XMP '));
  assert.deepEqual(Array.from(cleanWebp), Array.from(webp([vp8x(0x10), VP8])), 'the header no longer announces Exif or XMP, and the RIFF size is right');
});

test('every upload path stores the picture without its hidden data', async () => {
  const dirty = jpeg([JFIF_SEGMENT, jpegExif('GPSLatitude 33.3128')]);
  assert.ok(!contains(checkImage({ bytes: dirty, width: 10, height: 10 }).bytes, 'GPS'));

  const id = await addGalleryImage(db, adminId, { bytes: dirty, caption: '', width: 10, height: 10 });
  assert.ok(!contains((await getGalleryImage(db, id))!.bytes, 'GPS'), 'gallery add');
  await replaceGalleryImage(db, adminId, id, { bytes: jpeg([JFIF_SEGMENT, jpegExif('GPS replaced')]), width: 10, height: 10 });
  assert.ok(!contains((await getGalleryImage(db, id))!.bytes, 'GPS'), 'gallery replace');
  await setSiteImage(db, adminId, 'hero', { bytes: dirty, width: 10, height: 10, alt: '' });
  assert.ok(!contains((await getSiteImageBytes(db, 'hero'))!.bytes, 'GPS'), 'site picture');

  const [entry] = await db.query<{ detail: { bytes: number } }>(`select detail from audit_log where action = 'image.set' order by id desc limit 1`);
  assert.equal(entry.detail.bytes, jpeg([JFIF_SEGMENT]).length, 'the log records the size actually stored');
  await assert.rejects(addGalleryImage(db, adminId, { bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 9, 1]), caption: '', width: 1, height: 1 }), (e: Error) => e instanceof GalleryError && e.code === 'bad-type');
});
