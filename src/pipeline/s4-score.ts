import { eq } from 'drizzle-orm';
import { stories, type Category, type SourceType, type Topic } from '../db/schema.js';
import { ScoreSchema, scorePrompt, scoreSystem } from '../prompts/score.js';
import { callLlm, finishStage, loadStories, newUsage, type StageCtx, type StoryWithItems } from './context.js';

export const SCORE_BATCH = 50;

export const CATEGORY_FOR_SOURCE: Record<SourceType, Category> = {
  news: 'headline', blog: 'long-read', podcast: 'podcast', video: 'video', community: 'headline',
};

const clamp = (n: number) => Math.min(10, Math.max(0, Math.round(n)));

const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const AUDIO_FILE = /\.(mp3|m4a|aac|ogg|opus|wav)$/i;

type Item = StoryWithItems['items'][number];
/** Audio: from a podcast source, or any source whose enclosure is an audio file (blogs that publish episodes). */
const isAudio = (i: Item) => {
  if (i.source.type === 'podcast') return true;
  try { return !!i.mediaUrl && AUDIO_FILE.test(new URL(i.mediaUrl).pathname); } catch { return false; }
};
/** Video: from a video source, or a YouTube or Vimeo link. */
const isVideo = (i: Item) => i.source.type === 'video' || ['youtube.com', 'youtu.be', 'vimeo.com'].includes(host(i.url));

/**
 * Holds the model's category to what the items are. Seen wrong 2026-12-01 to 12-04.
 * - Every item (besides community discussions) is audio or video: the story is media. The model picks which;
 *   anything else becomes video or podcast by the items.
 * - A mix of media and other items is a news story with a clip attached: not video or podcast.
 * - Product Hunt lists product launches, so its stories are tools.
 * With no media items the model's call stands: a "podcast" post with no audio file looks like any article.
 */
export function guardCategory(story: StoryWithItems, category: Category): Category {
  if (category === 'model') return category;
  const main = story.items.filter((i) => i.source.type !== 'community');
  const media = main.filter((i) => isVideo(i) || isAudio(i));
  const isMedia = category === 'video' || category === 'podcast';
  if (main.length > 0 && media.length === main.length) return isMedia ? category : main.every(isVideo) ? 'video' : 'podcast';
  if (story.items.length > 0 && story.items.every((i) => host(i.url) === 'producthunt.com')) return 'tool';
  if (isMedia && media.length > 0) return CATEGORY_FOR_SOURCE[main.find((i) => !media.includes(i))!.source.type];
  return category;
}

/** S4: scores relevance 0–10 and assigns a category and topic (fast tier, batches of 50). */
export async function runS4(ctx: StageCtx): Promise<void> {
  const { db, digest, config } = ctx;
  const all = loadStories(db, digest.id);
  const usage = newUsage();
  const results = new Map<number, { score: number; category: Category; topic: Topic }>();
  for (let i = 0; i < all.length; i += SCORE_BATCH) {
    const batch = all.slice(i, i + SCORE_BATCH);
    const out = await callLlm(ctx, { tier: 'fast', task: 'score', system: scoreSystem(ctx.scrub?.profile ?? config.profile), prompt: scorePrompt(batch), schema: ScoreSchema }, usage);
    const inBatch = new Map(batch.map((s) => [s.id, s]));
    for (const s of out.scores) {
      const story = inBatch.get(s.storyId);
      if (story) results.set(s.storyId, { score: clamp(s.score), category: guardCategory(story, s.category), topic: s.topic ?? 'other' });
    }
  }
  db.transaction((tx) => {
    for (const s of all) {
      const r = results.get(s.id) ?? { score: 0, category: CATEGORY_FOR_SOURCE[s.items[0]?.source.type ?? 'news'], topic: 'other' as const };
      tx.update(stories).set(r).where(eq(stories.id, s.id)).run();
    }
    finishStage(tx, digest.id, 4, usage);
  });
}
