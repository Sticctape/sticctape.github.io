// Drink options (less sweet, stronger or lighter, another base spirit). Pure helpers, no DOM and no requests.
// Contract: InventoryAPI README, "Drink options". What a drink offers comes with the menu; the API checks it again.

/** What one drink on the menu can be changed to. */
export interface Offer {
  less_sweet: boolean;
  lighter: boolean;
  stronger: boolean;
  /** The spirit a swap replaces. */
  base: string | null;
  swaps: string[];
}

/** What a guest picked. The API sends the same shape back with an ordered drink. */
export interface DrinkOptions {
  sweet: 'less' | null;
  strength: 'lighter' | 'stronger' | null;
  base: { name: string; from: string } | null;
}

/** Null when nothing is changed, so "as made" has only one spelling. */
export const orNull = (o: DrinkOptions): DrinkOptions | null => (o.sweet || o.strength || o.base ? o : null);

/** Options read back from this device, which may hold anything. */
export function saneOptions(raw: unknown): DrinkOptions | null {
  const o = raw as DrinkOptions | null;
  if (!o || typeof o !== 'object') return null;
  const base = o.base && typeof o.base.name === 'string' && typeof o.base.from === 'string' ? { name: o.base.name, from: o.base.from } : null;
  return orNull({
    sweet: o.sweet === 'less' ? 'less' : null,
    strength: o.strength === 'lighter' || o.strength === 'stronger' ? o.strength : null,
    base,
  });
}

/** The part of these options the drink still offers. */
export function keepOffered(o: DrinkOptions | null, offer: Offer | null | undefined): DrinkOptions | null {
  if (!o || !offer) return null;
  return orNull({
    sweet: o.sweet && offer.less_sweet ? o.sweet : null,
    strength: o.strength && offer[o.strength] ? o.strength : null,
    base: o.base && offer.base && offer.swaps.includes(o.base.name) ? { name: o.base.name, from: offer.base } : null,
  });
}

/** One line per change: "Less sweet", "Mezcal instead of Rye". */
export const optionLines = (o: DrinkOptions | null | undefined): string[] => (o ? [
  o.sweet ? 'Less sweet' : '',
  o.strength === 'stronger' ? 'Stronger' : o.strength === 'lighter' ? 'Lighter' : '',
  o.base ? `${o.base.name} instead of ${o.base.from}` : '',
].filter(Boolean) : []);

/** What POST /rounds takes. */
export const toOrder = (o: DrinkOptions) => ({
  ...(o.sweet ? { sweet: o.sweet } : {}), ...(o.strength ? { strength: o.strength } : {}), ...(o.base ? { base: o.base.name } : {}),
});
