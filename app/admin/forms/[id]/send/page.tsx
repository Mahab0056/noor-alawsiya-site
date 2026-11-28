import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { inviteAction } from '@/app/admin/forms/actions';
import { AdminShell } from '@/components/AdminShell';
import { CopyButton } from '@/components/forms/CopyButton';
import { FormHeader } from '@/components/forms/FormHeader';
import { Icon } from '@/components/Icon';
import { countRequests } from '@/lib/admin';
import { ar } from '@/lib/data';
import { getDb } from '@/lib/db';
import { purgeOldResponses, getForm, listCourseStudents } from '@/lib/forms';
import { refusalText } from '@/lib/forms-messages';
import { formatDateTime, formStatus, parseId, STATUS_LABEL } from '@/lib/forms-rules';
import { qrSvgParts } from '@/lib/qr';
import { requireAdmin } from '@/lib/session';
import { formUrl, siteOrigin } from '@/lib/site';
import { formMessage, whatsappLink, whatsappNumber } from '@/lib/whatsapp';
import '../../../../surveys.css';

export const metadata: Metadata = { title: 'إرسال النموذج', robots: { index: false, follow: false } };

const EXT = { target: '_blank', rel: 'noopener noreferrer' } as const;

export default function SendPage({ params, searchParams }: PageProps<'/admin/forms/[id]/send'>) {
  return (
    <Suspense fallback={null}>
      <Send params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Send({ params, searchParams }: Pick<PageProps<'/admin/forms/[id]/send'>, 'params' | 'searchParams'>) {
  const admin = await requireAdmin();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const formId = parseId(id);
  if (!formId) notFound();
  const db = await getDb();
  await purgeOldResponses(db);
  const [form, counts, students, origin] = await Promise.all([getForm(db, formId), countRequests(db), listCourseStudents(db, formId), siteOrigin()]);
  if (!form) notFound();
  const url = formUrl(origin, form.token);
  const message = formMessage(form, url);
  const qr = qrSvgParts(url);
  const status = formStatus(form);
  const sent = students.filter((s) => s.sentAt).length;
  const answered = students.filter((s) => s.responded).length;

  return (
    <AdminShell admin={admin} current="forms" pending={counts.pending}>
      <FormHeader form={form} tab="send" started={form.started} running={form.running} notice={refusalText(sp.e)} />
      {status !== 'open' ? (
        <p className="alert info">
          النموذج «{STATUS_LABEL[status]}» الآن: من يفتح الرابط يرى رسالة بذلك ولا يستطيع الإجابة.
          {status === 'closed' ? ' اضغط «فتح النموذج» في الأعلى حين تريد استقبال الإجابات.' : ''}
        </p>
      ) : null}

      <div className="row">
        <div className="card q">
          <h2 className="qh">رابط النموذج</h2>
          <div className="field">
            <label htmlFor="link">الرابط</label>
            <div className="linkrow">
              <input id="link" className="inp ltr" readOnly value={url} />
              <CopyButton text={url} className="btn k" />
            </div>
            <span className="hint">الرابط فيه رمز عشوائي لا يُخمَّن. من يملكه يستطيع الإجابة، فأرسله لمن يعنيه فقط.</span>
          </div>
          <a className="btn wa" href={whatsappLink(null, message)} {...EXT}>
            <Icon name="msg" />
            مشاركة عبر واتساب
          </a>
          <details className="msgbox">
            <summary>نص الرسالة الجاهزة</summary>
            <p className="msg">{message}</p>
          </details>
        </div>
        <div className="card q qrbox">
          <h2 className="qh">رمز QR</h2>
          <svg className="qr" viewBox={`0 0 ${qr.side} ${qr.side}`} role="img" aria-label="رمز QR يفتح رابط النموذج" shapeRendering="crispEdges">
            <rect width={qr.side} height={qr.side} fill="#fff" />
            <path fill="#000" d={qr.path} />
          </svg>
          <a className="btn w sm" href={`/admin/forms/${form.id}/qr`} download>
            <Icon name="down" size="s" />
            تنزيل الرمز (SVG للطباعة)
          </a>
          <p className="hint">يُرسم الرمز هنا في الموقع، ولا يمرّ الرابط بأي خدمة خارجية.</p>
        </div>
      </div>

      {form.courseId ? (
        <section className="card" aria-labelledby="roster-h">
          <div className="ch">
            <h2 id="roster-h">طلاب {form.courseName}</h2>
            <span className="mute sp">
              المقبولون {ar(students.length)} · أُرسل إلى {ar(sent)}
              {form.anonymous ? '' : ` · أجاب ${ar(answered)}`}
            </span>
          </div>
          {students.length === 0 ? <p className="empty">لا يوجد طلاب مقبولون في هذه الدورة بعد.</p> : null}
          <ol className="qlist">
            {students.map((s) => {
              const number = whatsappNumber(s.phone);
              return (
                <li className="qrow" key={s.id}>
                  <span className="av" aria-hidden="true">
                    {s.name.trim()[0]}
                  </span>
                  <div>
                    <b>{s.name}</b>
                    <div className="qmeta">
                      <span className="mute">
                        {s.to === 'guardian' ? 'إلى ولي الأمر' : 'إلى الطالب'} · <span className="num">{s.phone}</span>
                      </span>
                      {s.responded ? <span className="tag ok">أجاب</span> : null}
                      {s.sentAt ? <span className="tag y">أُرسل {formatDateTime(s.sentAt)}</span> : null}
                    </div>
                  </div>
                  <div className="sp">
                    {number ? (
                      <a className="btn wa sm" href={whatsappLink(number, formMessage(form, url, { name: s.name, guardian: s.to === 'guardian' }))} {...EXT} aria-label={`فتح واتساب ${s.to === 'guardian' ? 'لولي أمر' : 'للطالب'} ${s.name}`}>
                        <Icon name="msg" size="s" />
                        واتساب
                      </a>
                    ) : (
                      <span className="mute">رقم غير صالح لواتساب</span>
                    )}
                    <form action={inviteAction}>
                      <input type="hidden" name="formId" value={form.id} />
                      <input type="hidden" name="studentId" value={s.id} />
                      <input type="hidden" name="sent" value={s.sentAt ? '0' : '1'} />
                      <button className={`btn sm ${s.sentAt ? 'w' : 'ok'}`} type="submit" aria-pressed={Boolean(s.sentAt)} aria-label={s.sentAt ? `إلغاء علامة الإرسال عن ${s.name}` : `وضع علامة: أُرسل إلى ${s.name}`}>
                        {s.sentAt ? (
                          <>
                            <Icon name="check" size="s" />
                            أُرسل
                          </>
                        ) : (
                          'علّم: أُرسل'
                        )}
                      </button>
                    </form>
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="qfoot mute">الموقع لا يرسل شيئاً بنفسه: زر واتساب يفتح المحادثة برسالة جاهزة، وأنت من يضغط «إرسال». ضع العلامة بعد الإرسال لتعرف من بقي. القاصر تصله الرسالة على رقم ولي أمره.</p>
        </section>
      ) : (
        <div className="card empty">
          اربط النموذج بدورة من <Link href={`/admin/forms/${form.id}#settings`}>الإعدادات</Link> لتظهر هنا قائمة طلابها المقبولين وزر واتساب لكل واحد منهم.
        </div>
      )}
    </AdminShell>
  );
}
