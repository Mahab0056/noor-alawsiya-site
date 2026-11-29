-- 0009: المكتبة العامة: مجموعات فيديو يراها كل زائر (طلب مهاب، «صفحة عامة للكل»، 29/11/2026). إضافات فقط: لا يتغيّر جدول قائم.
--
-- مبادئ:
--   * لا يُرفع فيديو إلى الموقع ولا يُنسخ: يُحفظ رقم فيديو يوتيوب فقط، ويُعرض من youtube-nocookie كدروس الدورات
--     (قرار مهاب 18/11). صاحب القناة يسمح بالتضمين.
--   * credit سطر النسبة الذي يظهر في الصفحة وتحت كل فيديو، مع رابط الفيديو على يوتيوب.
--   * parts_total عدد أجزاء المجموعة حين تكون أجزاءً مرقّمة (الختمة ٣٠). الجزء الذي لم يُضف بعد، أو أخفاه المشرف،
--     يظهر للزوار «قريباً» بدل أن يختفي.
--   * لا يرى الزائر إلا المجموعة المنشورة، ولا يرى فيها إلا الفيديو المنشور.
--   * الترحيل يمكن تشغيله مرة ثانية بلا أثر (if not exists و on conflict do nothing).

create table if not exists library_collections (
  id          bigint generated always as identity primary key,
  slug        text not null unique check (char_length(slug) between 2 and 60 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title       text not null check (char_length(title) between 2 and 120),
  description text not null default '' check (char_length(description) <= 1000),
  credit      text not null default '' check (char_length(credit) <= 300),
  parts_total integer check (parts_total between 1 and 300),
  published   boolean not null default false,
  position    integer not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists library_collections_position_idx on library_collections (position, id);

-- part: رقم الجزء (اختياري لمجموعة غير مرقّمة). لا يتكرّر رقم الجزء ولا الفيديو في المجموعة نفسها.
create table if not exists library_items (
  id            bigint generated always as identity primary key,
  collection_id bigint not null references library_collections(id) on delete cascade,
  part          integer check (part between 1 and 999),
  title         text not null check (char_length(title) between 1 and 120),
  video_id      text not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  published     boolean not null default true,
  position      integer not null,
  created_at    timestamptz not null default now(),
  unique (collection_id, video_id),
  unique (collection_id, part)
);
create index if not exists library_items_order_idx on library_items (collection_id, position, id);

-- أول مجموعة: الختمة القرآنية المرتلة بصوت القارئ الدكتور فخري العكيلي، من قناة أحمد المندلاوي على يوتيوب.
-- وصلت ٢٧ جزءاً؛ الأجزاء ٢٧ و٢٨ و٣٠ لم تصل بعد فتظهر «قريباً» حتى يضيفها مشرف من /admin/library.
insert into library_collections (slug, title, description, credit, parts_total, published, position)
values (
  'khatma',
  'الختمة القرآنية المرتلة',
  'تلاوة مرتّلة للقرآن الكريم جزءاً بعد جزء، بصوت القارئ الدكتور فخري العكيلي.',
  'تلاوة القارئ الدكتور فخري العكيلي · من قناة أحمد المندلاوي على يوتيوب',
  30,
  true,
  (select coalesce(max(position), 0) + 1 from library_collections)
)
on conflict (slug) do nothing;

insert into library_items (collection_id, part, title, video_id, published, position)
select c.id, v.part, v.title, v.video_id, true, v.part
from library_collections c
cross join (values
  (1,  'الجزء الأول',               'mPOc9EpgMQc'),
  (2,  'الجزء الثاني',              'U56ZlzPzlqg'),
  (3,  'الجزء الثالث',              '1_hf9rWS_Rk'),
  (4,  'الجزء الرابع',              'XmpwcmxsVy8'),
  (5,  'الجزء الخامس',              '8N-k3egI3uU'),
  (6,  'الجزء السادس',              'EYbxGqzIlo0'),
  (7,  'الجزء السابع',              'DxR_gFNhoGU'),
  (8,  'الجزء الثامن',              'YHPwZSAPvrU'),
  (9,  'الجزء التاسع',              'DJ7Vrw5wzSg'),
  (10, 'الجزء العاشر',              'EK1TBbD0cH8'),
  (11, 'الجزء الحادي عشر',          'MabHKbyrFyw'),
  (12, 'الجزء الثاني عشر',          'DKaD1hAhysw'),
  (13, 'الجزء الثالث عشر',          'etuZupei1Os'),
  (14, 'الجزء الرابع عشر',          'SH93ec_DD8g'),
  (15, 'الجزء الخامس عشر',          'ci3VAOtAtMg'),
  (16, 'الجزء السادس عشر',          'dnTOpmevUC8'),
  (17, 'الجزء السابع عشر',          'e3GdLUvj_Ic'),
  (18, 'الجزء الثامن عشر',          'qrTvLaU5wN4'),
  (19, 'الجزء التاسع عشر',          'sGUGp6F6r3w'),
  (20, 'الجزء العشرون',             'VcpHZvjdVD4'),
  (21, 'الجزء الحادي والعشرون',     'A5Q8x37XPQI'),
  (22, 'الجزء الثاني والعشرون',     'j2zmzvdHW9s'),
  (23, 'الجزء الثالث والعشرون',     'Ftif-I2fZqE'),
  (24, 'الجزء الرابع والعشرون',     'pIYtYy9c-QQ'),
  (25, 'الجزء الخامس والعشرون',     'aY_LD4zBmGA'),
  (26, 'الجزء السادس والعشرون',     'YWxyqOcij_8'),
  (29, 'الجزء التاسع والعشرون',     'ntJV8xJ0U8o')
) as v(part, title, video_id)
where c.slug = 'khatma'
on conflict do nothing;
