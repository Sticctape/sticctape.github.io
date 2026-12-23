import { describe, expect, it } from 'vitest';
import { leftText, toRecount } from '../src/lib/bottles';
import type { BarState } from '../src/lib/pos-types';
import { applyEvent, fromSnapshot, lowText } from '../src/lib/queue-model';

const bar = { open: true, night_id: 'N', opened_at: null, paused: false, pause_message: null, eighty_six: [] } as BarState;

describe('running low on the queue', () => {
  it('says what is on its last pour and what should be empty', () => {
    expect(lowText([])).toBe('');
    expect(lowText([{ name: 'Campari', empty: false }])).toBe('Last pour of Campari.');
    expect(lowText([{ name: 'Campari', empty: false }, { name: 'Rye', empty: true }, { name: 'Gin', empty: false }, { name: 'Rum', empty: false }]))
      .toBe('Last pour of Campari, Gin and Rum. Rye should be empty.');
  });
  it('works against an API that does not send it yet, and follows the live event', () => {
    const st = fromSnapshot({ bar, open: [], done: [] });
    expect(st.low).toEqual([]);
    const low = [{ name: 'Rye', empty: true }];
    expect(applyEvent(st, { type: 'stock.updated', low })).toEqual({ state: { ...st, low }, refetch: false });
    expect(applyEvent(st, { type: 'stock.updated' }).refetch).toBe(true);
  });
});

describe('recount', () => {
  it('asks about bottles poured from, most drinks first, then linked ones nobody counted', () => {
    const b = (id: string, pours: number, level_ml: number | null, linked = true) => ({ id, pours, level_ml, ingredient: linked ? { id: 1, name: 'x', in_stock: true, missing: false } : null });
    expect(toRecount([b('new', 0, null), b('two', 2, 100), b('fine', 0, 750), b('loose', 0, null, false), b('nine', 9, 0)]).map(x => x.id)).toEqual(['nine', 'two', 'new']);
  });
  it('words the estimate no finer than a free pour deserves', () => {
    const say = (level_ml: number | null) => leftText({ level_ml, size_ml: 750 });
    expect([say(null), say(0), say(10), say(290), say(727), say(750)])
      .toEqual(['not counted yet', 'should be empty', 'nearly empty', 'about 40% left', 'about 95% left', 'about 100% left']);
  });
});
