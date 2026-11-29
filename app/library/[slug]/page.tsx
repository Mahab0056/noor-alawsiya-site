import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { LibraryPlayer } from '@/components/LibraryPlayer';
import { SiteFooter, SiteHeader } from '@/components/SiteChrome';
import { ar } from '@/lib/data';
import { getDb } from '@/lib/db';
import { orFallback } from '@/lib/fallback';
import { publicCollection } from '@/lib/library';
import { withComingSoon } from '@/lib/library-rules';
import { youtubeId, youtubeThumbUrl } from '@/lib/youtube';

export async function generateMetadata({ params }: PageProps<'/library/[slug]'>): Promise<Metadata> {
  // Per request, like the page: the local database answers without network I/O, which Next would otherwise prerender.
  await connection();
  const { slug } = await params;
  const found = await orFallback('a library collection', async () => publicCollection(await getDb(), slug), () => null);
  if (!found) return { title: 'المكتبة' };
  const { collection, items } = found;
  const description = [collection.description, collection.credit].filter(Boolean).join(' ') || `${collection.title} في مكتبة مدرسة نور الأوصياء.`;
  return {
    title: collection.title,
    description,
    openGraph: { title: collection.title, description, images: items[0] ? [{ url: youtubeThumbUrl(items[0].videoId, 'hq'), width: 480, height: 360 }] : undefined },
  };
}

export default function CollectionPage({ params, searchParams }: PageProps<'/library/[slug]'>) {
  return (
    <>
      <SiteHeader current="library" />
      <main id="main">
        <Suspense
          fallback={
            <section className="phead" aria-busy="true">
              <div className="wrap" style={{ minHeight: 220 }} />
            </section>
          }
        >
          <Collection params={params} searchParams={searchParams} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

async function Collection({ params, searchParams }: Pick<PageProps<'/library/[slug]'>, 'params' | 'searchParams'>) {
  await connection(); // per request: what an admin publishes shows on the next view
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  // No built-in copy to fall back on here: if the database cannot be read, app/error.tsx shows the school's contact details.
  const found = await publicCollection(await getDb(), slug);
  if (!found) notFound();
  const { collection, items } = found;
  const entries = withComingSoon(items, collection.partsTotal);
  const soon = entries.length - items.length;

  // ?part=5 or ?v=<id> opens that part in the player (the links a visitor shares).
  const part = typeof query.part === 'string' && /^\d{1,3}$/.test(query.part) ? Number(query.part) : null;
  const video = typeof query.v === 'string' ? youtubeId(query.v) : null;
  const initial = items.find((i) => (part !== null && i.part === part) || (video !== null && i.videoId === video)) ?? null;

  return (
    <>
      <section className="phead">
        <div className="wrap">
          <p className="eye">
            <Link href="/library">المكتبة</Link>
          </p>
          <h1>{collection.title}</h1>
          {collection.description ? <p>{collection.description}</p> : null}
          <div className="pk">
            <div>
              <b>{ar(items.length)}</b>
              <span>{collection.partsTotal ? 'متاح الآن' : 'فيديو'}</span>
            </div>
            {soon > 0 ? (
              <div>
                <b>{ar(soon)}</b>
                <span>قريباً</span>
              </div>
            ) : null}
          </div>
          {collection.credit ? <p className="lcredit">{collection.credit}</p> : null}
        </div>
      </section>

      <section className="sec" style={{ paddingTop: 32, paddingBottom: 0 }}>
        <div className="wrap">
          {items.length ? (
            <LibraryPlayer collectionTitle={collection.title} credit={collection.credit} entries={entries} initialId={initial?.id ?? null} />
          ) : (
            <p className="card empty">لم تُنشر فيديوهات هذه المجموعة بعد. عُد إلينا قريباً.</p>
          )}
          <p className="mute lnote">
            تُعرض الفيديوهات من يوتيوب بوضع الخصوصية: لا يُحمَّل مشغّل يوتيوب حتى تضغط تشغيل. <Link href="/privacy#library">الخصوصية</Link>
          </p>
        </div>
      </section>
    </>
  );
}

