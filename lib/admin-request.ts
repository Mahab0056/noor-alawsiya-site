import 'server-only';
import { getAdmin, type AdminProfile } from './accounts';
import { readSession } from './auth';
import { SESSION_COOKIE } from './cookie-names';
import { getDb } from './db';

/**
 * The admin behind a Route Handler request (file downloads), checked against the database.
 * Route Handlers cannot use requireAdmin()'s redirect, so they answer 401 themselves when this is null.
 */
export async function adminFromRequest(request: Request): Promise<AdminProfile | null> {
  const cookie = request.headers.get('cookie') ?? '';
  const raw = cookie.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${SESSION_COOKIE.admin}=`));
  // Session tokens are base64url, so they never need decoding; anything else simply matches no session.
  const token = raw?.slice(SESSION_COOKIE.admin.length + 1, SESSION_COOKIE.admin.length + 1 + 200);
  const db = await getDb();
  const session = await readSession(db, token);
  return session?.kind === 'admin' ? getAdmin(db, session.userId) : null;
}

export const unauthorized = () => new Response('Unauthorized', { status: 401, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
export const missing = () => new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
