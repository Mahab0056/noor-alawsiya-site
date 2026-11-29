// The public video library (migration 0009) on an in-memory PGlite database. Invented data only, apart from the
// school's khatma: the 27 parts Mahab sent on 29/11/2026 (part number, YouTube id).
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { PGlite, type Transaction } from '@electric-sql/pglite';
import { createAdmin } from '@/lib/accounts';
import { ACTION_LABEL, AUDIT_SECTIONS, listAudit } from '@/lib/audit';
import { migrate, resetDbForTests, type Db } from '@/lib/db';
import {
  deleteItem,
  getCollection,
  listCollections,
  listItems,
  moveCollection,
  moveItem,
  publicCollection,
  saveCollection,
  saveItem,
  setCollectionPublished,
  setItemPublished,
} from '@/lib/library';
import { partsCount, partTitle, validateCollection, validateItem, withComingSoon, type CollectionInput, type ItemInput } from '@/lib/library-rules';
import { youtubeEmbedUrl, youtubeId, youtubeThumbUrl } from '@/lib/youtube';

const MIGRATIONS = path.join(process.cwd(), 'db', 'migrations');

/** The parts as sent: [part, YouTube id]. Parts 27, 28 and 30 were not provided. */
const KHATMA: [number, string][] = [
  [1, 'mPOc9EpgMQc'], [2, 'U56ZlzPzlqg'], [3, '1_hf9rWS_Rk'], [4, 'XmpwcmxsVy8'], [5, '8N-k3egI3uU'], [6, 'EYbxGqzIlo0'], [7, 'DxR_gFNhoGU'],
  [8, 'YHPwZSAPvrU'], [9, 'DJ7Vrw5wzSg'], [10, 'EK1TBbD0cH8'], [11, 'MabHKbyrFyw'], [12, 'DKaD1hAhysw'], [13, 'etuZupei1Os'], [14, 'SH93ec_DD8g'],
  [15, 'ci3VAOtAtMg'], [16, 'dnTOpmevUC8'], [17, 'e3GdLUvj_Ic'], [18, 'qrTvLaU5wN4'], [19, 'sGUGp6F6r3w'], [20, 'VcpHZvjdVD4'], [21, 'A5Q8x37XPQI'],
  [22, 'j2zmzvdHW9s'], [23, 'Ftif-I2fZqE'], [24, 'pIYtYy9c-QQ'], [25, 'aY_LD4zBmGA'], [26, 'YWxyqOcij_8'], [29, 'ntJV8xJ0U8o'],
];
const CREDIT = 'تلاوة القارئ الدكتور فخري العكيلي · من قناة أحمد المندلاوي على يوتيوب';

let db: Db;
let adminId: number;
let khatmaId: number;

const collectionInput = (over: Partial<CollectionInput> = {}): CollectionInput => ({ title: 'محاضرات تجريبية', slug: 'test-lectures', description: '', credit: '', partsTotal: '', published: false, ...over });
const itemInput = (over: Partial<ItemInput> = {}): ItemInput => ({ video: '', title: '', part: '', published: true, ...over });
const actions = async () => (await db.query<{ action: string }>(`select action from audit_log where action like 'library.%' order by id`)).map((r) => r.action);

/** A PGlite database wrapped like lib/db.ts does, for migrating a database that is not the test one. */
async function liteDb() {
  const lite = await PGlite.create('memory://');
  const wrap = (q: PGlite | Transaction, inTx: boolean): Db => ({
    query: async (text, params) => (await q.query(text, params)).rows as never[],
    exec: async (sql) => void (await q.exec(sql)),
    tx: (fn) => (inTx ? fn(wrap(q, true)) : lite.transaction((t) => fn(wrap(t, true)))),
    close: () => lite.close(),
  });
  return wrap(lite, false);
}

before(async () => {
  db = await resetDbForTests();
  adminId = (await createAdmin(db, { name: 'مشرف المكتبة', email: 'library@example.test' })).adminId;
  const [k] = await db.query<{ id: string }>(`select id from library_collections where slug = 'khatma'`);
  khatmaId = Number(k.id);
});
after(async () => {
  await db.close();
});

// ---------------------------------------------------------------- migration 0009

test('an empty database takes every migration, and the khatma arrives published with its 27 parts in order', async () => {
  const names = (await db.query<{ name: string }>('select name from schema_migrations order by name')).map((r) => r.name);
  assert.equal(names.at(-1), '0009_library.sql');

  const khatma = await getCollection(db, khatmaId);
  assert.ok(khatma);
  assert.deepEqual(
    [khatma.slug, khatma.title, khatma.credit, khatma.partsTotal, khatma.published, khatma.items, khatma.publishedItems, khatma.coverVideoId],
    ['khatma', 'الختمة القرآنية المرتلة', CREDIT, 30, true, 27, 27, 'mPOc9EpgMQc']
  );
  const items = await listItems(db, khatmaId);
  assert.deepEqual(items.map((i) => [i.part, i.videoId]), KHATMA, 'the parts and ids exactly as sent, in part order');
  assert.ok(items.every((i) => i.published));
  assert.deepEqual(items.map((i) => i.title), KHATMA.map(([part]) => partTitle(part)), 'titles in correct Arabic ordinals');
  assert.equal(items[0].title, 'الجزء الأول');
  assert.equal(items[20].title, 'الجزء الحادي والعشرون');
  assert.equal(items.at(-1)!.title, 'الجزء التاسع والعشرون');
  assert.ok(items.every((i) => !i.title.includes('الجزاء')), 'not the YouTube titles\' spelling');
});

test('a database at 0008 takes 0009 on the next start, keeps its rows, and running 0009 again adds nothing', async () => {
  const old = await liteDb();
  try {
    await old.exec('create table schema_migrations (name text primary key, applied_at timestamptz not null default now())');
    for (const f of (await readdir(MIGRATIONS)).filter((f) => f.endsWith('.sql') && f < '0009').sort()) {
      await old.exec(await readFile(path.join(MIGRATIONS, f), 'utf8'));
      await old.query('insert into schema_migrations (name) values ($1)', [f]);
    }
    // The live site at 0008: the school's courses (from 0007), an admin, an audit entry, a gallery picture.
    const [a] = await old.query<{ id: string }>(`insert into admins (name, email) values ('مشرف قديم', 'old@example.test') returning id`);
    await old.query(`insert into audit_log (admin_id, action, target) values ($1, 'course.edit', 'course:1')`, [a.id]);
    const before = {
      courses: await old.query('select id, name, visible from courses order by id'),
      audit: await old.query('select id, action, target from audit_log order by id'),
      admins: await old.query('select id, email from admins order by id'),
    };
    assert.equal((await old.query(`select to_regclass('library_collections') as t`))[0].t, null, 'no library before 0009');

    assert.deepEqual(await migrate(old), ['0009_library.sql']);
    assert.deepEqual(await migrate(old), [], 'and only once');
    assert.deepEqual(await old.query('select id, name, visible from courses order by id'), before.courses, 'courses untouched');
    assert.deepEqual(await old.query('select id, action, target from audit_log order by id'), before.audit, 'audit log untouched');
    assert.deepEqual(await old.query('select id, email from admins order by id'), before.admins, 'admins untouched');

    const count = async () => (await old.query<{ c: number; i: number }>(`select (select count(*)::int from library_collections) as c, (select count(*)::int from library_items) as i`))[0];
    assert.deepEqual(await count(), { c: 1, i: 27 });
    // The seed is idempotent: the same file run by hand again changes nothing.
    await old.exec(await readFile(path.join(MIGRATIONS, '0009_library.sql'), 'utf8'));
    assert.deepEqual(await count(), { c: 1, i: 27 });
  } finally {
    await old.close();
  }
});

test('the database itself refuses a bad video id, a repeated video or part, and a bad address', async () => {
  const bad = (sql: string, params: unknown[]) => assert.rejects(db.query(sql, params));
  const insert = 'insert into library_items (collection_id, part, title, video_id, position) values ($1, $2, $3, $4, 99)';
  await bad(insert, [khatmaId, null, 'قصير', 'abc']);
  await bad(insert, [khatmaId, null, 'برموز', 'mPOc9EpgMQ"']);
  await bad(insert, [khatmaId, null, 'مكرر', 'mPOc9EpgMQc']);
  await bad(insert, [khatmaId, 1, 'جزء مكرر', 'aaaaaaaaaaa']);
  await bad('insert into library_collections (slug, title, position) values ($1, $2, 9)', ['Bad Slug', 'مجموعة']);
  assert.equal((await listItems(db, khatmaId)).length, 27);
});

// ---------------------------------------------------------------- rules

test('YouTube ids and links are validated, and the player uses youtube-nocookie', () => {
  for (const v of ['mPOc9EpgMQc', ' 8N-k3egI3uU ', 'https://youtu.be/1_hf9rWS_Rk', 'https://www.youtube.com/watch?v=pIYtYy9c-QQ&list=PL1', 'youtube.com/shorts/YWxyqOcij_8', 'https://www.youtube-nocookie.com/embed/ntJV8xJ0U8o']) {
    assert.ok(youtubeId(v), v);
    assert.deepEqual(validateItem(itemInput({ video: v, part: '3' })).errors, {}, v);
  }
  for (const v of ['', 'mPOc9EpgMQ', 'mPOc9EpgMQcc', 'mPOc9EpgM Q', 'mPOc9EpgMQ!', 'https://evil.example/watch?v=mPOc9EpgMQc', 'javascript:alert(1)', 'https://vimeo.com/76979871']) {
    assert.equal(youtubeId(v), null, v);
    assert.ok(validateItem(itemInput({ video: v, part: '3' })).errors.video, v);
  }
  assert.equal(validateItem(itemInput({ video: 'https://youtu.be/1_hf9rWS_Rk', part: '٣' })).clean.videoId, '1_hf9rWS_Rk');
  assert.equal(youtubeEmbedUrl('mPOc9EpgMQc', { autoplay: true }), 'https://www.youtube-nocookie.com/embed/mPOc9EpgMQc?rel=0&autoplay=1&playsinline=1');
  assert.equal(youtubeEmbedUrl('mPOc9EpgMQc'), 'https://www.youtube-nocookie.com/embed/mPOc9EpgMQc?rel=0', 'course lessons keep their embed');
  assert.equal(youtubeThumbUrl('mPOc9EpgMQc', 'mq'), 'https://i.ytimg.com/vi/mPOc9EpgMQc/mqdefault.jpg');
});

test('a part takes its name in Arabic ordinals when the title is left empty; a part number must be a number', () => {
  assert.deepEqual([1, 2, 10, 11, 12, 19, 20, 21, 27, 28, 29, 30].map(partTitle), [
    'الجزء الأول', 'الجزء الثاني', 'الجزء العاشر', 'الجزء الحادي عشر', 'الجزء الثاني عشر', 'الجزء التاسع عشر', 'الجزء العشرون',
    'الجزء الحادي والعشرون', 'الجزء السابع والعشرون', 'الجزء الثامن والعشرون', 'الجزء التاسع والعشرون', 'الجزء الثلاثون',
  ]);
  assert.deepEqual([1, 2, 3, 10, 11, 30].map(partsCount), ['جزء واحد', 'جزءان', '٣ أجزاء', '١٠ أجزاء', '١١ جزءاً', '٣٠ جزءاً']);
  assert.equal(validateItem(itemInput({ video: 'mPOc9EpgMQc', part: '٢٧' })).clean.title, 'الجزء السابع والعشرون', 'Arabic digits are read');
  assert.equal(validateItem(itemInput({ video: 'mPOc9EpgMQc', part: '5', title: ' تلاوة  خاصة ' })).clean.title, 'تلاوة خاصة', 'a written title wins');
  assert.ok(validateItem(itemInput({ video: 'mPOc9EpgMQc' })).errors.title, 'no part and no title');
  assert.ok(validateItem(itemInput({ video: 'mPOc9EpgMQc', part: 'خمسة' })).errors.part);
  assert.ok(validateItem(itemInput({ video: 'mPOc9EpgMQc', part: '0' })).errors.part);
  assert.ok(validateItem(itemInput({ video: 'mPOc9EpgMQc', title: 'ع'.repeat(121) })).errors.title);

  assert.deepEqual(validateCollection(collectionInput({ slug: ' Khatma-2 ' })).clean.slug, 'khatma-2');
  for (const slug of ['', 'a', 'ختمة', 'two words', '-lead', 'trail-', 'double--dash', 'x'.repeat(61)]) assert.ok(validateCollection(collectionInput({ slug })).errors.slug, slug);
  assert.ok(validateCollection(collectionInput({ partsTotal: '301' })).errors.partsTotal);
  assert.equal(validateCollection(collectionInput({ partsTotal: '٣٠' })).clean.partsTotal, 30);
  assert.ok(validateCollection(collectionInput({ title: ' ' })).errors.title);
});

test('missing parts of a numbered collection read «قريباً» in their place', () => {
  const items = KHATMA.map(([part, videoId], i) => ({ id: i + 1, part, title: partTitle(part), videoId }));
  const grid = withComingSoon(items, 30);
  assert.equal(grid.length, 30);
  assert.deepEqual(grid.map((e) => (e.kind === 'soon' ? `soon ${e.part}` : e.item.part)).slice(24), [25, 26, 'soon 27', 'soon 28', 29, 'soon 30']);
  assert.deepEqual(grid.filter((e) => e.kind === 'soon').map((e) => e.kind === 'soon' && e.title), ['الجزء السابع والعشرون', 'الجزء الثامن والعشرون', 'الجزء الثلاثون']);
  assert.equal(withComingSoon(items, null).length, 27, 'an unnumbered collection shows only its videos');
  assert.deepEqual(withComingSoon([], 3).map((e) => e.kind), ['soon', 'soon', 'soon']);
});

// ---------------------------------------------------------------- what visitors see

test('visitors see only published collections and published videos; a hidden part reads «قريباً»', async () => {
  const shown = await publicCollection(db, 'khatma');
  assert.equal(shown?.items.length, 27);
  assert.deepEqual((await listCollections(db, { publicOnly: true })).map((c) => c.slug), ['khatma']);

  const part5 = (await listItems(db, khatmaId)).find((i) => i.part === 5)!;
  await setItemPublished(db, adminId, khatmaId, part5.id, false);
  const after = await publicCollection(db, 'khatma');
  assert.equal(after?.items.length, 26);
  assert.ok(!after!.items.some((i) => i.videoId === part5.videoId), 'the hidden video is not sent to the page');
  const grid = withComingSoon(after!.items, after!.collection.partsTotal);
  assert.deepEqual(grid[4], { kind: 'soon', part: 5, title: 'الجزء الخامس' });
  assert.equal((await getCollection(db, khatmaId))?.publishedItems, 26);
  await setItemPublished(db, adminId, khatmaId, part5.id, true);

  const draft = await saveCollection(db, adminId, null, collectionInput({ slug: 'draft-only' }));
  assert.ok(draft.ok);
  await saveItem(db, adminId, draft.id, null, itemInput({ video: 'aaaaaaaaaaa', title: 'فيديو في مجموعة مخفية' }));
  assert.equal(await publicCollection(db, 'draft-only'), null, 'a new collection starts hidden');
  assert.deepEqual((await listCollections(db, { publicOnly: true })).map((c) => c.slug), ['khatma']);
  assert.deepEqual((await listCollections(db)).map((c) => c.slug), ['khatma', 'draft-only'], 'the panel sees both');

  await setCollectionPublished(db, adminId, khatmaId, false);
  assert.equal(await publicCollection(db, 'khatma'), null, 'a hidden collection is not found');
  assert.deepEqual(await listCollections(db, { publicOnly: true }), []);
  await setCollectionPublished(db, adminId, khatmaId, true);
  assert.equal(await publicCollection(db, '../khatma'), null);
  assert.equal(await publicCollection(db, 'nope'), null);
});

// ---------------------------------------------------------------- the admin panel

test('a video is added by its link in its place by part number, edited, hidden, moved and deleted, each step logged', async () => {
  const before = await actions();
  const p27 = await saveItem(db, adminId, khatmaId, null, itemInput({ video: 'https://youtu.be/bbbbbbbbbbb', part: '27' }));
  assert.ok(p27.ok);
  let items = await listItems(db, khatmaId);
  assert.deepEqual(items.map((i) => i.part).slice(-3), [26, 27, 29], 'part 27 goes before part 29, not at the end');
  assert.equal(items.find((i) => i.id === p27.id)?.title, 'الجزء السابع والعشرون');

  const dupVideo = await saveItem(db, adminId, khatmaId, null, itemInput({ video: 'https://www.youtube.com/watch?v=mPOc9EpgMQc', part: '28' }));
  assert.ok(!dupVideo.ok && dupVideo.errors.video, 'the same video twice is refused');
  const dupPart = await saveItem(db, adminId, khatmaId, null, itemInput({ video: 'ccccccccccc', part: '29' }));
  assert.ok(!dupPart.ok && dupPart.errors.part, 'the same part twice is refused');
  const badLink = await saveItem(db, adminId, khatmaId, null, itemInput({ video: 'https://example.com/v.mp4', part: '28' }));
  assert.ok(!badLink.ok && badLink.errors.video);
  const noCollection = await saveItem(db, adminId, 999999, null, itemInput({ video: 'ddddddddddd', part: '1' }));
  assert.ok(!noCollection.ok && noCollection.errors.form);
  const extra = await saveItem(db, adminId, khatmaId, null, itemInput({ video: 'eeeeeeeeeee', title: 'دعاء الختم' }));
  assert.ok(extra.ok);
  assert.equal((await listItems(db, khatmaId)).at(-1)?.id, extra.id, 'a video without a part number goes last');

  const edited = await saveItem(db, adminId, khatmaId, p27.id, itemInput({ video: 'bbbbbbbbbbb', part: '28', title: 'الجزء الثامن والعشرون (تجريبي)', published: false }));
  assert.ok(edited.ok);
  const editedPart = await saveItem(db, adminId, khatmaId, p27.id, itemInput({ video: 'bbbbbbbbbbb', part: '1' }));
  assert.ok(!editedPart.ok && editedPart.errors.part, 'editing to a part another video has is refused');
  const row = (await listItems(db, khatmaId)).find((i) => i.id === p27.id)!;
  assert.deepEqual([row.part, row.title, row.published], [28, 'الجزء الثامن والعشرون (تجريبي)', false]);

  await setItemPublished(db, adminId, khatmaId, p27.id, true);
  await setItemPublished(db, adminId, khatmaId, p27.id, true); // already published: nothing to log

  await moveItem(db, adminId, khatmaId, p27.id, 'down');
  items = await listItems(db, khatmaId);
  assert.deepEqual(items.map((i) => i.part).slice(-4), [26, 29, 28, null], 'moved one place later');
  await moveItem(db, adminId, khatmaId, items[0].id, 'up'); // already first: nothing moves, nothing logged
  assert.deepEqual((await listItems(db, khatmaId)).map((i) => i.id), items.map((i) => i.id));

  await deleteItem(db, adminId, khatmaId, p27.id);
  await deleteItem(db, adminId, khatmaId, extra.id);
  await deleteItem(db, adminId, 999999, items[0].id); // the wrong collection: nothing deleted
  items = await listItems(db, khatmaId);
  assert.equal(items.length, 27);
  assert.deepEqual(items.map((i) => [i.part, i.videoId]), KHATMA, 'back to the khatma as seeded');

  assert.deepEqual((await actions()).slice(before.length), [
    'library.item.add', 'library.item.add', 'library.item.edit', 'library.item.show', 'library.item.move', 'library.item.delete', 'library.item.delete',
  ]);
});

test('collections are added at the end, edited, published and reordered; an address is used once', async () => {
  const before = await actions();
  const added = await saveCollection(db, adminId, null, collectionInput({ title: 'دروس التجويد المصوّرة', slug: 'tajweed-videos', partsTotal: '١٢', credit: 'من دروس المدرسة' }));
  assert.ok(added.ok);
  const taken = await saveCollection(db, adminId, null, collectionInput({ slug: 'khatma' }));
  assert.ok(!taken.ok && taken.errors.slug, 'an address already in use is refused');
  const bad = await saveCollection(db, adminId, null, collectionInput({ slug: 'Bad Slug', title: '' }));
  assert.ok(!bad.ok);
  assert.deepEqual(Object.keys(bad.errors).sort(), ['slug', 'title']);

  const saved = await saveCollection(db, adminId, added.id, collectionInput({ title: 'دروس التجويد', slug: 'tajweed-videos', partsTotal: '', published: true }));
  assert.ok(saved.ok, 'saving a collection under its own address is fine');
  const c = (await getCollection(db, added.id))!;
  assert.deepEqual([c.title, c.partsTotal, c.published], ['دروس التجويد', null, true]);
  assert.ok(!(await saveCollection(db, adminId, 999999, collectionInput({ slug: 'gone-one' }))).ok);

  const order = async () => (await listCollections(db)).map((x) => x.slug);
  assert.equal((await order()).at(-1), 'tajweed-videos');
  await moveCollection(db, adminId, added.id, 'up');
  await moveCollection(db, adminId, added.id, 'up');
  assert.equal((await order())[0], 'tajweed-videos');
  assert.deepEqual((await listCollections(db, { publicOnly: true })).map((x) => x.slug), ['tajweed-videos', 'khatma'], 'visitors see the same order');
  await moveCollection(db, adminId, added.id, 'down');
  await moveCollection(db, adminId, added.id, 'down');
  await setCollectionPublished(db, adminId, added.id, false);

  assert.deepEqual((await actions()).slice(before.length), [
    'library.collection.add', 'library.collection.edit', 'library.collection.move', 'library.collection.move', 'library.collection.move', 'library.collection.move', 'library.collection.hide',
  ]);
});

test('the log names every library action in a sentence, under its own section, linked to the collection', async () => {
  const unlabelled = (await db.query<{ action: string }>('select distinct action from audit_log')).map((r) => r.action).filter((a) => !ACTION_LABEL[a]);
  assert.deepEqual(unlabelled, []);
  for (const a of Object.keys(ACTION_LABEL).filter((a) => a.startsWith('library.'))) assert.ok(ACTION_LABEL[a].length > 5, a);
  assert.ok(AUDIT_SECTIONS.some((s) => s.key === 'library' && s.prefixes.includes('library')));

  const log = await listAudit(db, { section: 'library', limit: 200 });
  assert.ok(log.length > 0 && log.every((e) => e.action.startsWith('library.') && e.label !== e.action));
  const add = log.find((e) => e.action === 'library.collection.add')!;
  assert.match(add.targetText ?? '', /«دروس التجويد»/);
  assert.match(add.href ?? '', /^\/admin\/library\/\d+$/);
  const hidden = log.find((e) => e.action === 'library.item.hide')!; // part 5, hidden for a moment and still there
  assert.equal(hidden.targetText, '«الجزء الخامس» في «الختمة القرآنية المرتلة»');
  assert.match(hidden.href ?? '', new RegExp(`^/admin/library/${khatmaId}#item-\\d+$`));
  const deleted = log.find((e) => e.action === 'library.item.delete')!;
  assert.match(deleted.targetText ?? '', /^فيديو محذوف في «الختمة القرآنية المرتلة»$/);
  assert.match(deleted.href ?? '', new RegExp(`^/admin/library/${khatmaId}#items$`));
});

test('every library admin action and page checks the admin session, and the panel links to the library', async () => {
  const dir = path.join(process.cwd(), 'app', 'admin', 'library');
  const src = await readFile(path.join(dir, 'actions.ts'), 'utf8');
  const fns = [...src.matchAll(/export async function (\w+)\([^)]*\)[^{]*\{([\s\S]*?)\n\}/g)];
  assert.deepEqual(fns.map((m) => m[1]).sort(), ['collectionPublishAction', 'deleteItemAction', 'itemPublishAction', 'moveCollectionAction', 'moveItemAction', 'saveCollectionAction', 'saveItemAction']);
  for (const m of fns) assert.ok(m[2].trimStart().startsWith('const admin = await requireAdmin();'), `${m[1]} must check the session before anything else`);
  for (const page of ['page.tsx', path.join('[id]', 'page.tsx')]) assert.match(await readFile(path.join(dir, page), 'utf8'), /await requireAdmin\(\)/, page);
  assert.match(await readFile(path.join(process.cwd(), 'components', 'AdminShell.tsx'), 'utf8'), /href: '\/admin\/library'/);
  // The proxy sends a visitor without an admin cookie to the login page before any of this runs.
  assert.match(await readFile(path.join(process.cwd(), 'proxy.ts'), 'utf8'), /'\/admin\/:path\*'/);
  // The public pages read only what visitors may see.
  const pub = await readFile(path.join(process.cwd(), 'app', 'library', '[slug]', 'page.tsx'), 'utf8');
  assert.match(pub, /publicCollection\(/);
  assert.doesNotMatch(pub, /listItems\(|getCollection\(/);
  assert.match(await readFile(path.join(process.cwd(), 'lib', 'site.ts'), 'utf8'), /listCollections\(await getDb\(\), \{ publicOnly: true \}\)/);
});
