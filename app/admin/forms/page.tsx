import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { CopyButton } from '@/components/forms/CopyButton';
import { responsesLabel } from '@/components/forms/FormHeader';
import { NewFormForm } from '@/components/forms/NewFormForm';
import { Icon } from '@/components/Icon';
import { countRequests } from '@/lib/admin';
import { countOf } from '@/lib/data';
import { getDb } from '@/lib/db';
import { listForms, purgeOldResponses } from '@/lib/forms';
import { FORM_KIND_LABEL, formStatus, STATUS_LABEL, STATUS_TAG } from '@/lib/forms-rules';
import { requireAdmin } from '@/lib/session';
import { formUrl, siteOrigin } from '@/lib/site';
import '../../surveys.css';

export const metadata: Metadata = { title: 'الاستبيانات والامتحانات', robots: { index: false, follow: false } };

export default function AdminFormsPage({ searchParams }: PageProps<'/admin/forms'>) {
  return (
    <Suspense fallback={null}>
      <Forms searchParams={searchParams} />
    </Suspense>
  );
}

async function Forms({ searchParams }: Pick<PageProps<'/admin/forms'>, 'searchParams'>) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const db = await getDb();
  await purgeOldResponses(db);
  const [forms, counts, origin] = await Promise.all([listForms(db), countRequests(db), siteOrigin()]);

  return (
    <AdminShell admin={admin} current="forms" pending={counts.pending}>
      <div className="ph">
        <div>
          <h1>الاستبيانات والامتحانات</h1>
          <p>أنشئ استبياناً أو امتحاناً، وأرسل رابطه للطلاب، وتابع الإجابات والنتائج.</p>
        </div>
      </div>
      {params.deleted === '1' ? (
        <p className="alert ok" role="status">
          حُذف النموذج.
        </p>
      ) : null}
      <div className="row">
        <div className="card">
          <div className="ch">
            <h2>{forms.length === 0 ? 'لا نماذج بعد' : countOf(forms.length, 'نماذج', 'نموذج')}</h2>
          </div>
          {forms.length === 0 ? <p className="empty">أنشئ أول استبيان أو امتحان من البطاقة المجاورة.</p> : null}
          <ol className="qlist">
            {forms.map((f) => {
              const status = formStatus(f);
              const url = formUrl(origin, f.token);
              return (
                <li className="qrow frow" key={f.id}>
                  <span className={`fico ${f.kind}`} aria-hidden="true">
                    <Icon name={f.kind === 'exam' ? 'exam' : 'list'} />
                  </span>
                  <div>
                    <Link className="ftitle" href={`/admin/forms/${f.id}`}>
                      {f.title}
                    </Link>
                    <div className="qmeta">
                      <span className="tag">{FORM_KIND_LABEL[f.kind]}</span>
                      <span className={`tag ${STATUS_TAG[status]}`}>
                        <i />
                        {STATUS_LABEL[status]}
                      </span>
                      <span className="mute">{responsesLabel(f.responses)}</span>
                      {f.courseName ? <span className="mute">{f.courseName}</span> : null}
                    </div>
                    <span className="flink" dir="ltr">
                      {url}
                    </span>
                  </div>
                  <div className="sp">
                    <CopyButton text={url} />
                    <Link className="btn w sm" href={`/admin/forms/${f.id}/results`}>
                      النتائج
                    </Link>
                    <Link className="btn k sm" href={`/admin/forms/${f.id}`} aria-label={`إدارة ${f.title}`}>
                      إدارة
                    </Link>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
        <div className="card q">
          <h2 className="qh">نموذج جديد</h2>
          <NewFormForm />
        </div>
      </div>
    </AdminShell>
  );
}
