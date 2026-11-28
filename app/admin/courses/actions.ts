'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { CourseInput, FieldErrors } from '@/lib/course-rules';
import {
  CourseError,
  deleteCourse,
  deleteLesson,
  deleteTeacher,
  isCourseFlag,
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
import { getDb } from '@/lib/db';
import { all, checked, direction, idOf, text } from '@/lib/form-data';
import { requireAdmin } from '@/lib/session';

// Every action below checks the admin session itself. A Server Action is a public endpoint.
// After a change the whole site is revalidated, so the public pages and this panel show it on the next view.

const siteChanged = () => revalidatePath('/', 'layout');

export type FormState = { errors?: FieldErrors; saved: number } | undefined;

const courseInput = (form: FormData): CourseInput => ({
  name: text(form, 'name', 400),
  kind: text(form, 'kind', 20),
  kindLabel: text(form, 'kindLabel', 400),
  teacher: text(form, 'teacher', 600),
  teacherIds: all(form, 'teacherIds'),
  place: text(form, 'place', 600),
  start: text(form, 'start', 200),
  schedule: text(form, 'schedule', 600),
  seats: text(form, 'seats', 20),
  status: text(form, 'status', 20),
  note: text(form, 'note', 600),
  graduates: text(form, 'graduates', 200),
  published: checked(form, 'published'),
  registrationOpen: checked(form, 'registrationOpen'),
  featured: checked(form, 'featured'),
});

/** Adds a course (no id in the form) or saves an existing one. A new course opens its own page. */
export async function saveCourseAction(prev: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const id = idOf(form);
  const result = await saveCourse(await getDb(), admin.id, id, courseInput(form));
  if (!result.ok) return { errors: result.errors, saved: prev?.saved ?? 0 };
  siteChanged();
  if (id === null) redirect(`/admin/courses/${result.id}?added=1`);
  return { saved: (prev?.saved ?? 0) + 1 };
}

export async function courseFlagAction(form: FormData) {
  const admin = await requireAdmin();
  const id = idOf(form);
  const flag = text(form, 'flag', 20);
  if (id && isCourseFlag(flag)) await setCourseFlag(await getDb(), admin.id, id, flag, text(form, 'on', 2) === '1');
  siteChanged();
}

export async function moveCourseAction(form: FormData) {
  const admin = await requireAdmin();
  const id = idOf(form);
  const dir = direction(form);
  if (id && dir) await moveCourse(await getDb(), admin.id, id, dir);
  siteChanged();
}

export async function deleteCourseAction(form: FormData) {
  const admin = await requireAdmin();
  const id = idOf(form);
  if (!id) redirect('/admin/courses');
  try {
    await deleteCourse(await getDb(), admin.id, id);
  } catch (e) {
    if (e instanceof CourseError) redirect(`/admin/courses/${id}?error=in-use#danger`);
    throw e;
  }
  siteChanged();
  redirect('/admin/courses?deleted=1');
}

// ---------------------------------------------------------------- teachers

export async function saveTeacherAction(prev: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const result = await saveTeacher(await getDb(), admin.id, idOf(form), {
    name: text(form, 'name', 400),
    title: text(form, 'title', 400),
    specialty: text(form, 'specialty', 400),
    published: checked(form, 'published'),
  });
  if (!result.ok) return { errors: result.errors, saved: prev?.saved ?? 0 };
  siteChanged();
  return { saved: (prev?.saved ?? 0) + 1 };
}

export async function teacherVisibleAction(form: FormData) {
  const admin = await requireAdmin();
  const id = idOf(form);
  if (id) await setTeacherVisible(await getDb(), admin.id, id, text(form, 'on', 2) === '1');
  siteChanged();
}

export async function moveTeacherAction(form: FormData) {
  const admin = await requireAdmin();
  const id = idOf(form);
  const dir = direction(form);
  if (id && dir) await moveTeacher(await getDb(), admin.id, id, dir);
  siteChanged();
}

export async function deleteTeacherAction(form: FormData) {
  const admin = await requireAdmin();
  const id = idOf(form);
  if (id) await deleteTeacher(await getDb(), admin.id, id);
  siteChanged();
}

// ---------------------------------------------------------------- lessons

export async function saveLessonAction(prev: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const courseId = idOf(form, 'courseId');
  if (!courseId) return { errors: { form: 'الدورة غير معروفة.' }, saved: prev?.saved ?? 0 };
  const result = await saveLesson(await getDb(), admin.id, courseId, idOf(form), {
    title: text(form, 'title', 400),
    kind: text(form, 'kind', 10),
    body: text(form, 'body', 12000),
    url: text(form, 'url', 1000),
    published: checked(form, 'published'),
  });
  if (!result.ok) return { errors: result.errors, saved: prev?.saved ?? 0 };
  siteChanged();
  return { saved: (prev?.saved ?? 0) + 1 };
}

export async function lessonPublishAction(form: FormData) {
  const admin = await requireAdmin();
  const courseId = idOf(form, 'courseId');
  const id = idOf(form);
  if (courseId && id) await setLessonPublished(await getDb(), admin.id, courseId, id, text(form, 'on', 2) === '1');
  siteChanged();
}

export async function moveLessonAction(form: FormData) {
  const admin = await requireAdmin();
  const courseId = idOf(form, 'courseId');
  const id = idOf(form);
  const dir = direction(form);
  if (courseId && id && dir) await moveLesson(await getDb(), admin.id, courseId, id, dir);
  siteChanged();
}

export async function deleteLessonAction(form: FormData) {
  const admin = await requireAdmin();
  const courseId = idOf(form, 'courseId');
  const id = idOf(form);
  if (courseId && id) await deleteLesson(await getDb(), admin.id, courseId, id);
  siteChanged();
}
