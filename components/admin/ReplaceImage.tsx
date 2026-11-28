'use client';

import { useActionState, useRef } from 'react';
import { replaceImageAction, type GalleryState } from '@/app/admin/gallery/actions';
import { shrinkInForm } from '@/lib/shrink-image';

/** «استبدال»: pick a file and it goes up at once, in place of the gallery picture (same caption, same position). */
export function ReplaceImage({ id, label }: { id: number; label: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(async (prev: GalleryState, form: FormData) => {
    await shrinkInForm(form);
    const result = await replaceImageAction(prev, form);
    formRef.current?.reset();
    return result;
  }, undefined);
  const inputId = `replace-${id}`;

  return (
    <form ref={formRef} action={action} className="repl">
      <input type="hidden" name="id" value={id} />
      <input
        className="vh"
        id={inputId}
        name="image"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={pending}
        onChange={(e) => {
          if (e.target.files?.length) formRef.current?.requestSubmit();
        }}
      />
      <label className={`btn w sm${pending ? ' busy' : ''}`} htmlFor={inputId} aria-label={label}>
        {pending ? 'جارٍ الرفع…' : 'استبدال'}
      </label>
      {state?.error ? (
        <span className="err" role="alert">
          {state.error}
        </span>
      ) : state?.saved ? (
        <span className="okmsg" role="status">
          استُبدلت الصورة.
        </span>
      ) : null}
    </form>
  );
}
