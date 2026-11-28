import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { LessonView } from '@/components/LessonView';
import { SiteFooter, SiteHeader } from '@/components/SiteChrome';
import { lessonsForStudent } from '@/lib/courses';
import { countOf } from '@/lib/data';
import { getDb } from '@/lib/db';
import { requireStudent } from '@/lib/session';

export const metadata: Metadata = { title: 'دروس الدورة', robots: { index: false, follow: false } };

export default function CourseLessonsPage({ params }: PageProps<'/account/courses/[id]'>) {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <section className="sec">
          <div className="wrap acct">
            <Suspense fallback={<p className="card empty">جارٍ التحميل…</p>}>
              <Lessons params={params} />
            </Suspense>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

/** Only a student whose registration in this course was accepted gets here; anyone else sees «not found». */
async function Lessons({ params }: Pick<PageProps<'/account/courses/[id]'>, 'params'>) {
  const student = await requireStudent();
  const { id } = await params;
  const courseId = /^\d{1,15}$/.test(id) ? Number(id) : 0;
  const data = courseId ? await lessonsForStudent(await getDb(), student.id, courseId) : null;
  if (!data) notFound();
  return (
    <>
      <div className="ph">
        <div>
          <h1>{data.course.name}</h1>
          <p>
            بإشراف {data.course.teacher} · {data.lessons.length ? countOf(data.lessons.length, 'دروس', 'درس') : 'لا دروس منشورة بعد'}
          </p>
        </div>
        <div className="sp">
          <Link className="btn w sm" href="/account">
            العودة إلى حسابي
          </Link>
        </div>
      </div>
      <ol className="lessons">
        {data.lessons.map((l, i) => (
          <li className="card" key={l.id}>
            <LessonView lesson={l} n={i + 1} />
          </li>
        ))}
      </ol>
    </>
  );
}
