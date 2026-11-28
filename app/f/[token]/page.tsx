import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { FormRunner } from '@/components/forms/FormRunner';
import { Logo } from '@/components/SiteChrome';
import { loadContact } from '@/lib/site';
import { getDb } from '@/lib/db';
import { ATTEMPT_COOKIE, findAttempt, getPublicForm, resultOfResponse, toRunnerForm } from '@/lib/form-public';
import { FORM_KIND_LABEL, formatDateTime } from '@/lib/forms-rules';
import { currentStudent } from '@/lib/session';
import '../../surveys.css';

export const metadata: Metadata = {
  title: 'استبيان أو امتحان',
  description: 'نموذج من مدرسة نور الأوصياء للدراسات القرآنية.',
  robots: { index: false, follow: false },
};

export default function PublicFormPage({ params }: PageProps<'/f/[token]'>) {
  return (
    <div className="fp">
      <header className="fp-top">
        <div className="fp-wrap">
          <Logo mark="yellow" />
        </div>
      </header>
      <main className="fp-wrap fp-main" id="main">
        <Suspense fallback={<p className="card empty">جارٍ التحميل…</p>}>
          <Runner params={params} />
        </Suspense>
      </main>
      <footer className="fp-wrap fp-foot">
        <span>مدرسة نور الأوصياء للدراسات القرآنية</span>
        <Link href="/privacy#forms">الخصوصية</Link>
      </footer>
    </div>
  );
}

/**
 * The browser's own response or running attempt comes first: a student whose exam is running may finish it even
 * after the form was closed, and a handed-in response shows its result (the correct answers once they may be shown).
 * A timed exam's questions are sent only while its clock is running.
 */
async function Runner({ params }: Pick<PageProps<'/f/[token]'>, 'params'>) {
  const { token } = await params;
  await connection(); // per request: the form opens and closes by the clock
  const db = await getDb();
  const now = new Date();
  const form = await getPublicForm(db, token, now);
  if (!form) notFound();

  const attempt = await findAttempt(db, form.id, (await cookies()).get(ATTEMPT_COOKIE)?.value, now);
  if (attempt?.state === 'submitted') {
    const result = await resultOfResponse(db, token, attempt.responseId, now);
    if (result) return <FormRunner form={toRunnerForm(form, { withItems: false, now })} mode="done" prefill={null} result={result} canAnswerAgain={form.status === 'open'} />;
  }
  if (form.timeLimitMinutes && attempt?.state === 'open' && attempt.deadline) {
    return (
      <FormRunner
        form={toRunnerForm(form, { withItems: true, now })}
        mode="timed"
        prefill={null}
        attempt={{ id: attempt.responseId, name: attempt.name, deadline: attempt.deadline.getTime(), serverNow: now.getTime(), draft: attempt.draft }}
      />
    );
  }

  if (form.status !== 'open') {
    const text =
      form.status === 'scheduled' && form.opensAt
        ? `يبدأ استقبال الإجابات في ${formatDateTime(form.opensAt)}. افتح الرابط نفسه في ذلك الوقت.`
        : form.status === 'ended' && form.closesAt
          ? `انتهى موعد الإجابة في ${formatDateTime(form.closesAt)}. شكراً لاهتمامك.`
          : 'هذا النموذج لا يستقبل إجابات الآن.';
    const contact = await loadContact();
    return (
      <div className="card fp-msg">
        <span className="tag">{FORM_KIND_LABEL[form.kind]}</span>
        <h1>{form.title}</h1>
        <p>{text}</p>
        <p className="mute">
          للاستفسار تواصل مع إدارة المدرسة على{' '}
          <a className="linkbtn" href={contact.whatsapp} target="_blank" rel="noopener noreferrer">
            واتساب
          </a>
          .
        </p>
      </div>
    );
  }

  const student = await currentStudent();
  const prefill = student && !form.anonymous ? { name: student.fullName, phone: student.phone } : null;
  if (form.timeLimitMinutes) return <FormRunner form={toRunnerForm(form, { withItems: false, now })} mode="start" prefill={prefill} expired={attempt?.state === 'expired'} />;
  return <FormRunner form={toRunnerForm(form, { withItems: true, now })} mode="fill" prefill={prefill} />;
}
