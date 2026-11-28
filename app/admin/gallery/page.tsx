import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { captionAction, deleteImageAction, moveImageAction } from '@/app/admin/gallery/actions';
import { AdminShell } from '@/components/AdminShell';
import { ConfirmButton } from '@/components/admin/ConfirmButton';
import { ReplaceImage } from '@/components/admin/ReplaceImage';
import { GalleryUpload } from '@/components/GalleryUpload';
import { Icon } from '@/components/Icon';
import { ar } from '@/lib/data';
import { getDb } from '@/lib/db';
import { galleryImageUrl, listGallery, MAX_IMAGES } from '@/lib/gallery';
import { requireAdmin } from '@/lib/session';

export const metadata: Metadata = { title: 'معرض الصور', robots: { index: false, follow: false } };

export default function AdminGalleryPage() {
  return (
    <Suspense fallback={null}>
      <Manager />
    </Suspense>
  );
}

async function Manager() {
  const admin = await requireAdmin();
  const images = await listGallery(await getDb());

  return (
    <AdminShell admin={admin} current="gallery">
      <div className="ph">
        <div>
          <h1>معرض الصور</h1>
          <p>الصور التي تظهر في الصفحة الرئيسية، بالترتيب الذي تظهر به. {ar(images.length)} من {ar(MAX_IMAGES)}.</p>
        </div>
        <div className="sp">
          <Link className="btn w sm" href="/admin/content#images">
            <Icon name="image" size="s" />
            صورة الواجهة وصور الأقسام
          </Link>
        </div>
      </div>
      <div className="row">
        <div className="card">
          <div className="ch">
            <h2>الصور الحالية</h2>
          </div>
          {images.length === 0 ? <p className="empty">لا توجد صور بعد. القسم لا يظهر في الموقع حتى تضيف أول صورة.</p> : null}
          <ol className="qlist">
            {images.map((g, i) => (
              <li className="qrow grow" key={g.id}>
                {/* eslint-disable-next-line @next/next/no-img-element -- served from the database by /gallery/[id], already sized */}
                <img className="gthumb" src={galleryImageUrl(g)} alt={g.caption || `صورة ${ar(i + 1)}`} width={g.width} height={g.height} loading="lazy" />
                <form action={captionAction} className="gcap">
                  <input type="hidden" name="id" value={g.id} />
                  <label className="vh" htmlFor={`caption-${g.id}`}>
                    وصف الصورة {ar(i + 1)}
                  </label>
                  <input className="inp" id={`caption-${g.id}`} name="caption" defaultValue={g.caption} maxLength={140} placeholder="وصف الصورة" />
                  <button className="btn w sm">حفظ الوصف</button>
                </form>
                <div className="sp">
                  <ReplaceImage id={g.id} label={`استبدال الصورة ${ar(i + 1)}`} />
                  <form action={moveImageAction}>
                    <input type="hidden" name="id" value={g.id} />
                    <button className="btn w sm" name="direction" value="up" disabled={i === 0} aria-label={`تقديم الصورة ${ar(i + 1)}`}>
                      أعلى
                    </button>{' '}
                    <button className="btn w sm" name="direction" value="down" disabled={i === images.length - 1} aria-label={`تأخير الصورة ${ar(i + 1)}`}>
                      أسفل
                    </button>
                  </form>
                  <form action={deleteImageAction}>
                    <input type="hidden" name="id" value={g.id} />
                    <ConfirmButton className="btn sm no" message="حذف هذه الصورة من المعرض نهائياً؟" aria-label={`حذف الصورة ${ar(i + 1)}`}>
                      حذف
                    </ConfirmButton>
                  </form>
                </div>
              </li>
            ))}
          </ol>
          <p className="qfoot mute">«استبدال» يضع صورة جديدة في المكان نفسه بالوصف نفسه. الحذف نهائي: الصورة تختفي من الموقع فوراً. صور الطلاب القاصرين لا تُنشر إلا بموافقة ولي الأمر.</p>
        </div>
        <div className="card q">
          <h2 className="qh">صورة جديدة</h2>
          <GalleryUpload full={images.length >= MAX_IMAGES} />
        </div>
      </div>
    </AdminShell>
  );
}
