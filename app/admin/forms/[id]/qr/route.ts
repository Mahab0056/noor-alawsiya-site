import { adminFromRequest, missing, unauthorized } from '@/lib/admin-request';
import { getDb } from '@/lib/db';
import { getForm } from '@/lib/forms';
import { parseId } from '@/lib/forms-rules';
import { qrSvg } from '@/lib/qr';
import { SITE_ORIGIN, formUrl } from '@/lib/site';

/** GET /admin/forms/<id>/qr: the form's QR code as an SVG file, for printing. Admins only. */
export async function GET(request: Request, { params }: RouteContext<'/admin/forms/[id]/qr'>) {
  if (!(await adminFromRequest(request))) return unauthorized();
  const formId = parseId((await params).id);
  const form = formId ? await getForm(await getDb(), formId) : null;
  if (!form) return missing();
  // The same address the page shows: the real domain in production, this machine's address in development.
  const origin = process.env.NODE_ENV === 'production' ? SITE_ORIGIN : new URL(request.url).origin;
  return new Response(qrSvg(formUrl(origin, form.token)), {
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Content-Disposition': `attachment; filename="qr-form-${form.id}.svg"`,
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}
