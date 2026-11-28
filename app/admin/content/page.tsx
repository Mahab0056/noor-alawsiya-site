import type { Metadata } from 'next';
import { Suspense } from 'react';
import { resetSiteImageAction, siteImageAltAction } from '@/app/admin/content/actions';
import { AdminShell } from '@/components/AdminShell';
import { ConfirmButton } from '@/components/admin/ConfirmButton';
import { ContentSectionForm } from '@/components/admin/ContentSectionForm';
import { SiteImageForm } from '@/components/admin/SiteImageForm';
import { getContent } from '@/lib/content';
import { CONTENT_SECTIONS, IMAGE_SLOTS } from '@/lib/content-schema';
import { getDb } from '@/lib/db';
import { requireAdmin } from '@/lib/session';
import { listSiteImages } from '@/lib/site-images';

export const metadata: Metadata = { title: 'محتوى الموقع', robots: { index: false, follow: false } };

export default function AdminContentPage() {
  return (
    <Suspense fallback={null}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const admin = await requireAdmin();
  const db = await getDb();
  const [content, images] = await Promise.all([getContent(db), listSiteImages(db)]);

  return (
    <AdminShell admin={admin} current="content">
      <div className="ph">
        <div>
          <h1>محتوى الموقع</h1>
          <p>كل نص في الموقع العام وصوره، قسماً قسماً. احفظ القسم بعد تعديله، ويظهر التغيير في الموقع فوراً.</p>
        </div>
      </div>

      <nav className="jump card" aria-label="أقسام المحتوى">
        <a href="#images">صور الموقع</a>
        {CONTENT_SECTIONS.map((s) => (
          <a key={s.id} href={`#${s.id}`}>
            {s.title}
          </a>
        ))}
      </nav>

      <section className="card pad csec" id="images" aria-labelledby="images-h">
        <h2 id="images-h">صور الموقع</h2>
        <p className="mute">صورة الواجهة وصور الأقسام في الصفحة الرئيسية. صور المعرض في صفحة «الصور».</p>
        <div className="slots">
          {IMAGE_SLOTS.map((s) => {
            const img = images[s.slot];
            const src = img?.url ?? s.defaultSrc;
            return (
              <div className="slot" key={s.slot}>
                <h3>{s.label}</h3>
                <p className="mute">{s.where}</p>
                <div className="sprev">
                  {src ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a preview of the uploaded or built-in picture
                    <img src={src} alt={img?.alt || s.defaultAlt || s.label} />
                  ) : (
                    <span className="mute">لا صورة: القسم يظهر بلا صورة.</span>
                  )}
                  <span className={`tag ${img ? 'y' : ''}`}>{img ? 'صورة مرفوعة' : s.defaultSrc ? 'الصورة الأصلية' : 'بلا صورة'}</span>
                </div>
                <SiteImageForm slot={s.slot} alt={img?.alt ?? ''} hasImage={Boolean(img)} />
                {img ? (
                  <div className="slot-acts">
                    <form action={siteImageAltAction} className="gcap">
                      <input type="hidden" name="slot" value={s.slot} />
                      <label className="vh" htmlFor={`alt-only-${s.slot}`}>
                        وصف {s.label}
                      </label>
                      <input className="inp" id={`alt-only-${s.slot}`} name="alt" defaultValue={img.alt} maxLength={140} placeholder="وصف الصورة" />
                      <button className="btn w sm">حفظ الوصف فقط</button>
                    </form>
                    <form action={resetSiteImageAction}>
                      <input type="hidden" name="slot" value={s.slot} />
                      <ConfirmButton className="btn sm no" message={s.defaultSrc ? 'حذف الصورة المرفوعة وإرجاع الصورة الأصلية؟' : 'حذف هذه الصورة؟ يظهر القسم بلا صورة.'}>
                        {s.defaultSrc ? 'إرجاع الصورة الأصلية' : 'حذف الصورة'}
                      </ConfirmButton>
                    </form>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      {CONTENT_SECTIONS.map((s) => (
        <section className="card pad csec" id={s.id} key={s.id} aria-labelledby={`${s.id}-h`}>
          <h2 id={`${s.id}-h`}>{s.title}</h2>
          <p className="mute">{s.where}</p>
          <ContentSectionForm sectionId={s.id} values={Object.fromEntries(s.fields.map((f) => [f.key, content[f.key]]))} />
        </section>
      ))}
    </AdminShell>
  );
}
