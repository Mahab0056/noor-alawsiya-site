import 'server-only';
import { audit } from './audit';
import type { SaveResult } from './courses';
import type { Db } from './db';
import { validateCollection, validateItem, type CollectionInput, type ItemInput, type ShownItem } from './library-rules';

/**
 * The public video library: collections of YouTube videos every visitor can watch (the first is the Quran khatma).
 * Videos are not stored here, only their YouTube ids; they play through youtube-nocookie.com.
 * Admin functions take the admin's id for the audit log. Callers must have checked the session (requireAdmin).
 */

export type Collection = {
  id: number;
  slug: string;
  title: string;
  description: string;
  credit: string;
  partsTotal: number | null;
  published: boolean;
  /** All videos, and the ones a visitor sees. */
  items: number;
  publishedItems: number;
  /** The first published video, for the collection's picture. */
  coverVideoId: string | null;
};

export type LibraryItem = ShownItem & { collectionId: number; published: boolean };

type CollectionRow = {
  id: string; slug: string; title: string; description: string; credit: string; parts_total: number | null; published: boolean;
  items: number; published_items: number; cover: string | null;
};

const COLLECTION_SELECT = `
  select c.id, c.slug, c.title, c.description, c.credit, c.parts_total, c.published,
         (select count(*)::int from library_items i where i.collection_id = c.id) as items,
         (select count(*)::int from library_items i where i.collection_id = c.id and i.published) as published_items,
         (select i.video_id from library_items i where i.collection_id = c.id and i.published order by i.position, i.id limit 1) as cover
  from library_collections c`;

const toCollection = (r: CollectionRow): Collection => ({
  id: Number(r.id), slug: r.slug, title: r.title, description: r.description, credit: r.credit, partsTotal: r.parts_total, published: r.published,
  items: r.items, publishedItems: r.published_items, coverVideoId: r.cover,
});

/** Every collection in the library's order. `publicOnly`: only the published ones, as visitors see the list. */
export async function listCollections(db: Db, { publicOnly = false } = {}): Promise<Collection[]> {
  const rows = await db.query<CollectionRow>(`${COLLECTION_SELECT} where (not $1::boolean or c.published) order by c.position, c.id`, [publicOnly]);
  return rows.map(toCollection);
}

export async function getCollection(db: Db, id: number): Promise<Collection | null> {
  const [r] = await db.query<CollectionRow>(`${COLLECTION_SELECT} where c.id = $1`, [id]);
  return r ? toCollection(r) : null;
}

type ItemRow = { id: string; collection_id: string; part: number | null; title: string; video_id: string; published: boolean };

export async function listItems(db: Db, collectionId: number, { publishedOnly = false } = {}): Promise<LibraryItem[]> {
  const rows = await db.query<ItemRow>(
    `select id, collection_id, part, title, video_id, published from library_items
     where collection_id = $1 and (not $2::boolean or published) order by position, id`,
    [collectionId, publishedOnly]
  );
  return rows.map((r) => ({ id: Number(r.id), collectionId: Number(r.collection_id), part: r.part, title: r.title, videoId: r.video_id, published: r.published }));
}

/** A collection as a visitor sees it: null unless it is published, and only its published videos. */
export async function publicCollection(db: Db, slug: string) {
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) return null;
  const [r] = await db.query<CollectionRow>(`${COLLECTION_SELECT} where c.slug = $1 and c.published`, [slug]);
  if (!r) return null;
  const collection = toCollection(r);
  const items: ShownItem[] = (await listItems(db, collection.id, { publishedOnly: true })).map(({ id, part, title, videoId }) => ({ id, part, title, videoId }));
  return { collection, items };
}

const isUnique = (e: unknown, constraint: string) => e instanceof Error && /unique|duplicate/i.test(e.message) && e.message.includes(constraint);

// ---------------------------------------------------------------- collections (admin)

/** Adds a collection at the end of the library (no id) or saves one. */
export async function saveCollection(db: Db, adminId: number, id: number | null, input: CollectionInput): Promise<SaveResult> {
  const { errors, clean } = validateCollection(input);
  if (Object.keys(errors).length) return { ok: false, errors };
  const taken = await db.query<{ id: string }>('select id from library_collections where slug = $1', [clean.slug]);
  if (taken.some((r) => Number(r.id) !== id)) return { ok: false, errors: { slug: 'هذا الرابط لمجموعة أخرى. اختر رابطاً غيره.' } };
  try {
    return await db.tx(async (t): Promise<SaveResult> => {
      if (id === null) {
        await t.query('lock table library_collections in share row exclusive mode'); // two additions at once never share a position
        const [row] = await t.query<{ id: string }>(
          `insert into library_collections (slug, title, description, credit, parts_total, published, position)
           values ($1, $2, $3, $4, $5, $6, (select coalesce(max(position), 0) + 1 from library_collections)) returning id`,
          [clean.slug, clean.title, clean.description, clean.credit, clean.partsTotal, clean.published]
        );
        await audit(t, adminId, 'library.collection.add', `library_collection:${row.id}`);
        return { ok: true, id: Number(row.id) };
      }
      const rows = await t.query(
        `update library_collections set slug = $2, title = $3, description = $4, credit = $5, parts_total = $6, published = $7, updated_at = now()
         where id = $1 returning id`,
        [id, clean.slug, clean.title, clean.description, clean.credit, clean.partsTotal, clean.published]
      );
      if (!rows.length) return { ok: false, errors: { form: 'لم تعد هذه المجموعة موجودة.' } };
      await audit(t, adminId, 'library.collection.edit', `library_collection:${id}`);
      return { ok: true, id };
    });
  } catch (e) {
    // Another admin took the same address a moment earlier.
    if (isUnique(e, 'library_collections_slug')) return { ok: false, errors: { slug: 'هذا الرابط لمجموعة أخرى. اختر رابطاً غيره.' } };
    throw e;
  }
}

export async function setCollectionPublished(db: Db, adminId: number, id: number, published: boolean) {
  await db.tx(async (t) => {
    const rows = await t.query('update library_collections set published = $2, updated_at = now() where id = $1 and published <> $2 returning id', [id, published]);
    if (rows.length) await audit(t, adminId, published ? 'library.collection.show' : 'library.collection.hide', `library_collection:${id}`);
  });
}

/** Moves a collection one place earlier or later, then renumbers every position so ties cannot build up. */
export async function moveCollection(db: Db, adminId: number, id: number, direction: 'up' | 'down') {
  await db.tx(async (t) => {
    await t.query('lock table library_collections in share row exclusive mode');
    const order = (await t.query<{ id: string }>('select id from library_collections order by position, id')).map((r) => Number(r.id));
    const from = order.indexOf(id);
    const to = from + (direction === 'up' ? -1 : 1);
    if (from < 0 || to < 0 || to >= order.length) return;
    [order[from], order[to]] = [order[to], order[from]];
    for (const [i, cid] of order.entries()) await t.query('update library_collections set position = $2 where id = $1', [cid, i + 1]);
    await audit(t, adminId, 'library.collection.move', `library_collection:${id}`, { direction });
  });
}

// ---------------------------------------------------------------- videos (admin)

const DUPLICATE_VIDEO = 'هذا الفيديو موجود في المجموعة.';
const DUPLICATE_PART = 'في المجموعة فيديو آخر بهذا الرقم.';

/** Renumbers a collection's positions 1…n in the given order. */
async function renumber(t: Db, order: number[]) {
  for (const [i, itemId] of order.entries()) await t.query('update library_items set position = $2 where id = $1', [itemId, i + 1]);
}

/**
 * Adds a video (no id) or saves one. A new numbered part goes in its place by number (part 27 before part 29),
 * anything else at the end. The same video or the same part number twice in one collection is refused.
 */
export async function saveItem(db: Db, adminId: number, collectionId: number, id: number | null, input: ItemInput): Promise<SaveResult> {
  const { errors, clean } = validateItem(input);
  if (Object.keys(errors).length) return { ok: false, errors };
  try {
    return await db.tx(async (t): Promise<SaveResult> => {
      // Locking the collection row makes two additions or moves in it take turns.
      const found = await t.query('select 1 from library_collections where id = $1 for update', [collectionId]);
      if (!found.length) return { ok: false, errors: { form: 'لم تعد هذه المجموعة موجودة.' } };
      const others = await t.query<{ id: string; part: number | null; video_id: string }>(
        'select id, part, video_id from library_items where collection_id = $1 order by position, id',
        [collectionId]
      );
      const rest = others.filter((o) => Number(o.id) !== id);
      if (rest.some((o) => o.video_id === clean.videoId)) return { ok: false, errors: { video: DUPLICATE_VIDEO } };
      if (clean.part !== null && rest.some((o) => o.part === clean.part)) return { ok: false, errors: { part: DUPLICATE_PART } };

      if (id === null) {
        const [row] = await t.query<{ id: string }>(
          `insert into library_items (collection_id, part, title, video_id, published, position) values ($1, $2, $3, $4, $5, 0) returning id`,
          [collectionId, clean.part, clean.title, clean.videoId, clean.published]
        );
        const newId = Number(row.id);
        const order = others.map((o) => Number(o.id));
        const at = clean.part === null ? -1 : others.findIndex((o) => o.part !== null && o.part > clean.part!);
        if (at < 0) order.push(newId);
        else order.splice(at, 0, newId);
        await renumber(t, order);
        await audit(t, adminId, 'library.item.add', `library_item:${newId}`, { collection: collectionId });
        return { ok: true, id: newId };
      }
      const rows = await t.query('update library_items set part = $3, title = $4, video_id = $5, published = $6 where id = $1 and collection_id = $2 returning id', [
        id, collectionId, clean.part, clean.title, clean.videoId, clean.published,
      ]);
      if (!rows.length) return { ok: false, errors: { form: 'لم يعد هذا الفيديو في المجموعة.' } };
      await audit(t, adminId, 'library.item.edit', `library_item:${id}`, { collection: collectionId });
      return { ok: true, id };
    });
  } catch (e) {
    // Two admins added the same video or part at the same moment: the database keeps the first.
    if (isUnique(e, 'video_id')) return { ok: false, errors: { video: DUPLICATE_VIDEO } };
    if (isUnique(e, 'part')) return { ok: false, errors: { part: DUPLICATE_PART } };
    throw e;
  }
}

export async function setItemPublished(db: Db, adminId: number, collectionId: number, id: number, published: boolean) {
  await db.tx(async (t) => {
    const rows = await t.query('update library_items set published = $3 where id = $1 and collection_id = $2 and published <> $3 returning id', [id, collectionId, published]);
    if (rows.length) await audit(t, adminId, published ? 'library.item.show' : 'library.item.hide', `library_item:${id}`, { collection: collectionId });
  });
}

export async function moveItem(db: Db, adminId: number, collectionId: number, id: number, direction: 'up' | 'down') {
  await db.tx(async (t) => {
    await t.query('select 1 from library_collections where id = $1 for update', [collectionId]);
    const order = (await t.query<{ id: string }>('select id from library_items where collection_id = $1 order by position, id', [collectionId])).map((r) => Number(r.id));
    const from = order.indexOf(id);
    const to = from + (direction === 'up' ? -1 : 1);
    if (from < 0 || to < 0 || to >= order.length) return;
    [order[from], order[to]] = [order[to], order[from]];
    await renumber(t, order);
    await audit(t, adminId, 'library.item.move', `library_item:${id}`, { collection: collectionId, direction });
  });
}

/** Removes a video from the collection. The video itself stays on YouTube; only the site's link to it goes. */
export async function deleteItem(db: Db, adminId: number, collectionId: number, id: number) {
  await db.tx(async (t) => {
    const rows = await t.query('delete from library_items where id = $1 and collection_id = $2 returning id', [id, collectionId]);
    if (rows.length) await audit(t, adminId, 'library.item.delete', `library_item:${id}`, { collection: collectionId });
  });
}
