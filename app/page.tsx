import Image from 'next/image';
import Link from 'next/link';
import { Suspense } from 'react';
import { CourseCard, TeacherGrid } from '@/components/Cards';
import { HomeGallery } from '@/components/HomeGallery';
import { HomeLibrary } from '@/components/HomeLibrary';
import { Icon } from '@/components/Icon';
import { SiteFooter, SiteHeader } from '@/components/SiteChrome';
import { contactOf, IMAGE_SLOTS, paragraphs, stepsOf, timelineOf } from '@/lib/content-schema';
import { ar, countOf } from '@/lib/data';
import type { IconName } from '@/lib/icons';
import { latestYear, loadContent, loadCourses, loadSiteImages, loadTeachers } from '@/lib/site';

const STEP_ICONS: IconName[] = ['msg', 'list', 'check', 'pin'];
const HERO = IMAGE_SLOTS.find((s) => s.slot === 'hero')!;

export default function Home() {
  return (
    <>
      <SiteHeader current="home" />
      <main id="main">
        {/* Everything below is read from the database on each visit, so an admin's change shows at once. */}
        <Suspense
          fallback={
            <section className="hero" aria-busy="true">
              <div className="wrap" style={{ minHeight: 620 }} />
            </section>
          }
        >
          <HomeBody />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

async function HomeBody() {
  const [c, courses, teachers, images] = await Promise.all([loadContent(), loadCourses(), loadTeachers(), loadSiteImages()]);
  const contact = contactOf(c);
  const open = courses.filter((x) => x.status === 'open');
  const done = courses.filter((x) => x.status === 'done');
  const mahfal = done.filter((x) => x.note?.includes('محفل'));
  // The courses an admin ticked «تظهر في الصفحة الرئيسية», all of them; with none ticked, the first six running ones.
  const chosen = courses.filter((x) => x.featured);
  const featured = chosen.length ? chosen : open.slice(0, 6);
  const latest = latestYear(courses);
  const hero = images.hero;
  const about = images.about;
  const mahfalImage = images.mahfal;

  const stats: { icon: IconName; value: number; label: string }[] = [
    { icon: 'book', value: courses.length, label: 'دورة منذ ٢٠٢١' },
    { icon: 'play', value: open.length, label: 'دورات قائمة الآن' },
    { icon: 'mic', value: teachers.length, label: 'أستاذاً وقارئاً' },
    { icon: 'cert', value: done.length, label: 'دورات تخرّجت' },
  ];
  const trust: [IconName, string][] = [
    ['book', c['hero.trust1']],
    ['cert', c['hero.trust2']],
    ['mic', c['hero.trust3']],
  ];

  return (
    <>
      <section className="hero">
        <div className="wrap">
          <div>
            {c['hero.badge'] ? (
              <span className="tag y">
                <i />
                {c['hero.badge']}
              </span>
            ) : null}
            <h1 style={{ marginTop: 16 }}>
              {c['hero.title']}
              {c['hero.highlight'] ? (
                <>
                  <br />
                  <em>{c['hero.highlight']}</em>
                </>
              ) : null}
            </h1>
            <p className="lead">{c['hero.lead']}</p>
            <div className="acts">
              <Link className="btn y" href="/register">
                {c['hero.cta']} <Icon name="chev" size="s" />
              </Link>
              <Link className="btn g" href="/courses">
                {c['hero.cta2']}
              </Link>
            </div>
            <div className="trust">
              {trust
                .filter(([, text]) => text)
                .map(([icon, text]) => (
                  <span key={icon}>
                    <Icon name={icon} size="s" />
                    {text}
                  </span>
                ))}
            </div>
          </div>
          <div className="stage">
            <div className="arch">
              {hero ? (
                // eslint-disable-next-line @next/next/no-img-element -- uploaded by an admin, served from the database at its final size
                <img src={hero.url} alt={hero.alt || HERO.defaultAlt} width={hero.width} height={hero.height} fetchPriority="high" />
              ) : (
                <Image src={HERO.defaultSrc!} alt={HERO.defaultAlt} fill sizes="(max-width: 900px) 84vw, 440px" priority />
              )}
            </div>
            {c['hero.card1_title'] ? (
              <div className="float a">
                <span className="ic">
                  <Icon name="cal" />
                </span>
                <span>
                  <span className="mute">{c['hero.card1_label']}</span>
                  <b>{c['hero.card1_title']}</b>
                  {c['hero.card1_text']}
                </span>
              </div>
            ) : null}
            {mahfal.length ? (
              <div className="float b">
                <span className="ic">
                  <Icon name="cert" />
                </span>
                <span>
                  <span className="mute">{c['hero.card2_label']}</span>
                  <b>{countOf(mahfal.length, 'دورات', 'دورة')} تخرّجت</b>
                  {c['hero.card2_text']}
                </span>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <div className="wrap stats">
        <div className="card">
          {stats.map((s) => (
            <div className="s" key={s.label}>
              <span className="ic">
                <Icon name={s.icon} size="l" />
              </span>
              <div>
                <b>{ar(s.value)}</b>
                <span>{s.label}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {c['about.show'] === '1' ? (
        <section className="sec about" style={{ paddingBottom: 0 }} aria-labelledby="about-h">
          <div className={about ? 'wrap split even' : 'wrap'}>
            <div className="about-t">
              {c['about.eyebrow'] ? <p className="eye">{c['about.eyebrow']}</p> : null}
              <h2 id="about-h">{c['about.title']}</h2>
              {paragraphs(c['about.body']).map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
            {about ? (
              <figure className="about-img">
                {/* eslint-disable-next-line @next/next/no-img-element -- uploaded by an admin, served from the database at its final size */}
                <img src={about.url} alt={about.alt} width={about.width} height={about.height} loading="lazy" decoding="async" />
              </figure>
            ) : null}
          </div>
        </section>
      ) : null}

      <section className="sec">
        <div className="wrap">
          <div className="sec-h">
            <div>
              <p className="eye">الدورات القائمة</p>
              <h2>{countOf(open.length, 'دورات', 'دورة')} مفتوحة الآن</h2>
            </div>
          </div>
          <div className="g3">
            {featured.map((course) => (
              <CourseCard key={course.id} course={course} latestYear={latest} whatsapp={contact.whatsapp} />
            ))}
          </div>
          <p style={{ textAlign: 'center', marginTop: 26 }}>
            <Link className="btn o" href="/courses">
              عرض سجل المدرسة كاملاً ({countOf(courses.length, 'دورات', 'دورة')}) <Icon name="chev" size="s" />
            </Link>
          </p>
        </div>
      </section>

      <Suspense fallback={null}>
        <HomeLibrary />
      </Suspense>

      <section className="sec dark">
        <div className="wrap">
          <div className="sec-h">
            <div>
              <p className="eye">كيف تبدأ</p>
              <h2>
                {c['steps.title']} {c['steps.highlight'] ? <em>{c['steps.highlight']}</em> : null}
              </h2>
            </div>
          </div>
          <div className="steps">
            {stepsOf(c).map((s, i) => (
              <div className="stp" key={i}>
                <span className="n">
                  <Icon name={STEP_ICONS[i]} size="l" />
                </span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="sec" style={{ paddingBottom: 0 }}>
        <div className="wrap">
          <div className="sec-h">
            <div>
              <p className="eye">سجل المدرسة</p>
              <h2>{c['record.title']}</h2>
            </div>
          </div>
          <div className="split even">
            <div className="card" style={{ overflow: 'hidden' }}>
              {mahfalImage ? (
                // eslint-disable-next-line @next/next/no-img-element -- uploaded by an admin, served from the database at its final size
                <img className="mh-img" src={mahfalImage.url} alt={mahfalImage.alt} width={mahfalImage.width} height={mahfalImage.height} loading="lazy" decoding="async" />
              ) : null}
              <div className="mh">
                <span className="tag y">محفل التخرّج</span>
                <h3>{c['record.mahfal_date']}</h3>
                <p>بمناسبة ولادة النبي الأكرم محمد (ص) وحفيده الإمام الصادق (ع)، تخرّجت {countOf(mahfal.length, 'دورات', 'دورة')} في محفل واحد.</p>
              </div>
              <div className="list">
                {mahfal.map((m) => (
                  <div className="li" key={m.id}>
                    <span className="av y" aria-hidden="true">
                      <Icon name="cert" size="s" />
                    </span>
                    <div>
                      <b>{m.name}</b>
                      <small>{m.teacher}</small>
                    </div>
                    {m.graduates ? (
                      <span className="sp">
                        <span className="tag">{m.graduates} متخرجين</span>
                      </span>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
            <div className="tl">
              {timelineOf(c).map(([year, text], i) => (
                <div key={i}>
                  <b>{year}</b>
                  <span>{text}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {teachers.length ? (
        <section className="sec">
          <div className="wrap">
            <div className="sec-h">
              <div>
                <p className="eye">الأساتذة</p>
                <h2>{ar(teachers.length)} أستاذاً وقارئاً</h2>
              </div>
            </div>
            <TeacherGrid teachers={teachers} />
          </div>
        </section>
      ) : null}

      <Suspense fallback={null}>
        <HomeGallery />
      </Suspense>

      <section className="ayah">
        <p>﴿إِنَّ هَٰذَا الْقُرْآنَ يَهْدِي لِلَّتِي هِيَ أَقْوَمُ﴾</p>
        <span>سورة الإسراء · الآية ٩</span>
      </section>

      <section className="sec" style={{ paddingBottom: 0 }}>
        <div className="wrap">
          <div className="cta">
            <div>
              <h2>{c['cta.title']}</h2>
              {c['cta.text'] ? <p>{c['cta.text']}</p> : null}
            </div>
            <div className="sp">
              <Link className="btn y" href="/register">
                {c['hero.cta']}
              </Link>
              <a className="btn g" href={contact.whatsapp} target="_blank" rel="noopener noreferrer">
                <Icon name="msg" size="s" />
                واتساب
              </a>
              <a className="btn g" href={contact.phoneHref}>
                <Icon name="phone" size="s" />
                <span className="num">{contact.phone}</span>
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
