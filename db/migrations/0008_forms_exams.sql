-- 0008: الاستبيانات والامتحانات بروابط ترسلها الإدارة (طلب مهاب 28/11/2026). إضافات فقط: لا يتغيّر جدول قائم.
--
-- مبادئ:
--   * الرابط /f/<token> يحمل رمزاً عشوائياً (١٢٨ بت) لا رقم النموذج، فلا تُخمَّن روابط النماذج الأخرى.
--   * الإجابة الصحيحة لا تخرج من الخادم قبل التسليم، والدرجة تُحسب في الخادم وتُحفظ مع كل إجابة.
--   * مدة الامتحان تُحسب من وقت البدء المحفوظ هنا (deadline_at)، لا من ساعة جهاز الطالب.
--   * phone_key بصمة hmac للرقم بمفتاح APP_SECRET، مختلفة في كل نموذج: تمنع تكرار الإجابة حتى في الاستبيان
--     المجهول الذي لا يُحفظ فيه الاسم ولا الرقم.
--   * حذف النموذج يحذف أسئلته وإجاباته، وحذف الطالب يحذف إجاباته المرتبطة بحسابه (on delete cascade).
--   * السؤال الذي عليه إجابات لا يُحذف (مفتاح form_answers إلى form_items بلا cascade).

create table forms (
  id                 bigint generated always as identity primary key,
  token              text not null unique check (token ~ '^[A-Za-z0-9_-]{20,64}$'),
  kind               text not null check (kind in ('survey', 'exam')),
  title              text not null check (char_length(title) between 3 and 120),
  description        text not null default '' check (char_length(description) <= 1000),
  course_id          bigint references courses(id) on delete set null,
  opens_at           timestamptz,
  closes_at          timestamptz,
  is_open            boolean not null default false,   -- مفتاح الاستقبال: يبدأ النموذج مغلقاً حتى يفتحه المشرف
  one_per_phone      boolean not null default true,
  anonymous          boolean not null default false,   -- للاستبيان فقط: لا يُطلب الاسم ولا يُحفظ الرقم
  pass_percent       integer check (pass_percent between 1 and 100),
  time_limit_minutes integer check (time_limit_minutes between 1 and 300),
  show_score         boolean not null default true,
  show_answers       boolean not null default false,
  created_by         bigint references admins(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (closes_at is null or opens_at is null or closes_at > opens_at),
  check (kind = 'survey' or not anonymous),
  check (kind = 'exam' or (pass_percent is null and time_limit_minutes is null))
);
create index forms_created_idx on forms (created_at desc);
create index forms_course_idx on forms (course_id);

-- correct: الإجابات الصحيحة للامتحان (مصفوفة نصوص من الخيارات). points: درجة السؤال، صفر في الاستبيان.
create table form_items (
  id       bigint generated always as identity primary key,
  form_id  bigint not null references forms(id) on delete cascade,
  kind     text not null check (kind in ('single', 'multi', 'yes_no', 'short_text', 'long_text', 'rating')),
  label    text not null check (char_length(label) between 1 and 300),
  options  jsonb not null default '[]' check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) <= 12),
  required boolean not null default false,
  position integer not null,
  correct  jsonb not null default '[]' check (jsonb_typeof(correct) = 'array'),
  points   integer not null default 0 check (points between 0 and 100),
  unique (id, form_id)
);
create index form_items_form_idx on form_items (form_id, position);

-- إجابة واحدة لشخص واحد. في الامتحان المؤقّت تُنشأ عند البدء وتُكمَّل عند التسليم.
-- dedupe_key = phone_key حين تنطبق قاعدة «إجابة واحدة لكل رقم»، والقيد الفريد يمنع إجابتين متزامنتين.
-- attempt_hash: تجزئة sha256 لرمز المحاولة في كوكي المتصفح، لا الرمز نفسه.
create table form_responses (
  id              bigint generated always as identity primary key,
  form_id         bigint not null references forms(id) on delete cascade,
  respondent_name text check (char_length(respondent_name) between 1 and 80),
  phone           text check (phone ~ '^07[3-9][0-9]{8}$'),
  phone_key       text,
  dedupe_key      text,
  student_id      bigint references students(id) on delete cascade,
  attempt_hash    text unique,
  started_at      timestamptz not null default now(),
  deadline_at     timestamptz,
  submitted_at    timestamptz,
  score           integer,
  max_score       integer,
  needs_grading   boolean not null default false,
  passed          boolean,
  unique (id, form_id),
  unique (form_id, dedupe_key),
  check (deadline_at is null or deadline_at > started_at),
  check ((respondent_name is null) = (phone is null))
);
create index form_responses_form_idx on form_responses (form_id, started_at desc);
create index form_responses_phone_key_idx on form_responses (form_id, phone_key);
create index form_responses_started_idx on form_responses (started_at);
create index form_responses_student_idx on form_responses (student_id);

-- الإجابة لا تُقبل إلا على سؤال من أسئلة نموذج الإجابة نفسه (مفتاحان مركّبان).
create table form_answers (
  response_id    bigint not null,
  form_id        bigint not null,
  item_id        bigint not null,
  answer         jsonb not null,
  is_correct     boolean,
  points_awarded integer check (points_awarded between 0 and 100),
  primary key (response_id, item_id),
  foreign key (response_id, form_id) references form_responses (id, form_id) on delete cascade,
  foreign key (item_id, form_id) references form_items (id, form_id)
);
create index form_answers_item_idx on form_answers (item_id);
create index form_answers_form_idx on form_answers (form_id);

-- علامة «أُرسل» يضعها المشرف بنفسه بعد أن يفتح واتساب للطالب. الموقع لا يرسل شيئاً.
create table form_invites (
  form_id    bigint not null references forms(id) on delete cascade,
  student_id bigint not null references students(id) on delete cascade,
  sent_at    timestamptz not null default now(),
  sent_by    bigint references admins(id) on delete set null,
  primary key (form_id, student_id)
);
create index form_invites_student_idx on form_invites (student_id);

-- محاولات الإرسال لكل نموذج، للحدّ من الإغراق من عنوان واحد أو برقم واحد. تُحذف السجلات الأقدم من يوم.
create table form_submit_attempts (
  id         bigint generated always as identity primary key,
  form_id    bigint not null references forms(id) on delete cascade,
  ip         text not null,
  phone_key  text,
  created_at timestamptz not null default now()
);
create index form_submit_attempts_ip_idx on form_submit_attempts (form_id, ip, created_at desc);
create index form_submit_attempts_phone_idx on form_submit_attempts (form_id, phone_key, created_at desc);
create index form_submit_attempts_created_idx on form_submit_attempts (created_at);
