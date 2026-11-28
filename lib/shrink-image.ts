/**
 * Browser only. Shrinks a picture before it is sent: a phone photo of 8 MB becomes a few hundred KB, and redrawing
 * it on a canvas drops the camera data inside the file (place, time, device). If the browser cannot do it, the
 * original file goes up; the server then strips the hidden data itself (lib/image-meta.ts) and applies its own limits.
 */
export async function shrinkImage(file: File, maxSide = 1600): Promise<{ blob: Blob; width: number; height: number } | null> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.84));
    return blob ? { blob, width, height } : null;
  } catch {
    return null;
  }
}

/** Puts the shrunk picture and its size into the form, in place of the chosen file. */
export async function shrinkInForm(form: FormData, field = 'image', maxSide = 1600) {
  const file = form.get(field);
  if (!(file instanceof File) || file.size === 0) return;
  const small = await shrinkImage(file, maxSide);
  if (!small) return;
  form.set(field, small.blob, 'photo.jpg');
  form.set('width', String(small.width));
  form.set('height', String(small.height));
}
