import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { deleteItemAction, moveItemAction } from '@/app/admin/forms/actions';
import { AdminShell } from '@/components/AdminShell';
import { FormHeader } from '@/components/forms/FormHeader';
import { FormSettingsForm } from '@/components/forms/FormSettingsForm';
import { ItemEditor } from '@/components/forms/ItemEditor';
import { countRequests } from '@/lib/admin';
import { ar } from '@/lib/data';
import { getDb } from '@/lib/db';
import { purgeOldResponses, getForm, listCourses } from '@/lib/forms';
import { refusalText } from '@/lib/forms-messages';
import { arCount, isAutoScored, isChoice, isText, ITEM_KIND_LABEL, NOUN, parseId, toBaghdadInput } from '@/lib/forms-rules';
import { requireAdmin } from '@/lib/session';
import '../../../surveys.css';

export const metadata: Metadata = { title: 'تحرير النموذج', robots: { index: false, follow: false } };

export default function AdminFormPage({ params, searchParams }: PageProps<'/admin/forms/[id]'>) {
  return (
    <Suspense fallback={null}>
      <Editor params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Editor({ params, searchParams }: Pick<PageProps<'/admin/forms/[id]'>, 'params' | 'searchParams'>) {
  const admin = await requireAdmin();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const formId = parseId(id);
  if (!formId) notFound();
  const db = await getDb();
  await purgeOldResponses(db);
  const [form, counts, courses] = await Promise.all([getForm(db, formId), countRequests(db), listCourses(db)]);
  if (!form) notFound();
  const exam = form.kind === 'exam';
  const editing = typeof sp.q === 'string' ? (form.items.find((i) => String(i.id) === sp.q) ?? null) : null;
  const total = form.items.reduce((s, i) => s + i.points, 0);
  const unmarked = exam ? form.items.filter((i) => isAutoScored(i.kind) && i.points === 0).length : 0;

  return (
    <AdminShell admin={admin} current="forms" pending={counts.pending}>
      <FormHeader form={form} tab="build" started={form.started} running={form.running} notice={refusalText(sp.e)} />
      {sp.new === '1' ? (
        <p className="alert ok" role="status">
          أُنشئ النموذج مغلقاً. أضف الأسئلة، وراجع الإعدادات في الأسفل، ثم اضغط «فتح النموذج» واذهب إلى «الإرسال».
        </p>
      ) : sp.copied === '1' ? (
        <p className="alert ok" role="status">
          هذه نسخة جديدة مغلقة برابط جديد، بلا إجابات.
        </p>
      ) : sp.saved === '1' ? (
        <p className="alert ok" role="status">
          حُفظ السؤال.
        </p>
      ) : null}

      <div className="row">
        <div className="card" id="items">
          <div className="ch">
            <h2>الأسئلة</h2>
            <span className="mute sp">
              {form.items.length === 0 ? 'لا أسئلة بعد' : arCount(form.items.length, NOUN.question)}
              {exam && total > 0 ? ` · مجموع الدرجات ${ar(total)}` : ''}
            </span>
          </div>
          {form.items.length === 0 ? <p className="empty">أضف أول سؤال من البطاقة المجاورة.</p> : null}
          <ol className="qlist">
            {form.items.map((q, i) => (
              <li className={`qrow${editing?.id === q.id ? ' sel' : ''}`} key={q.id}>
                <span className="qn">{ar(i + 1)}</span>
                <div>
                  <b>{q.label}</b>
                  <div className="qmeta">
                    <span className="tag">{ITEM_KIND_LABEL[q.kind]}</span>
                    {q.required ? <span className="tag y">مطلوب</span> : null}
                    {exam && q.points > 0 ? <span className="tag k">{arCount(q.points, NOUN.point)}</span> : null}
                    {exam && isAutoScored(q.kind) && q.points === 0 ? <span className="tag warn">بلا درجة</span> : null}
                    {isChoice(q.kind) ? <span className="mute">{q.options.join('، ')}</span> : null}
                    {exam && q.correct.length ? <span className="ok-t">الصحيح: {q.correct.join('، ')}</span> : null}
                    {exam && isText(q.kind) && q.points > 0 ? <span className="mute">يُصحَّح يدوياً</span> : null}
                    {q.answers > 0 ? <span className="mute">{arCount(q.answers, NOUN.response)}</span> : null}
                  </div>
                </div>
                <div className="sp">
                  <form action={moveItemAction}>
                    <input type="hidden" name="formId" value={form.id} />
                    <input type="hidden" name="id" value={q.id} />
                    <button className="btn w sm" name="direction" value="up" disabled={i === 0} aria-label={`نقل السؤال ${ar(i + 1)} إلى أعلى`}>
                      أعلى
                    </button>
                    <button className="btn w sm" name="direction" value="down" disabled={i === form.items.length - 1} aria-label={`نقل السؤال ${ar(i + 1)} إلى أسفل`}>
                      أسفل
                    </button>
                  </form>
                  <Link className="btn w sm" href={`/admin/forms/${form.id}?q=${q.id}#editor`} aria-label={`تعديل السؤال ${ar(i + 1)}`}>
                    تعديل
                  </Link>
                  {q.answers === 0 ? (
                    <form action={deleteItemAction}>
                      <input type="hidden" name="formId" value={form.id} />
                      <input type="hidden" name="id" value={q.id} />
                      <button className="btn no sm" aria-label={`حذف السؤال ${ar(i + 1)}`}>
                        حذف
                      </button>
                    </form>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
          {unmarked > 0 ? <p className="qfoot warn-t">أسئلة اختيار بلا درجة ({ar(unmarked)}): لا تدخل في النتيجة.</p> : null}
          {form.started > 0 ? (
            <p className="qfoot mute">وصلت إجابات على هذا النموذج: السؤال الذي عليه إجابات لا يُحذف ولا يتغيّر نوعه. للتغيير الكبير انسخ النموذج.</p>
          ) : null}
        </div>
        <div className="card q" id="editor">
          <h2 className="qh">{editing ? `تعديل السؤال ${ar(form.items.indexOf(editing) + 1)}` : 'سؤال جديد'}</h2>
          <ItemEditor key={editing?.id ?? 'new'} formId={form.id} formKind={form.kind} item={editing} locked={(editing?.answers ?? 0) > 0} marksFrozen={exam && form.responses > 0} />
        </div>
      </div>

      <section className="card q" id="settings" aria-labelledby="settings-h">
        <h2 className="qh" id="settings-h">
          إعدادات النموذج
        </h2>
        <FormSettingsForm
          key={`${form.kind}-${form.started > 0}`}
          formId={form.id}
          courses={courses}
          locked={form.started > 0}
          running={form.running}
          initial={{
            kind: form.kind,
            title: form.title,
            description: form.description,
            courseId: form.courseId ? String(form.courseId) : '',
            opensAt: toBaghdadInput(form.opensAt),
            closesAt: toBaghdadInput(form.closesAt),
            onePerPhone: form.onePerPhone,
            anonymous: form.anonymous,
            passPercent: form.passPercent ? String(form.passPercent) : '50',
            timeLimit: form.timeLimitMinutes ? String(form.timeLimitMinutes) : '',
            showScore: form.kind === 'exam' ? form.showScore : true,
            showAnswers: form.showAnswers,
          }}
        />
      </section>
    </AdminShell>
  );
}
