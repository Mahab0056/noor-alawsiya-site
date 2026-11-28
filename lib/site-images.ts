import 'server-only';
import { audit } from './audit';
import { IMAGE_SLOTS } from './content-schema';
import type { Db } from './db';
import { checkImage, GalleryError, MAX_CAPTION, type GalleryMime } from './gallery';

/**
 * Pictures of the public site that an admin can replace (the hero picture and the section pictures).
 * Same rules as the gallery: shrunk in the admin's browser, type read from the bytes, at most 5 MB.
 * Callers of the save functions must have checked the admin session first (lib/session.ts requireAdmin).
 */

export type SiteImage = { slot: string; alt: string; width: number; height: number; version: number; url: string };

export const isSlot = (slot: string) => IMAGE_SLOTS.some((s) => s.slot === slot);

export async function listSiteImages(db: Db): Promise<Record<string, SiteImage>> {
  const rows = await db.query<{ slot: string; alt: string; width: number; height: number; version: string | number }>(
    'select slot, alt, width, height, (extract(epoch from updated_at) * 1000)::bigint as version from site_images'
  );
  const out: Record<string, SiteImage> = {};
  for (const r of rows) {
    if (!isSlot(r.slot)) continue;
    const version = Number(r.version);
    out[r.slot] = { slot: r.slot, alt: r.alt, width: r.width, height: r.height, version, url: `/site-image/${r.slot}?v=${version}` };
  }
  return out;
}

export async function getSiteImageBytes(db: Db, slot: string): Promise<{ mime: GalleryMime; bytes: Uint8Array } | null> {
  if (!isSlot(slot)) return null;
  const [r] = await db.query<{ mime: GalleryMime; bytes: Uint8Array }>('select mime, bytes from site_images where slot = $1', [slot]);
  return r ?? null;
}

const cleanAlt = (alt: string) => {
  const text = alt.replace(/\s+/g, ' ').trim();
  if (text.length > MAX_CAPTION) throw new GalleryError('caption');
  return text;
};

/** Uploads or replaces the picture of a slot. */
export async function setSiteImage(db: Db, adminId: number, slot: string, input: { bytes: Uint8Array; width: number; height: number; alt: string }) {
  if (!isSlot(slot)) throw new Error('Unknown image slot.');
  const alt = cleanAlt(input.alt);
  const { mime, width, height } = checkImage(input);
  await db.tx(async (t) => {
    await t.query(
      `insert into site_images (slot, alt, mime, bytes, width, height, updated_by, updated_at) values ($1, $2, $3, $4, $5, $6, $7, now())
       on conflict (slot) do update set alt = excluded.alt, mime = excluded.mime, bytes = excluded.bytes, width = excluded.width, height = excluded.height,
         updated_by = excluded.updated_by, updated_at = greatest(now(), site_images.updated_at + interval '1 millisecond')`,
      [slot, alt, mime, Buffer.from(input.bytes), width, height, adminId]
    );
    await audit(t, adminId, 'image.set', `site-image:${slot}`, { bytes: input.bytes.length, mime });
  });
}

export async function setSiteImageAlt(db: Db, adminId: number, slot: string, alt: string) {
  const text = cleanAlt(alt);
  await db.tx(async (t) => {
    const rows = await t.query('update site_images set alt = $2, updated_by = $3 where slot = $1 returning slot', [slot, text, adminId]);
    if (rows.length) await audit(t, adminId, 'image.alt', `site-image:${slot}`);
  });
}

/** Removes an uploaded picture: the slot shows its built-in picture again, or nothing. */
export async function resetSiteImage(db: Db, adminId: number, slot: string) {
  await db.tx(async (t) => {
    const rows = await t.query('delete from site_images where slot = $1 returning slot', [slot]);
    if (rows.length) await audit(t, adminId, 'image.reset', `site-image:${slot}`);
  });
}
