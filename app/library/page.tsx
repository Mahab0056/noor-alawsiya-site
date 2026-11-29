import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Icon } from '@/components/Icon';
import { SiteFooter, SiteHeader } from '@/components/SiteChrome';
import { ar, countOf } from '@/lib/data';
import { partsCount } from '@/lib/library-rules';
import { loadLibrary } from '@/lib/site';
import { youtubeThumbUrl } from '@/lib/youtube';

export const metadata: Metadata = {
  title: 'المكتبة',
  description: 'مكتبة مدرسة نور الأوصياء: تلاوات ودروس قرآنية مرئية لكل زائر، منها الختمة القرآنية المرتلة.',
};

export default function LibraryPage() {
  return (
    <>
      <SiteHeader current="library" />
      <main id="main">
        <section className="phead">
          <div className="wrap">
            <p className="eye">مدرسة نور الأوصياء</p>
            <h1>المكتبة</h1>
            <p>تلاوات ودروس قرآنية مرئية، مفتوحة لكل زائر بلا تسجيل.</p>
          </div>
        </section>
        <section className="sec" style={{ paddingTop: 40, paddingBottom: 0 }}>
          <div className="wrap">
            <Suspense fallback={<div className="lcols" aria-busy="true" style={{ minHeight: 320 }} />}>
              <Collections />
            </Suspense>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

async function Collections() {
  const collections = await loadLibrary();
  if (collections.length === 0) return <p className="card empty">لا مجموعات في المكتبة الآن. عُد إلينا قريباً.</p>;
  return (
    <ul className="lcols">
      {collections.map((c) => (
        <li key={c.id}>
          <Link className="card lcol" href={`/library/${c.slug}`}>
            <span className="lcover">
              {c.coverVideoId ? (
                // eslint-disable-next-line @next/next/no-img-element -- YouTube's own still picture of the first video
                <img src={youtubeThumbUrl(c.coverVideoId, 'hq')} alt="" width={480} height={360} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
              ) : null}
              <span className="vplay" aria-hidden="true">
                <Icon name="play" size="l" />
              </span>
            </span>
            <span className="lcol-t">
              <span className="tag y">{c.partsTotal ? `${ar(c.publishedItems)} من ${partsCount(c.partsTotal)}` : countOf(c.publishedItems, 'فيديوهات', 'فيديو')}</span>
              <b>{c.title}</b>
              {c.description ? <span>{c.description}</span> : null}
              {c.credit ? <small>{c.credit}</small> : null}
              <span className="go">
                استمع وشاهد <Icon name="chev" size="s" />
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
