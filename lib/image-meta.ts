/**
 * Removes the data a camera or an editing app hides inside a picture (place, time, device, author, comments)
 * before it is stored and published. The browser's shrinking already drops it; this runs on the server as well,
 * so nothing leaks when the browser could not shrink the file.
 *
 * Only the container is rewritten; the image data itself is copied byte for byte. A file whose structure cannot be
 * read is refused (null), rather than stored with whatever it may carry.
 */

export type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

const concat = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));

// JPEG: keep APP0 (JFIF), APP14 (Adobe colour) and the ICC colour profile in APP2. Every other APPn segment
// (APP1 Exif and XMP, APP13 IPTC, maker data…) and comments (COM) go, and so does anything after the end marker.
function keepJpegSegment(marker: number, b: Uint8Array, dataAt: number) {
  if (marker === 0xfe) return false; // COM
  if (marker < 0xe0 || marker > 0xef) return true; // not an APPn segment: image structure
  if (marker === 0xe0 || marker === 0xee) return true;
  return marker === 0xe2 && ascii(b, dataAt, 12) === 'ICC_PROFILE\0';
}

function stripJpeg(b: Uint8Array): Uint8Array | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  const out: Uint8Array[] = [b.subarray(0, 2)];
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) return null;
    let j = i;
    while (j < b.length && b[j] === 0xff) j++; // fill bytes before a marker
    if (j >= b.length) return null;
    const marker = b[j];
    const start = j - 1;
    i = j + 1;
    if (marker === 0xd9) {
      out.push(b.subarray(start, i));
      return concat(out); // end of image: a trailer after it is dropped
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      out.push(b.subarray(start, i)); // markers without a length
      continue;
    }
    if (i + 2 > b.length) return null;
    const length = (b[i] << 8) | b[i + 1];
    if (length < 2 || i + length > b.length) return null;
    const end = i + length;
    if (keepJpegSegment(marker, b, i + 2)) out.push(b.subarray(start, end));
    i = end;
    if (marker === 0xda) {
      // Compressed data follows a scan header until the next real marker (0xFF not followed by 0x00 or a restart).
      let k = i;
      while (k < b.length - 1 && !(b[k] === 0xff && b[k + 1] !== 0x00 && b[k + 1] !== 0xff && (b[k + 1] < 0xd0 || b[k + 1] > 0xd7))) k++;
      if (k >= b.length - 1) return null;
      out.push(b.subarray(i, k));
      i = k;
    }
  }
  return null;
}

// PNG: text chunks (tEXt, iTXt, zTXt), Exif (eXIf) and the time stamp (tIME) go; anything after IEND too.
const PNG_DROP = new Set(['tEXt', 'iTXt', 'zTXt', 'eXIf', 'tIME']);

function stripPng(b: Uint8Array): Uint8Array | null {
  const out: Uint8Array[] = [b.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= b.length) {
    const length = ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
    const type = ascii(b, i + 4, 4);
    const end = i + 12 + length;
    if (end > b.length) return null;
    if (!PNG_DROP.has(type)) out.push(b.subarray(i, end));
    i = end;
    if (type === 'IEND') return concat(out);
  }
  return null;
}

// WebP: the EXIF and XMP chunks go, and the extended header (VP8X) stops announcing them.
function stripWebp(b: Uint8Array): Uint8Array | null {
  const le32 = (at: number) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16)) + b[at + 3] * 0x1000000;
  if (b.length < 12) return null;
  const limit = Math.min(b.length, 8 + le32(4));
  const chunks: Uint8Array[] = [];
  let i = 12;
  while (i + 8 <= limit) {
    const type = ascii(b, i, 4);
    const size = le32(i + 4);
    const end = i + 8 + size + (size % 2);
    if (i + 8 + size > limit) return null;
    if (type !== 'EXIF' && type !== 'XMP ') {
      const chunk = b.slice(i, Math.min(end, limit));
      if (type === 'VP8X' && size >= 1) chunk[8] &= ~(0x08 | 0x04); // the «has EXIF» and «has XMP» flags
      chunks.push(chunk);
    }
    i = end;
  }
  if (chunks.length === 0) return null;
  const body = concat(chunks);
  const header = new Uint8Array(12);
  header.set(b.subarray(0, 4), 0);
  const riff = body.length + 4;
  header.set([riff & 0xff, (riff >> 8) & 0xff, (riff >> 16) & 0xff, (riff >>> 24) & 0xff], 4);
  header.set(b.subarray(8, 12), 8);
  return concat([header, body]);
}

/** The picture without its hidden data, or null when its structure cannot be read. `mime` comes from sniffing the bytes. */
export function stripMetadata(bytes: Uint8Array, mime: ImageMime): Uint8Array | null {
  if (mime === 'image/jpeg') return stripJpeg(bytes);
  if (mime === 'image/png') return stripPng(bytes);
  return stripWebp(bytes);
}
