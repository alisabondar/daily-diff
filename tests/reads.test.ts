import { expect, test } from 'vitest';
import { applyRead, streakDays } from '../src/web/data/reads.js';
import type { LocalRead } from '../src/web/data/local.js';

const blank = (date: string): LocalRead => ({ date, finishedAt: null, quizCorrect: null, quizTotal: null });

test('opening a day records it as read', () => {
  expect(applyRead([], '2026-12-03', { kind: 'opened' }, 100)).toEqual([blank('2026-12-03')]);
});

test('opening again keeps the finished time and quiz score', () => {
  const done: LocalRead = { date: '2026-12-03', finishedAt: 50, quizCorrect: 2, quizTotal: 3 };
  expect(applyRead([done], '2026-12-03', { kind: 'opened' }, 100)).toEqual([done]);
});

test('finishing keeps the first finished time; the quiz records the score', () => {
  let r = applyRead([], '2026-12-03', { kind: 'opened' }, 100);
  r = applyRead(r, '2026-12-03', { kind: 'finished' }, 200);
  r = applyRead(r, '2026-12-03', { kind: 'finished' }, 300);
  r = applyRead(r, '2026-12-03', { kind: 'quiz', correct: 1, total: 3 }, 400);
  expect(r).toEqual([{ date: '2026-12-03', finishedAt: 200, quizCorrect: 1, quizTotal: 3 }]);
});

test('other days are untouched', () => {
  const other = blank('2026-12-01');
  expect(applyRead([other], '2026-12-03', { kind: 'finished' }, 9)).toEqual([other, { ...blank('2026-12-03'), finishedAt: 9 }]);
});

test('only finished or quizzed days count toward the streak', () => {
  const reads: LocalRead[] = [blank('2026-12-01'), { ...blank('2026-12-02'), finishedAt: 1 }, { ...blank('2026-12-03'), quizCorrect: 0, quizTotal: 3 }];
  expect(streakDays(reads)).toEqual(['2026-12-02', '2026-12-03']);
});
