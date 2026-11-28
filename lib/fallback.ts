/**
 * Public pages keep working when the database cannot be read: they show the built-in copy (default texts, the
 * school record) and the error goes to the server log. Kept apart from lib/site.ts so it can be tested without Next.
 */
export async function orFallback<T>(what: string, load: () => Promise<T>, fallback: () => T): Promise<T> {
  try {
    return await load();
  } catch (e) {
    console.error(`[site] could not read ${what} from the database; showing the built-in copy instead.`, e);
    return fallback();
  }
}
