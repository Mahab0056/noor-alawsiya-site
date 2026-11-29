import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { AdminShell, type AdminSection } from '@/components/AdminShell';
import { Icon } from '@/components/Icon';
import { overviewCounts } from '@/lib/admin';
import { listAudit } from '@/lib/audit';
import { ar, countOf } from '@/lib/data';
import { getDb } from '@/lib/db';
import { formatDateTime } from '@/lib/format';
import type { IconName } from '@/lib/icons';
import { requireAdmin } from '@/lib/session';

export const metadata: Metadata = { title: 'لوحة الإدارة', robots: { index: false, follow: false } };

export default function AdminHomePage({ searchParams }: PageProps<'/admin'>) {
  return (
    <Suspense fallback={null}>
      <Overview searchParams={searchParams} />
    </Suspense>
  );
}

async function Overview({ searchParams }: Pick<PageProps<'/admin'>, 'searchParams'>) {
  const admin = await requireAdmin();
  // The requests list lived at /admin until 28/11/2026. Old links (bookmarks, emails) still open the right request.
  const params = await searchParams;
  const keep = new URLSearchParams();
  for (const key of ['status', 'id', 'done']) {
    const v = params[key];
    if (typeof v === 'string' && /^[a-z0-9]{1,20}$/.test(v)) keep.set(key, v);
  }
  if (keep.size) redirect(`/admin/requests?${keep}`);

  const db = await getDb();
  const [n, recent] = await Promise.all([overviewCounts(db), listAudit(db, { limit: 6 })]);

  const kpis: { icon: IconName; label: string; value: number; href: string; hi?: boolean }[] = [
    { icon: 'inbox', label: 'طلبات بانتظار المراجعة', value: n.pending, href: '/admin/requests', hi: true },
    { icon: 'book', label: 'دورات ظاهرة في الموقع', value: n.courses, href: '/admin/courses' },
    { icon: 'image', label: 'صور في المعرض', value: n.photos, href: '/admin/gallery' },
    { icon: 'users', label: 'المشرفون', value: n.admins, href: '/admin/team' },
  ];

  const areas: { key: AdminSection; href: string; icon: IconName; title: string; text: string; meta: string }[] = [
    { key: 'requests', href: '/admin/requests', icon: 'inbox', title: 'طلبات التسجيل', text: 'راجع طلبات الطلاب واقبلها أو ارفضها مع ملاحظة يراها الطالب.', meta: n.pending ? `${ar(n.pending)} بانتظارك` : 'لا طلبات جديدة' },
    { key: 'courses', href: '/admin/courses', icon: 'book', title: 'الدورات والأساتذة', text: 'أضف دورة أو عدّلها، افتح التسجيل أو أغلقه، رتّب الدورات، وأدر الأساتذة والدروس.', meta: `${countOf(n.courses, 'دورات', 'دورة')} · التسجيل مفتوح في ${ar(n.registrationOpen)}` },
    { key: 'content', href: '/admin/content', icon: 'edit', title: 'محتوى الموقع', text: 'نصوص الصفحة الرئيسية، شريط الإعلان، بيانات التواصل، التذييل، وصورة الواجهة.', meta: n.edits ? `نصوص معدّلة: ${ar(n.edits)}` : 'النصوص الأصلية' },
    { key: 'gallery', href: '/admin/gallery', icon: 'image', title: 'معرض الصور', text: 'أضف صور الحلقات والمحافل، استبدلها، رتّبها، أو احذفها.', meta: countOf(n.photos, 'صور', 'صورة') },
    { key: 'library', href: '/admin/library', icon: 'play', title: 'المكتبة', text: 'مجموعات فيديو عامة يراها كل زائر، مثل الختمة المرتلة: أضف فيديو برابط يوتيوب، رتّب، انشر أو أخفِ.', meta: 'صفحة عامة: /library' },
    { key: 'form', href: '/admin/form', icon: 'list', title: 'استبيان التسجيل', text: 'الأسئلة التي يجيب عنها الطالب حين يسجّل في دورة.', meta: 'يظهر في صفحة التسجيل' },
    { key: 'forms', href: '/admin/forms', icon: 'exam', title: 'الاستبيانات والامتحانات', text: 'استبيانات وامتحانات تُرسل بروابط مشاركة.', meta: 'روابط للمشاركة' },
    { key: 'team', href: '/admin/team', icon: 'users', title: 'الفريق', text: 'أضف مشرفاً عاماً ببريده أو احذفه، وراجع آخر دخول لكل مشرف.', meta: countOf(n.admins, 'مشرفين', 'مشرف') },
    { key: 'log', href: '/admin/log', icon: 'clock', title: 'سجل العمليات', text: 'من غيّر ماذا ومتى في لوحة الإدارة، مع التصفية حسب المشرف والقسم.', meta: 'كل تغيير مسجّل' },
  ];

  return (
    <AdminShell admin={admin} current="home" pending={n.pending}>
      <div className="ph">
        <div>
          <h1>أهلاً، {admin.name}</h1>
          <p>من هنا تدير الموقع كله: الطلبات والدورات والنصوص والصور والفريق. كل تغيير يظهر في الموقع فوراً.</p>
        </div>
        <div className="sp">
          <Link className="btn k sm" href="/admin/courses/new">
            <Icon name="plus" size="s" />
            دورة جديدة
          </Link>
        </div>
      </div>

      <div className="kpis k4">
        {kpis.map((k) => (
          <Link className={`card kpi${k.hi && k.value > 0 ? ' hi' : ''}`} key={k.label} href={k.href}>
            <div className="t">
              <span className="ic">
                <Icon name={k.icon} size="s" />
              </span>
              {k.label}
            </div>
            <b>{ar(k.value)}</b>
          </Link>
        ))}
      </div>

      <h2 className="sh">أقسام لوحة الإدارة</h2>
      <div className="areas">
        {areas.map((a) => (
          <Link className="card area" href={a.href} key={a.key}>
            <span className="ic">
              <Icon name={a.icon} size="l" />
            </span>
            <span className="tx">
              <b>{a.title}</b>
              <span>{a.text}</span>
              <small>{a.meta}</small>
            </span>
            <Icon name="chev" size="s" />
          </Link>
        ))}
      </div>

      <div className="card">
        <div className="ch">
          <h2>آخر العمليات</h2>
          <span className="sp">
            <Link className="btn w sm" href="/admin/log">
              السجل كاملاً
            </Link>
          </span>
        </div>
        {recent.length === 0 ? (
          <p className="empty">لا عمليات مسجّلة بعد.</p>
        ) : (
          <ol className="qlist">
            {recent.map((e) => (
              <li className="qrow" key={e.id}>
                <span className="av" aria-hidden="true">
                  {(e.adminName ?? '؟').trim()[0]}
                </span>
                <div>
                  <b>{e.adminName ?? 'مشرف لم يعد في الفريق'}</b> {e.label}
                  {e.targetText ? (
                    <>
                      {': '}
                      {e.href ? (
                        <Link className="lk" href={e.href}>
                          {e.targetText}
                        </Link>
                      ) : (
                        e.targetText
                      )}
                    </>
                  ) : null}
                  <div className="qmeta mute">{formatDateTime(e.createdAt)}</div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </AdminShell>
  );
}
