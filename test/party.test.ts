import { describe, expect, it } from 'vitest';
import { menuAsked, partyIsOver, partyIsPast } from '../src/lib/party';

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

describe('the menu an address asks for', () => {
  it('is the one in the address, or tonight\'s', () => {
    expect(menuAsked('?m=nye-2026&signin')).toBe('nye-2026');
    expect(menuAsked('?m=nye-2026')).toBe('nye-2026');
    expect(menuAsked('?signin')).toBeNull();
    expect(menuAsked('')).toBeNull();
  });
  it('is tonight\'s for the code on the wooden menu, while its preview is still the menu itself', () => {
    expect(menuAsked('?m=new-years-party&signin')).toBeNull();
    expect(menuAsked('?m=new-years-party')).toBe('new-years-party');
    expect(menuAsked('?m=new-years-party-2&signin')).toBe('new-years-party-2');
  });
});
