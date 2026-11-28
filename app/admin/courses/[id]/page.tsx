import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { deleteCourseAction, deleteLessonAction, lessonPublishAction, moveLessonAction } from '@/app/admin/courses/actions';
import { AdminShell } from '@/components/AdminShell';
import { ConfirmButton } from '@/components/admin/ConfirmButton';
import { CourseForm } from '@/components/admin/CourseForm';
import { LessonForm } from '@/components/admin/LessonForm';
import { Icon } from '@/components/Icon';
import { LessonView } from '@/components/LessonView';
import { LESSON_KIND_LABEL } from '@/lib/course-rules';
import { courseUsage, getCourse, listLessons, listTeachers } from '@/lib/courses';
import { ar, countOf } from '@/lib/data';
import { getDb } from '@/lib/db';
import { requireAdmin } from '@/lib/session';

export const metadata: Metadata = { title: 'تعديل دورة', robots: { index: false, follow: false } };

export default function EditCoursePage({ params, searchParams }: PageProps<'/admin/courses/[id]'>) {
  return (
    <Suspense fallback={null}>
      <EditCourse params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function EditCourse({ params, searchParams }: Pick<PageProps<'/admin/courses/[id]'>, 'params' | 'searchParams'>) {
  const admin = await requireAdmin();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const courseId = /^\d{1,15}$/.test(id) ? Number(id) : 0;
  const db = await getDb();
  const course = courseId ? await getCourse(db, courseId) : null;
  if (!course) notFound();
  const [teachers, lessons, usage] = await Promise.all([listTeachers(db), listLessons(db, course.id), courseUsage(db, course.id)]);
  const deletable = usage === 0; // the same count deleteCourse checks

  return (
    <AdminShell admin={admin} current="courses">
      <div className="ph">
        <div>
          <h1>{course.name}</h1>
          <p>
            {course.visible ? 'ظاهرة في الموقع' : 'مخفية من الموقع'} · {course.canRegister ? 'التسجيل مفتوح' : 'التسجيل مغلق'} · {lessons.length ? countOf(lessons.length, 'دروس', 'درس') : 'لا دروس بعد'}
          </p>
        </div>
        <div className="sp">
          <Link className="btn w sm" href="/admin/courses">
            كل الدورات
          </Link>
          <a className="btn w sm" href="#lessons">
            الدروس
          </a>
        </div>
      </div>
      {query.added === '1' ? (
        <p className="alert ok" role="status">
          أُضيفت الدورة. يمكنك الآن إضافة دروسها في الأسفل.
        </p>
      ) : null}

      <div className="row">
        <div className="card pad">
          <h2 className="qh">بيانات الدورة</h2>
          <CourseForm
            initial={{
              id: course.id,
              name: course.name,
              kind: course.kind ?? '',
              kindLabel: course.kindLabel ?? '',
              teacher: course.teacher,
              teacherIds: course.teacherIds,
              place: course.place ?? '',
              start: course.start ?? '',
              schedule: course.schedule ?? '',
              seats: course.seats ? String(course.seats) : '',
              status: course.status,
              note: course.note ?? '',
              graduates: course.graduates ?? '',
              visible: course.visible,
              registrationOpen: course.registrationOpen,
              featured: course.featured,
            }}
            teachers={teachers}
          />
        </div>
        <div className="stack">
          <div className="card pad">
            <h2 className="qh">الطلاب</h2>
            <dl className="sum">
              <div>
                <dt>مقبولون</dt>
                <dd>
                  {ar(course.accepted)}
                  {course.seats ? ` من أصل ${ar(course.seats)} (عدد المقاعد)` : ''}
                </dd>
              </div>
              <div>
                <dt>بانتظار المراجعة</dt>
                <dd>{ar(course.pending)}</dd>
              </div>
            </dl>
            <p style={{ marginTop: 12 }}>
              <Link className="btn w sm" href="/admin/requests">
                <Icon name="inbox" size="s" />
                طلبات التسجيل
              </Link>
            </p>
          </div>
          <div className="card pad" id="danger">
            <h2 className="qh">حذف الدورة</h2>
            {query.error === 'in-use' ? (
              <p className="alert bad" role="alert">
                لم تُحذف: على الدورة طلبات أو دروس أو امتحانات.
              </p>
            ) : null}
            {deletable ? (
              <form action={deleteCourseAction}>
                <input type="hidden" name="id" value={course.id} />
                <p className="mute" style={{ marginBottom: 10 }}>
                  لا طلبات ولا دروس على هذه الدورة، فيمكن حذفها نهائياً.
                </p>
                <ConfirmButton className="btn no sm" message={`حذف «${course.name}» نهائياً؟ لا يمكن التراجع.`}>
                  حذف الدورة نهائياً
                </ConfirmButton>
              </form>
            ) : (
              <p className="mute">على هذه الدورة طلبات أو دروس أو امتحانات، فلا تُحذف حتى تبقى سجلات الطلاب كاملة. لإزالتها من الموقع، ألغِ «ظاهرة في الموقع» واحفظ.</p>
            )}
          </div>
        </div>
      </div>

      <section className="card" id="lessons" aria-labelledby="lessons-h">
        <div className="ch">
          <h2 id="lessons-h">الدروس</h2>
        </div>
        <p className="mute" style={{ padding: '4px 22px 0' }}>
          يرى الدروس المنشورة الطالبُ المقبول في الدورة فقط، من حسابه في الموقع. الفيديو يُعرض من يوتيوب بوضع الخصوصية.
        </p>
        {lessons.length === 0 ? <p className="empty">لا دروس بعد. أضف أول درس من النموذج في الأسفل.</p> : null}
        <ol className="qlist">
          {lessons.map((l, i) => (
            <li className={`qrow lrow${l.published ? '' : ' off'}`} key={l.id} id={`lesson-${l.id}`}>
              <span className="qn">{ar(i + 1)}</span>
              <div>
                <b>{l.title}</b>
                <div className="qmeta">
                  <span className="tag">{LESSON_KIND_LABEL[l.kind]}</span>
                  {l.published ? <span className="tag ok">منشور</span> : <span className="tag bad">مخفي عن الطلاب</span>}
                </div>
                <details className="ldet">
                  <summary>معاينة وتعديل</summary>
                  <div className="lprev">
                    <LessonView lesson={l} n={i + 1} />
                  </div>
                  <LessonForm courseId={course.id} initial={{ id: l.id, title: l.title, kind: l.kind, body: l.body ?? '', url: l.mediaUrl ?? '', published: l.published }} />
                </details>
              </div>
              <div className="sp">
                <form action={lessonPublishAction}>
                  <input type="hidden" name="courseId" value={course.id} />
                  <input type="hidden" name="id" value={l.id} />
                  <input type="hidden" name="on" value={l.published ? '0' : '1'} />
                  <button className="btn w sm">{l.published ? 'إخفاء' : 'نشر'}</button>
                </form>
                <form action={moveLessonAction}>
                  <input type="hidden" name="courseId" value={course.id} />
                  <input type="hidden" name="id" value={l.id} />
                  <button className="btn w sm" name="direction" value="up" disabled={i === 0} aria-label={`تقديم الدرس ${ar(i + 1)}`}>
                    أعلى
                  </button>
                  <button className="btn w sm" name="direction" value="down" disabled={i === lessons.length - 1} aria-label={`تأخير الدرس ${ar(i + 1)}`}>
                    أسفل
                  </button>
                </form>
                <form action={deleteLessonAction}>
                  <input type="hidden" name="courseId" value={course.id} />
                  <input type="hidden" name="id" value={l.id} />
                  <ConfirmButton className="btn sm no" message={`حذف الدرس «${l.title}» نهائياً؟`} aria-label={`حذف الدرس ${ar(i + 1)}`}>
                    حذف
                  </ConfirmButton>
                </form>
              </div>
            </li>
          ))}
        </ol>
        <div className="pad newl">
          <h3 className="qh">درس جديد</h3>
          <LessonForm courseId={course.id} />
        </div>
      </section>
    </AdminShell>
  );
}
