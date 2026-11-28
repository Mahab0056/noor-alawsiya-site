// Tiny but well-formed picture files for the tests, and builders for ones that carry hidden data (Exif, XMP, text).
// The image data inside is filler: only the file structure matters to the server.

const ascii = (s: string) => [...new TextEncoder().encode(s)];
const u16 = (n: number) => [(n >> 8) & 255, n & 255];
const u32 = (n: number) => [(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
const le32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];

// ---------------------------------------------------------------- JPEG
const JFIF = [0xff, 0xe0, ...u16(16), ...ascii('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0];
const SCAN = [0xff, 0xda, ...u16(8), 1, 1, 0, 0, 0x3f, 0, 0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd0, 0x78];
const segment = (marker: number, data: number[]) => [0xff, marker, ...u16(data.length + 2), ...data];
/** A JPEG with the given segments between the start marker and the scan. `trailer` goes after the end marker. */
export const jpeg = (segments: number[][] = [JFIF], trailer: number[] = []) => new Uint8Array([0xff, 0xd8, ...segments.flat(), ...SCAN, 0xff, 0xd9, ...trailer]);
export const jpegExif = (text: string) => segment(0xe1, [...ascii('Exif\0\0'), ...ascii(text)]);
export const jpegXmp = (text: string) => segment(0xe1, [...ascii('http://ns.adobe.com/xap/1.0/\0'), ...ascii(text)]);
export const jpegComment = (text: string) => segment(0xfe, ascii(text));
export const jpegIcc = () => segment(0xe2, [...ascii('ICC_PROFILE\0'), 1, 1, 9, 9, 9]);
export const JFIF_SEGMENT = JFIF;
export const JPEG = jpeg();

// ---------------------------------------------------------------- PNG
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
export const pngChunk = (type: string, data: number[]) => [...u32(data.length), ...ascii(type), ...data, 0, 0, 0, 0];
const IHDR = pngChunk('IHDR', [...u32(1), ...u32(1), 8, 2, 0, 0, 0]);
const IDAT = pngChunk('IDAT', [1, 2, 3]);
const IEND = pngChunk('IEND', []);
export const png = (extra: number[][] = [], trailer: number[] = []) => new Uint8Array([...PNG_SIG, ...IHDR, ...extra.flat(), ...IDAT, ...IEND, ...trailer]);
export const pngText = (keyword: string, text: string) => pngChunk('tEXt', [...ascii(keyword), 0, ...ascii(text)]);
export const PNG = png();

// ---------------------------------------------------------------- WebP
export const webpChunk = (type: string, data: number[]) => [...ascii(type), ...le32(data.length), ...data, ...(data.length % 2 ? [0] : [])];
export const webp = (chunks: number[][]) => {
  const body = chunks.flat();
  return new Uint8Array([...ascii('RIFF'), ...le32(body.length + 4), ...ascii('WEBP'), ...body]);
};
/** The extended header, saying the file has Exif and XMP (flags 0x08 and 0x04). */
export const vp8x = (flags = 0x0c) => webpChunk('VP8X', [flags, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
export const VP8 = webpChunk('VP8 ', [1, 2, 3, 4]);
export const WEBP = webp([VP8]);

export const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

/** True when `needle` appears anywhere in the bytes. */
export const contains = (bytes: Uint8Array, needle: string) => Buffer.from(bytes).includes(Buffer.from(needle));
