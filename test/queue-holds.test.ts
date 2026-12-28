import { describe, expect, it } from 'vitest';
import type { BarState, Item, ItemStatus, Round } from '../src/lib/pos-types';
import { changedElsewhere, nextHold, type Hold, type QueueState } from '../src/lib/queue-model';

const bar = { open: true, night_id: 'N', opened_at: null, paused: false, pause_message: null, eighty_six: [] } as BarState;
const round = (id: string, statuses: ItemStatus[], priority = false) =>
  ({ id, priority, items: statuses.map((status, n) => ({ id: `${id}${n}`, status, messages: [] }) as unknown as Item) }) as unknown as Round;
const state = (open: Round[], done: Round[] = []): QueueState => ({ bar, open, done, low: [] });
const nobody = () => false;

describe('changes from another device', () => {
  const before = state([round('a', ['received', 'making']), round('b', ['received'])], [round('d', ['completed'])]);
  it('names only the tickets that changed', () => {
    expect(changedElsewhere(before, before, nobody)).toEqual([]);
    expect(changedElsewhere(before, state([round('a', ['received', 'ready']), round('b', ['received'])]), nobody)).toEqual(['a']);
    expect(changedElsewhere(before, state([round('a', ['received', 'making']), round('b', ['received'], true)]), nobody)).toEqual(['b']);
  });
  it('counts a drink that was reopened, not a new round or one that is finished', () => {
    expect(changedElsewhere(before, state([round('d', ['ready'])]), nobody)).toEqual(['d']);
    expect(changedElsewhere(before, state([round('new', ['received'])], [round('b', ['completed'])]), nobody)).toEqual([]);
  });
  it('leaves out what this device is changing itself', () => {
    const next = state([round('a', ['received', 'ready']), round('b', ['received'], true)]);
    expect(changedElsewhere(before, next, id => id === 'a1' || id === 'b')).toEqual([]);
    // the other device moved a second drink of the same ticket
    expect(changedElsewhere(before, state([round('a', ['making', 'ready'])]), id => id === 'a1')).toEqual(['a']);
  });
});

describe('holding a ticket', () => {
  it('holds for a moment after each change', () => {
    const one = nextHold(undefined, 1000, 900);
    expect(one.until).toBe(1900);
    expect(nextHold(one, 1500, 900).until).toBe(2400);
    expect(nextHold(one, 9000, 900).until).toBe(9900);
  });
  it('gives up in a stream of changes, and works again after a quiet moment', () => {
    let h: Hold | undefined;
    let longest = 0;
    for (let t = 0; t <= 20000; t += 400) { h = nextHold(h, t, 900); longest = Math.max(longest, h.until); }
    expect(longest).toBe(2700);
    expect(nextHold(h, 20899, 900).until).toBe(2700);
    expect(nextHold(h, 20900, 900).until).toBe(21800);
  });
  it('survives a clock that jumps back', () => {
    expect(nextHold({ from: 50000, last: 50000, until: 50900 }, 1000, 900).until).toBe(1900);
  });
});
