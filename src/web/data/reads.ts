import type { LocalRead } from './local.js';

/** Opening today's page, finishing it, or answering its quiz. */
export type ReadBody = { kind: 'opened' } | { kind: 'finished' } | { kind: 'quiz'; correct: number; total: number };

/** Records a read of `date`. Opening adds the day without changing a finished time or quiz score already there. */
export function applyRead(reads: LocalRead[], date: string, body: ReadBody, now: number): LocalRead[] {
  const prev = reads.find((r) => r.date === date);
  if (prev && body.kind === 'opened') return reads;
  const base = prev ?? { date, finishedAt: null, quizCorrect: null, quizTotal: null };
  const next = body.kind === 'finished' ? { ...base, finishedAt: base.finishedAt ?? now }
    : body.kind === 'quiz' ? { ...base, quizCorrect: body.correct, quizTotal: body.total } : base;
  return [...reads.filter((r) => r.date !== date), next];
}

/** Days that count toward the streak: finished or quiz answered. Only opening a day doesn't count. */
export function streakDays(reads: LocalRead[]): string[] {
  return reads.filter((r) => r.finishedAt !== null || r.quizTotal !== null).map((r) => r.date);
}
