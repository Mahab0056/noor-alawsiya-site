import 'server-only';
import { audit } from './audit';
import { CONTENT_FIELDS, CONTENT_SECTIONS, DEFAULT_CONTENT, validateSection, type SiteContent } from './content-schema';
import type { Db } from './db';

/**
 * The public site's text blocks. The defaults live in lib/content-schema.ts; the table keeps only what an admin
 * changed. Callers of the save functions must have checked the admin session first (lib/session.ts requireAdmin).
 */

export async function getContent(db: Db): Promise<SiteContent> {
  const rows = await db.query<{ key: string; value: string }>('select key, value from site_content');
  const out: SiteContent = { ...DEFAULT_CONTENT };
  for (const r of rows) if (CONTENT_FIELDS.has(r.key)) out[r.key] = r.value; // a key the code no longer knows is ignored
  return out;
}

/** values: the section's fields as now stored, cleaned (spaces tidied, phones as 07…, links completed). */
export type SaveContentResult = { ok: true; changed: string[]; values: Record<string, string> } | { ok: false; errors: Record<string, string> };

/**
 * Saves one section of the content form. A value equal to the default is not stored, so a later change of the
 * default in the code reaches the site. Nothing is written when the form has an error.
 */
export async function saveContentSection(db: Db, adminId: number, sectionId: string, raw: Record<string, string | undefined>): Promise<SaveContentResult> {
  const section = CONTENT_SECTIONS.find((s) => s.id === sectionId);
  if (!section) return { ok: false, errors: { form: 'قسم غير معروف.' } };
  const { values, errors } = validateSection(section, raw);
  if (Object.keys(errors).length) return { ok: false, errors };

  return db.tx(async (t) => {
    const current = await getContent(t);
    const changed: string[] = [];
    for (const f of section.fields) {
      const value = values[f.key];
      if (value === current[f.key]) continue;
      changed.push(f.key);
      if (value === f.def) await t.query('delete from site_content where key = $1', [f.key]);
      else
        await t.query(
          `insert into site_content (key, value, updated_by, updated_at) values ($1, $2, $3, now())
           on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`,
          [f.key, value, adminId]
        );
    }
    if (changed.length) await audit(t, adminId, 'content.update', `content:${section.id}`, { keys: changed });
    return { ok: true as const, changed, values };
  });
}
