import { describe, expect, it } from 'vitest';
import { partyIsOver, partyIsPast } from '../src/lib/party';

describe('when a party is over', () => {
  const at = (day: number, hour: number, minute = 0) => new Date(2027, 0, day, hour, minute);

  it('still counts the hours after midnight as the party night', () => {
    const nye = { starts_on: '2026-12-31', ends_on: null };
    expect(partyIsPast(nye, new Date(2026, 11, 31, 21))).toBe(false);
    expect(partyIsPast(nye, at(1, 0, 30))).toBe(false);
    expect(partyIsPast(nye, at(1, 5, 59))).toBe(false);
    expect(partyIsPast(nye, at(1, 6))).toBe(true);
  });
  it('but once it is switched off after midnight, it is not still to come', () => {
    const nye = { starts_on: '2026-12-31', ends_on: null };
    expect(partyIsOver(nye, new Date(2026, 11, 31, 23, 59))).toBe(false);
    expect(partyIsOver(nye, at(1, 1, 30))).toBe(true);
    expect(partyIsOver({ starts_on: null, ends_on: null }, at(1, 1, 30))).toBe(false);
  });
  it('goes by the last day, and never without a date', () => {
    const weekend = { starts_on: '2026-12-31', ends_on: '2027-01-02' };
    expect(partyIsPast(weekend, at(3, 2))).toBe(false);
    expect(partyIsPast(weekend, at(3, 6))).toBe(true);
    expect(partyIsPast({ starts_on: null, ends_on: null }, at(3, 6))).toBe(false);
  });
});
