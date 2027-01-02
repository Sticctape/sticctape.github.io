// Seasonal and party menus: what the guest page, the owner page and the QR code share.
import type { PartyInfo, PartyTheme } from './types';

/** The looks. Each has a `theme-<id>` class in src/styles/party.css; the ids are fixed by the API (THEMES in parties.ts). */
export const THEMES: { id: PartyTheme; label: string }[] = [
  { id: 'house', label: 'House' },
  { id: 'spring', label: 'Spring' },
  { id: 'summer', label: 'Summer' },
  { id: 'fall', label: 'Fall' },
  { id: 'winter', label: 'Winter' },
  { id: 'nye', label: "New Year's Eve" },
  { id: 'tiki', label: 'Tiki' },
  { id: 'spooky', label: 'Halloween' },
];

/** Puts the page in a menu's look (null: the normal look). */
export function applyTheme(theme: string | null | undefined) {
  const root = document.documentElement;
  for (const t of THEMES) root.classList.toggle(`theme-${t.id}`, t.id === theme);
}

/**
 * Menus whose QR code is on something that can't be printed again. Scanned, that code opens whatever is on tonight, also
 * once the menu it was made for is off, changed or deleted. This one is on the handmade wooden menu from New Year's Eve 2026.
 */
const KEEPSAKES = ['new-years-party'];
export const isKeepsake = (slug: string | null | undefined) => !!slug && KEEPSAKES.includes(slug);

/** The menu that /menu/ is asked for, or null for tonight's. Only QR codes have `signin`, so Preview still shows a keepsake's own menu. */
export function menuAsked(search: string): string | null {
  const query = new URLSearchParams(search);
  const slug = query.get('m');
  return isKeepsake(slug) && query.has('signin') ? null : slug;
}

/** Changes when another menu becomes tonight's, or tonight's is edited. */
export const partyKey = (p: PartyInfo | null | undefined) => (p ? `${p.slug}@${p.version}` : '');

const day = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};

/** "Thursday, December 31" or "Dec 31 - Jan 1". */
export function partyDates(p: Pick<PartyInfo, 'starts_on' | 'ends_on'>): string {
  if (!p.starts_on) return '';
  const from = day(p.starts_on);
  if (!p.ends_on || p.ends_on === p.starts_on) return from.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const short = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${short(from)} - ${short(day(p.ends_on))}`;
}

/** When the last night of a party is over: 6 am the morning after, like nightLabel. Null without a date. */
export function partyEnd(p: Pick<PartyInfo, 'starts_on' | 'ends_on'>, hour = 6): Date | null {
  const last = p.ends_on ?? p.starts_on;
  if (!last) return null;
  const end = day(last);
  end.setDate(end.getDate() + 1);
  end.setHours(hour);
  return end;
}

/** For a party that is not on: switched off after midnight it is over, and not still to come. */
export function partyIsOver(p: Pick<PartyInfo, 'starts_on' | 'ends_on'>, now = new Date()): boolean {
  const midnight = partyEnd(p, 0);
  return !!midnight && now >= midnight;
}

export function partyIsPast(p: Pick<PartyInfo, 'starts_on' | 'ends_on'>, now = new Date()): boolean {
  const end = partyEnd(p);
  return !!end && now >= end;
}
