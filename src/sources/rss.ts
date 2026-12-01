import Parser from 'rss-parser';
import { VERSION } from '../version.js';
import { CONTENT_CAP, fetchWithTimeout, stripHtml, truncate } from './text.js';
import type { FetchOpts, RawItem, Source } from './types.js';

const GRACE_MS = 48 * 3600_000;
const parser = new Parser();

export const isRedditFeed = (feedUrl: string) => new URL(feedUrl).hostname.endsWith('reddit.com');

export async function fetchRss(source: Source, since: number, { fetchFn, timeoutMs = 10_000 }: FetchOpts = {}): Promise<RawItem[]> {
  const isReddit = isRedditFeed(source.feedUrl);
  const res = await fetchWithTimeout(source.feedUrl, { fetchFn, timeoutMs, headers: { 'User-Agent': `daily-diff/${VERSION}` } });
  const feed = await parser.parseString(await res.text());
  const out: RawItem[] = [];
  for (const it of feed.items) {
    if (!it.link || !it.title) continue;
    const date = it.isoDate ?? it.pubDate;
    const publishedAt = date ? Date.parse(date) : NaN;
    if (!Number.isNaN(publishedAt) && publishedAt < since - GRACE_MS) continue;
    // content:encoded carries the full article in many feeds; the description is often just a teaser.
    const text = stripHtml((it as { 'content:encoded'?: string })['content:encoded'] ?? it.content ?? it.contentSnippet ?? it.summary ?? '');
    out.push({
      sourceId: source.id,
      url: it.link,
      title: stripHtml(it.title),
      author: it.creator ?? (it as { author?: string }).author ?? null,
      excerpt: truncate(text, 1000),
      content: truncate(text, CONTENT_CAP),
      mediaUrl: it.enclosure?.url ?? null,
      discussionUrl: isReddit ? it.link : null,
      hnId: null,
      publishedAt: Number.isNaN(publishedAt) ? null : publishedAt,
    });
  }
  return out;
}
