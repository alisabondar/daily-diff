# Plan issues

## Open

- **2026-11-18, step 32 (decided by Claude while running Phase 8 on the human's instruction):** `PublishedStory` carries `links: { url, sourceId, sourceTitle, discussionUrl, mediaUrl }[]` in place of `url` and `sourceTitles`. The existing StoryCard renders every link, plus 💬 and 🎧, so a single URL would lose them. No private field is added. `readMinutes` is now exported from `src/server/stories.ts` and reused.
- **2026-11-18, before step 34 (Claude's call):** every scrub seeds a fresh database, so SQLite source ids depend on seeding order, and adding a pack source would shift them and corrupt users' `disabled_sources`. Published stories, links and `catalog_sources` therefore use `sourceKey(feedUrl)`, a 16-hex sha256, and `user_settings.disabled_sources` is `text[]`. The step 32 tests were updated for this spec change, not to make them pass. The migrations were edited in place because they had never been deployed.
- **2026-11-18, step 36 (Claude's call, under the approved Phase 8 rule-7 amendment):**
  - `tests/invariants.test.ts` used to forbid `import.meta.env` anywhere in `src/web`. It now allows exactly `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and `VITE_GITHUB_REPO`, read only in `src/web/data/public-env.ts`.
  - It also adds a check that no service-role or secret-key name appears in `src/web`.
  - This narrows the rule; it doesn't remove it.
- **2026-11-18, step 36 data shapes (Claude's call):**
  - The streak syncs as `reads(user_id, date, finished_at, quiz_correct, quiz_total)`, computed by the existing pure `computeStreak`, instead of a `streaks` row. Merging read dates as a union is exact; merging two streak counters isn't.
  - `feedback` copies the story's `topic` and `source_key`, so "Less like this" still down-ranks on later days.
  - Section enums moved to `src/shared/enums.ts` and the published types to `src/shared/published.ts`, so the browser imports them without Drizzle or `node:crypto`. `schema.ts` and `publish-shape.ts` re-export them.
  - Day caching is a `cachedDays(reader, storage)` wrapper over a `DayReader` interface; that's testable without a fake Supabase client.

## Phase 8 follow-up (user-approved, 2026-11-18): more sources, topic-based pack defaults, front-page cap

- **Sources:** 10 feeds added, each verified live first. Security gets The Hacker News, Google Project Zero and PortSwigger Research. Two new packs start off: Research (Google Research, Sebastian Raschka, BAIR) and Infra & Data (AWS Architecture, Kubernetes, Postgres Weekly, Fly.io). Anthropic News has no RSS feed (404), and the Hugging Face Daily Papers RSS feed needs a login (401), so neither was added.
- **Pack topics:** packs carry `topics`. On onboarding's Packs step, the app pre-ticks the packs on the topics the user picked, plus default-on packs that have no topic. With no topics picked, it falls back to `defaultEnabled`. Once the user ticks a pack themselves, the topic picks stop changing the selection.
- **Front page cap:** the front page shows at most `FRONT_PAGE_MAX` = 30 stories at or above the threshold. `#/all` (and `#/d/:date/all`) lists every story in the user's packs, ranked and grouped by topic, ignoring the threshold.

## Settings redesign (user-approved, 2026-11-23): grouped rows and a named front-page filter

- **Layout:** Settings now uses grouped boxes, like Linear's preferences. The groups are Sync, Interests (Topics, Keywords), Front page (Highlights, Filter) and Less like this.
- **Filter levels:** Off, Light, Balanced and Strict set `relevanceThreshold` to 0, 3, 5 and 7. The stored field is still the 0–10 integer and ranking is unchanged. A saved value between two levels keeps working, and the control highlights the highest level at or below it. Values 1, 2, 4, 6 and 8–10 can no longer be picked from the UI.
- **Tagline:** "a calm morning read" follows the browser's local hour: morning, afternoon, evening or late-night.

## Front page and mobile polish (user-requested, 2026-11-24)

- "More by topic" places each topic in the shortest column so far, instead of a strict grid row. On phones each topic starts collapsed behind its heading.
- Videos and podcasts get a "▶ Video" / "▶ Podcast" pill before the title, replacing the separate "▶ Watch" / "Listen" actions. A podcast must be an audio file: feeds also attach images as enclosures, which used to show a bogus "Listen" link.
- The streak line shows only once a streak exists ("Start a streak today" is gone).
- Phones get a one-step larger type scale (body 17px, captions 13px), and onboarding drops its box on phones.

## Scheduled scrub never runs: GitHub fires the cron hours late (resolved 2026-12-01)

- `scrub.yml` is scheduled for 09:17 and 10:17 UTC, and `scrub --scheduled` publishes only between 05:00 and 06:59 America/New_York.
- On 11-24, 11-25 and 11-26 GitHub started those runs between 18:59 and 20:41 UTC, about 10 hours late. Every run logged "Not 05:00–06:59 in America/New_York; skipping." So nothing has published since the manual run on 11-24.
- Proposed fix: a scheduled run publishes any time from 05:00 ET until the end of the ET day, as long as today isn't published yet. `alreadyPublished` already makes a second run skip. Approved and done 2026-12-01: `isScrubHour` is now true from 05:00 to 23:59 ET, with updated tests, build plan, README and workflow comment.

## Hosting on Vercel (user-requested, 2026-12-01)

- The site is built for Vercel (`vercel.json`), with Pages kept as the free option for forks. Both builds run `scripts/check-bundle.sh`, so the "no secret in the bundle" invariant holds on either host.
- `import-local` damaged hosted data. The local app's Nov 27 digest had 464 unscored stories. Importing it published them as the newest day, and because `scrub_stories` is keyed by story key alone, about 69 stories moved out of Nov 24 into it. Cleaning this up needs a delete in the hosted database. Open: `import-local` should skip digests whose stories are unscored.

## Read time showed "1 min" on nearly every story (fixed 2026-12-02)

- Cause: `readMinutes` counted words in the stored feed text. That text was capped at 6,000 characters and often just a teaser, because RSS parsing read the `description` and ignored `content:encoded`. HN link posts carry no text at all. So almost everything hit the 1-minute floor.
- Fix: RSS prefers `content:encoded`, and stored content is capped at 60,000 characters. Prompts still take their own 6,000/8,000-character slices, so LLM cost is unchanged. `readMinutes` returns 0 (unknown) under 100 words. The site shows a read time only from 2 minutes up and never on videos or podcasts, so data published before the fix stops showing "1 min".
- `tests/api.test.ts` now expects 0 for its one-line fixture post, which was `>= 1` under the old rule.
- `import-local` now skips a digest that has unscored stories (the cause of the Nov 27 problem).

## Scheduled scrub skipped 2026-12-02: GitHub fired the cron early (fixed 2026-12-02)

- Both morning runs started early, at 06:55 and 08:03 UTC (01:55 and 03:03 ET). Both logged "Before 05:00 in America/New_York; skipping." By 20:00 UTC the 15:17 backup still hadn't started, so 12-02 never published.
- Fix: `scrub.yml` now runs hourly at :17 from 09:17 to 23:17 UTC. The first run after 05:00 ET publishes. `alreadyPublished` makes the rest exit in about a minute, which is free on a public repo.

## Front-page tagline said "N stories since Friday" (fixed 2026-12-02)

- The tagline took its weekday from `windowStart`. A catch-up digest keeps its whole window, so after the 11-28→12-01 catch-up it read "since Friday". Missed days are clamped to midnight in `writeMissedDay`; the catch-up itself isn't.
- Changed to "N stories", per the user. On a normal day "since yesterday" added nothing.

## CI (user-requested, 2026-12-02)

- New `.github/workflows/ci.yml` runs on every push and pull request. One job runs typecheck and `npm test`. A second job starts local Supabase in Docker, without the services the tests don't use, and runs `db:rls` and `db:sync`.

## Second scrub trigger from Supabase pg_cron (user-requested, 2026-12-02)

- Migration `20261202000001_scrub_trigger.sql` enables `pg_cron` and `pg_net`. It adds `private.dispatch_scrub()`, which site roles can't call, and schedules it for 10:30 and 13:30 UTC.
- The function reads a fine-grained GitHub token (this repo, Actions read/write) and `owner/repo` from Vault. It POSTs a workflow dispatch with `inputs.scheduled = 'true'`. Without the secrets it does nothing.
- `scrub.yml` gained a boolean `scheduled` input. A dispatch with it set runs `scrub --scheduled`, so it skips when today is already published. A plain manual run still always scrubs.
- Security: the token stays in Vault and never reaches the repo or logs. Per the Supabase docs, pg_net briefly holds the decrypted header in `net.http_request_queue` until the request is sent. Only database login roles can read that table, not the site's roles.
- `rls.sql` checks that anon and authenticated can't call the function, that it sends nothing without secrets, and that the job is scheduled. A manual local run with a fake token got GitHub's 401 "Bad credentials", so the request shape reaches the API.

## Scrub moved earlier: 03:00 ET floor, triggers from 03:17/03:30 ET (user-requested, 2026-12-02)

- The user wants the digest out well before readers wake up ("if we don't have the news by 8:30 that's an epic fail"). The 05:00 floor existed only to line up with the 5am cron. The window is always "since the last published scrub", so an earlier start just moves where each day's window ends.
- `isScrubHour` is now true from 03:00 to 23:59 ET; the schedule tests were rewritten for the new requirement. GitHub cron is now `17 7-23 * * *`. The pg_cron trigger is `30 7-10 * * *` UTC, because pg_cron runs in UTC and four slots cover 03:30–05:30 ET across DST. The first migration had in fact already been pushed to the hosted project, so the new times are in a follow-up migration, `20261203000001_scrub_trigger_earlier.sql`, and the first one is back to what was applied.

## Repeats across days, and media in the top 3 (user-requested, 2026-12-03)

- **Problem:** each scrub starts from an empty database, so stories still in feeds (48-hour grace) or re-covered by other outlets came back as new. Dec 3's top stories repeated Ergo (Dec 1), Gemini 4 Live (Dec 2) and the ML-KEM story (Dec 2). A repeat with the same canonical link also had the same key, so publishing it moved the earlier day's row (the Nov 24 problem).
- **Scrub:** `markRepeats` (`src/scrub/repeats.ts`) runs before each day is published.
  - It reads the last 3 days of published stories (`ScrubStore.recentStories`) and matches shared canonical links first.
  - One fast-tier call (task `repeats`) links same-event coverage to the earlier story and says whether it's a material update.
  - A model failure is logged and the day publishes with the link matches only.
  - A story whose key was already published gets a new key, sha256 of `key:date`, and learn items follow it.
- **Published field:** `repeat: { key, date, update } | null`, stored by migration `20261203000002_story_repeats.sql` as `repeat_of`, `repeat_date` and `repeat_update`. It carries no content. `tests/publish-shape.test.ts` STORY_FIELDS now includes it.
- **Site:** `frontPage` (`src/web/data/rank.ts`) applies three rules:
  - The top 3 are the highest-ranked highlights across all sections. Before, they came in section order, so models, tools and headlines always came before video.
  - For a reader who read the earlier day, a repeat is hidden, and an update stays on the page, labelled "Update", but out of the top 3.
  - A day counts as read once the reader opens today's page. Per the user, 2026-12-03: opening records a `reads` row with no finished time or quiz score, in `src/web/data/reads.ts`. The streak still counts only finished or quizzed days (`streakDays`).
- **Podcasts can be highlights** (the watch section), like videos. The "More holds non-highlight categories" test dropped its podcast case, and a new test covers this.

## Read times removed from the site; "+N" spelled out (user-requested, 2026-12-03)

- Only stories with full article text got a read time, so some stories had one and most didn't. The user chose to remove them everywhere: per-story times and the header total. `readMinutes` is still published, but the site doesn't show it.
- "Simon Willison +6" wasn't readable as a source count. It's now "Simon Willison and 6 more sources" (`sourceLabel` in `StoryCard.tsx`).

## Archive shows each day's top story, your saved stories and a read mark (user-requested, 2026-12-03)

- New view `scrub_top` (migration `20261203000003`, `security_invoker`, select for anon/authenticated): one top story per day, preferring stories that aren't plain repeats. `db:rls` checks that anon can read it and can't write it.
- `archiveRows` (`src/web/data/archive.ts`, tested) builds each row: the top story with a topic-color dot and a ▶ label for media, a ★ if you saved it, your other saved stories from that day, and "✓ read" if you opened the day.

## A one-item story takes its item's own title (bug fix, 2026-12-04)

- On 2026-12-04 the site showed "Qwen 4 Hugging Face release" linking to the Molmo 3 post. In the Hugging Face feed, Molmo 3 is the entry right after Qwen 4, so the grouping model most likely repeated the Qwen story and wrote the next id along. The run kept no model output, so this can't be confirmed exactly.
- S3's check (`src/pipeline/s3-group.ts`) dropped bad and repeated ids but always kept the model's headline. Now a story left with one item uses that item's own title. Multi-item stories keep the model's headline.
- Cost: single-item stories no longer get the model's neutral rewording of the feed title.
- The post-validation test in `tests/s3.test.ts` expected "B again plus C" to keep its headline after losing B; it now expects C's own title. A new test reproduces the Qwen/Molmo case.

## Pages wait for their data before drawing (user-requested, 2026-12-04)

- Pages drew partial content and then redrew. A signed-in reader's settings, saved stories and reads synced after the first paint, so Today could re-rank and Settings flipped from "Sign in" to the account. Archive drew dates, then filled in top and saved stories. Sources was blank, then full. Settings added its "N of M pass" line late.
- `Account.ready` (`src/web/data/account.tsx`) is false until the saved session is read and, if signed in, the first sync has settled (success or error). `Shell` shows `<Loading />` until then.
- Archive waits for dates, top stories and saved stories. Sources and Settings show `<Loading />` until their data arrives. The loader already fades in after 200ms, so fast loads show no flash.

## Published stories no longer move between days; show homepages aren't repeat matches (bug fix, 2026-12-04)

- **Moved rows.** `scrub_stories` is keyed by `key` alone, so publishing a key that already exists moves its row to the new day. The 2026-12-03 re-key only covered keys from the 3-day lookback. A week's audit found learn items on 12-01 and 12-02 pointing at stories that now sit on 12-03. Nov 28–30 have one story each, likely for the same reason.
  - New `ScrubStore.publishedKeys(keys, date)`: which keys already exist on another day, at any distance. Supabase queries in chunks of 100.
  - `markRepeats` re-keys those too, without marking them as repeats.
  - The test `MemoryStore` now keeps keys unique across days, like the real table.
- **False repeats.** WSJ Tech News Briefing and Hard Fork link every episode to the show's homepage, so 12-04's Jensen Huang story matched 12-03's hybrid-cars story. Links equal to a catalog source's own `url` no longer count as a shared link. The model check still runs for those stories.
- **Not done:**
  - Product Hunt `/products/<name>` pages can still match a different launch of the same product.
  - The rows already moved haven't been repaired; their original days weren't recorded.

## Grouping ids the model can't miscount; summaries about the source are trimmed (hardening, 2026-12-04)

- **Grouping ids.** On 12-04, a run of headline stories each took the next item's link, as if the model counted on from consecutive ids instead of copying them.
  - S3 now shows the model ids that aren't consecutive (`promptId`: `1000 + (i·7919 mod 9000)`, unique and never one apart within a 500-item chunk) and maps them back.
  - A miscounted id names no item and is dropped, so the item becomes its own story under its own title.
  - The two s3 tests that gave the fake database ids now read ids from the prompt; a new test covers a miscount.
- **Summaries.** About 12 of 145 summaries from this week had a sentence about the material instead of the news, e.g. "in the excerpt provided", "the linked source is", "I haven't verified". One (Kent Beck, 12-03) was cut off mid-sentence.
  - `cleanSummary` (in `s6-summarize.ts`) keeps only complete sentences that don't talk about the source; a summary with nothing left becomes null.
  - The summarize prompt now says to write about the news, not the text given.
  - Run over this week's 145 live summaries, it trims 10 to their news sentences and drops 2.
  - Placeholder summaries in the s6 and scrub-mode tests ("s", "yes", "ok") are now full sentences.

## Archive starts 2026-12-01 (user-requested, 2026-12-04)

- The hosted database holds test runs from November: Nov 3–24 with 50–250 unranked stories a day, and Nov 28–30 with one story each.
- `ARCHIVE_FROM` in `src/web/data/supabase.ts` keeps those days out of the archive list, the top stories, search and direct day links. Nothing is deleted.
- Saved stories from those days still load by key. A reader who already opened one of those days may still have it cached in the browser.

## Categories held to what the items are (bug fix, 2026-12-04)

- From 12-01 to 12-04 the model got some categories wrong:
  - A Senate hearing story with ten news links and one podcast was labelled podcast.
  - News stories with a clip attached (Anthropic's lattice research, OpenAI and AWS) were labelled video.
  - All 16 Product Hunt launches on 12-02 were labelled headline, because Product Hunt is a `news` source.
- `guardCategory` (`s4-score.ts`) checks the model's category against the items:
  - An item is audio if its source is a podcast or its enclosure is an audio file. Blogs like Latent Space publish episodes this way.
  - An item is video if its source is a video source or it links to YouTube or Vimeo.
  - When every item (besides community discussions) is audio or video, the story is media. The model chooses video or podcast.
  - A mix of media and other items isn't media; it falls back to the first other item's source category.
  - Product Hunt stories are tools.
  - With no media items at all, the model's call stands. "Podcast" posts without an audio file can't be told apart from articles.
- Run over 668 stories from 12-01 to 12-04, it would change 26: 16 Product Hunt stories become tools, 5 mixed stories lose the media label, and 5 blog-hosted episodes become podcasts.
- **Split stories: no change.** Each day has fewer than 500 items, so S3 groups the whole day in one call. Most "splits" are separate pieces about the same news (a podcast, an analysis, a benchmarks write-up), which the grouping rules keep apart on purpose. A second merge pass would cost a call a day and could over-merge, which already happened on 12-03.
