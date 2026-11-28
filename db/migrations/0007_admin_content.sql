-- 0007: لوحة إدارة كاملة: الدورات والأساتذة والدروس من القاعدة، ونصوص الموقع وصوره (طلب مهاب 28/11/2026).
-- إضافات فقط: أعمدة وجداول جديدة. لا يُحذف شيء ولا يُعاد كتابة ما في القاعدة؛ الصف الموجود لا يُملأ منه إلا عمود جديد فارغ.

-- ---------------------------------------------------------------- الدورات: حقول تديرها لوحة الإدارة
-- description يبقى كما كان: السطر القصير تحت اسم الدورة (مثل «أحكام التلاوة والتجويد»)، وهو ما كتبه فيه npm run seed.
alter table courses add column note text check (note is null or char_length(note) <= 200);              -- ملاحظة الحالة، مثل «تخرّجت في محفل ١٢ أيلول ٢٠٢٥»
alter table courses add column graduates text check (graduates is null or char_length(graduates) <= 40);  -- عدد المتخرجين كما في السجل
alter table courses add column schedule text check (schedule is null or char_length(schedule) <= 200);   -- مواعيد الحلقة كما تُكتب للطلاب
alter table courses add column seats integer check (seats is null or seats between 1 and 10000);         -- null = غير محدد
alter table courses add column registration_open boolean not null default true;
alter table courses add column featured boolean not null default false;                                  -- تظهر في الصفحة الرئيسية
alter table courses add column position integer;                                                         -- الترتيب في الموقع؛ null في آخر القائمة
alter table courses add column updated_at timestamptz not null default now();
create index courses_position_idx on courses (position, id);

-- visible: الدورة ظاهرة في الموقع. published يبقى بالمعنى الذي يعطيه له الكود قبل 0007: «يقبل التسجيل من الموقع»
-- (ذلك الكود يفتح التسجيل في كل دورة published وقائمة). لذلك يحفظه الكود الجديد دائماً visible و registration_open معاً:
-- لو رجع الموقع إلى نسخة أقدم، أو بقيت نسخة قديمة تعمل أثناء النشر، فلن تفتح التسجيل في دورة أغلقته لوحة الإدارة.
alter table courses add column visible boolean;
update courses set visible = published;
alter table courses alter column visible set not null;
alter table courses alter column visible set default true;

-- سجل الدورات من lib/data.ts (سجل المدرسة بتاريخ 18/11/2026). الموقع كان يعرضه من الكود، وصار يقرؤه من القاعدة.
create temporary table seed_courses (
  pos integer, name text, kind course_kind, kind_label text, teacher text, place text, started_on text, status course_status, note text, graduates text, featured boolean
);
insert into seed_courses values
  (1, 'دورة نغمية بالطريقة العراقية', 'nagham', 'النغم القرآني', 'الشيخ عباس المنشداوي', 'جامع وحسينية الإمام السجاد (ع)، البلديات', '٢٦ أيلول ٢٠٢٦', 'open', null, null, true),
  (2, 'دورة السيدة نرجس (ع)', 'tajweed', 'أحكام التلاوة والتجويد', 'الأستاذ علاء', 'جامع الإمام علي (ع)، البلديات', '٣ أيار ٢٠٢٦', 'open', null, null, true),
  (3, 'دورة غير مسمّاة في السجل', null, null, 'الشيخ أبو مصطفى الدراجي، الأستاذ يوسف طالب', 'جامع وحسينية الإمام السجاد (ع)، البلديات', '٣ أيار ٢٠٢٦', 'open', null, null, false),
  (4, 'دورة سكينة بنت الإمام الحسين (ع)', 'tahqiq', 'القراءة التحقيقية', 'الأستاذ ضياء اللامي', 'حسينية أئمة البقيع (ع)، البلديات، شارع الشريط', '١ أيار ٢٠٢٦', 'open', null, null, true),
  (5, 'دورة قطيع الكفين (ع) النغمية الثانية', 'nagham', 'النغم القرآني', 'الأستاذ علاء زامل الدراجي', 'جامع وحسينية الإمام السجاد (ع)، البلديات', '٧ تشرين الأول ٢٠٢٥', 'open', null, null, false),
  (6, 'دورة الرسول الأكرم محمد (ص)', 'tajweed', 'أحكام التلاوة والتجويد', 'الأستاذ أحمد حنش الذهبي', 'حي طارق', '٩ أيلول ٢٠٢٥', 'open', null, null, true),
  (7, 'دورة السيد حسن نصر الله', 'tahqiq', 'القراءة التحقيقية', 'الأستاذ وسام طالب', 'حسينية الحكيم، مدينة الصدر', '١٣ أيار ٢٠٢٥', 'open', null, null, false),
  (8, 'دورة فاطمة الزهراء (ع)', 'tajweed', 'أحكام التلاوة والتجويد', 'الأستاذ رسول فندي العايدي', 'حي طارق', '١٥ تشرين الثاني ٢٠٢٤', 'open', null, null, true),
  (9, 'دورة أئمة البقيع (ع)', 'tajweed', 'أحكام التلاوة والتجويد', 'الأستاذ أبو غزوان، الأستاذ سلام مجيد', 'جامع وحسينية الإمام السجاد (ع)، البلديات', '٩ حزيران ٢٠٢٤', 'open', null, null, false),
  (10, 'دورة الإمام الجواد (ع)', 'tahqiq', 'القراءة التحقيقية', 'الشيخ قاسم الكناني', 'حسينية أصحاب الكساء (ع)، حي طارق', '١ شباط ٢٠٢٣', 'open', null, null, true),
  (11, 'دورة الحسن المجتبى (ع)', 'tajweed', 'أحكام التلاوة والتجويد', 'الأستاذ أحمد الذهبي', null, '١ كانون الأول ٢٠٢٤', 'done', 'تخرّجت في محفل ١٢ أيلول ٢٠٢٥', '٣', false),
  (12, 'دورة الإمام المنتظر (عج)', null, null, 'السيد محمد البطاط، الشيخ أبو مصطفى الدراجي', null, '٢٩ تشرين الأول ٢٠٢٤', 'done', 'تخرّجت في محفل ١٢ أيلول ٢٠٢٥', '٦', false),
  (13, 'دورة أبي الفضل العباس (ع)', 'nagham', 'النغم القرآني', 'الأستاذ علاء', 'جامع أبي الفضل العباس (ع)، البلديات', '٣ أيار ٢٠٢٤', 'done', 'تخرّجت في محفل ١٢ أيلول ٢٠٢٥', null, false),
  (14, 'دورة قطيع الكفين (ع)', 'tajweed', 'أحكام التلاوة والتجويد', 'الأستاذ وسام طالب البنداوي', 'مدينة الصدر، الأورفلي', '١ أيلول ٢٠٢٣', 'done', 'تخرّجت في محفل ١٢ أيلول ٢٠٢٥', '٣', false),
  (15, 'دورة باب المراد الإمام الجواد (ع)', 'tajweed', 'أحكام التلاوة والتجويد', 'الشيخ صلاح الساعدي', null, '٢٠٢٣', 'done', 'تخرّجت في محفل ١٢ أيلول ٢٠٢٥', null, false),
  (16, 'دورة قطيع الكفين (ع) النغمية الأولى', 'nagham', 'النغم القرآني', 'الأستاذ حمزة مناتي', 'جامع وحسينية الإمام السجاد (ع)، البلديات', 'نيسان ٢٠٢٢', 'done', 'تخرّجت في محفل ١٢ أيلول ٢٠٢٥', null, false),
  (17, 'دورة الصديقة الكبرى (ع)', 'tahqiq', 'القراءة التحقيقية والإجازة بقراءة عاصم', 'الأستاذ ضياء اللامي', null, '١٤ آذار ٢٠٢١', 'done', 'انتهت ١٦ شباط ٢٠٢٥ · الاختبار ٥ نيسان ٢٠٢٥', '٥ مجازين', false),
  (18, 'دورة خاتم المرسلين (ص)', 'tajweed', 'أحكام التلاوة والتجويد', 'الأستاذ ضياء اللامي', null, '٢٠٢١', 'done', 'انتهت ١٢ شباط ٢٠٢٢', '٥', false),
  (19, 'دورة زين العابدين (ع)', 'tajweed', 'أحكام التلاوة والتجويد', 'الشيخ قاسم الكناني', 'جامع وحسينية الإمام السجاد (ع)، البلديات', '٢٠٢١', 'unknown', null, null, false),
  (20, 'دورة بقية الله (عج)', 'tahqiq', 'القراءة التحقيقية', 'الأستاذ ضياء اللامي', 'حسينية أبي الفضل العباس (ع) ثم جامع الإمام السجاد (ع)', null, 'unknown', null, null, false);

-- دورة موجودة بالاسم نفسه: تُملأ أعمدتها الجديدة فقط (فارغة لأنها أُضيفت للتو)، ولا يُمسّ شيء مما كان فيها.
update courses c set note = s.note, graduates = s.graduates, featured = s.featured
from seed_courses s
where c.name = s.name;

-- دورة ناقصة: تُضاف ظاهرةً في الموقع كما كانت تظهر من الكود (visible)، والتسجيل فيها مغلق حتى يفتحه مشرف من لوحة الإدارة
-- (registration_open = false، ومعه published = false فلا يفتحها كود أقدم أيضاً).
insert into courses (name, kind, description, teacher, place, started_on, status, visible, published, note, graduates, featured, registration_open)
select s.name, s.kind, s.kind_label, s.teacher, s.place, s.started_on, s.status, true, false, s.note, s.graduates, s.featured, false
from seed_courses s
where not exists (select 1 from courses c where c.name = s.name)
order by s.pos;

-- الترتيب: ترتيب السجل أولاً، ثم أي دورة أخرى بترتيب إضافتها.
update courses c set position = o.rn
from (select c2.id, row_number() over (order by s.pos nulls last, c2.id) as rn from courses c2 left join seed_courses s on s.name = c2.name) o
where c.id = o.id;

drop table seed_courses;

-- ---------------------------------------------------------------- الأساتذة
create table teachers (
  id         bigint generated always as identity primary key,
  name       text not null check (char_length(name) between 2 and 80),
  title      text not null default '' check (char_length(title) <= 80),
  specialty  text check (specialty is null or char_length(specialty) <= 80),
  position   integer not null,
  published  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index teachers_name_key on teachers (name);
create index teachers_position_idx on teachers (position, id);

insert into teachers (position, name, title, specialty) values
  (1, 'قاسم الكناني', 'الشيخ المقرئ · مدير المدرسة', 'القراءة التحقيقية'),
  (2, 'عباس المنشداوي', 'الشيخ · القارئ والمحكم الدولي', 'النغم القرآني'),
  (3, 'ضياء اللامي', 'الأستاذ المقرئ', 'القراءة التحقيقية والإجازة'),
  (4, 'علاء زامل الدراجي', 'القارئ الأستاذ', 'النغم والتجويد'),
  (5, 'حمزة مناتي اللامي', 'الأستاذ', 'النغم القرآني'),
  (6, 'وسام طالب البنداوي', 'الأستاذ', 'التجويد والقراءة التحقيقية'),
  (7, 'صلاح الساعدي', 'الشيخ', 'أحكام التلاوة والتجويد'),
  (8, 'محمد البطاط', 'السيد', null),
  (9, 'أبو مصطفى الدراجي', 'الشيخ', null),
  (10, 'يوسف طالب', 'الأستاذ المقرئ', null),
  (11, 'أبو غزوان', 'الأستاذ', 'أحكام التلاوة والتجويد'),
  (12, 'سلام مجيد', 'الأستاذ', 'أحكام التلاوة والتجويد'),
  (13, 'أحمد حنش الذهبي', 'الأستاذ · جناح حي طارق', 'أحكام التلاوة والتجويد'),
  (14, 'رسول فندي العايدي', 'الأستاذ · جناح حي طارق', 'أحكام التلاوة والتجويد')
on conflict do nothing;

-- أساتذة الدورة. سطر الأستاذ في الدورة (courses.teacher) يبقى النص المعروض؛ هذا الجدول يربطها بقائمة الأساتذة.
create table course_teachers (
  course_id  bigint not null references courses(id) on delete cascade,
  teacher_id bigint not null references teachers(id) on delete cascade,
  position   integer not null default 0,
  primary key (course_id, teacher_id)
);
create index course_teachers_teacher_idx on course_teachers (teacher_id);

-- الربط الأول: الأستاذ الذي يرد اسمه الكامل في سطر الدورة. الاسم الناقص (مثل «الأستاذ علاء») لا يُخمَّن.
insert into course_teachers (course_id, teacher_id, position)
select c.id, t.id, strpos(c.teacher, t.name)
from courses c join teachers t on strpos(c.teacher, t.name) > 0
on conflict do nothing;

-- ---------------------------------------------------------------- نصوص الموقع
-- القيم الافتراضية في الكود (lib/content-schema.ts). هنا ما غيّره مشرف فقط؛ جدول فارغ يعني الموقع كما كان.
create table site_content (
  key        text primary key check (key ~ '^[a-z0-9_.]{1,60}$'),
  value      text not null check (char_length(value) <= 2000),
  updated_by bigint references admins(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- صور الموقع (صورة الواجهة وصور الأقسام)
-- مثل معرض الصور: في القاعدة نفسها، تُصغَّر في متصفح المشرف، والخادم يتحقق من نوعها وحجمها.
create table site_images (
  slot       text primary key check (slot ~ '^[a-z0-9_]{1,30}$'),
  alt        text not null default '' check (char_length(alt) <= 140),
  mime       text not null check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  bytes      bytea not null check (octet_length(bytes) between 1 and 5242880),
  width      integer not null check (width between 1 and 10000),
  height     integer not null check (height between 1 and 10000),
  updated_by bigint references admins(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- معرض الصور: استبدال صورة في مكانها
-- updated_at يدخل في رابط الصورة، فيرى الزائر الصورة الجديدة فوراً بدل نسخة محفوظة في متصفحه.
alter table gallery_images add column updated_at timestamptz not null default now();

-- ---------------------------------------------------------------- سجل العمليات: التصفية حسب المشرف
create index audit_log_admin_idx on audit_log (admin_id, created_at desc);
