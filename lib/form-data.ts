/** Reading posted forms in Server Actions. A Server Action is a public endpoint, so nothing here trusts the browser. */

/** A text field, cut to `max` characters so a forged post cannot push megabytes into validation. */
export const text = (form: FormData, name: string, max = 20000) => {
  const v = form.get(name);
  return typeof v === 'string' ? v.slice(0, max) : '';
};

/** A positive id, or null. */
export const idOf = (form: FormData, name = 'id') => {
  const v = text(form, name, 20);
  const n = /^\d{1,15}$/.test(v) ? Number(v) : 0;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

/** A checkbox: present (any value) means ticked. */
export const checked = (form: FormData, name: string) => form.get(name) !== null;

export const direction = (form: FormData) => {
  const v = text(form, 'direction', 10);
  return v === 'up' || v === 'down' ? v : null;
};

/** Every value posted under one name (checkbox groups), each cut short, at most `limit` of them. */
export const all = (form: FormData, name: string, limit = 50) =>
  form
    .getAll(name)
    .slice(0, limit)
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.slice(0, 40));
