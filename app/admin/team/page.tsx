import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { removeAdminAction } from '@/app/admin/team/actions';
import { AdminShell } from '@/components/AdminShell';
import { ConfirmButton } from '@/components/admin/ConfirmButton';
import { TeamForm } from '@/components/TeamForm';
import { ar, countOf } from '@/lib/data';
import { getDb } from '@/lib/db';
import { formatDateTime } from '@/lib/format';
import { requireAdmin } from '@/lib/session';
import { listTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'الفريق', robots: { index: false, follow: false } };

export default function AdminTeamPage({ searchParams }: PageProps<'/admin/team'>) {
  return (
    <Suspense fallback={null}>
      <Team searchParams={searchParams} />
    </Suspense>
  );
}

async function Team({ searchParams }: Pick<PageProps<'/admin/team'>, 'searchParams'>) {
  const admin = await requireAdmin();
  const [team, params] = await Promise.all([listTeam(await getDb()), searchParams]);
  const last = team.length <= 1;

  return (
    <AdminShell admin={admin} current="team">
      <div className="ph">
        <div>
          <h1>الفريق</h1>
          <p>كل مشرف هنا مشرف عام: يدخل كل أقسام اللوحة، يراجع الطلبات، يدير الدورات والمحتوى والصور، ويضيف المشرفين ويحذفهم.</p>
        </div>
      </div>
      {params.error === 'last' ? (
        <p className="alert bad" role="alert">
          لم يُحذف: لا بد أن يبقى في اللوحة مشرف واحد على الأقل.
        </p>
      ) : null}
      <div className="row">
        <div className="card">
          <div className="ch">
            <h2>{countOf(team.length, 'مشرفين', 'مشرف')}</h2>
          </div>
          <ol className="qlist">
            {team.map((m, i) => (
              <li className="qrow" key={m.id}>
                <span className="qn">{ar(i + 1)}</span>
                <div>
                  <b>{m.name}</b>
                  <div className="qmeta">
                    <span className="tag y">مشرف عام</span>
                    <span className="mute" dir="ltr">
                      {m.email}
                    </span>
                    {m.id === admin.id ? <span className="tag">أنت</span> : null}
                  </div>
                  <div className="qmeta mute">
                    {m.lastLoginAt ? `آخر دخول: ${formatDateTime(m.lastLoginAt)}` : 'لم يدخل بعد'}
                    {' · '}
                    <Link className="lk" href={`/admin/log?admin=${m.id}`}>
                      عملياته
                    </Link>
                  </div>
                </div>
                {m.id === admin.id || last ? null : (
                  <div className="sp">
                    <form action={removeAdminAction}>
                      <input type="hidden" name="id" value={m.id} />
                      <ConfirmButton className="btn sm no" message={`حذف المشرف «${m.name}»؟ تنتهي جلساته فوراً ولا يستطيع الدخول بعدها.`} aria-label={`حذف المشرف ${m.name}`}>
                        حذف
                      </ConfirmButton>
                    </form>
                  </div>
                )}
              </li>
            ))}
          </ol>
          <p className="qfoot mute">حذف المشرف ينهي جلساته فوراً. لا يحذف أحد حسابه هو، ولا يُحذف آخر مشرف، فتبقى اللوحة دائماً بمشرف واحد على الأقل.</p>
        </div>
        <div className="card q">
          <h2 className="qh">مشرف جديد</h2>
          <TeamForm />
        </div>
      </div>
    </AdminShell>
  );
}
