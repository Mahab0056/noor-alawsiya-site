import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { CourseForm, type CourseValues } from '@/components/admin/CourseForm';
import { listTeachers } from '@/lib/courses';
import { getDb } from '@/lib/db';
import { requireAdmin } from '@/lib/session';

export const metadata: Metadata = { title: 'دورة جديدة', robots: { index: false, follow: false } };

const EMPTY: CourseValues = {
  name: '', kind: '', kindLabel: '', teacher: '', teacherIds: [], place: '', start: '', schedule: '', seats: '',
  status: 'open', note: '', graduates: '', published: true, registrationOpen: true, featured: false,
};

export default function NewCoursePage() {
  return (
    <Suspense fallback={null}>
      <NewCourse />
    </Suspense>
  );
}

async function NewCourse() {
  const admin = await requireAdmin();
  const teachers = await listTeachers(await getDb());
  return (
    <AdminShell admin={admin} current="courses">
      <div className="ph">
        <div>
          <h1>دورة جديدة</h1>
          <p>تظهر الدورة في آخر القائمة بعد الحفظ، ويمكنك بعدها ترتيبها وإضافة دروسها.</p>
        </div>
        <div className="sp">
          <Link className="btn w sm" href="/admin/courses">
            العودة إلى الدورات
          </Link>
        </div>
      </div>
      <div className="card pad narrow">
        <CourseForm initial={EMPTY} teachers={teachers} />
      </div>
    </AdminShell>
  );
}
