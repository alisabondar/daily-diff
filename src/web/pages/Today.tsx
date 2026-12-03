import { useEffect, useRef, useState } from 'react';
import { FinishLine, streakText } from '../components/FinishLine';
import { FavoriteButton } from '../components/FavoriteButton';
import { Actions, ModelDetails, PlayBadge, readLabel, type StoryT } from '../components/StoryCard';
import { Loading } from '../components/Loading';
import { LearnSection, learnOf } from '../components/LearnSection';
import { frontPage, rankAll } from '../data/rank';
import { useDay } from '../data/use-day';
import { useStore } from '../data/store';
import { TOPIC_LABEL, TOPIC_ORDER, topicColor } from '../topics';

// "Calm" front page (from /fmk, design G): numbered top 3 with margin notes, then everything else by topic.

/** The tagline follows the reader's clock: "a calm morning read" before noon, and so on. */
function partOfDay(hour: number): string {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'late-night';
}

function TopStory({ story, n }: { story: StoryT; n: number }) {
  const color = topicColor(story.topic);
  const link = story.links[0];
  return (
    <article className="py-5 sm:grid sm:grid-cols-[5.5rem_1fr] sm:gap-5">
      <div className="mb-1 flex items-baseline gap-2 text-xs leading-relaxed text-neutral-500 sm:mb-0 sm:block sm:border-r sm:border-neutral-400/50 sm:pr-4 sm:text-right">
        <div className="text-2xl font-bold leading-none sm:text-3xl" style={{ color }}>{n}</div>
        {story.topic !== 'other' && <div className="font-semibold sm:mt-1" style={{ color }}>{TOPIC_LABEL[story.topic] ?? 'Other'}</div>}
        {readLabel(story) && <div>{readLabel(story)}</div>}
        {link && <div className="truncate sm:whitespace-normal">{link.sourceTitle}{story.links.length > 1 ? ` +${story.links.length - 1}` : ''}</div>}
      </div>
      <div>
        <h2 className="text-xl font-semibold leading-snug">
          <PlayBadge story={story} />
          {link ? <a href={link.url} target="_blank" rel="noreferrer" className="hover:underline">{story.title}</a> : story.title}
        </h2>
        {story.summary && <p className="mt-1.5 text-[1.0625rem] leading-relaxed text-neutral-600 dark:text-neutral-300">{story.summary}</p>}
        <ModelDetails story={story} />
        <Actions story={story} />
      </div>
    </article>
  );
}

export function MoreItem({ story }: { story: StoryT }) {
  const link = story.links[0];
  return (
    <li className="py-1.5">
      <PlayBadge story={story} />
      {link ? <a href={link.url} target="_blank" rel="noreferrer" className="font-semibold leading-snug hover:underline">{story.title}</a> : <span className="font-semibold">{story.title}</span>}
      <div className="mt-0.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs text-neutral-500">
        <span>{[story.repeat?.update ? 'Update' : null, link?.sourceTitle, readLabel(story)].filter(Boolean).join(' · ')}</span>
        <FavoriteButton storyKey={story.key} />
      </div>
    </li>
  );
}

type Group = { key: string; label: string; color: string; stories: StoryT[] };

/** Topic columns at the current width, matching Tailwind's breakpoints: 1 on phones, 2 from sm, 3 from lg. */
function useColumns() {
  const get = () => (typeof matchMedia !== 'function' ? 1 : matchMedia('(min-width: 1024px)').matches ? 3 : matchMedia('(min-width: 640px)').matches ? 2 : 1);
  const [n, setN] = useState(get);
  useEffect(() => {
    const onResize = () => setN(get());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return n;
}

/** Deal topics, in order, onto whichever column is shortest so far, so the next topic fills the gap under a short one. */
function pack(groups: Group[], n: number): Group[][] {
  const cols = Array.from({ length: n }, () => ({ height: 0, groups: [] as Group[] }));
  for (const g of groups) {
    const col = cols.reduce((a, b) => (b.height < a.height ? b : a));
    col.groups.push(g);
    col.height += g.stories.length + 2; // a story is about one unit tall; a heading plus the gap above it, about two
  }
  return cols.map((c) => c.groups);
}

/** One topic's stories. On phones the list starts collapsed behind its heading, so the page stays short. */
function TopicGroup({ g, collapsible }: { g: Group; collapsible: boolean }) {
  const heading = <>{g.label} · {g.stories.length}</>;
  const list = <ul>{g.stories.map((s) => <MoreItem key={s.key} story={s} />)}</ul>;
  const head = 'border-b pb-1 text-xs font-semibold uppercase tracking-wider';
  if (!collapsible) return <div><h3 className={head} style={{ color: g.color, borderColor: g.color }}>{heading}</h3>{list}</div>;
  return (
    <details className="group">
      <summary className={`${head} flex list-none items-center justify-between py-3 [&::-webkit-details-marker]:hidden`} style={{ color: g.color, borderColor: g.color }}>
        <h3>{heading}</h3>
        <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6l4 4 4-4" /></svg>
      </summary>
      {list}
    </details>
  );
}

// `date` set: an archived day (#/d/:date). Unset: the latest published scrub.
export function Today({ date }: { date?: string }) {
  const store = useStore();
  const { state } = store;
  const columns = useColumns();
  const { latest, shown, scrub, missing, error } = useDay(date);
  const end = useRef<HTMLParagraphElement>(null);
  // Reading counts toward the streak only on the latest scrub (step 26).
  const isToday = !date && !!shown;

  // "Less like this" applies from the next visit: re-ranking at once would pull the story out from under the reader.
  const frozen = useRef<{ day: string | null; feedback: typeof state.feedback }>({ day: null, feedback: state.feedback });
  if (frozen.current.day !== shown) frozen.current = { day: shown, feedback: state.feedback };
  const ranked = { ...state, feedback: frozen.current.feedback };
  // A day counts as read once it was opened; repeats of stories from those days are hidden or kept out of the top 3.
  const readDays = new Set(state.reads.map((r) => r.date));
  const { top, rest } = scrub ? frontPage(scrub.stories, ranked, readDays) : { top: [], rest: [] };
  const groups: Group[] = TOPIC_ORDER.map((t) => ({ key: t, label: TOPIC_LABEL[t]!, color: topicColor(t), stories: rest.filter((s) => s.topic === t) }));
  const all = [...top, ...rest];
  const total = scrub ? rankAll(scrub.stories, ranked).length : 0;
  const allHref = date ? `#/d/${date}/all` : '#/all';
  const releases = all.filter((s) => s.category === 'model').length;
  const learn = scrub ? learnOf(scrub.learn) : null;
  const streak = shown ? store.streak(shown) : null;

  // Opening today's page counts as reading it, for hiding repeats tomorrow (not for the streak).
  useEffect(() => {
    if (isToday && scrub && shown) store.recordRead(shown, { kind: 'opened' });
    // once per day shown
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isToday, scrub, shown]);

  useEffect(() => {
    const el = end.current;
    if (!isToday || !el || !shown) return;
    let sent = false;
    const io = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting && !sent) { sent = true; store.recordRead(shown, { kind: 'finished' }); io.disconnect(); }
    });
    io.observe(el);
    return () => io.disconnect();
    // store changes on every update; observe once per day shown
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isToday, scrub, shown]);
  // Only stories whose read time is known count toward the day's total.
  const minutes = all.reduce((a, s) => a + (readLabel(s) ? s.readMinutes : 0), 0);
  const day = shown ? new Date(`${shown}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).toLowerCase() : '';

  return (
    <div>
      {!scrub && !error && !missing && latest !== null && <Loading />}
      {error && <p title={error} className="py-10 text-center text-neutral-500">Couldn’t reach the digest. Check your connection and reload.</p>}
      {latest === null && !date && <p className="text-neutral-500">No digest has been published yet. The first one goes out at about 3:30am ET.</p>}
      {missing && shown && <p className="py-10 text-center text-neutral-500">No digest for {new Date(`${shown}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}. <a href="#/archive" className="underline underline-offset-2">See the archive</a></p>}
      {scrub && (
        <>
          <header className="border-b border-neutral-400 pb-3 text-center">
            <h1 className="inline-flex items-center gap-3 text-4xl font-semibold tracking-tight"><img src="favicon.svg" alt="" className="h-[0.8em] w-[0.8em]" />The Daily Diff</h1>
            <p className="mt-1 text-sm text-neutral-500">
              {[`a calm ${partOfDay(new Date().getHours())} read`, day, `${all.length} ${all.length === 1 ? 'story' : 'stories'}`, ...(releases ? [`${releases} model ${releases === 1 ? 'release' : 'releases'}`] : []), ...(minutes ? [`${minutes} min`] : [])].map((part, i) => (
                <span key={i}>{i > 0 && ' · '}<span className="whitespace-nowrap">{part}</span></span>
              ))}
            </p>
            {isToday && streak && streak.current > 0 && <p className="mt-1 text-xs text-neutral-500">{streakText(streak)}{streak.readToday ? ' · read today ✓' : ''}</p>}
          </header>
          {all.length === 0 && <p className="py-10 text-center text-neutral-500">Quiet day — nothing above your relevance threshold in the packs you follow.</p>}
          {top.length > 0 && <div className="divide-y divide-neutral-200 dark:divide-neutral-800">{top.map((s, i) => <TopStory key={s.key} story={s} n={i + 1} />)}</div>}
          {groups.some((g) => g.stories.length) && (
            <section className="mt-6 border-t border-neutral-400 pt-4">
              <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-neutral-500">More by topic</h2>
              <div className="mt-3 flex gap-8">
                {pack(groups.filter((g) => g.stories.length), columns).map((col, i) => (
                  <div key={i} className={`min-w-0 flex-1 ${columns === 1 ? '' : 'space-y-6'}`}>
                    {col.map((g) => <TopicGroup key={g.key} g={g} collapsible={columns === 1} />)}
                  </div>
                ))}
              </div>
            </section>
          )}
          {total > all.length && (
            <p className="mt-6 text-center text-sm"><a href={allHref} className="text-neutral-500 underline-offset-4 hover:text-neutral-900 hover:underline dark:hover:text-neutral-100">Browse all {total} stories in your packs →</a></p>
          )}
          {learn && <LearnSection learn={learn} />}
          {learn?.concept.quiz?.length ? <FinishLine quiz={learn.concept.quiz} concept={learn.concept.title} record={isToday && shown ? (b) => store.recordRead(shown, b) : null} streak={streak} /> : null}
          {all.length > 0 && <p ref={end} className="mt-10 text-center text-sm italic text-neutral-500">That’s all. Go make something.</p>}
        </>
      )}
    </div>
  );
}
