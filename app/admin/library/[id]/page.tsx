import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { deleteItemAction, itemPublishAction, moveItemAction } from '@/app/admin/library/actions';
import { AdminShell } from '@/components/AdminShell';
import { CollectionForm } from '@/components/admin/CollectionForm';
import { ConfirmButton } from '@/components/admin/ConfirmButton';
import { LibraryItemForm } from '@/components/admin/LibraryItemForm';
import { ar, countOf } from '@/lib/data';
import { getDb } from '@/lib/db';
import { getCollection, listItems } from '@/lib/library';
import { arNum, partsCount, partTitle } from '@/lib/library-rules';
import { requireAdmin } from '@/lib/session';
import { youtubeThumbUrl, youtubeWatchUrl } from '@/lib/youtube';

export const metadata: Metadata = { title: 'مجموعة في المكتبة', robots: { index: false, follow: false } };

export default function AdminCollectionPage({ params, searchParams }: PageProps<'/admin/library/[id]'>) {
  return (
    <Suspense fallback={null}>
      <EditCollection params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function EditCollection({ params, searchParams }: Pick<PageProps<'/admin/library/[id]'>, 'params' | 'searchParams'>) {
  const admin = await requireAdmin();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const collectionId = /^\d{1,15}$/.test(id) ? Number(id) : 0;
  const db = await getDb();
  const collection = collectionId ? await getCollection(db, collectionId) : null;
  if (!collection) notFound();
  const items = await listItems(db, collection.id);

  // The numbered parts not added yet, and the first of them for the «new video» form.
  const have = new Set(items.map((i) => i.part));
  const missing = collection.partsTotal ? Array.from({ length: collection.partsTotal }, (_, i) => i + 1).filter((n) => !have.has(n)) : [];
  const hidden = items.filter((i) => !i.published);

  return (
    <AdminShell admin={admin} current="library">
      <div className="ph">
        <div>
          <h1>{collection.title}</h1>
          <p>
            {collection.published ? 'منشورة للزوار' : 'مخفية عن الزوار'} · {items.length ? countOf(items.length, 'فيديوهات', 'فيديو') : 'لا فيديوهات بعد'}
            {hidden.length ? ` · المخفي منها ${ar(hidden.length)}` : ''}
          </p>
        </div>
        <div className="sp">
          <Link className="btn w sm" href="/admin/library">
            كل المجموعات
          </Link>
          {collection.published ? (
            <Link className="btn w sm" href={`/library/${collection.slug}`} target="_blank" rel="noopener">
              عرض في الموقع
            </Link>
          ) : null}
          <a className="btn k sm" href="#new-item">
            إضافة فيديو
          </a>
        </div>
      </div>
      {query.added === '1' ? (
        <p className="alert ok" role="status">
          أُضيفت المجموعة، وهي مخفية حتى تنشرها. أضف فيديوهاتها في الأسفل.
        </p>
      ) : null}

      <section className="card" id="items" aria-labelledby="items-h">
        <div className="ch">
          <h2 id="items-h">الفيديوهات</h2>
        </div>
        <p className="mute" style={{ padding: '4px 22px 0' }}>
          بهذا الترتيب يراها الزائر. المخفي لا يظهر في الموقع{collection.partsTotal ? '، والجزء المخفي أو الناقص يظهر للزوار «قريباً»' : ''}.
        </p>
        {missing.length ? (
          <p className="alert info" style={{ margin: '12px 22px 0' }}>
            لم تُضف بعد: {missing.map((n) => partTitle(n).replace('الجزء ', '')).join('، ')} ({partsCount(missing.length)} من {arNum(collection.partsTotal!)}).
          </p>
        ) : null}
        {items.length === 0 ? <p className="empty">لا فيديوهات بعد. أضف أول فيديو من النموذج في الأسفل.</p> : null}
        <ol className="qlist">
          {items.map((item, i) => (
            <li className={`qrow lrow vrow${item.published ? '' : ' off'}`} key={item.id} id={`item-${item.id}`}>
              <span className="qn">{ar(i + 1)}</span>
              {/* eslint-disable-next-line @next/next/no-img-element -- YouTube's own still picture of the video */}
              <img className="vthumb" src={youtubeThumbUrl(item.videoId, 'mq')} alt="" width={120} height={68} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
              <div>
                <b>{item.title}</b>
                <div className="qmeta">
                  {item.part ? <span className="tag">الجزء {arNum(item.part)}</span> : null}
                  {item.published ? <span className="tag ok">منشور</span> : <span className="tag bad">مخفي عن الزوار</span>}
                  <a className="lk num" href={youtubeWatchUrl(item.videoId)} target="_blank" rel="noopener noreferrer">
                    {item.videoId}
                  </a>
                </div>
                <details className="ldet">
                  <summary>تعديل</summary>
                  <LibraryItemForm
                    collectionId={collection.id}
                    initial={{ id: item.id, video: youtubeWatchUrl(item.videoId), title: item.title, part: item.part ? String(item.part) : '', published: item.published }}
                  />
                </details>
              </div>
              <div className="sp">
                <form action={itemPublishAction}>
                  <input type="hidden" name="collectionId" value={collection.id} />
                  <input type="hidden" name="id" value={item.id} />
                  <input type="hidden" name="on" value={item.published ? '0' : '1'} />
                  <button className="btn w sm" aria-label={`${item.published ? 'إخفاء' : 'نشر'}: ${item.title}`}>
                    {item.published ? 'إخفاء' : 'نشر'}
                  </button>
                </form>
                <form action={moveItemAction}>
                  <input type="hidden" name="collectionId" value={collection.id} />
                  <input type="hidden" name="id" value={item.id} />
                  <button className="btn w sm" name="direction" value="up" disabled={i === 0} aria-label={`تقديم ${item.title}`}>
                    أعلى
                  </button>
                  <button className="btn w sm" name="direction" value="down" disabled={i === items.length - 1} aria-label={`تأخير ${item.title}`}>
                    أسفل
                  </button>
                </form>
                <form action={deleteItemAction}>
                  <input type="hidden" name="collectionId" value={collection.id} />
                  <input type="hidden" name="id" value={item.id} />
                  <ConfirmButton className="btn sm no" message={`حذف «${item.title}» من المجموعة؟ الفيديو يبقى على يوتيوب، ويُحذف رابطه من الموقع فقط.`} aria-label={`حذف ${item.title}`}>
                    حذف
                  </ConfirmButton>
                </form>
              </div>
            </li>
          ))}
        </ol>
        <div className="pad newl" id="new-item">
          <h3 className="qh">إضافة فيديو</h3>
          <LibraryItemForm collectionId={collection.id} nextPart={missing[0] ?? null} />
        </div>
      </section>

      <section className="card pad narrow" style={{ marginTop: 18 }} aria-labelledby="settings-h">
        <h2 className="qh" id="settings-h">
          بيانات المجموعة
        </h2>
        <CollectionForm
          initial={{
            id: collection.id,
            title: collection.title,
            slug: collection.slug,
            description: collection.description,
            credit: collection.credit,
            partsTotal: collection.partsTotal ? String(collection.partsTotal) : '',
            published: collection.published,
          }}
        />
      </section>
    </AdminShell>
  );
}
