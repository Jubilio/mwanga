import { describe, it, expect } from 'vitest';
import { isChristmasSeason, faviconHref, appleTouchIconHref } from './seasonalIcon';

describe('isChristmasSeason', () => {
  it('liga de 1 de dezembro a 1 de janeiro', () => {
    expect(isChristmasSeason(new Date(2026, 11, 1, 0, 0))).toBe(true);
    expect(isChristmasSeason(new Date(2026, 11, 25))).toBe(true);
    expect(isChristmasSeason(new Date(2026, 11, 31, 23, 59))).toBe(true);
    expect(isChristmasSeason(new Date(2027, 0, 1, 23, 59))).toBe(true);
  });

  it('fica desligado no resto do ano', () => {
    expect(isChristmasSeason(new Date(2026, 10, 30, 23, 59))).toBe(false);
    expect(isChristmasSeason(new Date(2027, 0, 2))).toBe(false);
    expect(isChristmasSeason(new Date(2027, 6, 15))).toBe(false);
  });
});

describe('ícones da web', () => {
  it('escolhe o favicon e o ícone do iPhone pela data', () => {
    expect(faviconHref(new Date(2026, 11, 22))).toBe('/favicon-48-xmas.png');
    expect(faviconHref(new Date(2027, 2, 1))).toBe('/favicon-48.png');
    expect(appleTouchIconHref(new Date(2026, 11, 22))).toBe('/apple-touch-icon-xmas.png');
    expect(appleTouchIconHref(new Date(2027, 2, 1))).toBe('/apple-touch-icon.png');
  });
});
