import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { deleteTeacherAction, moveTeacherAction, teacherVisibleAction } from '@/app/admin/courses/actions';
import { AdminShell } from '@/components/AdminShell';
import { ConfirmButton } from '@/components/admin/ConfirmButton';
import { TeacherForm } from '@/components/admin/TeacherForm';
import { listTeachers } from '@/lib/courses';
import { ar, countOf } from '@/lib/data';
import { getDb } from '@/lib/db';
import { requireAdmin } from '@/lib/session';

export const metadata: Metadata = { title: 'الأساتذة', robots: { index: false, follow: false } };

export default function AdminTeachersPage() {
  return (
    <Suspense fallback={null}>
      <Teachers />
    </Suspense>
  );
}

async function Teachers() {
  const admin = await requireAdmin();
  const teachers = await listTeachers(await getDb());

  return (
    <AdminShell admin={admin} current="courses">
      <div className="ph">
        <div>
          <h1>الأساتذة</h1>
          <p>القائمة التي تظهر في الصفحة الرئيسية وصفحة الدورات، بهذا الترتيب. ومنها تختار أساتذة كل دورة.</p>
        </div>
        <div className="sp">
          <Link className="btn w sm" href="/admin/courses">
            الدورات
          </Link>
        </div>
      </div>
      <div className="row">
        <div className="card">
          <div className="ch">
            <h2>{countOf(teachers.length, 'أساتذة', 'أستاذ')}</h2>
          </div>
          {teachers.length === 0 ? <p className="empty">لا أساتذة بعد. أضف أول أستاذ من النموذج المجاور.</p> : null}
          <ol className="qlist">
            {teachers.map((t, i) => (
              <li className={`qrow${t.published ? '' : ' off'}`} key={t.id}>
                <span className="qn">{ar(i + 1)}</span>
                <div>
                  <b>{t.name}</b>
                  <div className="qmeta">
                    {t.title ? <span className="mute">{t.title}</span> : null}
                    {t.specialty ? <span className="tag">{t.specialty}</span> : null}
                    {t.published ? null : <span className="tag bad">مخفي من الموقع</span>}
                    {t.courses ? <span className="mute">{countOf(t.courses, 'دورات', 'دورة')}</span> : null}
                  </div>
                  <details className="ldet">
                    <summary>تعديل</summary>
                    <TeacherForm initial={{ id: t.id, name: t.name, title: t.title, specialty: t.specialty ?? '', published: t.published }} />
                  </details>
                </div>
                <div className="sp">
                  <form action={teacherVisibleAction}>
                    <input type="hidden" name="id" value={t.id} />
                    <input type="hidden" name="on" value={t.published ? '0' : '1'} />
                    <button className="btn w sm" aria-label={`${t.published ? 'إخفاء' : 'إظهار'} ${t.name}`}>
                      {t.published ? 'إخفاء' : 'إظهار'}
                    </button>
                  </form>
                  <form action={moveTeacherAction}>
                    <input type="hidden" name="id" value={t.id} />
                    <button className="btn w sm" name="direction" value="up" disabled={i === 0} aria-label={`تقديم ${t.name}`}>
                      أعلى
                    </button>
                    <button className="btn w sm" name="direction" value="down" disabled={i === teachers.length - 1} aria-label={`تأخير ${t.name}`}>
                      أسفل
                    </button>
                  </form>
                  <form action={deleteTeacherAction}>
                    <input type="hidden" name="id" value={t.id} />
                    <ConfirmButton
                      className="btn sm no"
                      message={t.courses ? `حذف «${t.name}» من القائمة؟ دوراته (${ar(t.courses)}) تبقى بسطر الأستاذ نفسه.` : `حذف «${t.name}» من القائمة؟`}
                      aria-label={`حذف ${t.name}`}
                    >
                      حذف
                    </ConfirmButton>
                  </form>
                </div>
              </li>
            ))}
          </ol>
          <p className="qfoot mute">الإخفاء يرفع الأستاذ من الموقع ويبقيه في القائمة. الحذف لا يغيّر سطر الأستاذ في دوراته.</p>
        </div>
        <div className="card q">
          <h2 className="qh">أستاذ جديد</h2>
          <TeacherForm />
        </div>
      </div>
    </AdminShell>
  );
}
