import Link from 'next/link';
import type { ReactNode } from 'react';
import { adminLogoutAction } from '@/app/admin/actions';
import type { AdminProfile } from '@/lib/accounts';
import { countRequests } from '@/lib/admin';
import { ar } from '@/lib/data';
import { getDb } from '@/lib/db';
import type { IconName } from '@/lib/icons';
import { Icon } from './Icon';
import { Logo } from './Logo';

export type AdminSection = 'home' | 'requests' | 'form' | 'courses' | 'content' | 'gallery' | 'library' | 'forms' | 'team' | 'log';

/** Every area of the panel, in the order the side menu shows them. Every admin («مشرف عام») can open all of them. */
export const ADMIN_SECTIONS: { key: AdminSection; href: string; label: string; icon: IconName }[] = [
  { key: 'home', href: '/admin', label: 'الرئيسية', icon: 'home' },
  { key: 'requests', href: '/admin/requests', label: 'الطلبات', icon: 'inbox' },
  { key: 'form', href: '/admin/form', label: 'استبيان التسجيل', icon: 'list' },
  { key: 'courses', href: '/admin/courses', label: 'الدورات', icon: 'book' },
  { key: 'content', href: '/admin/content', label: 'محتوى الموقع', icon: 'edit' },
  { key: 'gallery', href: '/admin/gallery', label: 'الصور', icon: 'image' },
  { key: 'library', href: '/admin/library', label: 'المكتبة', icon: 'play' },
  { key: 'forms', href: '/admin/forms', label: 'الاستبيانات والامتحانات', icon: 'exam' },
  { key: 'team', href: '/admin/team', label: 'الفريق', icon: 'users' },
  { key: 'log', href: '/admin/log', label: 'سجل العمليات', icon: 'clock' },
];

/**
 * Side navigation and top bar around every admin screen. `pending` (requests waiting for review) is read here
 * when the page does not pass it.
 */
export async function AdminShell({ admin, current, pending, children }: { admin: AdminProfile; current: AdminSection; pending?: number; children: ReactNode }) {
  const waiting = pending ?? (await countRequests(await getDb())).pending;
  const links = ADMIN_SECTIONS.map((s) => (
    <Link key={s.key} href={s.href} className={current === s.key ? 'on' : undefined} aria-current={current === s.key ? 'page' : undefined}>
      <Icon name={s.icon} />
      {s.label}
      {s.key === 'requests' && waiting > 0 ? <b aria-label={`${ar(waiting)} بانتظار المراجعة`}>{ar(waiting)}</b> : null}
    </Link>
  ));
  return (
    <div className="app">
      <aside className="side">
        <Logo mark="yellow" sub="لوحة الإدارة" />
        <nav aria-label="أقسام لوحة الإدارة">{links}</nav>
        <div className="me">
          <span className="av y" aria-hidden="true">
            {admin.name.trim()[0]}
          </span>
          <div>
            <b>{admin.name}</b>
            <br />
            <span>مشرف عام</span>
          </div>
        </div>
      </aside>
      <div className="main">
        <div className="top">
          <div className="mtop">
            <Logo sub="لوحة الإدارة" />
          </div>
          <div className="sp">
            <Link className="btn w sm hm" href="/" target="_blank" rel="noopener">
              عرض الموقع
            </Link>
            <form action={adminLogoutAction}>
              <button className="btn w sm" type="submit">
                تسجيل الخروج
              </button>
            </form>
          </div>
        </div>
        <nav className="mnav" aria-label="أقسام لوحة الإدارة">
          {links}
        </nav>
        <main className="body" id="main">
          {children}
        </main>
      </div>
    </div>
  );
}
