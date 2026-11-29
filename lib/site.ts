import 'server-only';
import { cache } from 'react';
import { headers } from 'next/headers';
import { connection } from 'next/server';
import { getContent } from './content';
import { contactOf, DEFAULT_CONTENT } from './content-schema';
import { listCourses, listTeachers, recordCourses, recordTeachers } from './courses';
import { getDb } from './db';
import { orFallback } from './fallback';
import { listCollections } from './library';
import { listSiteImages, type SiteImage } from './site-images';

/**
 * What the public pages read from the database. Read on every request (no static copy of the page to go stale),
 * once per request thanks to React's cache, so a change an admin saves shows on the next page view.
 *
 * If the database cannot be read, each part falls back to the built-in copy (default texts, the school record in
 * lib/data.ts, the built-in pictures) and logs the error, so an outage never blanks the public site.
 * `connection()` stays outside the fallback: it is how Next leaves these parts out of the build-time render.
 */

export const loadContent = cache(async () => {
  await connection();
  return orFallback('the site texts', async () => getContent(await getDb()), () => ({ ...DEFAULT_CONTENT }));
});

export const loadContact = cache(async () => contactOf(await loadContent()));

export const loadCourses = cache(async () => {
  await connection();
  return orFallback('the courses', async () => listCourses(await getDb(), { publicOnly: true }), recordCourses);
});

export const loadTeachers = cache(async () => {
  await connection();
  return orFallback('the teachers', async () => listTeachers(await getDb(), { publicOnly: true }), recordTeachers);
});

export const loadSiteImages = cache(async () => {
  await connection();
  return orFallback('the site pictures', async () => listSiteImages(await getDb()), (): Record<string, SiteImage> => ({}));
});

/** The published library collections (/library and the home page). With the database out of reach, none: the section hides. */
export const loadLibrary = cache(async () => {
  await connection();
  return orFallback('the library', async () => listCollections(await getDb(), { publicOnly: true }), () => []);
});

/** The year of the newest course, in Arabic-Indic digits, for the «جديد» tag. */
export function latestYear(courses: { start: string | null }[]) {
  return courses.map((c) => c.start?.match(/[٠-٩]{4}/)?.[0] ?? '').sort().at(-1) ?? '';
}

/** The public address of the site, for links that leave it (WhatsApp messages, QR codes). */
export const SITE_ORIGIN = 'https://noor-alawsiya.com';

/** In production always the real domain. On a development machine, the address the browser used, so local links work. */
export async function siteOrigin() {
  if (process.env.NODE_ENV === 'production') return SITE_ORIGIN;
  const host = (await headers()).get('host') ?? '';
  return /^[a-z0-9.-]+(:\d{1,5})?$/i.test(host) ? `http://${host}` : 'http://localhost:3000';
}

export const formUrl = (origin: string, token: string) => `${origin}/f/${token}`;
