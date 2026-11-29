import Link from 'next/link';
import { ar, countOf } from '@/lib/data';
import { partsCount } from '@/lib/library-rules';
import { loadLibrary } from '@/lib/site';
import { youtubeThumbUrl } from '@/lib/youtube';
import { Icon } from './Icon';

/** The library's first collection on the home page (the Quran khatma). Absent while nothing is published or the database is out of reach. */
export async function HomeLibrary() {
  const collections = await loadLibrary();
  const first = collections.find((c) => c.publishedItems > 0);
  if (!first) return null;
  const href = `/library/${first.slug}`;
  return (
    <section className="sec" style={{ paddingTop: 0 }} aria-labelledby="library-h">
      <div className="wrap">
        <div className="card hlib">
          <Link className="lcover" href={href} tabIndex={-1} aria-hidden="true">
            {first.coverVideoId ? (
              // eslint-disable-next-line @next/next/no-img-element -- YouTube's own still picture of the first video
              <img src={youtubeThumbUrl(first.coverVideoId, 'hq')} alt="" width={480} height={360} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
            ) : null}
            <span className="vplay">
              <Icon name="play" size="l" />
            </span>
          </Link>
          <div className="hlib-t">
            <p className="eye">المكتبة</p>
            <h2 id="library-h">{first.title}</h2>
            {first.description ? <p>{first.description}</p> : null}
            <p className="hlib-m">
              <span className="tag y">{first.partsTotal ? `${ar(first.publishedItems)} من ${partsCount(first.partsTotal)}` : countOf(first.publishedItems, 'فيديوهات', 'فيديو')}</span>
              {first.credit ? <small>{first.credit}</small> : null}
            </p>
            <div className="acts">
              <Link className="btn k" href={href}>
                <Icon name="play" size="s" />
                استمع وشاهد
              </Link>
              {collections.length > 1 ? (
                <Link className="btn o" href="/library">
                  كل المكتبة
                </Link>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
