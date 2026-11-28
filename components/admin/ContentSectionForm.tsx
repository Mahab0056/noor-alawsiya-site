'use client';

import { useActionState, useState } from 'react';
import { saveContentAction, type ContentState } from '@/app/admin/content/actions';
import { CONTENT_SECTIONS, type ContentField } from '@/lib/content-schema';
import { FormErrors } from './FormErrors';

/** One section of the site's texts, with its own save button. Each field can go back to the original text. */
export function ContentSectionForm({ sectionId, values }: { sectionId: string; values: Record<string, string> }) {
  const section = CONTENT_SECTIONS.find((s) => s.id === sectionId)!;
  const [f, setF] = useState(values);
  const [state, action, pending] = useActionState(async (prev: ContentState, form: FormData) => {
    const result = await saveContentAction(prev, form);
    // Show what was stored: spaces tidied, phone numbers written as 07…, links completed.
    if (result?.values) setF((cur) => ({ ...cur, ...result.values }));
    return result;
  }, undefined);
  const errors = state?.errors ?? {};

  const field = (d: ContentField) => {
    const id = `c-${d.key.replace(/\./g, '-')}`;
    const error = errors[d.key];
    const describedBy = error ? `${id}-err` : d.hint ? `${id}-hint` : undefined;
    const value = f[d.key] ?? '';
    const set = (v: string) => setF((cur) => ({ ...cur, [d.key]: v }));
    if (d.kind === 'bool') {
      return (
        <div className="cf full" key={d.key}>
          <label className="opt">
            <input type="checkbox" name={d.key} checked={value === '1'} onChange={(e) => set(e.target.checked ? '1' : '0')} />
            {d.label}
          </label>
        </div>
      );
    }
    const common = {
      id,
      name: d.key,
      className: d.kind === 'url' || d.kind === 'link' || d.kind === 'phone' ? 'inp ltr' : 'inp',
      value,
      maxLength: d.kind === 'phone' ? 20 : d.max,
      'aria-invalid': error ? true : undefined,
      'aria-required': d.required ? true : undefined,
      'aria-describedby': describedBy,
    };
    return (
      <div className={`field cf${d.half ? '' : ' full'}`} key={d.key}>
        <label htmlFor={id}>
          {d.label}
          {d.required ? (
            <em className="req" aria-hidden="true">
              {' '}
              *
            </em>
          ) : null}
        </label>
        {d.kind === 'text' ? (
          <textarea {...common} rows={Math.min(8, Math.max(3, Math.ceil((d.max ?? 300) / 160)))} onChange={(e) => set(e.target.value)} />
        ) : (
          <input {...common} type={d.kind === 'url' ? 'url' : d.kind === 'phone' ? 'tel' : 'text'} inputMode={d.kind === 'phone' ? 'tel' : undefined} onChange={(e) => set(e.target.value)} />
        )}
        {error ? (
          <span className="err" id={`${id}-err`}>
            {error}
          </span>
        ) : d.hint ? (
          <span className="hint" id={`${id}-hint`}>
            {d.hint}
          </span>
        ) : null}
        {value !== d.def ? (
          <button type="button" className="linkbtn reset" onClick={() => set(d.def)}>
            {d.def ? 'إرجاع النص الأصلي' : 'تفريغ الحقل'}
          </button>
        ) : null}
      </div>
    );
  };

  return (
    <form action={action} noValidate>
      <input type="hidden" name="section" value={section.id} />
      <FormErrors errors={errors} />
      {state?.saved && !state.errors ? (
        <p className="alert ok" role="status">
          {state.changed ? 'حُفظ القسم، وظهر التغيير في الموقع.' : 'لا تغيير لحفظه في هذا القسم.'}
        </p>
      ) : null}
      <div className="cgrid">{section.fields.map(field)}</div>
      <button className="btn k" type="submit" disabled={pending}>
        {pending ? 'جارٍ الحفظ…' : `حفظ «${section.title}»`}
      </button>
    </form>
  );
}
