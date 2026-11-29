import Link from 'next/link';
import { Suspense } from 'react';
import { contactOf, paragraphs } from '@/lib/content-schema';
import { loadContent } from '@/lib/site';
import { Icon } from './Icon';
import { Logo } from './Logo';

export { Logo };

type NavKey = 'home' | 'courses' | 'library' | 'privacy';

const NAV: { key: NavKey; href: string; label: string }[] = [
  { key: 'home', href: '/', label: 'الرئيسية' },
  { key: 'courses', href: '/courses', label: 'الدورات والأساتذة' },
  { key: 'library', href: '/library', label: 'المكتبة' },
];

const EXT = { target: '_blank', rel: 'noopener noreferrer' } as const;

/** A link an admin typed: a page of this site opens in place, an outside address in a new tab. */
export function ContentLink({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  if (href.startsWith('/')) {
    return (
      <Link className={className} href={href}>
        {children}
      </Link>
    );
  }
  return (
    <a className={className} href={href} {...EXT}>
      {children}
    </a>
  );
}

/** The announcement bar and the black strip: their texts and the phone come from the content an admin edits. */
async function TopBars() {
  const content = await loadContent();
  const contact = contactOf(content);
  const announce = content['announce.show'] === '1' && content['announce.text'] ? content['announce.text'] : null;
  const link = content['announce.link'];
  return (
    <>
      {announce ? (
        <div className="ann" role="region" aria-label="إعلان">
          <div className="wrap">
            <Icon name="bell" size="s" />
            <span>{announce}</span>
            {link ? (
              <ContentLink className="ann-l" href={link}>
                {content['announce.link_text'] || 'التفاصيل'}
              </ContentLink>
            ) : null}
          </div>
        </div>
      ) : null}
      <div className="strip">
        <div className="wrap">
          <span>
            <Icon name="pin" size="s" />
            {contact.address}
          </span>
          <a className="hm" href={contact.phoneHref}>
            <span>
              <Icon name="phone" size="s" />
              <span className="num">{contact.phone}</span>
            </span>
          </a>
          {content['strip.note'] ? <span className="sp">{content['strip.note']}</span> : null}
        </div>
      </div>
    </>
  );
}

export function SiteHeader({ current }: { current?: NavKey }) {
  return (
    <>
      <a className="skip" href="#main">
        تخطَّ إلى المحتوى
      </a>
      <Suspense
        fallback={
          <div className="strip">
            <div className="wrap" />
          </div>
        }
      >
        <TopBars />
      </Suspense>
      <header className="nav">
        <div className="wrap">
          <Logo />
          <nav aria-label="أقسام الموقع">
            {NAV.map((n) => (
              <Link key={n.key} href={n.href} className={n.key === current ? 'on' : undefined} aria-current={n.key === current ? 'page' : undefined}>
                {n.label}
              </Link>
            ))}
            <a href="#contact">تواصل</a>
            <Link href="/login">دخول الطلاب</Link>
          </nav>
          <div className="acts">
            <Link className="btn k sm" href="/register">
              سجّل الآن
            </Link>
          </div>
        </div>
      </header>
    </>
  );
}

function SchoolLinks() {
  return (
    <div>
      <h4>المدرسة</h4>
      <Link href="/">الرئيسية</Link>
      <Link href="/courses">الدورات والأساتذة</Link>
      <Link href="/library">المكتبة</Link>
      <Link href="/register">التسجيل</Link>
      <Link href="/login">دخول الطلاب</Link>
      <Link href="/privacy">سياسة الخصوصية</Link>
    </div>
  );
}

async function FooterLive() {
  const content = await loadContent();
  const contact = contactOf(content);
  return (
    <footer className="foot" id="contact">
      <div className="wrap">
        <div className="cols">
          <div>
            <Logo mark="yellow" />
            {paragraphs(content['footer.about']).map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
          <SchoolLinks />
          {contact.social.length ? (
            <div>
              <h4>تابعنا</h4>
              {contact.social.map((s) => (
                <a key={s.label} href={s.href} {...EXT}>
                  {s.label}
                </a>
              ))}
            </div>
          ) : null}
          <div>
            <h4>تواصل</h4>
            <a className="num" href={contact.phoneHref}>
              {contact.phone}
            </a>
            <a href={contact.whatsapp} {...EXT}>
              واتساب
            </a>
            <span>{contact.address}</span>
            {contact.map ? (
              <a href={contact.map} {...EXT}>
                الموقع على الخريطة
              </a>
            ) : null}
          </div>
        </div>
        <div className="end">
          <span>{content['footer.bottom']}</span>
          <Link href="/privacy">سياسة الخصوصية</Link>
        </div>
      </div>
    </footer>
  );
}

export function SiteFooter() {
  return (
    <Suspense
      fallback={
        <footer className="foot" id="contact">
          <div className="wrap">
            <div className="cols">
              <div>
                <Logo mark="yellow" />
              </div>
              <SchoolLinks />
            </div>
          </div>
        </footer>
      }
    >
      <FooterLive />
    </Suspense>
  );
}
