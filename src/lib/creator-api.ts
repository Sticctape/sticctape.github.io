// Cocktail creator client (/api/v2/creator/*). Contract: InventoryAPI README, "Cocktail creator".
import { api, CREATE_TIMEOUT_MS } from './api';
import { getTabKey } from './pos-api';

const tabHeaders = (): Record<string, string> => { const k = getTabKey(); return k ? { 'X-Tab-Key': k } : {}; };
const id = (s: string) => encodeURIComponent(s);

export interface SpecLine { amount: string; unit: string; item: string }
export interface HousePrep { name: string; kind: string; ingredients: SpecLine[]; method: string }
export interface Citation { name: string; citation: string }

/** What the public sees in the gallery. */
export interface PublicDrink {
  id: string;
  name: string;
  description: string;
  ingredients: string[] | SpecLine[];
  glass: string;
  riffed_from: Citation | null;
}
/** Friends and up, and the guest who made it. */
export interface SpecDrink extends PublicDrink {
  ingredients: SpecLine[];
  method: string;
  garnish: string;
  house_prep: HousePrep[];
  why_it_works: string;
  changes: string[];
  also_influenced_by: Citation | null;
  notes_cited: { citation: string }[];
  abv: number | null;
}
export type CreationStatus = 'queued' | 'working' | 'done' | 'failed';
export type ReviewStatus = 'pending' | 'approved' | 'rejected';
/** A Find result: an existing cocktail exactly as the book prints it. */
export interface FoundDrink {
  name: string;
  citation: string;
  book: string;
  page: string;
  ingredients: SpecLine[];
  method: string;
  glass: string;
  garnish: string;
  why: string;
}
export interface Creation {
  id: string;
  kind: 'create' | 'find';
  status: CreationStatus;
  review_status: ReviewStatus;
  brief: string;
  mode: 'shelf' | 'dream';
  created_at: string;
  queue_position: number | null;
  progress: string[];
  error: string | null;
  drink: SpecDrink | null;
  found: FoundDrink[] | null;
  note: string | null;
}
/** Owner view: the creator's full record. */
export interface OwnerCreation {
  id: string;
  status: CreationStatus;
  review_status: ReviewStatus;
  brief: string;
  mode: 'shelf' | 'dream';
  requester_name: string;
  created_at: string;
  error: string | null;
  result?: Record<string, any> & { name: string; ingredients: SpecLine[]; riffed_from: Citation & { book: string; page: string } };
}
export type Provider = 'default' | 'local' | 'anthropic' | 'openai' | 'google';

export const startCreation = (body: { brief: string; mode: 'shelf' | 'dream'; provider?: Provider; kind?: 'create' | 'find' }) =>
  api<{ id: string; status: CreationStatus; queue_position: number; mode: 'shelf' | 'dream'; note: string | null }>(
    '/creator/creations', { method: 'POST', body, headers: tabHeaders(), timeoutMs: CREATE_TIMEOUT_MS });
export const getCreation = (cid: string, signal?: AbortSignal) =>
  api<Creation>(`/creator/creations/${id(cid)}`, { signal, headers: tabHeaders() });
export const myCreations = (signal?: AbortSignal) =>
  api<{ items: Creation[] }>('/creator/creations', { signal, headers: tabHeaders() });
export const getGallery = (signal?: AbortSignal) =>
  api<{ items: (PublicDrink | SpecDrink)[] }>('/creator/gallery', { signal });

// ---- owner
export const reviewBoard = (status: ReviewStatus, signal?: AbortSignal) =>
  api<{ items: OwnerCreation[] }>(`/creator/review?status=${status}`, { signal });
export const reviewCreation = (cid: string, action: 'approve' | 'reject' | 'pending', edits?: Record<string, unknown>, note = '') =>
  api<OwnerCreation>(`/creator/creations/${id(cid)}/review`, { method: 'POST', body: { action, note, edits } });
export const creatorSpend = () =>
  api<{ today_usd: number; month_usd: number; daily_cap_usd: number; monthly_cap_usd: number; paid_providers: string[]; default_provider: string; providers?: { name: Provider; label: string; paid: boolean }[] }>('/creator/spend');

export const isSpec = (d: PublicDrink | SpecDrink): d is SpecDrink => 'method' in d;
