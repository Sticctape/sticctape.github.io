// Drink of the week (/api/v2/featured). Contract: InventoryAPI README, "Drink of the week".
import { api, photo } from './api';
import type { Cocktail } from './types';

/** Same limits as streeter-api (src/featured.ts). */
export const BLURB_MAX = 280;
export const RUN_DAYS = 7;

export interface Featured {
  /** Null: use the drink's own description. */
  blurb: string | null;
  cocktail: Cocktail;
}
export interface FeaturedEntry {
  id: string;
  starts_on: string; // YYYY-MM-DD
  ends_on: string;
  status: 'past' | 'live' | 'upcoming';
  blurb: string | null;
  slug: string;
  name: string;
  description: string | null;
  thumb: string | null;
  placeholder: string | null;
  /** Null when Bar Assistant could not be asked. */
  in_stock: boolean | null;
  /** No longer in the library, so the home page hides it. */
  missing: boolean;
}
export interface Schedule {
  today: string;
  /** The first day after everything queued. */
  next_open: string;
  stock_checked: boolean;
  entries: FeaturedEntry[];
}
export interface FeaturedBody { slug: string; starts_on: string; blurb: string | null }

const path = (id: string) => `/featured/${encodeURIComponent(id)}`;
const withPhotos = (s: Schedule): Schedule => ({ ...s, entries: s.entries.map(e => ({ ...e, thumb: photo(e.thumb) })) });

export const getFeatured = () => api<{ featured: Featured | null }>('/featured').then(({ featured: f }) =>
  f && { ...f, cocktail: { ...f.cocktail, image: photo(f.cocktail.image), thumb: photo(f.cocktail.thumb) } });
export const getSchedule = (signal?: AbortSignal) => api<Schedule>('/featured/schedule', { signal }).then(withPhotos);
export const addFeatured = (body: FeaturedBody) => api<Schedule>('/featured', { method: 'POST', body }).then(withPhotos);
export const saveFeatured = (id: string, body: FeaturedBody) => api<Schedule>(path(id), { method: 'PATCH', body }).then(withPhotos);
export const deleteFeatured = (id: string) => api<Schedule>(path(id), { method: 'DELETE' }).then(withPhotos);

// ---------------------------------------------------------------- dates

const utc = (date: string) => new Date(`${date}T00:00:00Z`);
export function addDays(date: string, days: number): string {
  const d = utc(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const long = (date: string) => utc(date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
const short = (date: string) => utc(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** "Jan 4 - Jan 10" */
export const runDates = (from: string, to: string) => (from === to ? short(from) : `${short(from)} - ${short(to)}`);

/** What a start date means, in words, given what else is queued. `self` is the entry being edited. */
export function describeRun(start: string, entries: Pick<FeaturedEntry, 'id' | 'name' | 'starts_on'>[], self?: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return '';
  const others = entries.filter(e => e.id !== self).sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  const same = others.find(e => e.starts_on === start);
  if (same) return `${same.name} already starts that day.`;
  const before = others.findLast(e => e.starts_on < start);
  const after = others.find(e => e.starts_on > start);
  const full = addDays(start, RUN_DAYS - 1);
  const end = after && after.starts_on <= full ? addDays(after.starts_on, -1) : full;
  return [
    start === end ? `Runs ${long(start)} only.` : `Runs ${long(start)} to ${long(end)}.`,
    end !== full ? `${after!.name} takes over after that.` : '',
    before && addDays(before.starts_on, RUN_DAYS - 1) >= start ? `It cuts ${before.name} short.` : '',
  ].filter(Boolean).join(' ');
}
