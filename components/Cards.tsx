import Link from 'next/link';
import { Icon } from './Icon';
import { ar } from '@/lib/data';
import { KIND_TAG, type CourseKind } from '@/lib/course-rules';
import { kindLineOf, type Course, type Teacher } from '@/lib/courses';
import type { IconName } from '@/lib/icons';

const KIND_ICON: Record<CourseKind, IconName> = { tajweed: 'book', tahqiq: 'cert', nagham: 'mic' };

/** Initial for the avatar: first letter of the first teacher's name, after the honorific. */
function initial(teacher: string) {
  return teacher.replace(/^(الشيخ|الأستاذ|السيد|القارئ)\s+/, '').trim()[0];
}

export function NotStated() {
  return <span className="na">غير مذكور</span>;
}

/** latestYear: the newest start year among the courses, for the «جديد» tag. whatsapp: where «اسأل» goes. */
export function CourseCard({ course, latestYear, whatsapp }: { course: Course; latestYear: string; whatsapp: string }) {
  const isNew = latestYear !== '' && course.start?.includes(latestYear);
  const line = kindLineOf(course);
  return (
    <article className="card course">
      <div className="hd">
        <span className="ico">
          <Icon name={course.kind ? KIND_ICON[course.kind] : 'book'} size="l" />
        </span>
        <div className="tags">
          {isNew ? <span className="tag y">جديد</span> : null}
          {course.kind ? <span className="tag">{KIND_TAG[course.kind]}</span> : null}
          {course.status === 'open' && course.full ? <span className="tag warn">اكتمل العدد</span> : null}
        </div>
        <h3>{course.name}</h3>
        <p>{line ?? 'نوع الدورة غير مذكور'}</p>
      </div>
      <div className="bd">
        <div>
          <Icon name="pin" size="s" />
          <span>{course.place ?? <NotStated />}</span>
        </div>
        <div>
          <Icon name="cal" size="s" />
          <span>{course.start ? `بدأت في ${course.start}` : <NotStated />}</span>
        </div>
        {course.schedule ? (
          <div>
            <Icon name="clock" size="s" />
            <span>{course.schedule}</span>
          </div>
        ) : null}
        {course.seats ? (
          <div>
            <Icon name="users" size="s" />
            <span>عدد المقاعد: {ar(course.seats)}</span>
          </div>
        ) : null}
      </div>
      <div className="ft">
        <div className="t">
          <span className="av y" aria-hidden="true">
            {initial(course.teacher)}
          </span>
          <span>
            <span className="mute">بإشراف</span>
            <br />
            <b>{course.teacher}</b>
          </span>
        </div>
        {course.canRegister ? (
          <Link className="btn k sm" href={`/register?course=${encodeURIComponent(course.name)}`} aria-label={`سجّل في ${course.name}`}>
            سجّل
          </Link>
        ) : (
          <a className="btn o sm" href={whatsapp} target="_blank" rel="noopener noreferrer" aria-label={`اسأل عن ${course.name} عبر واتساب`}>
            اسأل
          </a>
        )}
      </div>
    </article>
  );
}

export function TeacherGrid({ teachers }: { teachers: Teacher[] }) {
  return (
    <div className="g4">
      {teachers.map((t) => (
        <div className="card tch" key={t.id}>
          <span className="av lg" aria-hidden="true">
            {t.name[0]}
          </span>
          <div>
            <b>{t.name}</b>
            {t.title ? <small>{t.title}</small> : null}
            {t.specialty ? <span className="tag">{t.specialty}</span> : null}
          </div>
        </div>
      ))}
    </div>
  );
}
