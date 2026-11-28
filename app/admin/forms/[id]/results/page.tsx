import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { deleteResponseAction, gradeAction, resetAttemptAction } from '@/app/admin/forms/actions';
import { AdminShell } from '@/components/AdminShell';
import { FormHeader } from '@/components/forms/FormHeader';
import { Icon } from '@/components/Icon';
import { countRequests } from '@/lib/admin';
import { ar } from '@/lib/data';
import { getDb } from '@/lib/db';
import { purgeOldResponses, getForm, getResponse, listResponses, MAX_LISTED, summarize, type ResponseRow } from '@/lib/forms';
import { refusalText } from '@/lib/forms-messages';
import { answerText, arCount, formatDateTime, GRACE_MS, isAutoScored, isText, ITEM_KIND_LABEL, NOUN, parseId, RATING_ENDS, RATING_MAX } from '@/lib/forms-rules';
import { requireAdmin } from '@/lib/session';
import '../../../../surveys.css';

export const metadata: Metadata = { title: 'نتائج النموذج', robots: { index: false, follow: false } };

const pct = (n: number) => `${ar(Math.round(n * 10) / 10)}٪`;

export default function ResultsPage({ params, searchParams }: PageProps<'/admin/forms/[id]/results'>) {
  return (
    <Suspense fallback={null}>
      <Results params={params} searchParams={searchParams} />
    </Suspense>
  );
}

function ResultTag({ r, now }: { r: ResponseRow; now: Date }) {
  if (!r.submittedAt) {
    const running = r.deadlineAt && now.getTime() <= r.deadlineAt.getTime() + GRACE_MS;
    return <span className={`tag ${running ? 'warn' : 'bad'}`}>{running ? 'يجيب الآن' : 'انتهى الوقت دون تسليم'}</span>;
  }
  if (r.maxScore === null || r.maxScore === 0) return null;
  if (r.needsGrading) return <span className="tag warn">بانتظار التصحيح</span>;
  return r.passed ? <span className="tag ok">ناجح</span> : <span className="tag bad">راسب</span>;
}

async function Results({ params, searchParams }: Pick<PageProps<'/admin/forms/[id]/results'>, 'params' | 'searchParams'>) {
  const admin = await requireAdmin();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const formId = parseId(id);
  if (!formId) notFound();
  const db = await getDb();
  await purgeOldResponses(db);
  const [form, counts, responses] = await Promise.all([getForm(db, formId), countRequests(db), listResponses(db, formId)]);
  if (!form) notFound();
  const openId = parseId(sp.r);
  const [summary, open] = await Promise.all([summarize(db, formId, form.items), openId ? getResponse(db, formId, openId) : null]);
  const exam = form.kind === 'exam';
  const now = new Date();
  const done = responses.filter((r) => r.submittedAt);
  const marked = done.filter((r) => r.maxScore && !r.needsGrading);
  const average = marked.length ? marked.reduce((s, r) => s + (r.score ?? 0) / (r.maxScore ?? 1), 0) / marked.length : null;
  const passed = marked.filter((r) => r.passed).length;
  const pending = done.filter((r) => r.needsGrading).length;
  const who = (r: { id: number; name: string | null }) => r.name ?? `إجابة مجهولة الهوية #${ar(r.id)}`;
  const manual = open?.submittedAt ? open.answers.filter((a) => isText(a.kind) && a.points > 0 && a.answer !== undefined) : [];

  return (
    <AdminShell admin={admin} current="forms" pending={counts.pending}>
      <FormHeader form={form} tab="results" started={form.started} running={form.running} notice={refusalText(sp.e)} />
      {sp.removed === '1' ? (
        <p className="alert ok" role="status">
          حُذفت الإجابة نهائياً.
        </p>
      ) : sp.reset === '1' ? (
        <p className="alert ok" role="status">
          أُعيدت المحاولة: يستطيع الطالب أن يبدأ الامتحان من جديد.
        </p>
      ) : null}

      <div className="kpis">
        <div className="card kpi hi">
          <div className="t">
            <span className="ic">
              <Icon name="inbox" size="s" />
            </span>
            الإجابات المسلَّمة
          </div>
          <b>{ar(done.length)}</b>
        </div>
        {exam ? (
          <>
            <div className="card kpi">
              <div className="t">
                <span className="ic">
                  <Icon name="chart" size="s" />
                </span>
                متوسط النتيجة
              </div>
              <b>{average === null ? '—' : pct(average * 100)}</b>
            </div>
            <div className="card kpi">
              <div className="t">
                <span className="ic">
                  <Icon name="cert" size="s" />
                </span>
                ناجح / راسب{pending ? ' / بانتظار التصحيح' : ''}
              </div>
              <b>
                {ar(passed)} / {ar(marked.length - passed)}
                {pending ? ` / ${ar(pending)}` : ''}
              </b>
            </div>
          </>
        ) : (
          <>
            <div className="card kpi">
              <div className="t">
                <span className="ic">
                  <Icon name="list" size="s" />
                </span>
                الأسئلة
              </div>
              <b>{ar(form.items.length)}</b>
            </div>
            <div className="card kpi">
              <div className="t">
                <span className="ic">
                  <Icon name="clock" size="s" />
                </span>
                آخر إجابة
              </div>
              <b className="kd">{done[0]?.submittedAt ? formatDateTime(done[0].submittedAt) : '—'}</b>
            </div>
          </>
        )}
      </div>

      <div className="row">
        <div className="card">
          <div className="ch">
            <h2>الإجابات</h2>
            {done.length ? (
              <a className="btn w sm sp" href={`/admin/forms/${form.id}/export`} download>
                <Icon name="down" size="s" />
                تصدير CSV
              </a>
            ) : null}
          </div>
          {responses.length === 0 ? <p className="empty">لم تصل إجابات بعد. أرسل الرابط من قسم «الإرسال».</p> : null}
          <ol className="qlist">
            {responses.map((r) => (
              <li className={`qrow${r.id === open?.id ? ' sel' : ''}`} key={r.id}>
                <span className="av" aria-hidden="true">
                  {r.name ? r.name.trim()[0] : '؟'}
                </span>
                <div>
                  <b>{who(r)}</b>
                  <div className="qmeta">
                    {r.phone ? <span className="num mute">{r.phone}</span> : null}
                    <span className="mute">{formatDateTime(r.submittedAt ?? r.startedAt)}</span>
                    {exam && r.submittedAt && r.maxScore ? (
                      <span className="tag k">
                        {ar(r.score ?? 0)} من {ar(r.maxScore)}
                      </span>
                    ) : null}
                    <ResultTag r={r} now={now} />
                    {r.fromAccount ? <span className="tag y">من حساب الطالب</span> : null}
                  </div>
                </div>
                <div className="sp">
                  <Link className="btn w sm" href={`/admin/forms/${form.id}/results?r=${r.id}#response`} aria-label={`عرض ${who(r)}`}>
                    عرض
                  </Link>
                </div>
              </li>
            ))}
          </ol>
          {responses.length >= MAX_LISTED ? <p className="qfoot mute">تظهر أحدث {ar(MAX_LISTED)} إجابة. التصدير يشمل الإجابات المسلَّمة كلها.</p> : null}
        </div>

        {open ? (
          <section className="card drawer" id="response" aria-label={who(open)}>
            <div className="hd">
              <span className="av y lg" aria-hidden="true">
                {open.name ? open.name.trim()[0] : '؟'}
              </span>
              <div>
                <b>{who(open)}</b>
                <small>{open.submittedAt ? `سُلِّمت ${formatDateTime(open.submittedAt)}` : `بدأ ${formatDateTime(open.startedAt)}، ولم يسلّم`}</small>
              </div>
              <ResultTag r={open} now={now} />
            </div>
            {open.fromAccount ? (
              <p className="alert info" style={{ margin: '12px 22px 0' }}>
                أُرسلت من حساب الطالب في الموقع، بالاسم والرقم المسجّلين فيه.
              </p>
            ) : null}
            {!open.submittedAt && open.answers.some((a) => a.answer !== undefined) ? (
              <p className="alert info" style={{ margin: '12px 22px 0' }}>
                الإجابات أدناه محفوظة حتى الآن ولم تُسلَّم بعد. تُسلَّم كما هي عند انتهاء الوقت.
              </p>
            ) : null}
            {sp.graded === '1' ? (
              <p className="alert ok" role="status" style={{ margin: '12px 22px 0' }}>
                حُفظ التصحيح.
              </p>
            ) : null}
            <dl>
              {open.phone ? (
                <div>
                  <dt>رقم الهاتف</dt>
                  <dd className="num">{open.phone}</dd>
                </div>
              ) : null}
              {exam && open.submittedAt && open.maxScore ? (
                <div>
                  <dt>النتيجة</dt>
                  <dd>
                    {ar(open.score ?? 0)} من {ar(open.maxScore)} ({pct(((open.score ?? 0) / open.maxScore) * 100)})
                    {open.needsGrading ? ' · بعض الإجابات المكتوبة لم تُصحَّح بعد' : ''}
                  </dd>
                </div>
              ) : null}
              {open.deadlineAt ? (
                <div>
                  <dt>وقت الامتحان</dt>
                  <dd>
                    بدأ {formatDateTime(open.startedAt)} · ينتهي وقته {formatDateTime(open.deadlineAt)}
                  </dd>
                </div>
              ) : null}
              {open.answers.map((a, i) => {
                const auto = exam && isAutoScored(a.kind) && a.points > 0;
                return (
                  <div key={a.itemId}>
                    <dt>
                      {ar(i + 1)}. {a.label}
                    </dt>
                    <dd>
                      {a.answer === undefined ? <span className="na">بلا إجابة</span> : <span className="ans">{answerText(a.answer)}</span>}
                      {auto && open.submittedAt ? (
                        <span className={`mark ${a.isCorrect ? 'ok' : 'bad'}`}>
                          {a.isCorrect ? `صحيحة · ${ar(a.points)} من ${ar(a.points)}` : `خاطئة · الصحيح: ${a.correct.join('، ')}`}
                        </span>
                      ) : null}
                      {exam && isText(a.kind) && a.points > 0 && a.answer !== undefined ? (
                        <span className={`mark ${a.awarded === null ? 'warn' : ''}`}>{a.awarded === null ? 'لم تُصحَّح' : `${ar(a.awarded)} من ${ar(a.points)}`}</span>
                      ) : null}
                    </dd>
                  </div>
                );
              })}
            </dl>
            {manual.length ? (
              <form className="ft" action={gradeAction}>
                <input type="hidden" name="formId" value={form.id} />
                <input type="hidden" name="responseId" value={open.id} />
                <b className="lbl">تصحيح الإجابات المكتوبة</b>
                {manual.map((a) => (
                  <div className="grade" key={a.itemId}>
                    <label htmlFor={`g${a.itemId}`}>{a.label}</label>
                    <span>
                      <input className="inp ltr" id={`g${a.itemId}`} name={`g${a.itemId}`} inputMode="numeric" maxLength={3} defaultValue={a.awarded ?? ''} aria-describedby={`g${a.itemId}-h`} />
                      <small id={`g${a.itemId}-h`} className="hint">
                        من {ar(a.points)}
                      </small>
                    </span>
                  </div>
                ))}
                <button className="btn k" type="submit">
                  حفظ التصحيح
                </button>
              </form>
            ) : null}
            <div className="ft">
              {!open.submittedAt ? (
                <details className="confirm">
                  <summary className="btn w sm">إعادة المحاولة</summary>
                  <form action={resetAttemptAction}>
                    <input type="hidden" name="formId" value={form.id} />
                    <input type="hidden" name="responseId" value={open.id} />
                    <p>تُحذف هذه المحاولة وما حُفظ فيها، فيستطيع الطالب أن يبدأ الامتحان من جديد من أي متصفح، بوقت كامل.</p>
                    <button className="btn no sm" type="submit">
                      تأكيد إعادة المحاولة
                    </button>
                  </form>
                </details>
              ) : null}
              <details className="confirm">
                <summary className="btn no sm">حذف هذه الإجابة</summary>
                <form action={deleteResponseAction}>
                  <input type="hidden" name="formId" value={form.id} />
                  <input type="hidden" name="responseId" value={open.id} />
                  <p>تُحذف الإجابة نهائياً ولا تُستعاد، ويستطيع صاحب الرقم الإجابة من جديد.</p>
                  <button className="btn no sm" type="submit">
                    تأكيد الحذف النهائي
                  </button>
                </form>
              </details>
            </div>
          </section>
        ) : (
          <div className="card empty">اختر إجابة من القائمة لعرض تفاصيلها{exam ? ' وتصحيح الإجابات المكتوبة' : ''}.</div>
        )}
      </div>

      <section className="card" aria-labelledby="sum-h">
        <div className="ch">
          <h2 id="sum-h">ملخص الأسئلة</h2>
          <span className="mute sp">من الإجابات المسلَّمة</span>
        </div>
        {form.items.length === 0 ? <p className="empty">لا أسئلة في هذا النموذج.</p> : null}
        <ol className="fsum">
          {summary.map((s, i) => (
            <li key={s.id}>
              <div className="fsh">
                <b>
                  {ar(i + 1)}. {s.label}
                </b>
                <span className="mute">
                  {ITEM_KIND_LABEL[s.kind]} · {s.answered === 0 ? 'لم يُجب أحد' : `أجاب ${arCount(s.answered, NOUN.person)}`}
                  {s.correctCount !== null && s.answered ? ` · إجابة صحيحة: ${ar(s.correctCount)} (${pct((s.correctCount / s.answered) * 100)})` : ''}
                </span>
              </div>
              {s.kind === 'rating' ? (
                <p className="avg">
                  المتوسط <b>{s.average === null ? '—' : ar(s.average)}</b> من {ar(RATING_MAX)}
                  <span className="mute">
                    {' '}
                    (١ {RATING_ENDS[0]}، ٥ {RATING_ENDS[1]})
                  </span>
                </p>
              ) : null}
              {s.options.length ? (
                <ul className="bars">
                  {s.options.map((o) => (
                    <li key={o.label} className={o.correct ? 'right' : undefined}>
                      <span className="bl">
                        {s.kind === 'rating' ? ar(Number(o.label)) : o.label}
                        {o.correct ? <span className="vh"> (الإجابة الصحيحة)</span> : null}
                        {o.correct ? <Icon name="check" size="s" /> : null}
                      </span>
                      <span className="bt" aria-hidden="true">
                        <i style={{ width: `${o.percent}%` }} />
                      </span>
                      <span className="bn">
                        {ar(o.count)} · {pct(o.percent)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {isText(s.kind) ? (
                s.samples.length ? (
                  <ul className="samples">
                    {s.samples.map((t, k) => (
                      <li key={k}>{t}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="mute">لا إجابات مكتوبة بعد.</p>
                )
              ) : null}
              {isText(s.kind) && s.answered > s.samples.length ? <p className="hint">آخر {ar(s.samples.length)} إجابات. البقية في كل إجابة وفي ملف التصدير.</p> : null}
            </li>
          ))}
        </ol>
      </section>
    </AdminShell>
  );
}
