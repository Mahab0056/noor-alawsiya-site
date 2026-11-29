'use client';

import { useActionState, useState } from 'react';
import { saveItemAction, type LibraryFormState } from '@/app/admin/library/actions';
import { LIBRARY_LIMITS, partTitle } from '@/lib/library-rules';
import { youtubeId, youtubeThumbUrl } from '@/lib/youtube';
import { Field, fieldProps } from '../Field';
import { FormErrors } from './FormErrors';

type Values = { id?: number; video: string; title: string; part: string; published: boolean };
const EMPTY: Values = { video: '', title: '', part: '', published: true };

const latin = (v: string) => v.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

/**
 * Add a video to a collection by pasting its YouTube link (or id), or edit one. The video's picture shows as soon
 * as the link is recognised, and an empty title takes the part's name («الجزء الخامس»).
 */
export function LibraryItemForm({ collectionId, initial, nextPart }: { collectionId: number; initial?: Values; nextPart?: number | null }) {
  const [f, setF] = useState(initial ?? { ...EMPTY, part: nextPart ? String(nextPart) : '' });
  const [state, action, pending] = useActionState(async (prev: LibraryFormState, form: FormData) => {
    const result = await saveItemAction(prev, form);
    if (!initial && result && !result.errors) setF(EMPTY);
    return result;
  }, undefined);
  const errors = state?.errors ?? {};
  const p = initial?.id ? `i${initial.id}-` : 'ni-';
  const id = youtubeId(f.video);
  const part = /^\d{1,3}$/.test(latin(f.part)) ? Number(latin(f.part)) : null;
  const autoTitle = part && part > 0 ? partTitle(part) : null;

  return (
    <form action={action} noValidate>
      <input type="hidden" name="collectionId" value={collectionId} />
      {initial?.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      <FormErrors errors={errors} />
      {state?.saved && !state.errors ? (
        <p className="alert ok" role="status">
          {initial ? 'حُفظ الفيديو.' : 'أُضيف الفيديو إلى المجموعة.'}
        </p>
      ) : null}
      <div className="lform">
        <div>
          <Field id={`${p}video`} label="رابط الفيديو على يوتيوب" hint={'الصق الرابط كما هو، مثل \u2066https://youtu.be/…\u2069، أو رقم الفيديو وحده.'} error={errors.video} required>
            <input {...fieldProps(`${p}video`, { error: errors.video, hint: true, required: true, ltr: true })} name="video" value={f.video} onChange={(e) => setF({ ...f, video: e.target.value })} maxLength={500} autoComplete="off" spellCheck={false} />
          </Field>
          <div className="lpair">
            <Field id={`${p}part`} label="رقم الجزء" error={errors.part}>
              <input {...fieldProps(`${p}part`, { error: errors.part, ltr: true })} name="part" inputMode="numeric" value={f.part} onChange={(e) => setF({ ...f, part: e.target.value })} maxLength={4} />
            </Field>
            <Field id={`${p}title`} label="العنوان" hint={autoTitle && !f.title.trim() ? `فارغاً يُكتب: «${autoTitle}»` : undefined} error={errors.title}>
              <input {...fieldProps(`${p}title`, { error: errors.title, hint: Boolean(autoTitle && !f.title.trim()) })} name="title" value={f.title} placeholder={autoTitle ?? ''} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={LIBRARY_LIMITS.title} />
            </Field>
          </div>
          <label className="opt" style={{ marginBottom: 14 }}>
            <input type="checkbox" name="published" checked={f.published} onChange={(e) => setF({ ...f, published: e.target.checked })} />
            منشور للزوار
          </label>
          <button className="btn k" type="submit" disabled={pending}>
            {pending ? 'جارٍ الحفظ…' : initial ? 'حفظ الفيديو' : 'إضافة الفيديو'}
          </button>
        </div>
        <div className={`lthumbp${id ? '' : ' none'}`} aria-live="polite">
          {id ? (
            // eslint-disable-next-line @next/next/no-img-element -- YouTube's own still picture of the video
            <img src={youtubeThumbUrl(id, 'mq')} alt="" width={320} height={180} referrerPolicy="no-referrer" />
          ) : (
            <span className="mute">تظهر هنا صورة الفيديو حين يُعرف الرابط.</span>
          )}
        </div>
      </div>
    </form>
  );
}
