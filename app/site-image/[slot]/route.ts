import { getDb } from '@/lib/db';
import { getSiteImageBytes } from '@/lib/site-images';

/**
 * GET /site-image/<slot>?v=<version>: a picture of the public site (hero, about, …), public, straight from the database.
 * The pages always link with the picture's version, so a replaced picture gets a new address; browsers may keep each for a day.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slot: string }> }) {
  const { slot } = await params;
  const image = /^[a-z0-9_]{1,30}$/.test(slot) ? await getSiteImageBytes(await getDb(), slot) : null;
  if (!image) return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  return new Response(Buffer.from(image.bytes), {
    headers: {
      'Content-Type': image.mime,
      'Content-Length': String(image.bytes.length),
      'Cache-Control': 'public, max-age=86400',
      'Content-Disposition': 'inline',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}
