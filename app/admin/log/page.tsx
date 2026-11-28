import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { AUDIT_PAGE, AUDIT_SECTIONS, listAudit } from '@/lib/audit';
import { getDb } from '@/lib/db';
import { formatDateTime } from '@/lib/format';
import { requireAdmin } from '@/lib/session';
import { listTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'سجل العمليات', robots: { index: false, follow: false } };

export default function AdminLogPage({ searchParams }: PageProps<'/admin/log'>) {
  return (
    <Suspense fallback={null}>
      <Log searchParams={searchParams} />
    </Suspense>
  );
}

const num = (v: unknown) => (typeof v === 'string' && /^\d{1,15}$/.test(v) ? Number(v) : null);

async function Log({ searchParams }: Pick<PageProps<'/admin/log'>, 'searchParams'>) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const adminId = num(params.admin);
  const section = AUDIT_SECTIONS.find((s) => s.key === params.section)?.key ?? null;
  const before = num(params.before);

  const db = await getDb();
  const [team, entries] = await Promise.all([listTeam(db), listAudit(db, { adminId, section, before, limit: AUDIT_PAGE + 1 })]);
  const page = entries.slice(0, AUDIT_PAGE);
  const more = entries.length > AUDIT_PAGE;
  const query = (extra: Record<string, string>) => {
    const q = new URLSearchParams();
    if (adminId) q.set('admin', String(adminId));
    if (section) q.set('section', section);
    for (const [k, v] of Object.entries(extra)) q.set(k, v);
    const s = q.toString();
    return s ? `/admin/log?${s}` : '/admin/log';
  };

  return (
    <AdminShell admin={admin} current="log">
      <div className="ph">
        <div>
          <h1>سجل العمليات</h1>
          <p>كل تغيير في لوحة الإدارة: من قام به، وماذا غيّر، ومتى (بتوقيت بغداد). الأحدث أولاً. لا يحوي السجل أسماء الطلاب ولا هواتفهم.</p>
        </div>
      </div>

      <form className="card filters" method="get" action="/admin/log">
        <div className="field">
          <label htmlFor="f-admin">المشرف</label>
          <select className="inp" id="f-admin" name="admin" defaultValue={adminId ? String(adminId) : ''}>
            <option value="">كل المشرفين</option>
            {team.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="f-section">القسم</label>
          <select className="inp" id="f-section" name="section" defaultValue={section ?? ''}>
            <option value="">كل الأقسام</option>
            {AUDIT_SECTIONS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        <div className="fa">
          <button className="btn k" type="submit">
            عرض
          </button>
          {adminId || section ? (
            <Link className="btn w" href="/admin/log">
              إلغاء التصفية
            </Link>
          ) : null}
        </div>
      </form>

      <div className="card">
        {page.length === 0 ? (
          <p className="empty">{before ? 'لا عمليات أقدم.' : 'لا عمليات تطابق هذه التصفية.'}</p>
        ) : (
          <ol className="qlist logl">
            {page.map((e) => (
              <li className="qrow" key={e.id}>
                <span className="av" aria-hidden="true">
                  {(e.adminName ?? '؟').trim()[0]}
                </span>
                <div>
                  <span>
                    <b>{e.adminName ?? 'مشرف لم يعد في الفريق'}</b> {e.label}
                    {e.targetText ? (
                      <>
                        {': '}
                        {e.href ? (
                          <Link className="lk" href={e.href}>
                            {e.targetText}
                          </Link>
                        ) : (
                          e.targetText
                        )}
                      </>
                    ) : null}
                  </span>
                  <div className="qmeta mute">
                    <time dateTime={e.createdAt.toISOString()}>{formatDateTime(e.createdAt)}</time>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
        {more || before ? (
          <div className="qfoot pager">
            {before ? (
              <Link className="btn w sm" href={query({})}>
                الأحدث
              </Link>
            ) : null}
            {more ? (
              <Link className="btn w sm" href={query({ before: String(page.at(-1)!.id) })}>
                عمليات أقدم
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
    </AdminShell>
  );
}
