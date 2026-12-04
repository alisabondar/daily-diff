import { selectForSummary } from './scrub.js';
import { eq } from 'drizzle-orm';
import { stories, type Stat } from '../db/schema.js';
import { SummarySchema, summarizePrompt, summarizeSystem, type SummaryOutput } from '../prompts/summarize.js';
import { mapLimit } from './concurrency.js';
import { callLlm, finishStage, loadStories, newUsage, type StageCtx, type StoryWithItems } from './context.js';

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Phrases that describe the material the model was given rather than the news (seen in published summaries). */
const ABOUT_THE_SOURCE = [
  /\bexcerpt\b/i,
  /\b(the|this) briefing\b/i,
  /\bthe linked (source|article|post|page|item)\b/i,
  /\b(no|without) (article|source) text\b/i,
  /\b(text|content|material|docs?) (was|were|is|are) (not )?(provided|given|supplied)\b/i,
  /\b(provided|given|supplied) (text|material|content|docs?|source)\b/i,
  /\bmaterial (provided|given|supplied)\b/i,
  /\bwhat the (title|headline)\b/i,
  /\b(cannot|can['’]t|could not|couldn['’]t) be (independently )?(verified|confirmed)\b/i,
  /(^|[\s“"(])I(\s|['’](ve|m|d)\b)/, // first person: "I haven't verified…"
];
const SENTENCE_END = /[.!?…]["'”’)\]]*/g;

/**
 * A summary fit to publish: its complete sentences, minus any that talk about the source material rather than the news.
 * A cut-off last sentence is dropped. Null when nothing is left.
 */
export function cleanSummary(text: string): string | null {
  const t = text.trim();
  const sentences: string[] = [];
  let start = 0;
  for (const m of t.matchAll(SENTENCE_END)) {
    const after = m.index + m[0].length;
    if (after < t.length && !/\s/.test(t[after]!)) continue;
    sentences.push(t.slice(start, after).trim());
    start = after;
  }
  const kept = sentences.filter((x) => !ABOUT_THE_SOURCE.some((re) => re.test(x)));
  return kept.length ? kept.join(' ') : null;
}

/** Applies the summary and stats guards and the model-only / community-only rules. */
export function guardSummary(story: StoryWithItems, out: SummaryOutput): { summary: string | null; stats: Stat[] | null; pros: string[] | null; cons: string[] | null } {
  const summary = cleanSummary(out.summary);
  if (story.category !== 'model') return { summary, stats: null, pros: null, cons: null };
  const contentByUrl = new Map(story.items.map((i) => [i.url, norm(i.content)]));
  const stats = (out.stats ?? []).filter((s) => {
    const content = contentByUrl.get(s.sourceUrl);
    const value = norm(s.value);
    return content !== undefined && value !== '' && content.includes(value);
  });
  const hasCommunity = !!story.community?.trim();
  return {
    summary,
    stats,
    pros: hasCommunity ? (out.pros ?? []).slice(0, 2) : null,
    cons: hasCommunity ? (out.cons ?? []).slice(0, 2) : null,
  };
}

export const SCRUB_PER_GROUP = 6;
export const SCRUB_SUMMARY_CAP = 60;

/** S6: one fast-tier summary per story at or above the relevance threshold (concurrency 5). */
export async function runS6(ctx: StageCtx): Promise<void> {
  const { db, digest, config } = ctx;
  const all = loadStories(db, digest.id);
  // Scrub mode summarizes a spread across categories and topics, so any user's filter finds summaries.
  const chosen = ctx.scrub ? new Set(selectForSummary(all, { threshold: config.relevanceThreshold, perGroup: SCRUB_PER_GROUP, cap: SCRUB_SUMMARY_CAP })) : null;
  const targets = all.filter((s) => (chosen ? chosen.has(s.id) : (s.score ?? 0) >= config.relevanceThreshold));
  const usage = newUsage();
  const results = await mapLimit(targets, 5, async (story) => {
    const out = await callLlm(ctx, {
      tier: 'fast', task: 'summarize', system: summarizeSystem(story.category === 'model'), prompt: summarizePrompt(story), schema: SummarySchema,
    }, usage);
    return guardSummary(story, out);
  });
  db.transaction((tx) => {
    targets.forEach((s, i) => tx.update(stories).set(results[i]!).where(eq(stories.id, s.id)).run());
    finishStage(tx, digest.id, 6, usage);
  });
}
