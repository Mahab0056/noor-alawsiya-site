'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDb } from '@/lib/db';
import {
  createForm,
  deleteForm,
  deleteItem,
  deleteResponse,
  duplicateForm,
  FormError,
  gradeResponse,
  moveItem,
  resetAttempt,
  saveItem,
  setFormOpen,
  setInviteSent,
  updateFormSettings,
} from '@/lib/forms';
import { FORM_MESSAGE } from '@/lib/forms-messages';
import { FORM_KINDS, ITEM_KINDS, validateSettings, type FieldErrors, type FormKind, type ItemKind } from '@/lib/forms-rules';
import { requireAdmin } from '@/lib/session';

// Every action below checks the admin session itself. A Server Action is a public endpoint.

const text = (form: FormData, name: string, max = 4000) => {
  const v = form.get(name);
  return typeof v === 'string' ? v.slice(0, max) : '';
};
const num = (form: FormData, name: string) => {
  const n = Number(text(form, name, 20));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};
const on = (form: FormData, name: string) => form.get(name) === 'on';


const messageOf = (e: FormError) => (e.code === 'invalid' && e.message !== 'invalid' ? e.message : FORM_MESSAGE[e.code]);

// ---------------------------------------------------------------- forms

export type CreateState = { error?: string } | undefined;

export async function createFormAction(_prev: CreateState, form: FormData): Promise<CreateState> {
  const admin = await requireAdmin();
  const kind = FORM_KINDS.find((k) => k === text(form, 'kind'));
  if (!kind) return { error: 'اختر نوع النموذج.' };
  let id: number;
  try {
    id = await createForm(await getDb(), admin.id, { kind, title: text(form, 'title', 200) });
  } catch (e) {
    if (e instanceof FormError) return { error: messageOf(e) };
    throw e;
  }
  redirect(`/admin/forms/${id}?new=1`);
}

export type SettingsState = { errors?: FieldErrors; error?: string; saved: number } | undefined;

export async function saveSettingsAction(prev: SettingsState, form: FormData): Promise<SettingsState> {
  const admin = await requireAdmin();
  const saved = prev?.saved ?? 0;
  const formId = num(form, 'formId');
  if (!formId) return { error: FORM_MESSAGE['not-found'], saved };
  const course = text(form, 'courseId', 20);
  const { errors, clean } = validateSettings({
    kind: (FORM_KINDS.find((k) => k === text(form, 'kind')) ?? 'survey') as FormKind,
    title: text(form, 'title', 200),
    description: text(form, 'description', 2000),
    courseId: course ? num(form, 'courseId') : null,
    opensAt: text(form, 'opensAt', 30),
    closesAt: text(form, 'closesAt', 30),
    onePerPhone: on(form, 'onePerPhone'),
    anonymous: on(form, 'anonymous'),
    passPercent: text(form, 'passPercent', 10),
    timeLimit: text(form, 'timeLimit', 10),
    showScore: on(form, 'showScore'),
    showAnswers: on(form, 'showAnswers'),
  });
  if (course && clean.courseId === null) errors.courseId = FORM_MESSAGE.course;
  if (Object.keys(errors).length) return { errors, saved };
  try {
    await updateFormSettings(await getDb(), admin.id, formId, clean);
  } catch (e) {
    if (e instanceof FormError) return { error: messageOf(e), saved };
    throw e;
  }
  refresh();
  return { saved: saved + 1 };
}

/** Opens or closes the form. A refusal comes back to the page as ?e=<code>. */
export async function toggleOpenAction(form: FormData) {
  const admin = await requireAdmin();
  const formId = num(form, 'formId');
  const back = text(form, 'back', 20) === 'send' ? 'send' : text(form, 'back', 20) === 'results' ? 'results' : '';
  if (!formId) redirect('/admin/forms');
  try {
    await setFormOpen(await getDb(), admin.id, formId, text(form, 'open') === '1');
  } catch (e) {
    if (e instanceof FormError) redirect(`/admin/forms/${formId}${back ? `/${back}` : ''}?e=${e.code}`);
    throw e;
  }
  refresh();
}

export async function duplicateFormAction(form: FormData) {
  const admin = await requireAdmin();
  const formId = num(form, 'formId');
  if (!formId) redirect('/admin/forms');
  let copy: number;
  try {
    copy = await duplicateForm(await getDb(), admin.id, formId);
  } catch (e) {
    if (e instanceof FormError) redirect(`/admin/forms/${formId}?e=${e.code}`);
    throw e;
  }
  redirect(`/admin/forms/${copy}?copied=1`);
}

export async function deleteFormAction(form: FormData) {
  const admin = await requireAdmin();
  const formId = num(form, 'formId');
  if (!formId) redirect('/admin/forms');
  try {
    await deleteForm(await getDb(), admin.id, formId);
  } catch (e) {
    if (e instanceof FormError) redirect(`/admin/forms/${formId}?e=${e.code}`);
    throw e;
  }
  redirect('/admin/forms?deleted=1');
}

// ---------------------------------------------------------------- questions

export type ItemState = { error?: string; saved: number } | undefined;

export async function saveItemAction(prev: ItemState, form: FormData): Promise<ItemState> {
  const admin = await requireAdmin();
  const saved = prev?.saved ?? 0;
  const formId = num(form, 'formId');
  const itemId = num(form, 'itemId');
  const kind = ITEM_KINDS.find((k) => k === text(form, 'kind')) as ItemKind | undefined;
  if (!formId) return { error: FORM_MESSAGE['not-found'], saved };
  if (!kind) return { error: 'اختر نوع السؤال.', saved };
  const points = text(form, 'points', 10).trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  try {
    await saveItem(await getDb(), admin.id, formId, itemId, {
      kind,
      label: text(form, 'label', 400),
      options: text(form, 'options', 3000).split(/\r?\n/).slice(0, 40),
      required: on(form, 'required'),
      correct: form.getAll('correct').filter((v): v is string => typeof v === 'string').slice(0, 20).map((v) => v.slice(0, 200)),
      points: points === '' ? 0 : Number(points),
    });
  } catch (e) {
    if (e instanceof FormError) return { error: messageOf(e), saved };
    throw e;
  }
  if (itemId) redirect(`/admin/forms/${formId}?saved=1#items`); // close the editor and show the list
  refresh();
  return { saved: saved + 1 };
}

export async function moveItemAction(form: FormData) {
  const admin = await requireAdmin();
  const formId = num(form, 'formId');
  const itemId = num(form, 'id');
  const direction = text(form, 'direction');
  if (formId && itemId && (direction === 'up' || direction === 'down')) await moveItem(await getDb(), admin.id, formId, itemId, direction);
  refresh();
}

export async function deleteItemAction(form: FormData) {
  const admin = await requireAdmin();
  const formId = num(form, 'formId');
  const itemId = num(form, 'id');
  if (!formId || !itemId) redirect('/admin/forms');
  try {
    await deleteItem(await getDb(), admin.id, formId, itemId);
  } catch (e) {
    if (e instanceof FormError) redirect(`/admin/forms/${formId}?e=${e.code}#items`);
    throw e;
  }
  redirect(`/admin/forms/${formId}#items`);
}

// ---------------------------------------------------------------- sending

export async function inviteAction(form: FormData) {
  const admin = await requireAdmin();
  const formId = num(form, 'formId');
  const studentId = num(form, 'studentId');
  if (!formId || !studentId) redirect('/admin/forms');
  try {
    await setInviteSent(await getDb(), admin.id, formId, studentId, text(form, 'sent') === '1');
  } catch (e) {
    if (e instanceof FormError) redirect(`/admin/forms/${formId}/send?e=${e.code}`);
    throw e;
  }
  refresh();
}

// ---------------------------------------------------------------- results

export async function gradeAction(form: FormData) {
  const admin = await requireAdmin();
  const formId = num(form, 'formId');
  const responseId = num(form, 'responseId');
  if (!formId || !responseId) redirect('/admin/forms');
  const grades = new Map<number, number | null>();
  for (const key of new Set(form.keys())) {
    const m = /^g(\d{1,15})$/.exec(key);
    if (!m) continue;
    const raw = text(form, key, 10).trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    grades.set(Number(m[1]), raw === '' ? null : Number(raw));
    if (grades.size >= 60) break;
  }
  try {
    await gradeResponse(await getDb(), admin.id, formId, responseId, grades);
  } catch (e) {
    if (e instanceof FormError) redirect(`/admin/forms/${formId}/results?r=${responseId}&e=${e.code}#response`);
    throw e;
  }
  redirect(`/admin/forms/${formId}/results?r=${responseId}&graded=1#response`);
}

export async function resetAttemptAction(form: FormData) {
  const admin = await requireAdmin();
  const formId = num(form, 'formId');
  const responseId = num(form, 'responseId');
  if (!formId || !responseId) redirect('/admin/forms');
  await resetAttempt(await getDb(), admin.id, formId, responseId);
  redirect(`/admin/forms/${formId}/results?reset=1`);
}

export async function deleteResponseAction(form: FormData) {
  const admin = await requireAdmin();
  const formId = num(form, 'formId');
  const responseId = num(form, 'responseId');
  if (!formId || !responseId) redirect('/admin/forms');
  await deleteResponse(await getDb(), admin.id, formId, responseId);
  redirect(`/admin/forms/${formId}/results?removed=1`);
}
