import type { Metadata } from 'next';
import { Suspense } from 'react';
import { NotStated, TeacherGrid } from '@/components/Cards';
import { SiteFooter, SiteHeader } from '@/components/SiteChrome';
import { paragraphs } from '@/lib/content-schema';
import type { CourseStatus } from '@/lib/course-rules';
import { kindLineOf } from '@/lib/courses';
import { ar, countOf } from '@/lib/data';
import { loadContent, loadCourses, loadTeachers } from '@/lib/site';

export const metadata: Metadata = {
  title: 'الدورات والأساتذة',
  description: 'سجل دورات مدرسة نور الأوصياء منذ ٢٠٢١: الدورات القائمة والمتخرجة، أساتذتها وأماكنها وتواريخها.',
};

function Status({ status }: { status: CourseStatus }) {
  if (status === 'open')
    return (
      <span className="tag ok">
        <i />
        قائمة
      </span>
    );
  if (status === 'done') return <span className="tag k">تخرّجت</span>;
  return <span className="tag">غير مذكور</span>;
}

export default function CoursesPage() {
  return (
    <>
      <SiteHeader current="courses" />
      <main id="main">
        <Suspense
          fallback={
            <section className="phead" aria-busy="true">
              <div className="wrap" style={{ minHeight: 260 }} />
            </section>
          }
        >
          <Record />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

async function Record() {
  const [content, courses, teachers] = await Promise.all([loadContent(), loadCourses(), loadTeachers()]);
  const facts: [string, string][] = [
    [ar(courses.length), 'دورة'],
    [ar(courses.filter((c) => c.status === 'open').length), 'قائمة الآن'],
    [ar(courses.filter((c) => c.status === 'done').length), 'تخرّجت'],
    [ar(teachers.length), 'أستاذاً'],
  ];
  return (
    <>
      <section className="phead">
        <div className="wrap">
          <p className="eye">سجل المدرسة</p>
          <h1>الدورات والأساتذة</h1>
          <p>
            {countOf(courses.length, 'دورات', 'دورة')} {content['courses.intro']}
          </p>
          <div className="pk">
            {facts.map(([value, label]) => (
              <div key={label}>
                <b>{value}</b>
                <span>{label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="sec" style={{ paddingTop: 40 }}>
        <div className="wrap">
          <div className="card tw">
            <table className="rec">
              <thead>
                <tr>
                  <th scope="col">الدورة</th>
                  <th scope="col">الأستاذ</th>
                  <th scope="col">المكان</th>
                  <th scope="col">البداية</th>
                  <th scope="col">الحالة</th>
                  <th scope="col">المتخرجون</th>
                </tr>
              </thead>
              <tbody>
                {courses.map((c) => (
                  <tr key={c.id}>
                    <td data-l="">
                      <b>{c.name}</b>
                      <small>{kindLineOf(c) ?? <NotStated />}</small>
                    </td>
                    <td data-l="الأستاذ">{c.teacher}</td>
                    <td data-l="المكان">
                      {c.place ?? <NotStated />}
                      {c.schedule ? <small>{c.schedule}</small> : null}
                    </td>
                    <td data-l="البداية">{c.start ?? <NotStated />}</td>
                    <td data-l="الحالة">
                      <Status status={c.status} />
                      {c.note ? <small>{c.note}</small> : null}
                    </td>
                    <td data-l="المتخرجون">{c.graduates ?? <NotStated />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {paragraphs(content['courses.note']).map((p, i) => (
            <p className="mute" style={{ fontSize: 13.5, marginTop: 12 }} key={i}>
              {p}
            </p>
          ))}
        </div>
      </section>

      {teachers.length ? (
        <section className="sec" style={{ paddingTop: 0, paddingBottom: 0 }}>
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
    </>
  );
}
