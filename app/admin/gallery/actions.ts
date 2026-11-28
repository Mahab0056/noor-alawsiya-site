'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@/lib/db';
import { addGalleryImage, deleteGalleryImage, GalleryError, MAX_IMAGE_BYTES, moveGalleryImage, replaceGalleryImage, setGalleryCaption } from '@/lib/gallery';
import { requireAdmin } from '@/lib/session';

// Every action below checks the admin session itself. A Server Action is a public endpoint.
// After a change the whole site is revalidated, so the home page and this panel show it on the next view.

const siteChanged = () => revalidatePath('/', 'layout');

const text = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === 'string' ? v.slice(0, 2000) : '';
};
const id = (form: FormData) => {
  const n = Number(text(form, 'id'));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

const MESSAGE: Record<GalleryError['code'], string> = {
  empty: 'اختر صورة أولاً.',
  'too-big': 'الصورة أكبر من ٥ ميغابايت. اختر صورة أصغر.',
  'bad-type': 'نوع الملف غير مقبول. المقبول: JPG أو PNG أو WebP.',
  full: 'المعرض ممتلئ. احذف صورة قديمة ثم أضف الجديدة.',
  caption: 'الوصف طويل جداً (١٤٠ حرفاً على الأكثر).',
};

export type GalleryState = { error?: string; saved: number } | undefined;

/** The uploaded picture, already shrunk by the browser, with the size it reported. */
async function picture(form: FormData) {
  const file = form.get('image');
  if (!(file instanceof File) || file.size === 0) throw new GalleryError('empty');
  if (file.size > MAX_IMAGE_BYTES) throw new GalleryError('too-big');
  return { bytes: new Uint8Array(await file.arrayBuffer()), width: Number(text(form, 'width')), height: Number(text(form, 'height')) };
}

export async function addImageAction(prev: GalleryState, form: FormData): Promise<GalleryState> {
  const admin = await requireAdmin();
  const saved = prev?.saved ?? 0;
  try {
    await addGalleryImage(await getDb(), admin.id, { ...(await picture(form)), caption: text(form, 'caption') });
  } catch (e) {
    if (e instanceof GalleryError) return { error: MESSAGE[e.code], saved };
    throw e;
  }
  siteChanged();
  return { saved: saved + 1 };
}

/** A new picture in place of an old one: same caption, same place in the gallery. */
export async function replaceImageAction(prev: GalleryState, form: FormData): Promise<GalleryState> {
  const admin = await requireAdmin();
  const saved = prev?.saved ?? 0;
  const imageId = id(form);
  if (!imageId) return { error: 'الصورة غير معروفة.', saved };
  try {
    if (!(await replaceGalleryImage(await getDb(), admin.id, imageId, await picture(form)))) return { error: 'لم تعد هذه الصورة في المعرض.', saved };
  } catch (e) {
    if (e instanceof GalleryError) return { error: MESSAGE[e.code], saved };
    throw e;
  }
  siteChanged();
  return { saved: saved + 1 };
}

export async function captionAction(form: FormData) {
  const admin = await requireAdmin();
  const imageId = id(form);
  if (imageId) {
    try {
      await setGalleryCaption(await getDb(), admin.id, imageId, text(form, 'caption'));
    } catch (e) {
      if (!(e instanceof GalleryError)) throw e; // an over-long caption is simply not saved; the field's maxLength stops it first
    }
  }
  siteChanged();
}

export async function moveImageAction(form: FormData) {
  const admin = await requireAdmin();
  const imageId = id(form);
  const direction = text(form, 'direction');
  if (imageId && (direction === 'up' || direction === 'down')) await moveGalleryImage(await getDb(), admin.id, imageId, direction);
  siteChanged();
}

export async function deleteImageAction(form: FormData) {
  const admin = await requireAdmin();
  const imageId = id(form);
  if (imageId) await deleteGalleryImage(await getDb(), admin.id, imageId);
  siteChanged();
}
