// Line art for the printed sheets, one set per look. Drawn as SVG because printers and iPads often drop CSS
// backgrounds. Colors come from CSS: `currentColor` is the look's ink.
import type { PartyTheme } from './types';

const NS = 'http://www.w3.org/2000/svg';
type Attrs = Record<string, string | number>;

function el(tag: string, attrs: Attrs, ...kids: SVGElement[]): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  e.append(...kids);
  return e;
}
const path = (d: string, attrs: Attrs = {}) => el('path', { d, fill: 'currentColor', ...attrs });
const line = (d: string, width = 1) => path(d, { fill: 'none', stroke: 'currentColor', 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
const r2 = (n: number) => Number(n.toFixed(2));

/** Four-point spark. */
const spark = (x: number, y: number, r: number) => {
  const k = r2(r * 0.16);
  return path(`M${x} ${y - r}l${k} ${r2(r - k)} ${r2(r - k)} ${k} ${r2(k - r)} ${k} ${-k} ${r2(r - k)} ${-k} ${r2(k - r)} ${r2(k - r)} ${-k} ${r2(r - k)} ${-k}z`);
};
const diamond = (x: number, y: number, r: number) => path(`M${x} ${y - r}l${r} ${r}-${r} ${r}-${r}-${r}z`);
/** Six arms with one pair of barbs each. */
function flake(x: number, y: number, r: number) {
  let d = '';
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    const at = (len: number, turn = 0) => `${r2(x + Math.cos(a + turn) * len)} ${r2(y + Math.sin(a + turn) * len)}`;
    d += `M${x} ${y}L${at(r)}M${at(r * 0.85, 0.32)}L${at(r * 0.55)}L${at(r * 0.85, -0.32)}`;
  }
  return line(d, Math.max(0.8, r * 0.11));
}
/** A bat about 2r wide, drawn on a 40 x 20 grid. */
const bat = (x: number, y: number, r: number) => el('g', { transform: `translate(${r2(x - r)} ${r2(y - r / 2)}) scale(${r2(r / 20)})` },
  path('M20 6l-1.6-3-1 3.2C13 5 10 2.6 9 0 6 1.4 2 5 0 11c3-1.6 6-1.2 7.6 1.2C9.6 11 12 11.6 13.4 14c2.4-.6 5 .8 6.6 5 1.6-4.2 4.2-5.6 6.6-5 1.4-2.4 3.8-3 5.8-1.8C34 9.800 37 9.400 40 11 38 5 34 1.400 31 0c-1 2.600-4 5-8.400 6.200l-1-3.200z'));

function sunburst() {
  const g: SVGElement[] = [];
  const cx = 150;
  const cy = 58;
  let rays = '';
  for (let i = 0; i <= 14; i++) {
    const a = Math.PI + (Math.PI / 14) * i;
    const far = i % 2 ? 38 : 50;
    rays += `M${r2(cx + Math.cos(a) * 14)} ${r2(cy + Math.sin(a) * 14)}L${r2(cx + Math.cos(a) * far)} ${r2(cy + Math.sin(a) * far)}`;
  }
  g.push(line(rays, 1.4), line(`M${cx - 9} ${cy}a9 9 0 0 1 18 0`, 1.4), line('M10 58H132M168 58H290', 1.2), spark(88, 34, 8), spark(212, 34, 8), spark(60, 48, 4), spark(240, 48, 4));
  return g;
}

/** Banner over the title: 300 x 64, or null for the plain rule of the house look. */
const HEADERS: Record<PartyTheme, () => SVGElement[]> = {
  house: () => [line('M30 34H132M168 34H270', 1.2), diamond(150, 34, 9), diamond(134, 34, 3), diamond(166, 34, 3)],
  nye: sunburst,
  tiki: () => {
    const zig = (y: number) => `M30 ${y}${Array.from({ length: 20 }, (_, i) => `l12 ${i % 2 ? 10 : -10}`).join('')}`;
    return [line(zig(30), 1.6), line(zig(39), 3), line(zig(48), 1.6), diamond(18, 34, 5), diamond(282, 34, 5)];
  },
  spooky: () => [line('M20 50H112M188 50H280', 1.2), bat(150, 38, 30), bat(84, 24, 13), bat(222, 20, 11)],
  winter: () => [line('M20 36H120M180 36H280', 1.2), flake(150, 34, 22), flake(98, 20, 7), flake(202, 20, 7), flake(62, 50, 5), flake(238, 50, 5)],
};
const MARKS: Record<PartyTheme, () => SVGElement> = {
  house: () => diamond(16, 16, 7), nye: () => spark(16, 16, 13), tiki: () => diamond(16, 16, 9), spooky: () => bat(16, 17, 13), winter: () => flake(16, 16, 11),
};

const svg = (w: number, h: number, cls: string, kids: SVGElement[]) => el('svg', { viewBox: `0 0 ${w} ${h}`, class: cls, 'aria-hidden': 'true' }, ...kids) as SVGSVGElement;

export const headerArt = (theme: PartyTheme) => svg(300, 64, 'pk-art', HEADERS[theme]());

/** Double rule with the look's mark sitting on each corner. The mark brings its own white patch to break the rules. */
export function frameArt(theme: PartyTheme): SVGSVGElement[] {
  return ['tl', 'tr', 'bl', 'br'].map(c => svg(32, 32, `pk-corner pk-corner--${c}`, [el('rect', { width: 32, height: 32, fill: '#fff' }), MARKS[theme]()]));
}
