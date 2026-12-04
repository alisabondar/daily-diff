import { useEffect, useState, type ReactNode } from 'react';
import type { PublishedStory } from '../../shared/published.js';
import { Loading } from '../components/Loading';
import { mediaOf, StoryCard } from '../components/StoryCard';
import { archiveRows } from '../data/archive';
import { useStore } from '../data/store';
import { topicColor } from '../topics';

const longDay = (d: string) => {
  const date = new Date(`${d}T12:00:00`);
  return date.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
};

/** A story's title linking to its article (first link), in a new tab. */
function ArticleLink({ story, children }: { story: PublishedStory; children: ReactNode }) {
  const url = story.links[0]?.url;
  return url ? <a href={url} target="_blank" rel="noreferrer" className="hover:underline">{children}</a> : <>{children}</>;
}

export function Archive() {
  const { reader, state } = useStore();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<PublishedStory[] | null>(null);
  const [days, setDays] = useState<string[] | null>(null);
  const [tops, setTops] = useState<PublishedStory[] | null>(null);
  const [saved, setSaved] = useState<PublishedStory[] | null>(null);
  const savedKeys = state.favorites.map((f) => f.key).join(',');

  useEffect(() => {
    reader?.dates().then(setDays, () => setDays([]));
    reader?.tops().then(setTops, () => setTops([]));
  }, [reader]);
  useEffect(() => {
    reader?.storiesByKeys(savedKeys ? savedKeys.split(',') : []).then(setSaved, () => setSaved([]));
  }, [reader, savedKeys]);
  // Draw the list once, with every day's top and saved stories, instead of filling rows in as each request lands.
  const rows = days && tops && saved ? archiveRows(days, tops, saved, new Set(state.reads.map((r) => r.date))) : null;

  useEffect(() => {
    if (!q.trim() || !reader) return setHits(null);
    let stale = false;
    const t = setTimeout(async () => {
      const body = await reader.search(q).catch(() => []);
      if (!stale) setHits(body);
    }, 250);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [q, reader]);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Archive</h1>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        type="search"
        aria-label="Search past stories"
        placeholder="Search past stories"
        className="w-full rounded border border-neutral-300 bg-neutral-50 px-3 py-2 placeholder:text-neutral-400 dark:border-neutral-700 dark:bg-neutral-900"
      />
      {hits ? (
        hits.length === 0 ? (
          <p className="py-10 text-center text-neutral-500">No past stories match “{q.trim()}”.</p>
        ) : (
          <div>
            <p className="text-xs text-neutral-500">{hits.length} {hits.length === 1 ? 'story' : 'stories'}</p>
            {hits.map((h) => <StoryCard key={h.key} story={h} date={h.date} />)}
          </div>
        )
      ) : (
        <>
          {!rows && <Loading label="loading the archive…" />}
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {rows?.map(({ date, top, topSaved, saved: mine, opened }, i) => {
              const media = top ? mediaOf(top) : null;
              return (
                <li key={date} className="py-3.5">
                  <a href={`#/d/${date}`} className="group flex items-baseline justify-between gap-4">
                    <span className="font-semibold group-hover:underline">{longDay(date)}</span>
                    <span className="shrink-0 text-xs text-neutral-500">{i === 0 ? 'Latest' : opened ? <span title="You opened this day">✓ read</span> : null}</span>
                  </a>
                  {top && (
                    <div className="mt-1 flex items-baseline gap-2 text-sm text-neutral-700 dark:text-neutral-300">
                      <span aria-hidden="true" className="inline-block h-2 w-2 shrink-0 -translate-y-px rounded-full" style={{ background: topicColor(top.topic) }} />
                      <span className="min-w-0">
                        <ArticleLink story={top}>
                          {media && <span className="mr-1.5 text-xs font-semibold text-neutral-500">▶ {media.kind}</span>}
                          {top.title}
                        </ArticleLink>
                        {topSaved && <span className="ml-1.5 text-neutral-500" title="Saved">★</span>}
                      </span>
                    </div>
                  )}
                  {mine.map((s) => (
                    <div key={s.key} className="mt-1 flex items-baseline gap-2 text-sm text-neutral-500">
                      <span aria-hidden="true" className="w-2 shrink-0 text-center text-xs">★</span>
                      <span className="min-w-0 truncate"><ArticleLink story={s}>{s.title}</ArticleLink></span>
                    </div>
                  ))}
                </li>
              );
            })}
          </ul>
          {rows?.length === 0 && <p className="py-10 text-center text-neutral-500">No digests yet. The first appears after the morning scrub.</p>}
        </>
      )}
    </div>
  );
}
