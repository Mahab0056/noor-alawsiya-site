/**
 * Lesson videos are unlisted YouTube videos (Mahab's decision, 18/11/2026), shown through youtube-nocookie.com
 * so that watching does not set YouTube's tracking cookies until the student presses play.
 */

const ID = /^[A-Za-z0-9_-]{11}$/;
const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtube-nocookie.com', 'youtube-nocookie.com']);

/** The video id from any usual YouTube address (watch, youtu.be, shorts, live, embed), or null. */
export function youtubeId(input: string): string | null {
  const v = input.trim();
  if (ID.test(v)) return v;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
  } catch {
    return null;
  }
  if (!HOSTS.has(u.hostname.toLowerCase())) return null;
  const parts = u.pathname.split('/').filter(Boolean);
  const id = u.hostname.endsWith('youtu.be') ? parts[0] : u.pathname === '/watch' ? u.searchParams.get('v') : ['shorts', 'live', 'embed', 'v'].includes(parts[0]) ? parts[1] : null;
  return id && ID.test(id) ? id : null;
}

export const youtubeWatchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
export const youtubeEmbedUrl = (id: string) => `https://www.youtube-nocookie.com/embed/${id}?rel=0`;
