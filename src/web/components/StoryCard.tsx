import { Fragment, useState } from 'react';
import type { PublishedStory } from '../../shared/published.js';
import { useStore } from '../data/store';
import { TOPIC_LABEL, topicColor } from '../topics';
import { FavoriteButton } from './FavoriteButton';

const ext = { target: '_blank', rel: 'noreferrer' } as const;
const quiet = 'hover:text-neutral-900 dark:hover:text-neutral-100';

/** A YouTube video among a story's links, so a video merged with an article stays reachable. */
export type StoryT = PublishedStory;

export const videoLink = (story: StoryT) => story.links.find((l) => /^https:\/\/(www\.)?youtube\.com\/watch\?/.test(l.url))?.url;

const AUDIO = /\.(mp3|m4a|aac|ogg|oga|opus|wav)$/i;

/** The story's video or podcast episode, if it has one. A video wins over an audio file. */
export function mediaOf(story: StoryT): { kind: 'Video' | 'Podcast'; url: string } | null {
  const video = videoLink(story);
  if (video) return { kind: 'Video', url: video };
  // Feeds attach images as enclosures too, so only an audio file counts as a podcast.
  const audio = story.links.map((l) => l.mediaUrl).find((u) => u && AUDIO.test(u.split(/[?#]/)[0]!));
  return audio ? { kind: 'Podcast', url: audio } : null;
}

/**
 * "N min" when the read time is worth showing. Hidden for videos and podcasts (the pill says what they are) and below
 * 2 minutes: 0 means unknown, and scrubs before 2026-12-02 stored 1 for every teaser-only story.
 */
export const readLabel = (story: StoryT) => (story.readMinutes >= 2 && !mediaOf(story) ? `${story.readMinutes} min` : null);

/** A filled "▶ Video" / "▶ Podcast" pill that opens the media, placed before a story's title. */
export function PlayBadge({ story }: { story: StoryT }) {
  const media = mediaOf(story);
  if (!media) return null;
  return (
    <a href={media.url} {...ext} aria-label={`Play ${media.kind.toLowerCase()}`}
      className="mr-2 inline-flex -translate-y-px items-center gap-1 rounded-full bg-neutral-800 py-0.5 pl-1.5 pr-2 align-middle text-xs font-semibold leading-none text-neutral-50 hover:bg-neutral-600 dark:bg-neutral-200 dark:text-neutral-900 dark:hover:bg-neutral-400">
      <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3 w-3" fill="currentColor"><path d="M5 3.5v9l7.5-4.5z" /></svg>
      {media.kind}
    </a>
  );
}

/** Save · Discuss · Less like this, shared by every story layout. */
export function Actions({ story }: { story: StoryT }) {
  const store = useStore();
  const [noted, setNoted] = useState(false);
  const discussion = story.links.find((l) => l.discussionUrl)?.discussionUrl;
  return (
    <div className="mt-2 flex items-start gap-4 text-xs text-neutral-500">
      <FavoriteButton storyKey={story.key} />
      {discussion && <a href={discussion} {...ext} className={quiet}>Discuss</a>}
      {noted ? (
        <span>Noted, you’ll see less like this</span>
      ) : (
        <button className={quiet} onClick={() => { store.lessLikeThis(story); setNoted(true); }}>Less like this</button>
      )}
    </div>
  );
}

const PERCENT = /^\d+(\.\d+)?%$/;

/** Vendor stats (percentages as bars) and pros/cons for model stories. */
export function ModelDetails({ story }: { story: StoryT }) {
  if (story.category !== 'model') return null;
  const stats = story.stats ?? [];
  const bars = stats.filter((s) => PERCENT.test(s.value));
  const rows = stats.filter((s) => !PERCENT.test(s.value));
  return (
    <>
      {bars.length > 0 && (
        <div className="mt-3 max-w-md space-y-1 text-sm">
          <div className="text-xs text-neutral-500">Vendor-reported</div>
          {bars.map((s, i) => (
            <a key={i} href={s.sourceUrl} {...ext} className="group grid grid-cols-[minmax(6rem,10rem)_1fr_3.5rem] items-center gap-2">
              <span className="truncate text-neutral-500">{s.label}</span>
              <span className="h-2 rounded-full bg-neutral-200 dark:bg-neutral-800"><span className="block h-full rounded-full" style={{ width: `${Math.min(100, parseFloat(s.value))}%`, background: topicColor(story.topic) }} /></span>
              <span className="text-right tabular-nums group-hover:underline">{s.value}</span>
            </a>
          ))}
        </div>
      )}
      {rows.length > 0 && (
        <div className="mt-3 max-w-md text-sm">
          {bars.length === 0 && <div className="pb-0.5 text-xs text-neutral-500">Vendor-reported</div>}
          <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-0.5">
            {rows.map((s, i) => (
              <Fragment key={i}>
                <dt className="text-neutral-500">{s.label}</dt>
                <dd className="text-right tabular-nums"><a href={s.sourceUrl} {...ext} className="hover:underline">{s.value}</a></dd>
              </Fragment>
            ))}
          </dl>
        </div>
      )}
      {story.pros?.length || story.cons?.length ? (
        <div className="mt-3 grid gap-4 text-sm text-neutral-600 sm:grid-cols-2 dark:text-neutral-300">
          {[['Pros', story.pros], ['Cons', story.cons]].map(([label, items]) => (items as string[] | undefined)?.length ? (
            <div key={label as string}>
              <div className="text-xs font-semibold uppercase tracking-wider text-neutral-500">{label as string}</div>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">{(items as string[]).map((p, i) => <li key={i}>{p}</li>)}</ul>
            </div>
          ) : null)}
        </div>
      ) : null}
    </>
  );
}

const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

/** A story outside the front page (search hits, favorites), in the same calm style. */
export function StoryCard({ story, date }: { story: StoryT; date?: string }) {
  const favorite = useStore().favorite(story.key);
  const link = story.links[0];
  const color = topicColor(story.topic);
  return (
    <article className="border-b border-neutral-200 py-5 last:border-0 dark:border-neutral-800">
      <div className="flex flex-wrap gap-x-2 text-xs text-neutral-500">
        {date && <><a href={`#/d/${date}`} className={quiet}>{dayLabel(date)}</a><span>·</span></>}
        {story.topic !== 'other' && <><span className="font-semibold" style={{ color }}>{TOPIC_LABEL[story.topic]}</span><span>·</span></>}
        {link && <span>{link.sourceTitle}{story.links.length > 1 ? ` +${story.links.length - 1}` : ''}</span>}
        {readLabel(story) && <><span>·</span><span>{readLabel(story)}</span></>}
      </div>
      <h3 className="mt-1 text-lg font-semibold leading-snug">
        <PlayBadge story={story} />
        {link ? <a href={link.url} {...ext} className="hover:underline">{story.title}</a> : story.title}
      </h3>
      {story.summary && <p className="mt-1.5 text-[1.0625rem] leading-relaxed text-neutral-600 dark:text-neutral-300">{story.summary}</p>}
      <ModelDetails story={story} />
      {favorite && favorite.tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {favorite.tags.map((t) => <span key={t} className="rounded-full bg-neutral-200/70 px-2 text-xs text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">{t}</span>)}
        </div>
      )}
      <Actions story={story} />
    </article>
  );
}
