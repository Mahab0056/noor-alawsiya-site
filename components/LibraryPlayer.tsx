'use client';

import { useRef, useState, type MouseEvent } from 'react';
import { arNum, type GridEntry, type ShownItem } from '@/lib/library-rules';
import { youtubeEmbedUrl, youtubeThumbUrl, youtubeWatchUrl } from '@/lib/youtube';
import { Icon } from './Icon';

const EXT = { target: '_blank', rel: 'noopener noreferrer' } as const;

/** The address of one part: ?part=5 for a numbered part, ?v=<id> otherwise. Works without script too. */
const hrefOf = (item: ShownItem) => (item.part ? `?part=${item.part}` : `?v=${item.videoId}`);

/**
 * A collection's main player and its parts. Nothing from YouTube's player loads until a visitor presses play:
 * the page shows the videos' still pictures, and the one player iframe appears on the first tap.
 * Choosing a part puts it in the player, plays it, and keeps its address in the bar so it can be shared.
 */
export function LibraryPlayer({ collectionTitle, credit, entries, initialId }: { collectionTitle: string; credit: string; entries: GridEntry[]; initialId: number | null }) {
  const videos = entries.flatMap((e) => (e.kind === 'video' ? [e.item] : []));
  const [currentId, setCurrentId] = useState(initialId ?? videos[0]?.id ?? null);
  const [playing, setPlaying] = useState(false);
  const player = useRef<HTMLElement>(null);
  const current = videos.find((v) => v.id === currentId) ?? videos[0];
  if (!current) return null;
  const index = videos.indexOf(current);

  const choose = (item: ShownItem, { scroll = false } = {}) => {
    setCurrentId(item.id);
    setPlaying(true);
    window.history.replaceState(null, '', `${window.location.pathname}${hrefOf(item)}`);
    if (scroll) {
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      player.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
    }
  };

  const onCard = (item: ShownItem) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return; // a new tab keeps its own address
    e.preventDefault();
    choose(item, { scroll: true });
  };

  return (
    <>
      <section className="lplayer card" id="player" ref={player} aria-labelledby="now-h">
        <div className="vid">
          {playing ? (
            <iframe
              key={current.videoId}
              src={youtubeEmbedUrl(current.videoId, { autoplay: true })}
              title={`${current.title} · ${collectionTitle}`}
              allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              referrerPolicy="strict-origin-when-cross-origin"
            />
          ) : (
            <button type="button" className="vposter" onClick={() => setPlaying(true)} aria-label={`تشغيل ${current.title}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- YouTube's own still picture of the video */}
              <img src={youtubeThumbUrl(current.videoId, 'hq')} alt="" width={480} height={360} fetchPriority="high" referrerPolicy="no-referrer" />
              <span className="vplay" aria-hidden="true">
                <Icon name="play" size="l" />
              </span>
            </button>
          )}
        </div>
        <div className="lpinfo">
          <div className="lpt">
            <p className="eye">{playing ? 'يُعرض الآن' : 'اضغط للتشغيل'}</p>
            <h2 id="now-h" aria-live="polite">
              {current.title}
            </h2>
            {credit ? (
              <p className="credit">
                <Icon name="mic" size="s" />
                {credit}
              </p>
            ) : null}
          </div>
          <div className="lpacts">
            <button type="button" className="btn o sm" onClick={() => choose(videos[index - 1])} disabled={index <= 0}>
              السابق
            </button>
            <button type="button" className="btn o sm" onClick={() => choose(videos[index + 1])} disabled={index >= videos.length - 1}>
              التالي
            </button>
            <a className="btn k sm" href={youtubeWatchUrl(current.videoId)} {...EXT}>
              شاهد على يوتيوب
            </a>
          </div>
        </div>
      </section>

      <section className="lparts" aria-labelledby="parts-h">
        <div className="sec-h">
          <div>
            <p className="eye">{collectionTitle}</p>
            <h2 id="parts-h">كل الأجزاء</h2>
          </div>
        </div>
        <ol className="lgrid">
          {entries.map((e) => {
            if (e.kind === 'soon') {
              return (
                <li className="lcard soon" key={`soon-${e.part}`}>
                  <span className="lthumb" aria-hidden="true">
                    <span className="lno">{arNum(e.part)}</span>
                  </span>
                  <span className="lname">
                    <b>{e.title}</b>
                    <span className="tag">قريباً</span>
                  </span>
                </li>
              );
            }
            const item = e.item;
            const on = item.id === current.id;
            return (
              <li className={`lcard${on ? ' on' : ''}`} key={item.id}>
                <a className="lpick" href={`${hrefOf(item)}#player`} onClick={onCard(item)} aria-current={on ? 'true' : undefined}>
                  <span className="lthumb">
                    {/* eslint-disable-next-line @next/next/no-img-element -- YouTube's own still picture of the video */}
                    <img src={youtubeThumbUrl(item.videoId, 'mq')} alt="" width={320} height={180} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
                    {item.part ? <span className="lno" aria-hidden="true">{arNum(item.part)}</span> : null}
                    {on ? <span className="lnow">{playing ? 'يُعرض الآن' : 'في المشغّل'}</span> : null}
                  </span>
                  <span className="lname">
                    <b>{item.title}</b>
                  </span>
                </a>
                <a className="lyt" href={youtubeWatchUrl(item.videoId)} {...EXT} aria-label={`${item.title} على يوتيوب`}>
                  على يوتيوب
                </a>
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}
