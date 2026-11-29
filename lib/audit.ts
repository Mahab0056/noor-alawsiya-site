import 'server-only';
import { CONTENT_SECTIONS, IMAGE_SLOTS } from './content-schema';
import { ar } from './data';
import type { Db } from './db';
import { FORM_KIND_LABEL, type FormKind } from './forms-rules';

/**
 * The audit log: who did what in the admin panel, and when.
 * target is a reference such as `course:12`; detail never holds a student's name or phone.
 */

export async function audit(db: Db, adminId: number, action: string, target: string, detail?: Record<string, unknown>) {
  await db.query('insert into audit_log (admin_id, action, target, detail) values ($1, $2, $3, $4)', [adminId, action, target, detail ? JSON.stringify(detail) : null]);
}

/** Every action the panel writes, as a sentence that reads after the admin's name. */
export const ACTION_LABEL: Record<string, string> = {
  'registration.accepted': 'قبِل طلب تسجيل',
  'registration.rejected': 'رفض طلب تسجيل',
  'question.add': 'أضاف سؤالاً إلى استبيان التسجيل',
  'question.enable': 'فعّل سؤالاً في استبيان التسجيل',
  'question.disable': 'عطّل سؤالاً في استبيان التسجيل',
  'question.move': 'غيّر ترتيب سؤال في استبيان التسجيل',
  'gallery.add': 'أضاف صورة إلى المعرض',
  'gallery.caption': 'عدّل وصف صورة في المعرض',
  'gallery.move': 'غيّر ترتيب صورة في المعرض',
  'gallery.replace': 'استبدل صورة في المعرض',
  'gallery.delete': 'حذف صورة من المعرض',
  'admin.add': 'أضاف مشرفاً',
  'admin.remove': 'حذف مشرفاً',
  'course.add': 'أضاف دورة',
  'course.edit': 'عدّل بيانات دورة',
  'course.show': 'أظهر دورة في الموقع',
  'course.hide': 'أخفى دورة من الموقع',
  'course.reg_open': 'فتح التسجيل في دورة',
  'course.reg_close': 'أغلق التسجيل في دورة',
  'course.feature': 'أضاف دورة إلى الصفحة الرئيسية',
  'course.unfeature': 'أزال دورة من الصفحة الرئيسية',
  'course.move': 'غيّر ترتيب دورة',
  'course.delete': 'حذف دورة',
  'lesson.add': 'أضاف درساً',
  'lesson.edit': 'عدّل درساً',
  'lesson.show': 'نشر درساً للطلاب',
  'lesson.hide': 'أخفى درساً عن الطلاب',
  'lesson.move': 'غيّر ترتيب درس',
  'lesson.delete': 'حذف درساً',
  'teacher.add': 'أضاف أستاذاً',
  'teacher.edit': 'عدّل بيانات أستاذ',
  'teacher.show': 'أظهر أستاذاً في الموقع',
  'teacher.hide': 'أخفى أستاذاً من الموقع',
  'teacher.move': 'غيّر ترتيب أستاذ',
  'teacher.delete': 'حذف أستاذاً',
  'content.update': 'عدّل نصوص الموقع',
  'image.set': 'رفع صورة للموقع',
  'image.alt': 'عدّل وصف صورة في الموقع',
  'image.reset': 'أعاد صورة الموقع الأصلية',
  'form.create': 'أنشأ نموذجاً',
  'form.update': 'عدّل إعدادات نموذج',
  'form.open': 'فتح نموذجاً لاستقبال الإجابات',
  'form.close': 'أغلق نموذجاً أمام الإجابات',
  'form.duplicate': 'نسخ نموذجاً',
  'form.delete': 'حذف نموذجاً',
  'form.item.add': 'أضاف سؤالاً إلى نموذج',
  'form.item.update': 'عدّل سؤالاً في نموذج',
  'form.item.move': 'غيّر ترتيب سؤال في نموذج',
  'form.item.delete': 'حذف سؤالاً من نموذج',
  'form.response.grade': 'صحّح إجابة في نموذج',
  'form.response.delete': 'حذف إجابة من نموذج',
  'form.response.reset': 'أعاد المحاولة لطالب في نموذج',
  'form.invite.sent': 'علّم أن رابط نموذج أُرسل إلى طالب',
  'form.invite.unsent': 'ألغى علامة «أُرسل» عن طالب في نموذج',
  'form.export': 'صدّر إجابات نموذج إلى ملف CSV',
  'library.collection.add': 'أضاف مجموعة إلى المكتبة',
  'library.collection.edit': 'عدّل مجموعة في المكتبة',
  'library.collection.show': 'نشر مجموعة في المكتبة للزوار',
  'library.collection.hide': 'أخفى مجموعة من المكتبة عن الزوار',
  'library.collection.move': 'غيّر ترتيب مجموعة في المكتبة',
  'library.item.add': 'أضاف فيديو إلى المكتبة',
  'library.item.edit': 'عدّل فيديو في المكتبة',
  'library.item.show': 'نشر فيديو في المكتبة للزوار',
  'library.item.hide': 'أخفى فيديو في المكتبة عن الزوار',
  'library.item.move': 'غيّر ترتيب فيديو في المكتبة',
  'library.item.delete': 'حذف فيديو من المكتبة',
};

/** Filters on the log page. A section matches actions by the word before the dot. */
export const AUDIT_SECTIONS: { key: string; label: string; prefixes: string[] }[] = [
  { key: 'requests', label: 'الطلبات', prefixes: ['registration'] },
  { key: 'form', label: 'استبيان التسجيل', prefixes: ['question'] },
  { key: 'courses', label: 'الدورات والأساتذة والدروس', prefixes: ['course', 'lesson', 'teacher'] },
  { key: 'content', label: 'محتوى الموقع وصوره', prefixes: ['content', 'image'] },
  { key: 'gallery', label: 'معرض الصور', prefixes: ['gallery'] },
  { key: 'forms', label: 'الاستبيانات والامتحانات', prefixes: ['form'] },
  { key: 'library', label: 'المكتبة', prefixes: ['library'] },
  { key: 'team', label: 'الفريق', prefixes: ['admin'] },
];

export type AuditEntry = {
  id: number;
  adminId: number | null;
  adminName: string | null;
  action: string;
  label: string;
  target: string | null;
  targetText: string | null;
  href: string | null;
  createdAt: Date;
};

export const AUDIT_PAGE = 50;

type Raw = { id: string; admin_id: string | null; admin_name: string | null; action: string; target: string | null; detail: Record<string, unknown> | null; created_at: Date };

/** Newest first. `before` is the id of the last entry already shown, for the next page. */
export async function listAudit(db: Db, filter: { adminId?: number | null; section?: string | null; before?: number | null; limit?: number } = {}): Promise<AuditEntry[]> {
  const prefixes = AUDIT_SECTIONS.find((s) => s.key === filter.section)?.prefixes;
  const limit = Math.min(Math.max(filter.limit ?? AUDIT_PAGE, 1), 200);
  const rows = await db.query<Raw>(
    `select l.id, l.admin_id, a.name as admin_name, l.action, l.target, l.detail, l.created_at
     from audit_log l left join admins a on a.id = l.admin_id
     where ($1::bigint is null or l.admin_id = $1)
       and ($2::text is null or split_part(l.action, '.', 1) = any(string_to_array($2::text, ',')))
       and ($3::bigint is null or l.id < $3)
     order by l.id desc limit $4`,
    [filter.adminId ?? null, prefixes ? prefixes.join(',') : null, filter.before ?? null, limit]
  );
  const names = await targetNames(db, rows);
  return rows.map((r) => {
    const { text, href } = describeTarget(r.action, r.target, r.detail, names);
    return {
      id: Number(r.id),
      adminId: r.admin_id === null ? null : Number(r.admin_id),
      adminName: r.admin_name,
      action: r.action,
      label: ACTION_LABEL[r.action] ?? r.action,
      target: r.target,
      targetText: text,
      href,
      createdAt: new Date(r.created_at),
    };
  });
}

const parse = (target: string | null) => {
  const m = target?.match(/^([a-z_-]+):(.+)$/);
  return m ? { type: m[1], ref: m[2] } : null;
};

const NAME_QUERY: Record<string, string> = {
  course: 'select id, name as text from courses where id = any($1::bigint[])',
  teacher: 'select id, name as text from teachers where id = any($1::bigint[])',
  lesson: 'select id, title as text from lessons where id = any($1::bigint[])',
  admin: 'select id, name as text from admins where id = any($1::bigint[])',
  question: 'select id, label as text from form_questions where id = any($1::bigint[])',
  form: 'select id, title as text, kind from forms where id = any($1::bigint[])',
  form_item: 'select id, label as text from form_items where id = any($1::bigint[])',
  form_response: "select id, '' as text from form_responses where id = any($1::bigint[])",
  library_collection: 'select id, title as text from library_collections where id = any($1::bigint[])',
  library_item: 'select id, title as text from library_items where id = any($1::bigint[])',
};

/** A form as the log names it: امتحان «أحكام النون», or only «استبيان رضا الطلاب» when the title already starts with its kind. */
const formName = (kind: FormKind | undefined, title: string) => {
  const what = (kind && FORM_KIND_LABEL[kind]) || 'نموذج';
  return title.startsWith(what) ? `«${title}»` : `${what} «${title}»`;
};

/** The form a question or response entry belongs to, from its detail ({ form: 12 }). */
const formOf = (detail: Record<string, unknown> | null) => (typeof detail?.form === 'number' && Number.isSafeInteger(detail.form) ? detail.form : null);

/** The library collection a video entry belongs to, from its detail ({ collection: 3 }). */
const collectionOf = (detail: Record<string, unknown> | null) => (typeof detail?.collection === 'number' && Number.isSafeInteger(detail.collection) ? detail.collection : null);

/**
 * Current names of the courses, teachers, lessons, admins, questions and forms the entries point at, in one query per kind.
 * A form reads as its kind and title (formName). Responses are only checked to exist: the log never shows who answered.
 */
async function targetNames(db: Db, rows: Raw[]) {
  const ids = new Map<string, Set<number>>();
  const want = (type: string, id: number) => {
    if (!ids.has(type)) ids.set(type, new Set());
    ids.get(type)!.add(id);
  };
  for (const r of rows) {
    const t = parse(r.target);
    if (!t || !NAME_QUERY[t.type] || !/^\d{1,15}$/.test(t.ref)) continue;
    want(t.type, Number(t.ref));
    const form = formOf(r.detail);
    if (form !== null) want('form', form);
    const collection = t.type === 'library_item' ? collectionOf(r.detail) : null;
    if (collection !== null) want('library_collection', collection);
  }
  const names = new Map<string, string>();
  for (const [type, set] of ids) {
    const found = await db.query<{ id: string; text: string; kind?: FormKind }>(NAME_QUERY[type], [`{${[...set].join(',')}}`]);
    for (const f of found) names.set(`${type}:${f.id}`, type === 'form' ? formName(f.kind, f.text) : f.text);
  }
  return names;
}

function describeTarget(action: string, target: string | null, detail: Record<string, unknown> | null, names: Map<string, string>): { text: string | null; href: string | null } {
  const t = parse(target);
  if (!t) return { text: target, href: null };
  const name = names.get(`${t.type}:${t.ref}`);
  const gone = (what: string) => `${what} محذوف${what.endsWith('ة') ? 'ة' : ''}`;
  switch (t.type) {
    case 'registration':
      return { text: `طلب رقم #${t.ref.padStart(4, '0')}`, href: `/admin/requests?id=${t.ref}#request` };
    case 'course':
      return name ? { text: name, href: `/admin/courses/${t.ref}` } : { text: gone('دورة'), href: null };
    case 'lesson': {
      const course = typeof detail?.course === 'number' ? detail.course : null;
      return { text: name ?? gone('درس'), href: name && course ? `/admin/courses/${course}#lesson-${t.ref}` : null };
    }
    case 'teacher':
      return { text: name ?? gone('أستاذ'), href: '/admin/courses/teachers' };
    case 'admin':
      return { text: name ?? 'مشرف لم يعد في الفريق', href: '/admin/team' };
    case 'question':
      return { text: name ?? gone('سؤال'), href: '/admin/form' };
    case 'gallery':
      return { text: `صورة رقم ${/^\d{1,15}$/.test(t.ref) ? ar(Number(t.ref)) : t.ref}`, href: '/admin/gallery' };
    case 'content': {
      const section = CONTENT_SECTIONS.find((s) => s.id === t.ref);
      return { text: section ? `قسم «${section.title}»` : t.ref, href: `/admin/content#${t.ref}` };
    }
    case 'site-image': {
      const slot = IMAGE_SLOTS.find((s) => s.slot === t.ref);
      return { text: slot?.label ?? t.ref, href: '/admin/content#images' };
    }
    case 'form':
      return name ? { text: name, href: `/admin/forms/${t.ref}` } : { text: 'نموذج محذوف', href: null };
    case 'form_item':
    case 'form_response': {
      const form = formOf(detail);
      const formName = form === null ? undefined : names.get(`form:${form}`);
      if (!formName) return { text: 'نموذج محذوف', href: null };
      if (t.type === 'form_item') return { text: `${name ? `«${name}»` : 'سؤال محذوف'} في ${formName}`, href: `/admin/forms/${form}#items` };
      // A reset removes the attempt that was not handed in, so the student starts again: the entry points at the results.
      if (action === 'form.response.reset') return { text: formName, href: `/admin/forms/${form}/results` };
      const exists = names.has(`form_response:${t.ref}`);
      return {
        text: `${exists ? `الإجابة رقم ${ar(Number(t.ref))}` : 'إجابة محذوفة'} في ${formName}`,
        href: exists ? `/admin/forms/${form}/results?r=${t.ref}#response` : `/admin/forms/${form}/results`,
      };
    }
    case 'library_collection':
      return name ? { text: `«${name}»`, href: `/admin/library/${t.ref}` } : { text: gone('مجموعة'), href: null };
    case 'library_item': {
      const collection = collectionOf(detail);
      const collectionName = collection === null ? undefined : names.get(`library_collection:${collection}`);
      if (!collectionName) return { text: name ? `«${name}»` : 'فيديو محذوف', href: null };
      return {
        text: `${name ? `«${name}»` : 'فيديو محذوف'} في «${collectionName}»`,
        href: name ? `/admin/library/${collection}#item-${t.ref}` : `/admin/library/${collection}#items`,
      };
    }
    default:
      return { text: target, href: null };
  }
}
