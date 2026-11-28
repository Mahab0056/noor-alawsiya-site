import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { courseFlagAction, moveCourseAction } from '@/app/admin/courses/actions';
import { AdminShell } from '@/components/AdminShell';
import { Icon } from '@/components/Icon';
import { STATUS_NAME } from '@/lib/course-rules';
import { listCourses, type Course } from '@/lib/courses';
import { ar, countOf } from '@/lib/data';
import { getDb } from '@/lib/db';
import { requireAdmin } from '@/lib/session';

export const metadata: Metadata = { title: 'الدورات', robots: { index: false, follow: false } };

const TABS: { key: string; label: string; test: (c: Course) => boolean }[] = [
  { key: 'all', label: 'كل الدورات', test: () => true },
  { key: 'open', label: 'القائمة', test: (c) => c.status === 'open' },
  { key: 'done', label: 'المتخرجة', test: (c) => c.status === 'done' },
  { key: 'hidden', label: 'المخفية', test: (c) => !c.published },
];

export default function AdminCoursesPage({ searchParams }: PageProps<'/admin/courses'>) {
  return (
    <Suspense fallback={null}>
      <Courses searchParams={searchParams} />
    </Suspense>
  );
}

function Flag({ course, flag, on, label }: { course: Course; flag: 'published' | 'registration' | 'featured'; on: boolean; label: string }) {
  return (
    <form action={courseFlagAction}>
      <input type="hidden" name="id" value={course.id} />
      <input type="hidden" name="flag" value={flag} />
      <input type="hidden" name="on" value={on ? '1' : '0'} />
      <button className="btn w sm" aria-label={`${label}: ${course.name}`}>
        {label}
      </button>
    </form>
  );
}

async function Courses({ searchParams }: Pick<PageProps<'/admin/courses'>, 'searchParams'>) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const tab = TABS.find((t) => t.key === params.show) ?? TABS[0];
  const courses = await listCourses(await getDb());
  const shown = courses.filter((c) => tab.test(c));

  return (
    <AdminShell admin={admin} current="courses">
      <div className="ph">
        <div>
          <h1>الدورات</h1>
          <p>كل دورة هنا تظهر في الصفحة الرئيسية وصفحة الدورات وصفحة التسجيل بالترتيب نفسه، ما لم تُخفها.</p>
        </div>
        <div className="sp">
          <Link className="btn w sm" href="/admin/courses/teachers">
            <Icon name="users" size="s" />
            الأساتذة
          </Link>
          <Link className="btn k sm" href="/admin/courses/new">
            <Icon name="plus" size="s" />
            دورة جديدة
          </Link>
        </div>
      </div>
      {params.deleted === '1' ? (
        <p className="alert ok" role="status">
          حُذفت الدورة.
        </p>
      ) : null}

      <div className="card">
        <nav className="tabs" aria-label="تصفية الدورات">
          {TABS.map((t) => (
            <Link key={t.key} href={t.key === 'all' ? '/admin/courses' : `/admin/courses?show=${t.key}`} className={t === tab ? 'on' : undefined} aria-current={t === tab ? 'page' : undefined}>
              {t.label} <b>{ar(courses.filter((c) => t.test(c)).length)}</b>
            </Link>
          ))}
        </nav>
        {shown.length === 0 ? <p className="empty">لا توجد دورات في هذه القائمة.</p> : null}
        <ol className="qlist">
          {shown.map((c) => {
            const i = courses.indexOf(c);
            return (
              <li className={`qrow crow${c.published ? '' : ' off'}`} key={c.id}>
                <span className="qn">{ar(i + 1)}</span>
                <div>
                  <Link className="cname" href={`/admin/courses/${c.id}`}>
                    {c.name}
                  </Link>
                  <div className="qmeta">
                    <span className={`tag ${c.status === 'open' ? 'ok' : c.status === 'done' ? 'k' : ''}`}>{STATUS_NAME[c.status]}</span>
                    {c.published ? null : <span className="tag bad">مخفية من الموقع</span>}
                    {c.status === 'open' ? c.full ? <span className="tag warn">اكتمل العدد</span> : c.registrationOpen ? <span className="tag y">التسجيل مفتوح</span> : <span className="tag">التسجيل مغلق</span> : null}
                    {c.featured ? <span className="tag">في الرئيسية</span> : null}
                    {c.seats ? <span className="mute">مقبول {ar(c.accepted)} من {ar(c.seats)}</span> : null}
                    {c.pending ? (
                      <Link className="lk" href="/admin/requests">
                        {countOf(c.pending, 'طلبات', 'طلب')} بانتظار المراجعة
                      </Link>
                    ) : null}
                    {c.lessons ? <span className="mute">{countOf(c.lessons, 'دروس', 'درس')}</span> : null}
                  </div>
                  <div className="qmeta mute">{c.teacher}</div>
                </div>
                <div className="sp">
                  <Link className="btn k sm" href={`/admin/courses/${c.id}`}>
                    تعديل
                  </Link>
                  <Flag course={c} flag="published" on={!c.published} label={c.published ? 'إخفاء' : 'إظهار'} />
                  {c.status === 'open' ? <Flag course={c} flag="registration" on={!c.registrationOpen} label={c.registrationOpen ? 'إغلاق التسجيل' : 'فتح التسجيل'} /> : null}
                  {tab.key === 'all' ? (
                    <form action={moveCourseAction}>
                      <input type="hidden" name="id" value={c.id} />
                      <button className="btn w sm" name="direction" value="up" disabled={i === 0} aria-label={`تقديم ${c.name}`}>
                        أعلى
                      </button>
                      <button className="btn w sm" name="direction" value="down" disabled={i === courses.length - 1} aria-label={`تأخير ${c.name}`}>
                        أسفل
                      </button>
                    </form>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
        <p className="qfoot mute">
          الدورة التي عليها طلبات لا تُحذف، بل تُخفى، حتى تبقى سجلات طلابها كاملة. التسجيل من الموقع لا يُفتح إلا في دورة قائمة وظاهرة.
        </p>
      </div>
    </AdminShell>
  );
}
