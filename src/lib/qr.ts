// QR codes drawn in the browser, so links never leave the page.
import qrcode from 'qrcode-generator';

const QUIET = 4; // modules of white margin; scanners need it
const SVG_NS = 'http://www.w3.org/2000/svg';

function modules(text: string) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr;
}

/** Black on white with its margin included. Scales to any size. */
export function qrSvg(text: string, label: string): SVGSVGElement {
  const qr = modules(text);
  const n = qr.getModuleCount();
  const size = n + QUIET * 2;
  let d = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + QUIET} ${y + QUIET}h1v1h-1z`;
  }
  const make = (tag: string, attrs: Record<string, string>) => {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  const svg = make('svg', { viewBox: `0 0 ${size} ${size}`, 'shape-rendering': 'crispEdges', role: 'img', 'aria-label': label }) as SVGSVGElement;
  svg.append(make('rect', { width: String(size), height: String(size), fill: '#fff' }), make('path', { d, fill: '#000' }));
  return svg;
}

/** PNG of at least `px` pixels per side, on whole-pixel modules so it prints sharp. */
export function qrPng(text: string, px = 1200): Promise<Blob> {
  const qr = modules(text);
  const n = qr.getModuleCount();
  const cell = Math.ceil(px / (n + QUIET * 2));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = cell * (n + QUIET * 2);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) if (qr.isDark(y, x)) ctx.fillRect((x + QUIET) * cell, (y + QUIET) * cell, cell, cell);
  }
  return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not draw the QR code'))), 'image/png'));
}
