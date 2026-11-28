'use client';

import { useActionState, useRef } from 'react';
import { siteImageAction, type ImageState } from '@/app/admin/content/actions';
import { shrinkInForm } from '@/lib/shrink-image';
import { Field, fieldProps } from '../Field';

/** Upload or replace one site picture. It is shrunk in the browser first, like the gallery pictures. */
export function SiteImageForm({ slot, alt, hasImage }: { slot: string; alt: string; hasImage: boolean }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(async (prev: ImageState, form: FormData) => {
    await shrinkInForm(form, 'image', 2000);
    const result = await siteImageAction(prev, form);
    if (result && !result.error) {
      const input = formRef.current?.querySelector<HTMLInputElement>('input[type=file]');
      if (input) input.value = '';
    }
    return result;
  }, undefined);
  const id = `img-${slot}`;

  return (
    <form ref={formRef} action={action} noValidate>
      <input type="hidden" name="slot" value={slot} />
      {state?.error ? (
        <p className="alert bad" role="alert">
          {state.error}
        </p>
      ) : null}
      {state?.saved && !state.error ? (
        <p className="alert ok" role="status">
          رُفعت الصورة وظهرت في الموقع.
        </p>
      ) : null}
      <Field id={id} label={hasImage ? 'صورة بديلة' : 'رفع صورة'} hint="JPG أو PNG أو WebP. تُصغَّر تلقائياً قبل الرفع." required>
        <input {...fieldProps(id, { hint: true, required: true })} name="image" type="file" accept="image/jpeg,image/png,image/webp" />
      </Field>
      <Field id={`${id}-alt`} label={hasImage ? 'وصف الصورة البديلة' : 'وصف الصورة'} hint="جملة قصيرة تصف الصورة لمن لا يراها (قارئ الشاشة).">
        <input {...fieldProps(`${id}-alt`, { hint: true })} name="alt" defaultValue={alt} maxLength={140} />
      </Field>
      <button className="btn k sm" type="submit" disabled={pending}>
        {pending ? 'جارٍ الرفع…' : hasImage ? 'استبدال الصورة' : 'رفع الصورة'}
      </button>
    </form>
  );
}
