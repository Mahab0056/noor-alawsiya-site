import 'server-only';
import { headers } from 'next/headers';

/** The public address of the site, for links that leave it (WhatsApp messages, QR codes). */
export const SITE_ORIGIN = 'https://noor-alawsiya.com';

/** In production always the real domain. On a development machine, the address the browser used, so local links work. */
export async function siteOrigin() {
  if (process.env.NODE_ENV === 'production') return SITE_ORIGIN;
  const host = (await headers()).get('host') ?? '';
  return /^[a-z0-9.-]+(:\d{1,5})?$/i.test(host) ? `http://${host}` : 'http://localhost:3000';
}

export const formUrl = (origin: string, token: string) => `${origin}/f/${token}`;
