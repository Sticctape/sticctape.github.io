import { describe, expect, it } from 'vitest';
import worker from '../www-redirect/index';

const target = (url: string) => {
  const res = worker.fetch(new Request(url));
  expect(res.status).toBe(301);
  return res.headers.get('Location');
};

describe('www.streeter.cc', () => {
  it('leads to the same page on streeter.cc', () => {
    expect(target('https://www.streeter.cc/')).toBe('https://streeter.cc/');
    expect(target('https://www.streeter.cc/menu/')).toBe('https://streeter.cc/menu/');
    expect(target('https://www.streeter.cc/cocktail/?s=old-fashioned&x=a%20b')).toBe('https://streeter.cc/cocktail/?s=old-fashioned&x=a%20b');
  });

  it('always goes to https on the usual port', () => {
    expect(target('http://www.streeter.cc:8080/menu/')).toBe('https://streeter.cc/menu/');
  });

  it('never leaves streeter.cc, whatever the path says', () => {
    for (const path of ['//example.com/', '/\\example.com', '/@example.com', '/%2F%2Fexample.com']) {
      expect(new URL(target(`https://www.streeter.cc${path}`)!).hostname).toBe('streeter.cc');
    }
  });
});
