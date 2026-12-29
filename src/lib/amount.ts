// How an amount from a recipe reads: "¾ oz", "2-3 dashes".
import type { Ingredient } from './types';

const FRACTIONS: Record<string, string> = { '0.25': '¼', '0.33': '⅓', '0.5': '½', '0.66': '⅔', '0.67': '⅔', '0.75': '¾' };
function qty(n: number, units: string | null | undefined) {
  if (units && /^oz$/i.test(units)) {
    const whole = Math.floor(n);
    const frac = FRACTIONS[(n - whole).toFixed(2).replace(/0$/, '')] ?? FRACTIONS[(n - whole).toFixed(2)];
    if (frac) return `${whole ? `${whole} ` : ''}${frac}`;
  }
  return String(Math.round(n * 100) / 100);
}
export function amount(i: Ingredient) {
  if (i.amount == null) return '';
  const a = qty(i.amount, i.units);
  const max = i.amount_max != null ? `-${qty(i.amount_max, i.units)}` : '';
  return `${a}${max}${i.units ? ` ${i.units}` : ''}`;
}
