import 'server-only';
import qrcode from 'qrcode-generator';

/**
 * QR codes for form links, drawn on the server as SVG with qrcode-generator (MIT, no dependencies).
 * No outside service ever sees the link.
 * Error correction M (about 15% may be covered or smudged) keeps a 50-character link small enough to scan
 * from a phone screen or a printed sheet. Quiet zone of 4 modules, as the QR standard asks.
 */

const QUIET = 4;

/** Dark modules, row by row. Links are ASCII; anything else would be mangled by byte mode, so it is refused. */
export function qrMatrix(text: string): boolean[][] {
  if (!/^[\x20-\x7e]{1,500}$/.test(text)) throw new Error('QR text must be printable ASCII');
  const qr = qrcode(0, 'M');
  qr.addData(text, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}

/** One path for all dark modules, a horizontal run per command, in module units with the quiet zone included. */
function qrPath(m: boolean[][]): string {
  let d = '';
  m.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      let w = 1;
      while (x + w < row.length && row[x + w]) w++;
      d += `M${x + QUIET} ${y + QUIET}h${w}v1h-${w}z`;
      x += w - 1;
    }
  });
  return d;
}

/** The pieces of the SVG, for drawing it inline on a page. */
export function qrSvgParts(text: string) {
  const m = qrMatrix(text);
  return { side: m.length + 2 * QUIET, path: qrPath(m) };
}

/** A standalone SVG file, black on white, sharp at any print size. */
export function qrSvg(text: string): string {
  const { side, path } = qrSvgParts(text);
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" width="${side * 12}" height="${side * 12}" shape-rendering="crispEdges">` +
    `<rect width="${side}" height="${side}" fill="#fff"/><path fill="#000" d="${path}"/></svg>\n`
  );
}
