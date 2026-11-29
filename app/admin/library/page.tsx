import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { collectionPublishAction, moveCollectionAction } from '@/app/admin/library/actions';
import { AdminShell } from '@/components/AdminShell';
import { CollectionForm } from '@/components/admin/CollectionForm';
import { Icon } from '@/components/Icon';
import { ar, countOf } from '@/lib/data';
import { getDb } from '@/lib/db';
import { listCollections } from '@/lib/library';
import { partsCount } from '@/lib/library-rules';
import { requireAdmin } from '@/lib/session';

export const metadata: Metadata = { title: 'المكتبة', robots: { index: false, follow: false } };

export default function AdminLibraryPage() {
  return (
    <Suspense fallback={null}>
      <Library />
    </Suspense>
  );
}

async function Library() {
  const admin = await requireAdmin();
  const collections = await listCollections(await getDb());

  return (
    <AdminShell admin={admin} current="library">
      <div className="ph">
        <div>
          <h1>المكتبة</h1>
          <p>مجموعات فيديو من يوتيوب يراها كل زائر في صفحة «المكتبة»، مثل الختمة المرتلة. الفيديو لا يُرفع إلى الموقع: يُعرض من يوتيوب بوضع الخصوصية.</p>
        </div>
        <div className="sp">
          <Link className="btn w sm" href="/library" target="_blank" rel="noopener">
            صفحة المكتبة في الموقع
          </Link>
          <a className="btn k sm" href="#new">
            <Icon name="plus" size="s" />
            مجموعة جديدة
          </a>
        </div>
      </div>

      <div className="card">
        {collections.length === 0 ? <p className="empty">لا مجموعات بعد. أضف أول مجموعة من النموذج في الأسفل.</p> : null}
        <ol className="qlist">
          {collections.map((c, i) => (
            <li className={`qrow crow${c.published ? '' : ' off'}`} key={c.id}>
              <span className="qn">{ar(i + 1)}</span>
              <div>
                <Link className="cname" href={`/admin/library/${c.id}`}>
                  {c.title}
                </Link>
                <div className="qmeta">
                  {c.published ? <span className="tag ok">منشورة للزوار</span> : <span className="tag bad">مخفية عن الزوار</span>}
                  <span className="mute">
                    {countOf(c.items, 'فيديوهات', 'فيديو')}
                    {c.items !== c.publishedItems ? ` · المنشور منها ${ar(c.publishedItems)}` : ''}
                    {c.partsTotal ? ` · من ${partsCount(c.partsTotal)}` : ''}
                  </span>
                  <span className="mute num">/library/{c.slug}</span>
                </div>
              </div>
              <div className="sp">
                <Link className="btn k sm" href={`/admin/library/${c.id}`}>
                  الفيديوهات والتعديل
                </Link>
                <form action={collectionPublishAction}>
                  <input type="hidden" name="id" value={c.id} />
                  <input type="hidden" name="on" value={c.published ? '0' : '1'} />
                  <button className="btn w sm" aria-label={`${c.published ? 'إخفاء' : 'نشر'}: ${c.title}`}>
                    {c.published ? 'إخفاء' : 'نشر'}
                  </button>
                </form>
                <form action={moveCollectionAction}>
                  <input type="hidden" name="id" value={c.id} />
                  <button className="btn w sm" name="direction" value="up" disabled={i === 0} aria-label={`تقديم ${c.title}`}>
                    أعلى
                  </button>
                  <button className="btn w sm" name="direction" value="down" disabled={i === collections.length - 1} aria-label={`تأخير ${c.title}`}>
                    أسفل
                  </button>
                </form>
              </div>
            </li>
          ))}
        </ol>
        <p className="qfoot mute">الزائر يرى المجموعات المنشورة فقط، بهذا الترتيب، وفي كل مجموعة الفيديوهات المنشورة فقط.</p>
      </div>

      <section className="card pad narrow" id="new" style={{ marginTop: 18 }} aria-labelledby="new-h">
        <h2 className="qh" id="new-h">
          مجموعة جديدة
        </h2>
        <p className="mute" style={{ marginBottom: 14 }}>
          تبدأ المجموعة مخفية حتى تضيف فيديوهاتها، ثم تنشرها.
        </p>
        <CollectionForm />
      </section>
    </AdminShell>
  );
}
