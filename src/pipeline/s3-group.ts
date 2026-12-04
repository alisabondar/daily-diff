import { eq, inArray } from 'drizzle-orm';
import { sources, stories, storyItems } from '../db/schema.js';
import { GROUP_SYSTEM, GroupSchema, groupPrompt } from '../prompts/group.js';
import { callLlm, finishStage, newUsage, type StageCtx } from './context.js';
import { windowItems } from './s2-store.js';

export const GROUP_CHUNK = 500;

/**
 * The id the model sees for the i-th item of a chunk. Consecutive ids let the model count on instead of copying,
 * which shifted whole runs of stories onto the next item's link (2026-12-04). These are unique for i < 9000 and
 * never one apart for i < GROUP_CHUNK, so a miscounted id names no item and is dropped.
 */
const promptId = (i: number) => 1000 + ((i * 7919) % 9000);

/** S3: groups window items into stories (fast tier, ≤500 items per call), then validates the grouping in code. */
export async function runS3(ctx: StageCtx): Promise<void> {
  const { db, digest } = ctx;
  const items = windowItems(db, digest);
  const sourceIds = [...new Set(items.map((i) => i.sourceId))];
  const titles = new Map(
    sourceIds.length ? db.select({ id: sources.id, title: sources.title }).from(sources).where(inArray(sources.id, sourceIds)).all().map((s) => [s.id, s.title]) : [],
  );
  const byId = new Map(items.map((i) => [i.id, i]));
  const usage = newUsage();

  const proposed: { title: string; itemIds: number[] }[] = [];
  for (let i = 0; i < items.length; i += GROUP_CHUNK) {
    const chunk = items.slice(i, i + GROUP_CHUNK).map((item, j) => ({ id: promptId(j), item, sourceTitle: titles.get(item.sourceId) ?? '' }));
    const toItem = new Map(chunk.map((c) => [c.id, c.item.id]));
    const out = await callLlm(ctx, { tier: 'fast', task: 'group', system: GROUP_SYSTEM, prompt: groupPrompt(chunk), schema: GroupSchema }, usage);
    // Ids from another chunk or never shown map to -1, which validation drops.
    proposed.push(...out.stories.map((s) => ({ title: s.title, itemIds: s.itemIds.map((id) => toItem.get(id) ?? -1) })));
  }

  const assigned = new Set<number>();
  const final: { title: string; itemIds: number[] }[] = [];
  for (const s of proposed) {
    const ids = s.itemIds.filter((id) => byId.has(id) && !assigned.has(id));
    ids.forEach((id) => assigned.add(id));
    // A one-item story keeps its item's own title: the model can write a headline for one item and list another's id.
    if (ids.length) final.push({ title: ids.length === 1 ? byId.get(ids[0]!)!.title : s.title, itemIds: ids });
  }
  for (const item of items) {
    if (!assigned.has(item.id)) final.push({ title: item.title, itemIds: [item.id] });
  }

  db.transaction((tx) => {
    tx.delete(stories).where(eq(stories.digestId, digest.id)).run();
    for (const s of final) {
      const { id } = tx.insert(stories).values({ digestId: digest.id, title: s.title }).returning({ id: stories.id }).get();
      tx.insert(storyItems).values(s.itemIds.map((itemId) => ({ storyId: id, itemId }))).run();
    }
    finishStage(tx, digest.id, 3, usage);
  });
}
