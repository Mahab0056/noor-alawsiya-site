/**
 * Every editable text block of the public site, with the text it shows when no admin has changed it.
 * Shared by the server (validation, defaults) and the admin screen (labels, limits). The database keeps
 * only the values an admin changed (table site_content), so an empty table is the site as it was.
 */

import { normalizePhone } from './form-rules';

export type FieldKind = 'line' | 'text' | 'phone' | 'url' | 'link' | 'bool';

export type ContentField = {
  key: string;
  label: string;
  kind: FieldKind;
  def: string;
  max?: number;
  required?: boolean;
  hint?: string;
  /** Short fields that sit side by side on wide screens. */
  half?: boolean;
};

export type ContentSection = { id: string; title: string; where: string; fields: ContentField[] };

const steps = [
  ['راسل المدرسة', 'على واتساب، واذكر الدورة التي تريدها.'],
  ['عرّف بمستواك', 'يسألك الأستاذ أسئلة قصيرة عن تلاوتك.'],
  ['موافقة الإدارة', 'تبلّغك المدرسة بالقبول وبالحلقة المناسبة.'],
  ['احضر حلقتك', 'في الجامع أو الحسينية في موعد الدورة.'],
];

const timeline = [
  ['٢٠٢١', 'انطلاق أولى الدورات: زين العابدين (ع)، خاتم المرسلين (ص)، والصديقة الكبرى (ع) للقراءة التحقيقية.'],
  ['٢٠٢٢', 'تخرّج دورة خاتم المرسلين (ص) بخمسة طلاب، وانطلاق دورة قطيع الكفين (ع) للنغم القرآني.'],
  ['٢٠٢٣', 'دورة الإمام الجواد (ع) للقراءة التحقيقية بالتعاون مع معهد القرآن الكريم، ودورتا قطيع الكفين (ع) وباب المراد لأحكام التلاوة والتجويد.'],
  ['٢٠٢٤', 'دورتا فاطمة الزهراء (ع) والحسن المجتبى (ع) في جناح حي طارق، ودورات أبي الفضل العباس (ع) للنغم، أئمة البقيع (ع)، والإمام المنتظر (عج).'],
  ['٢٠٢٥', 'إجازة خمسة قرّاء بقراءة عاصم الكوفي بعد اختبار مدير المدرسة، ثم محفل التخرّج في أيلول.'],
  ['٢٠٢٦', 'دورات سكينة (ع) والسيدة نرجس (ع)، ودورة النغم بالطريقة العراقية مع الشيخ عباس المنشداوي.'],
  ['', ''],
  ['', ''],
];

export const TIMELINE_ROWS = timeline.length;

export const CONTENT_SECTIONS: ContentSection[] = [
  {
    id: 'hero',
    title: 'واجهة الصفحة الرئيسية',
    where: 'أول ما يراه الزائر في الصفحة الرئيسية، فوق الصورة الكبيرة.',
    fields: [
      { key: 'hero.badge', label: 'الوسم الصغير فوق العنوان', kind: 'line', def: 'مدرسة مستقلة منذ ٢٠٢٠', max: 60 },
      { key: 'hero.title', label: 'العنوان', kind: 'line', def: 'تعلّم القرآن الكريم', max: 60, required: true },
      { key: 'hero.highlight', label: 'السطر الأصفر تحت العنوان', kind: 'line', def: 'تلاوةً وتجويداً ونغماً', max: 60 },
      { key: 'hero.lead', label: 'الوصف تحت العنوان', kind: 'text', def: 'حلقات في جوامع وحسينيات البلديات وحي طارق ومدينة الصدر، على يد قرّاء وأساتذة متخصصين، بإشراف الشيخ المقرئ قاسم الكناني.', max: 400, required: true },
      { key: 'hero.cta', label: 'نص الزر الرئيسي', kind: 'line', def: 'سجّل الآن', max: 30, required: true, hint: 'يفتح صفحة التسجيل.', half: true },
      { key: 'hero.cta2', label: 'نص الزر الثاني', kind: 'line', def: 'تصفّح الدورات', max: 30, required: true, hint: 'يفتح صفحة الدورات.', half: true },
      { key: 'hero.trust1', label: 'السطر الأول تحت الأزرار', kind: 'line', def: 'أحكام التلاوة والتجويد', max: 40, half: true },
      { key: 'hero.trust2', label: 'السطر الثاني تحت الأزرار', kind: 'line', def: 'القراءة التحقيقية والإجازة', max: 40, half: true },
      { key: 'hero.trust3', label: 'السطر الثالث تحت الأزرار', kind: 'line', def: 'النغم القرآني', max: 40, half: true },
      { key: 'hero.card1_label', label: 'البطاقة الأولى على الصورة: العنوان الصغير', kind: 'line', def: 'أحدث دورة', max: 40, half: true },
      { key: 'hero.card1_title', label: 'البطاقة الأولى: السطر العريض', kind: 'line', def: 'النغم بالطريقة العراقية', max: 60, half: true },
      { key: 'hero.card1_text', label: 'البطاقة الأولى: السطر الأخير', kind: 'line', def: 'الشيخ عباس المنشداوي', max: 60, half: true },
      { key: 'hero.card2_label', label: 'البطاقة الثانية: العنوان الصغير', kind: 'line', def: 'محفل التخرّج ٢٠٢٥', max: 40, half: true, hint: 'السطر العريض فيها يُحسب من الدورات: «٦ دورات تخرّجت».' },
      { key: 'hero.card2_text', label: 'البطاقة الثانية: السطر الأخير', kind: 'line', def: 'في ١٢ أيلول', max: 60, half: true },
    ],
  },
  {
    id: 'about',
    title: 'عن المدرسة',
    where: 'قسم تعريفي في الصفحة الرئيسية تحت الأرقام.',
    fields: [
      { key: 'about.show', label: 'إظهار القسم في الصفحة الرئيسية', kind: 'bool', def: '1' },
      { key: 'about.eyebrow', label: 'العنوان الصغير', kind: 'line', def: 'عن المدرسة', max: 40 },
      { key: 'about.title', label: 'العنوان', kind: 'line', def: 'مدرسة نور الأوصياء للدراسات القرآنية', max: 80, required: true },
      {
        key: 'about.body',
        label: 'النص',
        kind: 'text',
        def: 'مدرسة مستقلة غير تابعة لأي جهة، تهدف إلى نشر علوم القرآن وأهل البيت عليهم السلام. تأسست في ١٥ جمادى الأولى ١٤٤٢ هـ، وتقيم حلقاتها في جوامع وحسينيات البلديات وحي طارق ومدينة الصدر، بإشراف الشيخ المقرئ قاسم الكناني.',
        max: 1200,
        required: true,
        hint: 'اترك سطراً فارغاً بين الفقرتين.',
      },
    ],
  },
  {
    id: 'announce',
    title: 'شريط الإعلان',
    where: 'شريط فاتح فوق كل صفحات الموقع، لخبر أو موعد مهم. يظهر فقط حين تفعّله.',
    fields: [
      { key: 'announce.show', label: 'إظهار شريط الإعلان', kind: 'bool', def: '0' },
      { key: 'announce.text', label: 'نص الإعلان', kind: 'line', def: '', max: 160, hint: 'مطلوب حين يكون الشريط ظاهراً.' },
      { key: 'announce.link', label: 'رابط الإعلان (اختياري)', kind: 'link', def: '', max: 300, hint: 'صفحة من الموقع مثل /register، أو رابط كامل يبدأ بـ https://', half: true },
      { key: 'announce.link_text', label: 'نص الرابط', kind: 'line', def: 'التفاصيل', max: 30, half: true },
      { key: 'strip.note', label: 'النص الأصفر في الشريط الأسود أعلى الصفحات', kind: 'line', def: 'لكل دورة موعد تسجيل · اسألنا على واتساب', max: 60, hint: 'اتركه فارغاً لإخفائه. لا تكتب «التسجيل مفتوح» إلا إذا فتحته في الدورات.' },
    ],
  },
  {
    id: 'contact',
    title: 'بيانات التواصل',
    where: 'الشريط العلوي، التذييل، وأزرار الاتصال وواتساب في كل الصفحات.',
    fields: [
      { key: 'contact.phone', label: 'رقم الهاتف', kind: 'phone', def: '07702897973', required: true, hint: 'رقم عراقي، مثل 07701234567. يظهر للاتصال المباشر.', half: true },
      { key: 'contact.whatsapp', label: 'رقم واتساب', kind: 'phone', def: '07729841000', required: true, hint: 'الرقم الذي تصله رسائل التسجيل والاستفسار.', half: true },
      { key: 'contact.address', label: 'العنوان', kind: 'line', def: 'بغداد · البلديات وحي طارق', max: 120, required: true },
      { key: 'contact.map', label: 'رابط الموقع على الخريطة (اختياري)', kind: 'url', def: '', max: 300, hint: 'رابط من خرائط Google يبدأ بـ https://' },
      { key: 'contact.facebook', label: 'فيسبوك', kind: 'url', def: 'https://www.facebook.com/profile.php?id=61586077422709', max: 300, half: true },
      { key: 'contact.instagram', label: 'إنستغرام', kind: 'url', def: 'https://www.instagram.com/noor.awsiya', max: 300, half: true },
      { key: 'contact.youtube', label: 'يوتيوب', kind: 'url', def: 'https://www.youtube.com/@noor.awsiya', max: 300, half: true },
      { key: 'contact.telegram', label: 'تيليغرام', kind: 'url', def: '', max: 300, half: true },
      { key: 'contact.tiktok', label: 'تيك توك', kind: 'url', def: '', max: 300, half: true, hint: 'الحساب الذي تتركه فارغاً لا يظهر.' },
    ],
  },
  {
    id: 'steps',
    title: 'كيف تبدأ',
    where: 'الخطوات الأربع على الخلفية السوداء في الصفحة الرئيسية.',
    fields: [
      { key: 'steps.title', label: 'العنوان', kind: 'line', def: 'أربع خطوات', max: 40, required: true, half: true },
      { key: 'steps.highlight', label: 'الجزء الأصفر من العنوان', kind: 'line', def: 'إلى حلقتك', max: 40, half: true },
      ...steps.flatMap(([title, text], i): ContentField[] => [
        { key: `steps.${i + 1}_title`, label: `الخطوة ${'١٢٣٤'[i]}: العنوان`, kind: 'line', def: title, max: 40, required: true, half: true },
        { key: `steps.${i + 1}_text`, label: `الخطوة ${'١٢٣٤'[i]}: الشرح`, kind: 'line', def: text, max: 120, required: true, half: true },
      ]),
    ],
  },
  {
    id: 'record',
    title: 'سجل المدرسة والخط الزمني',
    where: 'قسم محفل التخرّج والسنوات في الصفحة الرئيسية.',
    fields: [
      { key: 'record.title', label: 'عنوان القسم', kind: 'line', def: 'من ٢٠٢١ إلى اليوم: حلقات وتخرّج', max: 80, required: true },
      { key: 'record.mahfal_date', label: 'تاريخ محفل التخرّج', kind: 'line', def: '١٢ أيلول ٢٠٢٥', max: 40, required: true, hint: 'قائمة الدورات تحته تُؤخذ من الدورات المتخرجة التي تذكر ملاحظتها «محفل».' },
      ...timeline.flatMap(([year, text], i): ContentField[] => [
        { key: `timeline.${i + 1}_year`, label: `السطر ${String(i + 1).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)])}: السنة`, kind: 'line', def: year, max: 12, half: true },
        { key: `timeline.${i + 1}_text`, label: 'الحدث', kind: 'line', def: text, max: 240, half: true },
      ]),
    ],
  },
  {
    id: 'cta',
    title: 'دعوة التسجيل',
    where: 'المربع الأسود في آخر الصفحة الرئيسية مع أزرار التسجيل وواتساب.',
    fields: [
      { key: 'cta.title', label: 'العنوان', kind: 'line', def: 'انضم إلى حلقات المدرسة', max: 80, required: true },
      { key: 'cta.text', label: 'النص', kind: 'line', def: 'يُفتح التسجيل في كل دورة في موعدها. سجّل من الموقع حين يُفتح وتابع طلبك من حسابك، أو راسل المدرسة على واتساب.', max: 200 },
    ],
  },
  {
    id: 'courses',
    title: 'صفحة الدورات',
    where: 'أعلى صفحة «الدورات والأساتذة» وأسفل جدولها.',
    fields: [
      { key: 'courses.intro', label: 'الوصف بعد عدد الدورات', kind: 'line', def: 'منذ ٢٠٢١ في التجويد والقراءة التحقيقية والنغم القرآني، بين البلديات وحي طارق ومدينة الصدر.', max: 240, hint: 'يبدأ السطر في الموقع بعدد الدورات، مثل «٢٠ دورة».' },
      {
        key: 'courses.note',
        label: 'الملاحظة تحت الجدول',
        kind: 'text',
        def: '«غير مذكور» تعني أن المعلومة ناقصة في سجل المدرسة. دورات القراءة التحقيقية في حي طارق ومدينة الصدر بالتعاون مع معهد القرآن الكريم الذي يشرف عليه الشيخ عقيل الربيعي.',
        max: 600,
      },
    ],
  },
  {
    id: 'footer',
    title: 'التذييل',
    where: 'أسفل كل صفحات الموقع.',
    fields: [
      { key: 'footer.about', label: 'النبذة تحت الشعار', kind: 'text', def: 'مدرسة مستقلة غير تابعة لأي جهة، تهدف إلى نشر علوم القرآن وأهل البيت عليهم السلام.', max: 300 },
      { key: 'footer.bottom', label: 'السطر الأخير', kind: 'line', def: 'مدرسة نور الأوصياء للدراسات القرآنية · تأسست ١٥ جمادى الأولى ١٤٤٢ هـ', max: 160 },
    ],
  },
];

export const CONTENT_FIELDS = new Map(CONTENT_SECTIONS.flatMap((s) => s.fields.map((f) => [f.key, f] as const)));
export const DEFAULT_CONTENT: Record<string, string> = Object.fromEntries([...CONTENT_FIELDS.values()].map((f) => [f.key, f.def]));

export type SiteContent = Record<string, string>;

/** Pictures of the public site an admin can replace. Without an upload, a slot shows its built-in picture, or nothing. */
export const IMAGE_SLOTS: { slot: string; label: string; where: string; defaultSrc: string | null; defaultAlt: string }[] = [
  { slot: 'hero', label: 'صورة الواجهة', where: 'الصورة الكبيرة في أعلى الصفحة الرئيسية. الأفضل صورة طولية أو مربعة.', defaultSrc: '/img/mushaf.jpg', defaultAlt: 'مصحف مفتوح على حامله في الجامع' },
  { slot: 'about', label: 'صورة قسم «عن المدرسة»', where: 'بجانب نص التعريف في الصفحة الرئيسية. من دونها يظهر النص وحده.', defaultSrc: null, defaultAlt: '' },
  { slot: 'mahfal', label: 'صورة محفل التخرّج', where: 'أعلى بطاقة محفل التخرّج في الصفحة الرئيسية. من دونها تظهر البطاقة بلا صورة.', defaultSrc: null, defaultAlt: '' },
];
export const IMAGE_SLOT_NAMES = IMAGE_SLOTS.map((s) => s.slot);

// ---------------------------------------------------------------- validation

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

/** An https address with a host and no user name or password in it. */
export function cleanHttpsUrl(input: string, max = 300): string | null {
  const v = input.trim();
  if (!v || v.length > max || /\s/.test(v)) return null;
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:' || !u.hostname.includes('.') || u.username || u.password) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** A page of this site (/register, /courses#x) or an https address. */
export function cleanLink(input: string, max = 300): string | null {
  const v = input.trim();
  if (/^\/(?![/\\])[^\s]*$/.test(v) && v.length <= max) return v;
  return cleanHttpsUrl(v, max);
}

export type CleanResult = { value: string; error?: undefined } | { value?: undefined; error: string };

export function cleanField(field: ContentField, raw: string | undefined): CleanResult {
  const input = (raw ?? '').replace(CONTROL, '');
  const max = field.max ?? 300;
  if (field.kind === 'bool') return { value: input === 'on' || input === '1' ? '1' : '0' };

  const empty = (): CleanResult => (field.required ? { error: 'هذا الحقل مطلوب.' } : { value: '' });
  if (field.kind === 'line') {
    const v = input.replace(/\s+/g, ' ').trim();
    if (!v) return empty();
    return v.length > max ? { error: `النص أطول من ${max} حرفاً.` } : { value: v };
  }
  if (field.kind === 'text') {
    const v = input.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!v) return empty();
    return v.length > max ? { error: `النص أطول من ${max} حرفاً.` } : { value: v };
  }
  if (!input.trim()) return empty();
  if (field.kind === 'phone') {
    const v = normalizePhone(input);
    return v ? { value: v } : { error: 'اكتب رقم هاتف عراقياً صحيحاً، مثل 07701234567.' };
  }
  if (field.kind === 'url') {
    const v = cleanHttpsUrl(input, max);
    return v ? { value: v } : { error: 'اكتب رابطاً كاملاً يبدأ بـ https://' };
  }
  const v = cleanLink(input, max);
  return v ? { value: v } : { error: 'اكتب صفحة من الموقع تبدأ بـ / أو رابطاً كاملاً يبدأ بـ https://' };
}

/** Checks one section's form. Returns the clean value of every field, or the errors by field key. */
export function validateSection(section: ContentSection, raw: Record<string, string | undefined>) {
  const values: Record<string, string> = {};
  const errors: Record<string, string> = {};
  for (const f of section.fields) {
    const r = cleanField(f, raw[f.key]);
    if (r.error !== undefined) errors[f.key] = r.error;
    else values[f.key] = r.value;
  }
  if (section.id === 'announce' && values['announce.show'] === '1' && !values['announce.text'] && !errors['announce.text']) {
    errors['announce.text'] = 'اكتب نص الإعلان، أو أخفِ الشريط.';
  }
  return { values, errors };
}

// ---------------------------------------------------------------- reading

/** «0770 289 7973» from 07702897973. */
export const displayPhone = (p: string) => (/^07\d{9}$/.test(p) ? `${p.slice(0, 4)} ${p.slice(4, 7)} ${p.slice(7)}` : p);
const intl = (p: string) => (/^0\d{10}$/.test(p) ? `964${p.slice(1)}` : p.replace(/\D/g, ''));

export function contactOf(c: SiteContent) {
  const phone = c['contact.phone'];
  return {
    phone: displayPhone(phone),
    phoneHref: `tel:+${intl(phone)}`,
    whatsapp: `https://wa.me/${intl(c['contact.whatsapp'])}`,
    address: c['contact.address'],
    map: c['contact.map'] || null,
    social: [
      { label: 'يوتيوب', href: c['contact.youtube'] },
      { label: 'فيسبوك', href: c['contact.facebook'] },
      { label: 'إنستغرام', href: c['contact.instagram'] },
      { label: 'تيليغرام', href: c['contact.telegram'] },
      { label: 'تيك توك', href: c['contact.tiktok'] },
    ].filter((s) => s.href),
  };
}

/** Paragraphs of a multi-line text field. */
export const paragraphs = (text: string) => text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

export function timelineOf(c: SiteContent) {
  return Array.from({ length: TIMELINE_ROWS }, (_, i) => [c[`timeline.${i + 1}_year`], c[`timeline.${i + 1}_text`]] as const).filter(([y, t]) => y || t);
}

export function stepsOf(c: SiteContent) {
  return [1, 2, 3, 4].map((i) => ({ title: c[`steps.${i}_title`], text: c[`steps.${i}_text`] }));
}
