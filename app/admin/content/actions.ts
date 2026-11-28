'use server';

import { revalidatePath } from 'next/cache';
import { saveContentSection } from '@/lib/content';
import { CONTENT_SECTIONS } from '@/lib/content-schema';
import { getDb } from '@/lib/db';
import { text } from '@/lib/form-data';
import { GalleryError, MAX_IMAGE_BYTES } from '@/lib/gallery';
import { requireAdmin } from '@/lib/session';
import { isSlot, resetSiteImage, setSiteImage, setSiteImageAlt } from '@/lib/site-images';

// Every action below checks the admin session itself. A Server Action is a public endpoint.
// After a change the whole site is revalidated, so every public page shows it on the next view.

const siteChanged = () => revalidatePath('/', 'layout');

/** values: the section as stored after a save (cleaned), for the form to show. */
export type ContentState = { errors?: Record<string, string>; saved: number; changed?: number; values?: Record<string, string> } | undefined;

/** Saves one section of the site's texts. Only that section's fields are read from the form. */
export async function saveContentAction(prev: ContentState, form: FormData): Promise<ContentState> {
  const admin = await requireAdmin();
  const saved = prev?.saved ?? 0;
  const section = CONTENT_SECTIONS.find((s) => s.id === text(form, 'section', 40));
  if (!section) return { errors: { form: 'قسم غير معروف.' }, saved };
  const raw: Record<string, string | undefined> = {};
  for (const f of section.fields) raw[f.key] = form.has(f.key) ? text(form, f.key, (f.max ?? 300) * 2 + 50) : undefined;
  const result = await saveContentSection(await getDb(), admin.id, section.id, raw);
  if (!result.ok) return { errors: result.errors, saved };
  siteChanged();
  return { saved: saved + 1, changed: result.changed.length, values: result.values };
}

const IMAGE_MESSAGE: Record<GalleryError['code'], string> = {
  empty: 'اختر صورة أولاً.',
  'too-big': 'الصورة أكبر من ٥ ميغابايت. اختر صورة أصغر.',
  'bad-type': 'نوع الملف غير مقبول. المقبول: JPG أو PNG أو WebP.',
  full: 'لا مكان لصورة أخرى.',
  caption: 'وصف الصورة طويل جداً (١٤٠ حرفاً على الأكثر).',
};

export type ImageState = { error?: string; saved: number } | undefined;

/** Uploads or replaces a site picture (hero, about, …). The browser has already shrunk it. */
export async function siteImageAction(prev: ImageState, form: FormData): Promise<ImageState> {
  const admin = await requireAdmin();
  const saved = prev?.saved ?? 0;
  const slot = text(form, 'slot', 40);
  if (!isSlot(slot)) return { error: 'مكان الصورة غير معروف.', saved };
  const file = form.get('image');
  if (!(file instanceof File) || file.size === 0) return { error: IMAGE_MESSAGE.empty, saved };
  if (file.size > MAX_IMAGE_BYTES) return { error: IMAGE_MESSAGE['too-big'], saved };
  try {
    await setSiteImage(await getDb(), admin.id, slot, {
      bytes: new Uint8Array(await file.arrayBuffer()),
      width: Number(text(form, 'width', 10)),
      height: Number(text(form, 'height', 10)),
      alt: text(form, 'alt', 400),
    });
  } catch (e) {
    if (e instanceof GalleryError) return { error: IMAGE_MESSAGE[e.code], saved };
    throw e;
  }
  siteChanged();
  return { saved: saved + 1 };
}

export async function siteImageAltAction(form: FormData) {
  const admin = await requireAdmin();
  const slot = text(form, 'slot', 40);
  if (isSlot(slot)) {
    try {
      await setSiteImageAlt(await getDb(), admin.id, slot, text(form, 'alt', 400));
    } catch (e) {
      if (!(e instanceof GalleryError)) throw e; // over-long: the field's maxLength stops it first
    }
  }
  siteChanged();
}

export async function resetSiteImageAction(form: FormData) {
  const admin = await requireAdmin();
  const slot = text(form, 'slot', 40);
  if (isSlot(slot)) await resetSiteImage(await getDb(), admin.id, slot);
  siteChanged();
}
