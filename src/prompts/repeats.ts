import { z } from 'zod';

export const RepeatsSchema = z.object({ repeats: z.array(z.object({ key: z.string(), repeatOf: z.string(), update: z.boolean() })) });
export type RepeatsOutput = z.infer<typeof RepeatsSchema>;

export const REPEATS_SYSTEM = `You compare today's news stories with stories already published in the last few days.
Rules:
- A story is a repeat only when it reports the same event or release as an earlier story (for example, the same model launch covered by another outlet a day later). Being about the same topic or company is not enough.
- For each repeat, give today's key, the earlier story's key, and update: true only when today's story reports a material new development (it shipped, was reversed, new numbers, a fix). More coverage, analysis or reaction is update: false.
- List only repeats. Most stories are new; leave them out.
Respond with JSON matching the schema.`;

export function repeatsPrompt(recent: { key: string; date: string; title: string }[], today: { key: string; title: string; summary: string | null }[]): string {
  const earlier = recent.map((r) => `${r.key} | ${r.date} | ${r.title}`).join('\n');
  const now = today.map((t) => `${t.key} | ${t.title} | ${(t.summary ?? '').slice(0, 200)}`).join('\n');
  return `Already published (key | date | title):\n${earlier}\n\nToday (key | title | summary):\n${now}`;
}
