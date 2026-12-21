// Mock of the streeter-api cocktail creator routes (/creator/*). A creation "runs" for ~8 s, then finishes.
import { randomUUID } from 'node:crypto';

const STEPS = ['Reading your request', 'Finding recipes in the books', 'Drafting the drink', 'Checking balance', 'Done'];
const FIND_STEPS = ['Reading your request', 'Searching the books', 'Picking the best matches', 'Done'];
const FOUND = [
  { name: 'Jungle Bird', citation: "Smuggler's Cove, section \"Jungle Bird\"", book: "Smuggler's Cove", page: 'ch: Jungle Bird',
    ingredients: [{ amount: '1.5', unit: 'oz', item: 'blackstrap rum' }, { amount: '0.75', unit: 'oz', item: 'Campari' },
      { amount: '1.5', unit: 'oz', item: 'pineapple juice' }, { amount: '0.5', unit: 'oz', item: 'lime juice' }, { amount: '0.5', unit: 'oz', item: 'demerara syrup' }],
    method: 'Shake with ice and strain into a double old-fashioned glass over ice.', glass: 'Double old-fashioned', garnish: 'Pineapple wedge',
    why: 'Dark rum and Campari keep it strong and bitter while pineapple brings plenty of fruit.' },
  { name: 'Hotel Nacional Special', citation: 'The PDT Cocktail Book, section "Hotel Nacional Special"', book: 'The PDT Cocktail Book', page: 'ch: Hotel Nacional Special',
    ingredients: [{ amount: '1.5', unit: 'oz', item: 'aged rum' }, { amount: '0.25', unit: 'oz', item: 'apricot liqueur' }, { amount: '1', unit: 'oz', item: 'pineapple juice' },
      { amount: '0.5', unit: 'oz', item: 'lime juice' }, { amount: '0.25', unit: 'oz', item: 'simple syrup' }],
    method: 'Shake with ice and strain into a chilled coupe.', glass: 'Coupe', garnish: '', why: 'A rum-forward sour with apricot and pineapple doing the fruit.' },
];
const SPRITZ = {
  name: 'Midnight Lime Spritz', description: 'Bright, dry and lightly floral, with lime cordial lifting a gin base under cold brut.',
  glass: 'Champagne flute',
  ingredients: [
    { amount: '1', unit: 'oz', item: 'London dry gin' }, { amount: '0.75', unit: 'oz', item: 'fresh lime juice' },
    { amount: '0.75', unit: 'oz', item: 'Lime Cordial' }, { amount: '1', unit: 'dash', item: 'saline solution (20%)' },
    { amount: '3', unit: 'top', item: 'chilled brut sparkling wine' },
  ],
  method: 'Stir the gin, lime, cordial and saline briefly with ice and strain into a chilled flute. Top with the sparkling wine and stir once.',
  garnish: 'Lime peel, expressed and rested on the surface',
  house_prep: [{ name: 'Lime Cordial', kind: 'cordial', ingredients: [{ amount: '8', unit: 'oz', item: 'simple syrup' }, { amount: '6', unit: 'whole', item: 'lime zest' }], method: 'Steep the zest in warm syrup for 10 minutes, then fine-strain.' }],
  why_it_works: "It keeps the spritz frame of its parent but trades strawberry for a quick lime cordial, so the wine stays the star. Saline sharpens the citrus without more acid, a trick the Codex uses in its wine spritz notes.",
  changes: ['Swapped strawberry-infused Campari for a house lime cordial', 'Built the base on gin instead of the bitter aperitivo', 'Added saline to brighten the lime'],
  riffed_from: { name: 'Strawberry Negroni Spritz', citation: 'Death & Co: Welcome Home, p. 167' },
  also_influenced_by: null, notes_cited: [{ citation: 'Cocktail Codex, p. 212' }], abv: 12.8,
};
const RYE = {
  name: 'Ember Rye', description: 'Smoky and warm, with tea smoke over spicy rye and a cherry-almond edge.', glass: 'Rocks glass, large cube',
  ingredients: [
    { amount: '1.25', unit: 'oz', item: 'Smoked Souchong-Infused Rye Whiskey' }, { amount: '0.75', unit: 'oz', item: 'sweet vermouth' },
    { amount: '0.25', unit: 'oz', item: 'maraschino liqueur' }, { amount: '3', unit: 'dash', item: 'Angostura bitters' },
    { amount: '1', unit: 'rinse', item: 'peated Islay Scotch' },
  ],
  method: 'Rinse a chilled rocks glass with the Scotch. Stir the rest with ice for 30 seconds and strain over one large cube.',
  garnish: 'Orange peel, expressed', house_prep: [], why_it_works: 'An Improved Whiskey Cocktail leaning toward a Manhattan, with Lapsang smoke doing the work a peated base would.',
  changes: ['Infused the rye with Lapsang Souchong', 'Added sweet vermouth for body'],
  riffed_from: { name: 'Improved Whiskey Cocktail', citation: 'The PDT Cocktail Book, section "Improved Whiskey Cocktail"' },
  also_influenced_by: { name: 'Manhattan', citation: 'The PDT Cocktail Book, section "Manhattan"' }, notes_cited: [], abv: 30,
};

export function createCreator() {
  const items = new Map();
  const seed = (d, review, ago) => {
    const id = randomUUID();
    items.set(id, { id, owner: 'seed', brief: 'seed', mode: 'shelf', requester_name: 'Priya', review_status: review,
      created: Date.now() - ago, done: true, drink: { id, ...d } });
  };
  seed(SPRITZ, 'approved', 3600e3);
  seed(RYE, 'pending', 600e3);

  const view = c => {
    const t = (Date.now() - c.created) / 1000;
    const done = c.done || t > 8;
    const steps = c.kind === 'find' ? FIND_STEPS : STEPS;
    const progress = done ? steps : steps.slice(0, Math.max(0, Math.min(steps.length - 1, Math.floor(t / 2))));
    return { id: c.id, kind: c.kind || 'create', found: done && c.kind === 'find' ? FOUND : null, note: null, status: done ? 'done' : t < 2 ? 'queued' : 'working', review_status: c.review_status, brief: c.brief, mode: c.mode,
      created_at: new Date(c.created).toISOString(), queue_position: t < 2 ? 1 : null, progress, error: null,
      drink: done && c.kind !== 'find' ? c.drink : null };
  };
  const pub = d => ({ id: d.id, name: d.name, description: d.description, ingredients: d.ingredients.map(i => i.item), glass: d.glass, riffed_from: d.riffed_from });
  const ownerView = c => ({ id: c.id, status: 'done', review_status: c.review_status, brief: c.brief, mode: c.mode, requester_name: c.requester_name,
    created_at: new Date(c.created).toISOString(), error: null,
    result: { ...c.drink, warnings: ['Fairly far from the parent (distance 5.18).'], screen_flags: {}, model: 'Qwen4 Abliterated', cost_usd: 0,
      volume_oz: 5.52, sugar_g: 15.1, acid_g: 2.18, parent_distance: 5.18 } });

  return async function handle(ctx) {
    const { method, path, role, headers, send } = ctx;
    if (!path.startsWith('/creator/')) return false;
    const who = headers['x-tab-key'] || (role && role !== 'customer' ? role : null);
    if (method === 'GET' && path.startsWith('/creator/gallery')) {
      const list = [...items.values()].filter(c => c.review_status === 'approved' && c.kind !== 'find').map(c => (['owner', 'staff', 'friend'].includes(role) ? c.drink : pub(c.drink)));
      return send(200, { items: list });
    }
    if (!role) return send(401, { error: 'Sign in first', code: 'login_required' });
    if (!who) return send(401, { error: 'Start a tab first', code: 'tab_required' });
    if (method === 'POST' && path === '/creator/creations') {
      const body = await ctx.body();
      if (!body?.brief || body.brief.length < 8) return send(400, { error: 'Tell us a bit more about the drink you want', code: 'brief_short' });
      const id = randomUUID();
      items.set(id, { id, kind: body.kind === 'find' ? 'find' : 'create', owner: who, brief: body.brief, mode: body.mode, requester_name: 'Guest', review_status: 'pending', created: Date.now(), done: false,
        drink: { id, ...(/rye|smok|whisk/i.test(body.brief) ? RYE : SPRITZ) } });
      return send(202, { id, status: 'queued', queue_position: 1, mode: body.mode, note: null });
    }
    if (method === 'GET' && path === '/creator/creations') {
      return send(200, { items: [...items.values()].filter(c => c.owner === who).sort((a, b) => b.created - a.created).map(view) });
    }
    let m;
    if (method === 'GET' && (m = /^\/creator\/creations\/([0-9a-f-]{36})$/.exec(path))) {
      const c = items.get(m[1]);
      if (!c || (c.owner !== who && role !== 'owner')) return send(404, { error: 'Not found', code: 'not_found' });
      return send(200, view(c));
    }
    if (role !== 'owner') return send(403, { error: 'Owner only', code: 'forbidden' });
    if (method === 'GET' && path.startsWith('/creator/review')) {
      const status = new URL(`http://x${path}`).searchParams.get('status') || 'pending';
      return send(200, { items: [...items.values()].filter(c => c.review_status === status && c.kind !== 'find' && view(c).status === 'done').map(ownerView) });
    }
    if (method === 'POST' && (m = /^\/creator\/creations\/([0-9a-f-]{36})\/review$/.exec(path))) {
      const c = items.get(m[1]);
      const body = await ctx.body();
      if (!c) return send(404, { error: 'Not found' });
      c.review_status = { approve: 'approved', reject: 'rejected', pending: 'pending' }[body.action];
      if (body.edits) Object.assign(c.drink, body.edits);
      return send(200, ownerView(c));
    }
    if (method === 'GET' && path === '/creator/spend') return send(200, { today_usd: 0, month_usd: 0.42, daily_cap_usd: 2, monthly_cap_usd: 25, paid_providers: ['anthropic'], default_provider: 'local' });
    return send(404, { error: 'Not found' });
  };
}
