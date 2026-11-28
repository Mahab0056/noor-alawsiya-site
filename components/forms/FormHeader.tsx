import Link from 'next/link';
import { deleteFormAction, duplicateFormAction, toggleOpenAction } from '@/app/admin/forms/actions';
import { ar } from '@/lib/data';
import type { FormSummary } from '@/lib/forms';
import { arCount, FORM_KIND_LABEL, formStatus, NOUN, STATUS_LABEL, STATUS_TAG } from '@/lib/forms-rules';
import { Icon } from '../Icon';

type Tab = 'build' | 'send' | 'results';

export const responsesLabel = (n: number) => (n === 0 ? 'لا إجابات بعد' : arCount(n, NOUN.response));

/** Title, state and the form-wide buttons, then the three tabs of a form. */
export function FormHeader({ form, tab, started, running = 0, notice }: { form: FormSummary; tab: Tab; started: number; running?: number; notice?: string | null }) {
  const status = formStatus(form);
  const base = `/admin/forms/${form.id}`;
  const tabs: { key: Tab; href: string; label: string; count?: number }[] = [
    { key: 'build', href: base, label: 'الأسئلة والإعدادات' },
    { key: 'send', href: `${base}/send`, label: 'الإرسال' },
    { key: 'results', href: `${base}/results`, label: 'النتائج', count: form.responses },
  ];
  return (
    <>
      <p className="crumb">
        <Link href="/admin/forms">
          <Icon name="chev" size="s" />
          الاستبيانات والامتحانات
        </Link>
      </p>
      <div className="ph">
        <div>
          <h1>{form.title}</h1>
          <p className="fmeta">
            <span className="tag">{FORM_KIND_LABEL[form.kind]}</span>
            <span className={`tag ${STATUS_TAG[status]}`}>
              <i />
              {STATUS_LABEL[status]}
            </span>
            <span>{responsesLabel(form.responses)}</span>
            {running ? <span className="tag warn">يجيب الآن {ar(running)}</span> : null}
            {form.courseName ? <span>{form.courseName}</span> : null}
          </p>
        </div>
        <div className="sp fbtns">
          <form action={toggleOpenAction}>
            <input type="hidden" name="formId" value={form.id} />
            <input type="hidden" name="open" value={form.isOpen ? '0' : '1'} />
            <input type="hidden" name="back" value={tab === 'build' ? '' : tab} />
            <button
              className={`btn sm ${form.isOpen ? 'no' : 'ok'}`}
              type="submit"
              title={form.isOpen && running ? 'الإغلاق يمنع بدء محاولات جديدة، ومن يمتحن الآن يكمل حتى نهاية وقته.' : undefined}
            >
              {form.isOpen ? 'إغلاق النموذج' : 'فتح النموذج'}
              {form.isOpen && running ? <span className="cnt">يجيب الآن {ar(running)}</span> : null}
            </button>
          </form>
          <form action={duplicateFormAction}>
            <input type="hidden" name="formId" value={form.id} />
            <button className="btn w sm" type="submit">
              نسخ النموذج
            </button>
          </form>
          {started === 0 ? (
            <details className="confirm">
              <summary className="btn w sm">حذف</summary>
              <form action={deleteFormAction}>
                <input type="hidden" name="formId" value={form.id} />
                <p>يُحذف النموذج وأسئلته نهائياً. لا إجابات عليه بعد.</p>
                <button className="btn no sm" type="submit">
                  تأكيد الحذف
                </button>
              </form>
            </details>
          ) : null}
        </div>
      </div>
      {notice ? (
        <p className="alert bad" role="alert">
          {notice}
        </p>
      ) : null}
      <nav className="card ftabs" aria-label="أقسام النموذج">
        <div className="tabs">
          {tabs.map((t) => (
            <Link key={t.key} href={t.href} className={t.key === tab ? 'on' : undefined} aria-current={t.key === tab ? 'page' : undefined}>
              {t.label}
              {t.count !== undefined ? <b>{ar(t.count)}</b> : null}
            </Link>
          ))}
        </div>
      </nav>
    </>
  );
}
