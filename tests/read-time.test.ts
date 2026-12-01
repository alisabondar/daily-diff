import { expect, test } from 'vitest';
import { readMinutes } from '../src/server/stories.js';

const words = (n: number) => 'word '.repeat(n);

test('unknown (0) when the longest text is under 100 words: a feed teaser or a bare link', () => {
  expect(readMinutes([])).toBe(0);
  expect(readMinutes([''])).toBe(0);
  expect(readMinutes([words(99), words(20)])).toBe(0);
});

test('full text: the longest item at 230 words a minute, at least 1', () => {
  expect(readMinutes([words(100)])).toBe(1);
  expect(readMinutes([words(1150), words(10)])).toBe(5);
  expect(readMinutes([words(4600)])).toBe(20); // longer than the old 6000-character cap allowed
});
