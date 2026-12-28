import { describe, expect, it } from 'vitest';
import { sharePreview, slugFrom } from '../src/lib/share-preview';

const drink = { slug: 'final-ward', name: 'Final Ward', description: null, image: '/api/v2/photos/final-ward/12-0a1b2c3d', ingredients: [{ name: 'Rye' }, { name: 'Lime Juice' }] };

describe('share preview words', () => {
  it('lists the ingredients when there is no description', () => {
    expect(sharePreview(drink)).toEqual({
      title: 'Final Ward', pageTitle: 'Final Ward | Streeters', description: 'Final Ward: Rye, Lime Juice.',
      url: 'https://streeter.cc/cocktail/?s=final-ward', image: 'https://streeter.cc/api/v2/photos/final-ward/12-0a1b2c3d',
    });
  });
  it('puts the description on one line and shortens a long one at a word', () => {
    expect(sharePreview({ ...drink, description: ' Bright,\n\nherbal  and strong. ' }).description).toBe('Bright, herbal and strong.');
    const long = sharePreview({ ...drink, description: 'smoky mezcal '.repeat(40) }).description;
    expect(long.length).toBeLessThanOrEqual(200);
    expect(long).toMatch(/(smoky|mezcal)\.\.\.$/);
  });
  it('never ends in half an emoji', () => {
    for (const lead of ['', 'x']) {
      const { description } = sharePreview({ ...drink, description: lead + '\u{1F378}'.repeat(150) });
      expect(description).toMatch(/^x?\u{1F378}+\.\.\.$/u);
      expect(description.length).toBeGreaterThan(195);
    }
  });
  it('only uses photos from our own photo address', () => {
    for (const image of [null, 'https://bar-api.streeter.cc/uploads/a.webp', '//evil.example/a.png', '/api/v2/photos/../bar']) {
      expect(sharePreview({ ...drink, image }).image).toBeNull();
    }
  });
  it('reads the drink from the address', () => {
    expect(slugFrom(new URLSearchParams('s=%20Final-Ward '))).toBe('final-ward');
    for (const q of ['', 's=', 's=a/b', 's=..', `s=${'a'.repeat(121)}`]) expect(slugFrom(new URLSearchParams(q))).toBeNull();
  });
});
