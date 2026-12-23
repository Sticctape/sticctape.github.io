import { describe, expect, it } from 'vitest';
import { addDays, describeRun, runDates } from '../src/lib/featured';

const queued = [{ id: 'A', name: 'Gimlet', starts_on: '2027-01-04' }, { id: 'B', name: 'Painkiller', starts_on: '2027-01-18' }];

describe('drink of the week dates', () => {
  it('counts across months and years', () => {
    expect(addDays('2026-12-30', 6)).toBe('2027-01-05');
    expect(runDates('2026-12-30', '2027-01-05')).toBe('Dec 30 - Jan 5');
    expect(runDates('2027-01-05', '2027-01-05')).toBe('Jan 5');
  });
  it('says when a drink runs in a free week', () => {
    expect(describeRun('2027-01-11', queued)).toBe('Runs Monday, January 11 to Sunday, January 17.');
  });
  it('names the drinks it cuts short or makes way for', () => {
    expect(describeRun('2027-01-08', queued)).toBe('Runs Friday, January 8 to Thursday, January 14. It cuts Gimlet short.');
    expect(describeRun('2027-01-15', queued)).toBe('Runs Friday, January 15 to Sunday, January 17. Painkiller takes over after that.');
    expect(describeRun('2027-01-17', queued)).toBe('Runs Sunday, January 17 only. Painkiller takes over after that.');
  });
  it('flags a taken day, but not the drink being edited', () => {
    expect(describeRun('2027-01-04', queued)).toBe('Gimlet already starts that day.');
    expect(describeRun('2027-01-04', queued, 'A')).toBe('Runs Monday, January 4 to Sunday, January 10.');
  });
  it('says nothing until there is a date', () => expect(describeRun('', queued)).toBe(''));
});
