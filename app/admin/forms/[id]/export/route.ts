import { adminFromRequest, missing, unauthorized } from '@/lib/admin-request';
import { getDb } from '@/lib/db';
import { exportResponsesCsv, FormError } from '@/lib/forms';
import { parseId } from '@/lib/forms-rules';

/** GET /admin/forms/<id>/export: every handed-in response as CSV (UTF-8 with BOM, for Excel). Admins only; logged. */
export async function GET(request: Request, { params }: RouteContext<'/admin/forms/[id]/export'>) {
  const admin = await adminFromRequest(request);
  if (!admin) return unauthorized();
  const formId = parseId((await params).id);
  if (!formId) return missing();
  try {
    const { csv, filename } = await exportResponsesCsv(await getDb(), admin.id, formId);
    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="form-${formId}.csv"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (e) {
    if (e instanceof FormError && e.code === 'not-found') return missing();
    throw e;
  }
}
