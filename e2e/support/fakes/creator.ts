// Stand-in for the homelab cocktail creator: "create a cocktail" jobs and the bar-book answers behind Best next bottle.
// No model is called; a creation just echoes the request back after a moment.
import { randomUUID } from 'node:crypto';
import { FakeServer, type FakeReply, type FakeRequest } from './server.ts';

/** The token the API must send. Not a real secret. */
export const CREATOR_TOKEN = 'e2e-creator-token';

interface Creation {
  id: string; kind: string; status: 'working' | 'done'; brief: string; requester_id?: string; requester_name?: string;
  review_status: string; created_at: string; progress: { step: string; at: string }[]; result?: Record<string, unknown>;
}
export interface RelayedAlert { title: string; message: string; priority?: string; tags?: string }
interface BookBottle { key: string; label: string; type: string; unlocks: number }

const BOOK_BOTTLES: BookBottle[] = [
  { key: 'sweet_vermouth', label: 'sweet vermouth', type: 'wine', unlocks: 57 },
  { key: 'sparkling_wine', label: 'sparkling wine', type: 'wine', unlocks: 43 },
  { key: 'dry_vermouth', label: 'dry vermouth', type: 'wine', unlocks: 42 },
  { key: 'aquavit', label: 'aquavit', type: 'spirit', unlocks: 9 },
  { key: 'suze', label: 'suze', type: 'liqueur', unlocks: 6 },
];
const BOOK_DRINKS = ['Manhattan', 'Martinez', 'Blood and Sand', 'Negroni Sbagliato', 'Bamboo'];

// What the owner's decision (the action the API sends) turns the review status into.
const REVIEWED: Record<string, string> = { approve: 'approved', reject: 'rejected', pending: 'pending' };

export class FakeCreator extends FakeServer {
  /** true: every call answers 503, like the homelab being offline. */
  offline = false;
  /** How long a creation stays "working". */
  workMs = 1500;
  readonly creations = new Map<string, Creation>();
  /** The bodies of POST /v1/creations, as the API sent them. */
  readonly sent: Record<string, unknown>[] = [];
  /** The bodies of POST /v1/unlocks. */
  readonly unlockQuestions: Record<string, unknown>[] = [];
  /** Called for each owner alert the API hands over to be sent from the home connection (POST /v1/alerts). */
  onAlert: (alert: RelayedAlert) => void = () => {};

  protected handle(req: FakeRequest): FakeReply | void {
    if (this.offline) return { status: 503, json: { detail: 'offline' } };
    if (req.path === '/healthz') return { json: { ok: true } };
    if (req.headers['x-creator-token'] !== CREATOR_TOKEN) return { status: 401, json: { detail: 'bad token' } };

    if (req.path === '/v1/creations' && req.method === 'POST') {
      const b = req.json<{ kind?: string; brief?: string; requester?: { id?: string; name?: string }; requester_id?: string }>();
      this.sent.push(b);
      const now = new Date().toISOString();
      const c: Creation = {
        id: randomUUID(), kind: b.kind ?? 'create', status: 'working', brief: b.brief ?? '', requester_id: b.requester?.id ?? b.requester_id,
        requester_name: b.requester?.name, review_status: 'pending', created_at: now, progress: [{ step: 'Reading your request', at: now }],
      };
      this.creations.set(c.id, c);
      setTimeout(() => {
        c.status = 'done';
        c.result = {
          name: c.brief.slice(0, 60), description: c.brief, glass: 'Coupe', ingredients: [{ amount: '2', unit: 'oz', item: c.brief }],
          method: 'Stir.', garnish: '', why_it_works: c.brief, changes: [c.brief], riffed_from: { name: 'Daiquiri', citation: 'Example Bar Book, p. 1' }, abv: 20,
        };
      }, this.workMs).unref();
      return { status: 202, json: c };
    }
    if (req.path === '/v1/creations' && req.method === 'GET') {
      const who = req.query.get('requester_id');
      const review = req.query.get('review_status');
      return { json: { items: [...this.creations.values()].filter(c => (!who || c.requester_id === who) && (!review || c.review_status === review)) } };
    }
    const one = /^\/v1\/creations\/([^/]+)(\/review)?$/.exec(req.path);
    if (one) {
      const c = this.creations.get(one[1]!);
      if (!c) return { status: 404, json: { detail: 'Not found' } };
      if (one[2]) c.review_status = REVIEWED[req.json<{ action?: string }>().action ?? ''] ?? c.review_status;
      return { json: c };
    }
    if (req.path === '/v1/gallery') return { json: { items: [...this.creations.values()].filter(c => c.review_status === 'approved') } };
    if (req.path === '/v1/spend') return { json: { providers: [] } };
    if (req.path === '/v1/unlocks' && req.method === 'POST') return { json: this.unlocks(req.json()) };
    if (req.path === '/v1/alerts' && req.method === 'POST') { this.onAlert(req.json<RelayedAlert>()); return { json: { ok: true } }; }
  }

  // What the bar books say each missing bottle would unlock. Fixed numbers, so the page's sums can be checked.
  private unlocks(b: { assume_groceries?: boolean; hide?: string[]; types?: string[]; what_if?: string }) {
    this.unlockQuestions.push(b);
    const groceries = !!b.assume_groceries;
    const drinks = (n: number) => Array.from({ length: n }, (_, i) => ({
      name: BOOK_DRINKS[i % 5] + (i > 4 ? ` No. ${i}` : ''), citation: `Example Bar Book, p. ${12 + i}`,
      make: i === 1 ? ['cherry bitters'] : [], pick_up: i === 2 && groceries ? ['orange juice'] : [],
    }));
    const all = BOOK_BOTTLES.map(x => ({ ...x, drinks: drinks(x.unlocks) }));
    const singles = all.filter(x => !(b.hide ?? []).includes(x.key) && (!b.types || b.types.includes(x.type)));
    const strip = ({ key, label, type }: BookBottle) => ({ key, label, type });
    const asked = b.what_if?.toLowerCase();
    const match = asked ? all.find(x => x.label.includes(asked)) : undefined;
    let total = 0;
    return {
      drinks_total: 1767, makeable_now: groceries ? 512 : 378, unknown_shelf: [], singles,
      pairs: singles.slice(1).map(x => ({ bottles: [strip(singles[0]!), strip(x)], unlocks: singles[0]!.unlocks + x.unlocks + 3, only_together: 3, drinks: [...singles[0]!.drinks, ...x.drinks] })),
      next_three: singles.slice(0, 3).map(x => ({ ...x, running_total: (total += x.unlocks) })),
      what_if: b.what_if ? (match ? { ...match, known: true, on_shelf: false } : { key: '', label: b.what_if, type: null, known: false, on_shelf: false, unlocks: 0, drinks: [] }) : null,
    };
  }
}
