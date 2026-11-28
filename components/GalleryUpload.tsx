'use client';

import { useActionState, useRef, useState } from 'react';
import { addImageAction, type GalleryState } from '@/app/admin/gallery/actions';
import { shrinkInForm } from '@/lib/shrink-image';
import { Field, fieldProps } from './Field';

export function GalleryUpload({ full }: { full: boolean }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [caption, setCaption] = useState('');
  const [state, action, pending] = useActionState(async (prev: GalleryState, form: FormData) => {
    await shrinkInForm(form); // smaller, and without the camera data inside the file
    const result = await addImageAction(prev, form);
    if (result && !result.error) {
      setCaption('');
      if (fileRef.current) fileRef.current.value = '';
    }
    return result;
  }, undefined);
  const error = state?.error;

  return (
    <form action={action} noValidate>
      {error ? (
        <p className="alert bad" role="alert">
          {error}
        </p>
      ) : null}
      {state?.saved && !error ? (
        <p className="alert ok" role="status">
          أُضيفت الصورة إلى آخر المعرض.
        </p>
      ) : null}
      {full ? <p className="alert info">المعرض ممتلئ. احذف صورة قديمة حتى تضيف صورة جديدة.</p> : null}
      <Field id="image" label="الصورة" hint="JPG أو PNG أو WebP. تُصغَّر تلقائياً قبل الرفع." required>
        <input {...fieldProps('image', { hint: true, required: true })} ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" disabled={full} />
      </Field>
      <Field id="caption" label="وصف الصورة" hint="سطر قصير يظهر تحت الصورة ويقرؤه قارئ الشاشة. اختياري.">
        <input {...fieldProps('caption', { hint: true })} value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={140} disabled={full} />
      </Field>
      <button className="btn k" type="submit" disabled={pending || full} style={{ marginTop: 4 }}>
        {pending ? 'جارٍ الرفع…' : 'إضافة الصورة'}
      </button>
    </form>
  );
}
