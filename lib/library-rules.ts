/**
 * The public video library: rules shared by the server and the admin forms in the browser.
 * The server always re-checks; the browser copy only decides what to show.
 */

import type { FieldErrors } from './course-rules';
import { youtubeId } from './youtube';

export const LIBRARY_LIMITS = { title: 120, slug: 60, description: 1000, credit: 300, partsTotal: 300, part: 999 };

const AR = new Intl.NumberFormat('ar-EG', { useGrouping: false });
/** Arabic-Indic digits, as the rest of the site writes numbers. */
export const arNum = (n: number) => AR.format(n);

const line = (v: string) => v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
const latin = (v: string) => v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

const ORDINAL = [
  'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر',
  'الحادي عشر', 'الثاني عشر', 'الثالث عشر', 'الرابع عشر', 'الخامس عشر', 'السادس عشر', 'السابع عشر', 'الثامن عشر', 'التاسع عشر', 'العشرون',
  'الحادي والعشرون', 'الثاني والعشرون', 'الثالث والعشرون', 'الرابع والعشرون', 'الخامس والعشرون', 'السادس والعشرون', 'السابع والعشرون', 'الثامن والعشرون', 'التاسع والعشرون', 'الثلاثون',
];

/** «الجزء الأول» … «الجزء الثلاثون». Beyond thirty: «الجزء ٣١». */
export function partTitle(part: number) {
  return `الجزء ${ORDINAL[part - 1] ?? arNum(part)}`;
}

/** «جزء واحد»، «جزءان»، «٣ أجزاء»، «٣٠ جزءاً». */
export function partsCount(n: number) {
  if (n === 1) return 'جزء واحد';
  if (n === 2) return 'جزءان';
  return `${arNum(n)} ${n >= 3 && n <= 10 ? 'أجزاء' : 'جزءاً'}`;
}

/** A whole number from a form field (Arabic or Latin digits), null when empty, NaN when it is not a number. */
function wholeNumber(value: string) {
  const v = latin(value.trim());
  if (!v) return null;
  return /^\d{1,6}$/.test(v) ? Number(v) : Number.NaN;
}

// ---------------------------------------------------------------- collections

export type CollectionInput = { title: string; slug: string; description: string; credit: string; partsTotal: string; published: boolean };
export type CleanCollection = { title: string; slug: string; description: string; credit: string; partsTotal: number | null; published: boolean };

/** The address of a collection: /library/<slug>. Latin letters, digits and single dashes. */
export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function validateCollection(input: CollectionInput) {
  const errors: FieldErrors = {};
  const title = line(input.title);
  if (title.length < 2) errors.title = 'اكتب اسم المجموعة.';
  else if (title.length > LIBRARY_LIMITS.title) errors.title = `الاسم أطول من ${arNum(LIBRARY_LIMITS.title)} حرفاً.`;

  const slug = input.slug.trim().toLowerCase();
  if (slug.length < 2 || slug.length > LIBRARY_LIMITS.slug || !SLUG.test(slug)) errors.slug = 'الرابط حروف إنجليزية صغيرة وأرقام وشرطات فقط، مثل khatma.';

  const description = input.description.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  if (description.length > LIBRARY_LIMITS.description) errors.description = `الوصف أطول من ${arNum(LIBRARY_LIMITS.description)} حرف.`;

  const credit = line(input.credit);
  if (credit.length > LIBRARY_LIMITS.credit) errors.credit = `سطر النسبة أطول من ${arNum(LIBRARY_LIMITS.credit)} حرف.`;

  const partsTotal = wholeNumber(input.partsTotal);
  if (partsTotal !== null && (!Number.isInteger(partsTotal) || partsTotal < 1 || partsTotal > LIBRARY_LIMITS.partsTotal)) {
    errors.partsTotal = `عدد الأجزاء رقم من ١ إلى ${arNum(LIBRARY_LIMITS.partsTotal)}، أو اتركه فارغاً.`;
  }

  const clean: CleanCollection = { title, slug, description, credit, partsTotal: errors.partsTotal ? null : partsTotal, published: input.published };
  return { errors, clean };
}

// ---------------------------------------------------------------- videos

export type ItemInput = { video: string; title: string; part: string; published: boolean };
export type CleanItem = { videoId: string; title: string; part: number | null; published: boolean };

/**
 * A video in a collection. The link may be any usual YouTube address or the 11-character id alone.
 * An empty title takes the part's name («الجزء الخامس»), so a numbered part needs only its link.
 */
export function validateItem(input: ItemInput) {
  const errors: FieldErrors = {};
  const videoId = youtubeId(input.video);
  if (!videoId) errors.video = 'الصق رابط فيديو من يوتيوب، أو رقم الفيديو وحده (١١ حرفاً، مثل mPOc9EpgMQc).';

  const part = wholeNumber(input.part);
  if (part !== null && (!Number.isInteger(part) || part < 1 || part > LIBRARY_LIMITS.part)) errors.part = 'رقم الجزء من ١ فأكثر، أو اتركه فارغاً.';
  const goodPart = errors.part ? null : part;

  let title = line(input.title);
  if (!title && goodPart !== null) title = partTitle(goodPart);
  if (!title) errors.title = 'اكتب عنوان الفيديو، أو رقم الجزء ليُكتب العنوان وحده.';
  else if (title.length > LIBRARY_LIMITS.title) errors.title = `العنوان أطول من ${arNum(LIBRARY_LIMITS.title)} حرفاً.`;

  const clean: CleanItem = { videoId: videoId ?? '', title, part: goodPart, published: input.published };
  return { errors, clean };
}

// ---------------------------------------------------------------- the public list

export type ShownItem = { id: number; part: number | null; title: string; videoId: string };
export type GridEntry = { kind: 'video'; item: ShownItem } | { kind: 'soon'; part: number; title: string };

/**
 * The parts a visitor sees, in the admin's order, with «قريباً» in the place of every part of a numbered
 * collection (parts 1…partsTotal) that is missing or hidden. A missing part goes before the first video
 * with a higher part number, so 26, 29 reads 26, [27], [28], 29.
 */
export function withComingSoon(items: ShownItem[], partsTotal: number | null): GridEntry[] {
  const entries: GridEntry[] = items.map((item) => ({ kind: 'video', item }));
  if (!partsTotal) return entries;
  const have = new Set(items.map((i) => i.part).filter((p): p is number => p !== null));
  for (let part = 1; part <= partsTotal; part++) {
    if (have.has(part)) continue;
    const at = entries.findIndex((e) => (e.kind === 'video' ? e.item.part !== null && e.item.part > part : e.part > part));
    const soon: GridEntry = { kind: 'soon', part, title: partTitle(part) };
    if (at < 0) entries.push(soon);
    else entries.splice(at, 0, soon);
  }
  return entries;
}
