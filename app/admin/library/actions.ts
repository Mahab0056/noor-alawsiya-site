'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FieldErrors } from '@/lib/course-rules';
import { getDb } from '@/lib/db';
import { checked, direction, idOf, text } from '@/lib/form-data';
import { deleteItem, moveCollection, moveItem, saveCollection, saveItem, setCollectionPublished, setItemPublished } from '@/lib/library';
import { requireAdmin } from '@/lib/session';

// Every action below checks the admin session itself. A Server Action is a public endpoint.
// After a change the whole site is revalidated, so /library, the home page and this panel show it on the next view.

const siteChanged = () => revalidatePath('/', 'layout');

export type LibraryFormState = { errors?: FieldErrors; saved: number } | undefined;

/** Adds a collection (no id in the form) or saves one. A new collection opens its own page, to add its videos. */
export async function saveCollectionAction(prev: LibraryFormState, form: FormData): Promise<LibraryFormState> {
  const admin = await requireAdmin();
  const id = idOf(form);
  const result = await saveCollection(await getDb(), admin.id, id, {
    title: text(form, 'title', 400),
    slug: text(form, 'slug', 200),
    description: text(form, 'description', 1200),
    credit: text(form, 'credit', 600),
    partsTotal: text(form, 'partsTotal', 20),
    published: checked(form, 'published'),
  });
  if (!result.ok) return { errors: result.errors, saved: prev?.saved ?? 0 };
  siteChanged();
  if (id === null) redirect(`/admin/library/${result.id}?added=1`);
  return { saved: (prev?.saved ?? 0) + 1 };
}

export async function collectionPublishAction(form: FormData) {
  const admin = await requireAdmin();
  const id = idOf(form);
  if (id) await setCollectionPublished(await getDb(), admin.id, id, text(form, 'on', 2) === '1');
  siteChanged();
}

export async function moveCollectionAction(form: FormData) {
  const admin = await requireAdmin();
  const id = idOf(form);
  const dir = direction(form);
  if (id && dir) await moveCollection(await getDb(), admin.id, id, dir);
  siteChanged();
}

export async function saveItemAction(prev: LibraryFormState, form: FormData): Promise<LibraryFormState> {
  const admin = await requireAdmin();
  const collectionId = idOf(form, 'collectionId');
  if (!collectionId) return { errors: { form: 'المجموعة غير معروفة.' }, saved: prev?.saved ?? 0 };
  const result = await saveItem(await getDb(), admin.id, collectionId, idOf(form), {
    video: text(form, 'video', 1000),
    title: text(form, 'title', 400),
    part: text(form, 'part', 20),
    published: checked(form, 'published'),
  });
  if (!result.ok) return { errors: result.errors, saved: prev?.saved ?? 0 };
  siteChanged();
  return { saved: (prev?.saved ?? 0) + 1 };
}

export async function itemPublishAction(form: FormData) {
  const admin = await requireAdmin();
  const collectionId = idOf(form, 'collectionId');
  const id = idOf(form);
  if (collectionId && id) await setItemPublished(await getDb(), admin.id, collectionId, id, text(form, 'on', 2) === '1');
  siteChanged();
}

export async function moveItemAction(form: FormData) {
  const admin = await requireAdmin();
  const collectionId = idOf(form, 'collectionId');
  const id = idOf(form);
  const dir = direction(form);
  if (collectionId && id && dir) await moveItem(await getDb(), admin.id, collectionId, id, dir);
  siteChanged();
}

export async function deleteItemAction(form: FormData) {
  const admin = await requireAdmin();
  const collectionId = idOf(form, 'collectionId');
  const id = idOf(form);
  if (collectionId && id) await deleteItem(await getDb(), admin.id, collectionId, id);
  siteChanged();
}
