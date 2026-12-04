import { createHash } from 'node:crypto';
import type { Llm } from '../llm/types.js';
import { REPEATS_SYSTEM, RepeatsSchema, repeatsPrompt } from '../prompts/repeats.js';
import type { PublishedScrub, StoryRepeat } from '../shared/published.js';
import { canonicalUrl } from '../sources/normalize.js';
import type { RecentStory } from './store.js';

/** How far back the repeat check looks, in days. */
export const REPEAT_LOOKBACK_DAYS = 3;

const canon = (u: string) => { try { return canonicalUrl(u); } catch { return u; } };

export interface RepeatOptions {
  /** Keys of today's stories already published on another day, at any distance. */
  publishedKeys?: ReadonlySet<string>;
  /** Sources' own homepages. Some feeds link every item there, so a shared homepage says nothing about the event. */
  homepages?: ReadonlySet<string>;
}

/**
 * Marks each story that covers an event already published in `recent`: by a shared link, then by the fast model.
 * A story whose key was already published on any other day is re-keyed so publishing it never moves that day's row.
 * A model failure keeps the link matches and publishes anyway.
 */
export async function markRepeats(scrub: PublishedScrub, recent: RecentStory[], llm: Llm | null, opts: RepeatOptions = {}): Promise<PublishedScrub> {
  const byKey = new Map(recent.map((r) => [r.key, r]));
  const homepages = new Set([...(opts.homepages ?? [])].map(canon));
  const byUrl = new Map(recent.flatMap((r) => r.urls.map(canon).filter((u) => !homepages.has(u)).map((u) => [u, r] as const)));

  const repeats = new Map<string, StoryRepeat>();
  for (const s of scrub.stories) {
    const hit = byKey.get(s.key) ?? s.links.map((l) => byUrl.get(canon(l.url))).find((r) => r !== undefined);
    if (hit) repeats.set(s.key, { key: hit.key, date: hit.date, update: false });
  }

  const ask = scrub.stories.filter((s) => !repeats.has(s.key));
  if (llm && ask.length > 0 && recent.length > 0) {
    try {
      const { data } = await llm.json({
        tier: 'fast', task: 'repeats', system: REPEATS_SYSTEM, schema: RepeatsSchema,
        prompt: repeatsPrompt(recent, ask.map((s) => ({ key: s.key, title: s.title, summary: s.summary }))),
      });
      const asked = new Set(ask.map((s) => s.key));
      for (const r of data.repeats) {
        const earlier = byKey.get(r.repeatOf);
        if (earlier && asked.has(r.key) && !repeats.has(r.key)) repeats.set(r.key, { key: earlier.key, date: earlier.date, update: r.update });
      }
    } catch (err) {
      console.warn(`Repeat check skipped: ${(err as Error).message}`);
    }
  }

  const rekey = new Map<string, string>();
  for (const s of scrub.stories) {
    if (byKey.has(s.key) || opts.publishedKeys?.has(s.key)) rekey.set(s.key, createHash('sha256').update(`${s.key}:${scrub.date}`).digest('hex').slice(0, 16));
  }
  const newKey = (k: string) => rekey.get(k) ?? k;
  return {
    ...scrub,
    stories: scrub.stories.map((s) => ({ ...s, key: newKey(s.key), repeat: repeats.get(s.key) ?? null })),
    learn: scrub.learn.map((l) => ({ ...l, relatedStoryKey: l.relatedStoryKey === null ? null : newKey(l.relatedStoryKey) })),
  };
}
