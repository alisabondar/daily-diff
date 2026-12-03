# Daily Diff — Build Plan

This is the implementation contract for the coding agent. **`docs/daily-diff-architecture.md` explains *why*; this file specifies *exactly what* to build and in what order.** Where the two differ, this file wins. Any intentional difference is marked **[Δ]** with a reason.

---

## Part A — Rules of engagement

1. **Do the steps in order.** Don't start step N+1 until every **Verify** item in step N passes. Each step gets one commit: `step N: <title>`. For steps marked **[TDD]**, follow rule 9.
2. **Always-green baseline.** After every step, `npm run typecheck` and `npm test` must pass, plus any step-specific checks.
3. **Use only the dependencies in §B.2.** If you think you need another package, stop and ask the human.
4. **Build nothing the plan doesn't ask for.** That means no extra features, config options, abstractions, logging frameworks, UI libraries, or "nice to haves".
5. **When the plan is wrong or ambiguous, stop.** Write the issue to `docs/plan-issues.md` (the step, what's unclear, the options, and your recommendation), then ask the human. Don't guess.
   - *The one exception:* if an installed library's API differs from what the plan names (a renamed function, say) and the behavior stays identical, adapt it and log a one-line note in `docs/plan-issues.md` under "Mechanical adaptations".
6. **Look up facts.** Model IDs, feed URLs, and library APIs come from current official docs or live checks. Never write them from memory.
7. **Security invariants, which must never be broken:**
   - The server binds to `127.0.0.1` only.
   - API keys never appear in API responses, logs, error messages, or the frontend bundle.
   - No telemetry and no analytics. The only outbound network calls are to configured feeds, `hn.algolia.com`, `reddit.com` (best-effort), URLs the user pastes into feed discovery (step 14, including YouTube channel pages), GitHub READMEs/docs pages for quick starts (step 11), and the configured LLM provider.
   - Any URL chosen by the LLM (`docsUrl`) must be `https:`, and its host must not be `localhost`, `*.local`, a loopback address, or a private or link-local IP literal (`127.*`, `10.*`, `172.16–31.*`, `192.168.*`, `169.254.*`, `::1`, `fc00::/7`). Implement this as `isSafePublicUrl()` in `src/sources/text.ts`.
   - Before any error message is stored or returned, replace every occurrence of the active API key with `[redacted]`.
8. **Testability conventions, used everywhere:**
   - Anything that touches the network takes an injected `fetchFn: typeof fetch` parameter, defaulting to global `fetch`. Tests pass fakes and never hit the network.
   - Anything that calls an LLM goes through the `Llm` interface (§B.5). Tests use `FakeLlm`.
   - Anything that needs "now" takes an injected `now: () => Date`.
   - The data directory comes from `DAILY_DIFF_HOME` (default `~/.daily-diff`). Each test uses a fresh temp dir.

9. **Test-driven development for the backend.** This applies to every step marked **[TDD]**: steps 1–14, plus the `markdown.ts` parser in step 16. The rest of the UI (steps 15–21) and the packaging in step 22 rely on manual checks and are **not** TDD.
   1. **Stub.** Create the step's modules, exporting the signatures from the spec, with bodies that `throw new Error('not implemented')`. That way the tests compile and fail for the right reason. If a fixture or test helper is needed, write it now as well.
   2. **Red.** Write every test listed under **Tests (write first)**. Run `npm test`. Each new test must **fail on an assertion or on the `not implemented` error**. Failing because of a compile error, a bad import, or a typo doesn't count; fix the test and run again. If a new test passes before the implementation exists, it's testing nothing: rewrite it.
   3. **Green.** Write the **minimum** code that makes the tests pass, following the step's **Spec**. Don't add behavior that no test or spec line requires.
   4. **Refactor.** Clean up names and duplication while keeping everything green. Then run the full baseline (`npm run typecheck && npm test`) and the step's other **Verify** items.
   5. **Prove it.** In the step report and the commit body, list the new tests and give a one-line summary of the red run (for example, "red: 9 failed / 0 passed, all on assertions or not-implemented"), then the green run.
   - **Spec lines without a listed test.** If a spec line in a [TDD] step describes behavior that no listed test covers, write a test for it as well during the red phase. The listed tests are the minimum, not the whole set. This isn't scope creep: it tests behavior the spec already requires. It doesn't permit adding new behavior.

---

## Part B — Fixed contracts

### B.0 Deliberate deviations from the architecture doc [Δ]

| Architecture says | This plan does | Why |
|---|---|---|
| `learn_history` table | Derived from `learn_items ⋈ digests` | Fully derivable, so one less table to keep in sync |
| `items_fts` over items and stories | `stories_fts` over stories only | The UI only displays and favorites stories |
| Favorites on "item/story" | Favorites on stories only | Stories are the unit the UI displays |
| Digest kind "daily / catch-up / raw" | `kind: daily\|catchup` plus `isRaw` boolean | A catch-up digest can also be raw, so these are two separate attributes |
| "Always back up" before migrations | Back up whenever the app version changes | Migrations only ship with new versions, so this covers every migration without copying the DB on every launch |
| "One composition pass" with the strong model | Call A (plus at most 1 retry) and Call B | The quick start has to be written from fetched docs, which requires a second call |
| "Watch: 1–2 items" | `watch` holds 0–2 items | Some days have no relevant video |
| Re-run any single stage | `scripts/rerun-stage.ts` (dev script, step 12), not a CLI flag | Prompt tuning is a developer task, so the user-facing CLI stays minimal |
| Localhost-only binding | Docker exception via `DAILY_DIFF_HOST` (step 22) | A container can't port-map a loopback-bound server |

### B.1 Runtime and project shape

- Node **≥ 20**. ESM only (`"type": "module"`). TypeScript `strict: true`.
- One npm package called `daily-diff`, MIT license, with `bin: { "daily-diff": "dist/cli.js" }`.
- The server is compiled with `tsc` to `dist/`. The web app is built with Vite to `dist/web/`, and the server serves it as static files.
- Default port is **4242**, overridable with `--port <n>`. On start the CLI prints `Daily Diff running at http://127.0.0.1:<port>`. It does not open a browser.

### B.2 Dependency allowlist

Install the current stable versions and commit the lockfile.

| Runtime | Purpose |
|---|---|
| `hono`, `@hono/node-server` | HTTP server and static file serving |
| `better-sqlite3`, `drizzle-orm` | Database |
| `rss-parser` | RSS and Atom parsing, including podcast enclosures and YouTube Atom |
| `zod` | Schemas for LLM output and API input |
| `ai`, `@ai-sdk/anthropic`, `@ai-sdk/openai`, `@ai-sdk/google`, `@ai-sdk/openai-compatible` | LLM providers. OpenRouter and Ollama both go through `openai-compatible` |
| `react`, `react-dom` | Web UI |
| `@supabase/supabase-js` | Hosted app data and auth (added 2026-11-17, Phase 8) |

| Dev | Purpose |
|---|---|
| `typescript`, `tsx`, `vitest`, `drizzle-kit` | Build, run, test, migrations |
| `vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite` | Web build and styling |
| `@types/node`, `@types/better-sqlite3`, `@types/react`, `@types/react-dom` | Types |
| `supabase` (CLI) | Local Supabase stack and migrations (added 2026-11-17, Phase 8) |

Not allowed: a router library, UI component kits, state libraries, HTML parsers, date libraries, loggers, or `open`.

### B.3 Directory layout

```
daily-diff/
  CLAUDE.md
  package.json  tsconfig.json  tsconfig.web.json  vite.config.ts  vitest.config.ts  drizzle.config.ts
  Dockerfile  README.md  CONTRIBUTING.md  LICENSE
  drizzle/                     # generated SQL migrations (committed)
  docs/daily-diff-architecture.md  docs/build-plan.md  docs/plan-issues.md  docs/acceptance.md
  scripts/verify-packs.ts  scripts/dev.mjs  scripts/seed-demo.ts  scripts/rerun-stage.ts
  src/
    cli.ts                     # entry: parse args → startup → serve
    startup.ts                 # dirs, backup, migrate, config, server, ensureToday
    paths.ts                   # DAILY_DIFF_HOME resolution
    config.ts                  # load/save config.json (0600)
    time.ts                    # localDate(now), window math
    db/
      schema.ts  client.ts  migrate.ts  backup.ts  fts.sql
    packs/
      ai-news.json  tools.json  headlines.json  engineering.json
      community.json  podcasts.json  youtube.json  security.json
      books.json               # concept pool (not feeds; excluded from loadPacks)
      index.ts                 # load + validate packs, seed sources
      VERIFY.md
    sources/
      normalize.ts             # canonicalUrl()
      rss.ts                   # fetchRss()
      hn.ts                    # fetchHn(), hnComments(), hnSearchByUrl()
      reddit.ts                # redditComments() best-effort
      discover.ts              # discoverFeed()
      text.ts                  # stripHtml(), truncate()
    llm/
      types.ts                 # Llm interface, LlmError
      ai-sdk.ts                # real implementation
      fake.ts                  # FakeLlm for tests
      retry.ts
      providers.ts             # provider → model factory, env var names
    pipeline/
      run.ts                   # orchestrator: ensureToday(), resume, lock, fallback
      progress.ts              # in-memory progress state
      s1-fetch.ts  s2-store.ts  s3-group.ts  s4-score.ts
      s5-enrich.ts s6-summarize.ts s7-compose.ts s8-save.ts
      raw.ts                   # raw-digest fallback
    prompts/
      group.ts score.ts summarize.ts compose.ts quickstart.ts
    server/
      app.ts                   # Hono app, exports type AppType
      routes/*.ts
    web/
      index.html  main.tsx  App.tsx  api.ts  styles.css
      pages/Today.tsx Archive.tsx Favorites.tsx Sources.tsx Settings.tsx Onboarding.tsx
      components/StoryCard.tsx FavoriteButton.tsx ProgressStrip.tsx Banner.tsx LearnSection.tsx Markdown.tsx
      components/markdown.ts   # pure parseMarkdown() → AST (unit-tested)
  tests/
    fixtures/feeds/*.xml  fixtures/hn/*.json  fixtures/html/*.html
    fixtures/llm/handlers.ts   # FakeLlm handlers shared by tests and seed-demo
    *.test.ts
```

### B.4 Shared enums (`src/db/schema.ts`, exported as TS unions and Zod enums)

```ts
SourceType   = 'news' | 'podcast' | 'video' | 'blog' | 'community'
SourceKind   = 'rss' | 'hn'
Category     = 'model' | 'tool' | 'headline' | 'video' | 'long-read' | 'podcast'
HighlightSection = 'models' | 'tools' | 'headlines' | 'watch'
MoreSection  = 'long-reads' | 'podcasts' | 'videos' | 'other'
DigestKind   = 'daily' | 'catchup'
DigestStatus = 'running' | 'done' | 'failed'
LearnType    = 'concept' | 'quickstart'
ErrorCode    = 'auth' | 'llm' | 'unknown'
```

**Category → section mapping:**

- Highlights may only contain `model→models`, `tool→tools`, `headline→headlines`, and `video→watch`.
- More uses `long-read→long-reads`, `podcast→podcasts`, and `video→videos`. Everything else goes to `other`.

### B.5 LLM interface (`src/llm/types.ts`)

```ts
export interface LlmUsage { inputTokens: number; outputTokens: number }
export interface Llm {
  /** Returns schema-validated JSON. Throws LlmError. */
  json<T>(opts: {
    tier: 'fast' | 'strong';
    task: 'group' | 'score' | 'summarize' | 'compose' | 'quickstart' | 'ping';
    system: string;
    prompt: string;
    schema: z.ZodType<T>;
  }): Promise<{ data: T; usage: LlmUsage }>;
}
export class LlmError extends Error { code: 'auth' | 'llm'; retryable: boolean }
```

- `ai-sdk.ts` implements this with the AI SDK's structured-output function, `generateObject` or whatever the installed major version names it (the exception in rule 5 applies). It maps HTTP 401, 402 and 403 to `code:'auth', retryable:false`. Every other failure becomes `code:'llm', retryable:true`.
- `retry.ts`: `withRetry(fn)` makes up to **3 attempts** total (the first try plus 2 retries) with 1s and 4s delays. It never retries when `retryable:false`. Delays are injectable so tests run instantly.
- `fake.ts`: `new FakeLlm(handlers: Partial<Record<task, (prompt) => unknown | Error>>)` returns `handler(prompt)`, validated through the schema. It throws if a task has no handler. It records calls in `fake.calls`. Every successful call returns the fixed usage `{ inputTokens: 10, outputTokens: 5 }`.
- `createLlm(config): Llm | null` builds the real implementation from config. It returns null if the provider or models aren't set, or if no key is available for a provider that needs one. Callers build the Llm **per build or per request** from the current config, never once at startup, so settings changes apply immediately.
- `providers.ts`:

| provider | package | key env var | notes |
|---|---|---|---|
| `anthropic` | `@ai-sdk/anthropic` | `ANTHROPIC_API_KEY` | |
| `openai` | `@ai-sdk/openai` | `OPENAI_API_KEY` | |
| `google` | `@ai-sdk/google` | `GOOGLE_GENERATIVE_AI_API_KEY` | |
| `openrouter` | `@ai-sdk/openai-compatible` | `OPENROUTER_API_KEY` | baseURL `https://openrouter.ai/api/v1` |
| `ollama` | `@ai-sdk/openai-compatible` | none | baseURL from config, default `http://localhost:11434/v1` |

Key resolution order: the env var first, then `config.apiKey`. `keySource` is reported as `'env' | 'config' | 'none'`.
Also export `SUGGESTED_MODELS: Record<provider, { fast: string; strong: string }>`. **Fill these in from each provider's current docs at build time, and cite the doc URL in a comment.** For ollama, suggest a commonly available local model and say so in the UI.

### B.6 Config (`~/.daily-diff/config.json`, written with mode `0o600`)

```ts
const Config = z.object({
  onboarded: z.boolean().default(false),
  provider: z.enum(['anthropic','openai','google','openrouter','ollama']).optional(),
  fastModel: z.string().optional(),
  strongModel: z.string().optional(),
  apiKey: z.string().optional(),          // only if not from env
  baseUrl: z.string().optional(),         // ollama only
  profile: z.string().default(''),
  highlightsCap: z.number().int().min(4).max(20).default(10),
  relevanceThreshold: z.number().int().min(0).max(10).default(5),
  lastRunVersion: z.string().optional(),
});
```

A missing or invalid file falls back to the defaults. Invalid files are renamed to `config.json.bad-<timestamp>` and are never silently overwritten.

### B.7 Database schema (`src/db/schema.ts`, Drizzle sqlite-core)

Timestamps are integer milliseconds. Booleans are integers in `{mode:'boolean'}`. JSON columns are text in `{mode:'json'}`. **Every foreign key is `ON DELETE CASCADE`** (step 12 relies on this).

```
sources        id pk · kind SourceKind · type SourceType · title text · url text · feedUrl text UNIQUE
               · hnTags text null (kind=hn: 'front_page' | 'show_hn') · pack text null (null=custom)
               · enabled bool default true · lastFetchedAt int null · lastStatus 'ok'|'error' null
               · lastError text null · createdAt int
items          id pk · sourceId fk→sources · url text UNIQUE (canonical) · title text · author text null
               · excerpt text (≤1000 chars, plain text) · content text (≤6000 chars, plain text)
               · mediaUrl text null · discussionUrl text null · hnId int null
               · publishedAt int (fallback fetchedAt) · fetchedAt int
digests        id pk · date text UNIQUE ('YYYY-MM-DD' local) · kind DigestKind · windowStart int · windowEnd int
               · status DigestStatus · stage int default 0 (last completed stage, 0–8)
               · isRaw bool default false · errorCode ErrorCode null · errorMessage text null
               · failedSourceIds json number[] default [] · inputTokens int default 0
               · outputTokens int default 0 · durationMs int null · createdAt int · completedAt int null
stories        id pk · digestId fk · title text · category Category null · score int null
               · summary text null · stats json {label,value,sourceUrl}[] null
               · pros json string[] null · cons json string[] null · community text null
story_items    storyId fk · itemId fk · PK(storyId,itemId)
digest_entries digestId fk · storyId fk · tab 'highlights'|'more' · section text · position int
               · PK(digestId,storyId)
learn_items    id pk · digestId fk · type LearnType · conceptKey text null (concept only, kebab-case)
               · title text · bodyMd text · quiz json {q,choices[4],answerIndex}[] null
               · relatedStoryId fk null · sourceRef text (book title or URL)
favorites      storyId pk fk · createdAt int
favorite_tags  storyId fk · tag text (lowercase, trimmed, 1–32 chars) · PK(storyId,tag)
feedback       id pk · storyId fk · kind 'less_like_this' · createdAt int
```

**[Δ] There is no `learn_history` table.** The 30-day no-repeat check queries `learn_items ⋈ digests`, since the history is fully derivable from them.

**Full-text search (`src/db/fts.sql`, appended as a custom drizzle-kit migration):** create `stories_fts` as an FTS5 table over `title`, `summary`, with `content='stories', content_rowid='id'`, plus insert, update and delete triggers that keep it in sync. Search covers stories, which are the units the UI shows.

### B.8 Pack file format (`src/packs/*.json`, validated with Zod at load)

```json
{ "id": "ai-news", "name": "AI News", "emoji": "🧠", "defaultEnabled": true,
  "sources": [
    { "title": "Simon Willison", "url": "https://simonwillison.net", "feedUrl": "...",
      "kind": "rss", "type": "blog", "defaultEnabled": true }
  ] }
```

A source's `defaultEnabled` falls back to the pack's value when it's omitted. For `kind:"hn"`, `feedUrl` is a synthetic unique key such as `hn:front_page`, and `hnTags` is required.

`books.json` uses `[{ "title", "author", "concepts": ["kebab-key: short description", ...] }]`. It's a hand-written pool of well-known concepts per book, about 15 to 25 each. It holds concept *names* only and never book text.

---

## Part C — Steps

Every step lists **Files**, **Spec** and **Verify**. Steps marked **[TDD]** also list **Tests (write first)** above the Spec, in the order you do the work (rule 9). Every test runs with no network access and no API key.

### Phase 1 — Foundation

#### Step 0 — Scaffold
**Files:** `package.json`, `tsconfig.json`, `tsconfig.web.json`, `vite.config.ts`, `vitest.config.ts`, `drizzle.config.ts`, `LICENSE` (MIT), `.gitignore`, `scripts/dev.mjs`, `src/cli.ts` (prints the version only, for now), placeholder `src/web/index.html` and `src/web/main.tsx` (renders "Daily Diff"), `tests/smoke.test.ts`.
**Spec:**
- Scripts: `dev` (`node scripts/dev.mjs`, which uses `child_process.spawn` to run `tsx watch src/cli.ts` and `vite` together with prefixed output, kills both on exit, and has Vite proxy `/api` to 4242), `build` (`tsc -p tsconfig.json && vite build`), `typecheck` (`tsc --noEmit` for both tsconfigs), `test` (`vitest run`), `db:generate` (`drizzle-kit generate`).
- `package.json` `files` is `["dist", "drizzle"]`. A `postbuild` script (inline `node -e`, or `scripts/copy-packs.mjs`) copies `src/packs/*.json` to `dist/packs/`. At runtime, packs load from `dist/packs` relative to the compiled module.
- `tsconfig.json` covers `src/**/*.ts` (excluding `src/web`), `tests/**/*.ts` and `scripts/**/*.ts`. `tsconfig.web.json` covers `src/web/**/*`. Tests import only `.ts` modules (for example `components/markdown.ts`), never `.tsx`.
- Vite root is `src/web` and outputs to `dist/web`.

**Verify:** `npm install && npm run typecheck && npm test && npm run build` succeeds, and `node dist/cli.js` prints the version.

#### Step 1 — Paths, time, config [TDD]
**Files:** `src/paths.ts`, `src/time.ts`, `src/config.ts`, `tests/config.test.ts`, `tests/time.test.ts`.
**Tests (write first):** default config when the file is missing; save then load round-trips; file mode is 0600 (skip on Windows); an invalid file is renamed `.bad-*` and defaults are returned; an env key wins over a config key; `localDate` returns the correct date near midnight for a fixed TZ (`process.env.TZ` set in the test).
**Spec:**
- `paths()` returns `{ home, db, config, backups }` under `DAILY_DIFF_HOME ?? ~/.daily-diff` and creates the directories.
- `localDate(d: Date): string` returns `YYYY-MM-DD` in the system timezone.
- `loadConfig()` and `saveConfig(partial)` follow §B.6 and merge on save. The file mode must be `0o600`.
- `resolveKey(config)` returns `{ key?: string, source: 'env'|'config'|'none' }` using the env var table in §B.5.

**Verify:** baseline.

#### Step 2 — Database, migrations, FTS, backup [TDD]
**Files:** `src/db/schema.ts`, `src/db/client.ts`, `src/db/migrate.ts`, `src/db/backup.ts`, `src/db/fts.sql`, `drizzle/*`, `tests/db.test.ts`.
**Tests (write first):** migrations apply to an empty DB; FTS returns a story by a summary word after insert and stops returning it after delete; a backup is made on a version change, skipped when the version is unchanged, and pruned to 5; inserting an item with a duplicate `url` violates the unique constraint.
**Spec:**
- Schema exactly as in §B.7. Generate the migration with drizzle-kit, then add the FTS migration as a custom migration.
- `openDb(path)` turns on WAL and `foreign_keys = ON`.
- `backupIfUpgrading(paths, currentVersion, config)`: if the DB file exists and `config.lastRunVersion !== currentVersion`, copy the DB to `backups/daily-diff-<lastRunVersion|unknown>-<timestamp>.db` and keep only the newest 5 backups. Return the backup path or null. **Then** run migrations, then save `lastRunVersion`.

**Verify:** baseline.

#### Step 3 — Source packs [TDD]
**Files:** `src/packs/*.json`, `src/packs/index.ts`, `scripts/verify-packs.ts`, `src/packs/VERIFY.md`, `tests/packs.test.ts`.
**Tests (write first):** all packs load and validate; `books.json` is ignored by `loadPacks`; no duplicate feedUrls; seeding twice gives the same row count; a re-seed keeps a manually toggled `enabled`; `setPacks` enables only `defaultEnabled` sources; calling `setPacks` again with the same list leaves per-source toggles alone.
**Spec:**
- Write the packs from the table in §D. `loadPacks()` reads every `src/packs/*.json` **except `books.json`** and validates each one per §B.8. Duplicate `feedUrl`s across packs are an error.
- `seedSources(db)` upserts every pack source keyed by `feedUrl`. On **insert** it sets `enabled = false`. On **update** it refreshes `title`, `url`, `type`, `kind`, `hnTags` and `pack` but **never touches `enabled`**. It's idempotent and never touches custom sources (`pack = null`). Startup calls it on every launch, so new pack sources appear after upgrades.
- `setPacks(db, enabledPackIds)` acts only on packs whose state changes. When a pack changes from disabled to enabled (no source in it enabled → in the list), it enables that pack's sources that have `defaultEnabled`. When a pack changes from enabled to disabled, it disables all of that pack's sources. Packs whose state doesn't change are left alone, so per-source toggles survive.
- `scripts/verify-packs.ts` (**not TDD**: a manual network script run with `npx tsx`): fetches every rss `feedUrl` with a 10s timeout and parses it with `rss-parser`, then prints a table of OK, FAIL and item count. **The agent must run it.** Fix or remove failing feeds, finding the correct official feed URL where one exists, and record the results in `src/packs/VERIFY.md` with the date. Fill in every `FIND` entry from §D or remove it, logging the removal in VERIFY.md.

**Verify:** baseline, plus `npx tsx scripts/verify-packs.ts` shows every remaining feed as OK. Paste its output into VERIFY.md.

### Phase 2 — Ingestion (pipeline stages 1–2)

#### Step 4 — Normalization and fetchers [TDD]
**Files:** `src/sources/normalize.ts`, `text.ts`, `rss.ts`, `hn.ts`, `reddit.ts`, plus fixtures and tests.
**Tests (write first, from fixtures):** an RSS 2.0 blog, an Atom blog, a podcast feed with an enclosure, a YouTube Atom feed, and a Reddit RSS feed all map correctly; the `since` filter works; a timeout produces a rejected promise with a clear message; HN JSON fixtures parse; `canonicalUrl` gets a table of 10 or more cases; `stripHtml` handles entities and scripts; `redditComments` returns null on a 403.
**Spec:**
- `canonicalUrl(u)` lowercases the host, strips `www.`, drops the fragment, removes the `utm_*`, `ref`, `ref_src`, `source`, `fbclid`, `gclid` and `mc_*` query params, sorts the remaining params, removes a trailing `/` except on the root, and forces `https` when the input is `http`.
- `stripHtml(s)` uses regex. It removes tags and script/style blocks, decodes the common entities (`&amp; &lt; &gt; &quot; &#39; &nbsp;` and numeric ones), and collapses whitespace. `truncate(s, n)` cuts on a word boundary and adds `…`.
- `fetchRss(source, since, { fetchFn, timeoutMs=10000 })` returns `RawItem[]`. It maps `link`, `title`, `creator|author`, `contentSnippet|content|summary` (stripped, then truncated to excerpt 1000 and content 6000), `enclosure.url` into `mediaUrl`, and `isoDate|pubDate` into `publishedAt`. It keeps only items with `publishedAt >= since − 48h` or no date. The 48h grace catches feeds that publish late; already-seen URLs are deduplicated in S2. For Reddit feeds it sets `discussionUrl` to the item link.
- `fetchHn(source, since, opts)` calls `GET https://hn.algolia.com/api/v1/search_by_date?tags=<hnTags>&numericFilters=<encodeURIComponent("created_at_i>=<since/1000>,points>=50")>&hitsPerPage=100`. Build the query with `URLSearchParams`. For each hit: `url = hit.url ?? item page`, `discussionUrl = https://news.ycombinator.com/item?id=<objectID>`, `hnId = objectID`.
- `hnComments(hnId, opts)` calls `GET https://hn.algolia.com/api/v1/items/<id>` and takes the first 20 top-level comment texts, stripped, joined with `\n---\n`, truncated to 4000.
- `hnSearchByUrl(url, opts)` calls `GET .../search?query=<url>&restrictSearchableAttributes=url&hitsPerPage=1` and returns the hnId or null.
- `redditComments(permalinkUrl, opts)` calls `GET <url>.json?limit=20&sort=top` with header `User-Agent: daily-diff/<version>` and a 5s timeout. It takes the top-level comment bodies, truncated to 4000 total. It **never throws**: any failure returns null.

**Verify:** baseline.

#### Step 5 — Stages 1–2 and window math [TDD]
**Files:** `src/time.ts` (extend), `src/pipeline/s1-fetch.ts`, `s2-store.ts`, `tests/ingest.test.ts`.
**Tests (write first):** the window logic covers the first run, a normal day, a 3-day gap (catchup), and a 30-day gap (clamped to 7d). With two fixture sources where one fails, there's one success and one failure, `failedSourceIds` is set, and items are stored. Ingesting the same URL from a blog and from HN gives one row whose `discussionUrl` is set. Re-running S1–S2 doesn't duplicate anything. An item already ingested in yesterday's window doesn't appear in today's `windowItems`. Re-running S1 resets `failedSourceIds`.
**Spec:**
- `computeWindow(lastDone: {windowEnd} | null, now)` returns `{ windowStart, windowEnd: now, kind }`. `windowStart` is `lastDone?.windowEnd ?? now − 24h`, clamped so it's no earlier than `now − 7d`. `kind = 'catchup'` if `now − windowStart > 36h`, otherwise `'daily'`.
- **S1** first resets `digest.failedSourceIds = []`, then fetches all enabled sources with concurrency 8 and gives each one a timeout. For each source it updates `lastFetchedAt`, `lastStatus`, `lastError` (the message only), and adds failures to `digest.failedSourceIds`. It returns all `RawItem`s.
- **S2** canonicalizes URLs and inserts items with `ON CONFLICT(url) DO UPDATE SET discussionUrl = COALESCE(items.discussionUrl, excluded.discussionUrl), hnId = COALESCE(items.hnId, excluded.hnId)`. That way the first source wins, but HN and Reddit discussion links are kept.
- S1 and S2 always run together. Both are idempotent, so after a crash in either one, re-run both. Afterwards set `windowEnd = now()` and `stage = 2`.
- **Window membership is "first seen".** `windowItems(db, digest)` returns the items with `fetchedAt` in `[windowStart, windowEnd]`. S2 never updates `fetchedAt` on conflict, so an item appears in exactly one digest, even when it shows up in a feed late.

**Verify:** baseline.

### Phase 3 — LLM and curation (stages 3–8)

#### Step 6 — LLM layer [TDD]
**Files:** `src/llm/*.ts`, `tests/llm.test.ts`.
**Tests (write first):** retry succeeds on the 3rd attempt; an auth error isn't retried; FakeLlm validates against the schema and throws on invalid data; provider factory key resolution; `ai-sdk.ts` error mapping, unit-tested by passing a fake model call function that throws objects with `statusCode` 401 and 500.
**Spec:** exactly §B.5. Each stage adds the usage from its calls to `digests.inputTokens` and `outputTokens` **inside the same transaction that writes its output** (step 12), so totals survive a resume.
**Verify:** baseline.

#### Step 7 — S3 group into stories [TDD]
**Files:** `src/prompts/group.ts`, `src/pipeline/s3-group.ts`, `tests/s3.test.ts`.
**Tests (write first):** with FakeLlm returning a grouping that has a missing id, a duplicate, and an unknown id, the post-validation produces the right stories; 1,200 items produce 3 calls.
**Spec:**
- The input lines are `<itemId> | <source title> | <title> | <excerpt first 200 chars>`, chunked into batches of at most **500** items. Each chunk is its own call; duplicates across chunks are accepted.
- The schema is `{ stories: { title: string; itemIds: number[] }[] }`.
- Prompt rules: group items that report the *same event or release*; don't group items that are only on the same topic; `title` is a neutral headline of 12 words or fewer; every id appears exactly once.
- Post-validation in code: unknown ids are dropped; an id assigned twice keeps its first assignment; any missing id becomes a single-item story titled with the item's title; empty stories are dropped.
- This stage writes `stories` and `story_items`, then `stage = 3`. The fast tier is used.

**Verify:** baseline.

#### Step 8 — S4 score and categorize [TDD]
**Files:** `src/prompts/score.ts`, `src/pipeline/s4-score.ts`, `tests/s4.test.ts`.
**Tests (write first):** missing stories get defaults; clamping works; the profile text appears in the system prompt.
**Spec:**
- Batches of 50 stories. Input per story: `id`, `title`, source types, and the first item's excerpt (300 chars). The user's `profile` goes in the system prompt.
- Schema: `{ scores: { storyId: number; score: number /*0-10 int*/; category: Category }[] }`.
- Prompt rules: score relevance to the profile (with an empty profile, score general importance to a software engineer interested in AI); `model` is only for new or updated AI model releases; anything from a `video` source is `video` unless it's a model release; anything from a `podcast` source is `podcast`.
- Post-validation: stories that are missing get `score = 0` and a category derived from the source type (news→headline, blog→long-read, podcast→podcast, video→video, community→headline). Scores are clamped to 0–10.
- Fast tier, then `stage = 4`.

**Verify:** baseline.

#### Step 9 — S5 enrich with community reaction [TDD]
**Files:** `src/pipeline/s5-enrich.ts`, `tests/s5.test.ts`.
**Tests (write first):** HN path; search-by-URL path; Reddit returning null is tolerated; non-targets are untouched.
**Spec:**
- Targets are every `model` story plus the top 15 other stories by score with `score >= relevanceThreshold`.
- For each target: if any item has an `hnId`, use `hnComments`. Otherwise, for `model` stories only, try `hnSearchByUrl` on the first item's URL and use that. If any item has a Reddit `discussionUrl`, append `redditComments`, which is best-effort.
- Store the joined text, at most 6000 chars, in `stories.community`. Use concurrency 4. Network failures never fail the stage. No LLM is used. Then `stage = 5`.

**Verify:** baseline.

#### Step 10 — S6 summarize, with the stats guard [TDD]
**Files:** `src/prompts/summarize.ts`, `src/pipeline/s6-summarize.ts`, `tests/s6.test.ts`.
**Tests (write first):** a hallucinated stat is dropped and a real one kept; pros are dropped without community text; non-model stories have null stats; stories below the threshold aren't summarized.
**Spec:**
- Targets are stories with `score >= relevanceThreshold`. One call per story, concurrency 5, fast tier.
- Input: the story title, each item's (source title, url, content), with total item content capped at 6000 chars, plus `community` if present.
- Schema: `{ summary: string; stats?: {label,value,sourceUrl}[]; pros?: string[]; cons?: string[] }`.
- Prompt rules: `summary` is 2–3 plain sentences covering what happened and why it matters; it doesn't hype or repeat the headline. **Model stories only:** `stats` may include only numbers that literally appear in the provided source text, with the `sourceUrl` of the item they came from; `pros` and `cons` (at most 3 each) must come **only** from `community` text, and are omitted when there's no community text.
- **Stats guard, enforced in code:** drop any stat whose `value` (whitespace-normalized) isn't a substring of the referenced item's `content`, or whose `sourceUrl` isn't one of the story's item URLs. Drop `pros` and `cons` when `community` is empty. Non-model stories have stats, pros and cons forced to null.
- The UI labels stats "vendor-reported". Then `stage = 6`.

**Verify:** baseline.

#### Step 11 — S7 compose Highlights and Learn [TDD]
**Files:** `src/prompts/compose.ts`, `src/prompts/quickstart.ts`, `src/pipeline/s7-compose.ts`, `src/packs/books.json`, `tests/s7.test.ts`.
**Tests (write first):** an over-cap result is truncated; a third `watch` item is dropped; a wrong-section pair is dropped; a repeated concept triggers exactly one retry; a GitHub README URL is derived correctly; a failed docs fetch sets the warning prefix; non-highlight stories land in the right More sections; zero summarized stories gives no LLM calls and no learn items; an invalid target `storyId` falls back to the best `tool` story; an unsafe `docsUrl` (`http://127.0.0.1/…`) isn't fetched.
**Spec:**
- **Call A (strong).** Input: the summarized stories (`id`, `title`, `category`, `score`, `summary`), the profile, `cap` (`highlightsCap`, or 15 when `kind = 'catchup'`), the concept keys used in the last 30 days, and the book pool from `books.json`.
  - Schema: `{ highlights: { storyId:number; section: HighlightSection }[]; concept: { conceptKey: string; title: string; bodyMd: string; quiz: {q:string; choices:string[4]; answerIndex:0|1|2|3}[3]; relatedStoryId:number; sourceRef:string }; quickstartTarget: { storyId:number; name:string; docsUrl:string|null } }`.
  - Prompt rules for highlights: choose the most important and relevant stories; respect the section mapping in §B.4; put at most 2 in `watch`; order within a section by importance.
  - Prompt rules for the concept: pick one or two themes from today's top stories and choose a concept those stories depend on. Prefer a concept from the book pool when it really fits, with `sourceRef` set to the book title; otherwise use a well-established concept with `sourceRef` set to an official docs URL. Never quote book text. Don't reuse a recent concept key. `bodyMd` is at most 200 words. The quiz has 3 questions with 4 choices each.
  - Prompt rules for `quickstartTarget`: pick a tool, SDK or API mentioned in today's stories that a reader could try in about 5 minutes.
- **Code validation for Call A:** drop highlight ids that don't exist or aren't summarized, and drop wrong section/category pairs (§B.4); truncate to `cap`, and `watch` to 2. If `conceptKey` is in the recent list, retry Call A **once** with an added instruction listing the forbidden keys, then accept the result whatever it is. `relatedStoryId` must exist, or it's set to null.
- **Edge cases for Call A:**
  - If there are **zero summarized stories**, skip Call A and Call B entirely. Write no entries and no learn items. The UI shows "Quiet day — nothing above your relevance threshold" (step 16).
  - If `quickstartTarget.storyId` isn't a summarized story, replace it with the highest-scoring `tool` story, or failing that the highest-scoring story overall, and set `docsUrl = null`.
- **Docs fetch (choose the first rule that applies):**
  1. If the target story's items contain a `github.com/<owner>/<repo>` URL, fetch `https://raw.githubusercontent.com/<owner>/<repo>/HEAD/README.md`.
  2. Otherwise, if `docsUrl` is non-null and `isSafePublicUrl(docsUrl)`, fetch it and run `stripHtml`.
  3. Otherwise, don't fetch.

  Use a 10s timeout and truncate to 8000 chars. If nothing was fetched or the fetch failed, use the target story's item content and set `docsUnavailable = true`.
- **Call B (strong, task `quickstart`).** Input: the target, the fetched docs text, and the flag. Schema: `{ title: string; bodyMd: string; sourceRef: string }`. Rules: steps must come from the provided docs text; include install and first-use commands; keep it to about 5 minutes and at most 250 words; if `docsUnavailable`, start with "⚠️ Steps inferred from announcement — check the official docs."
- **Write** these in one transaction (see stage idempotency in step 12): `digest_entries`, where highlights come from Call A in order. Every other summarized story goes to `more`, with its section from the §B.4 mapping, ordered by score descending. Write two `learn_items`: the concept, plus the quick start with `relatedStoryId` set to the target `storyId`. Then `stage = 7`.

**Verify:** baseline.

#### Step 12 — S8, orchestrator, raw fallback [TDD]
**Files:** `src/pipeline/s8-save.ts`, `run.ts`, `raw.ts`, `progress.ts`, `tests/pipeline.test.ts`.
**Tests (write first; integration, fixtures plus FakeLlm with all handlers):**
- a full happy path produces a done digest with highlights ≤ cap, 2 learn items, and nonzero token totals;
- an auth error at S3 gives a raw digest with `errorCode = 'auth'`, and the auth error isn't retried;
- an LLM error at S6 is retried, then falls back to raw;
- resume after a crash: run a build through S4, then simulate the crash by setting the digest row to `status = 'running', stage = 4` directly in the DB, using a fresh lock (export `__resetLockForTests()`). Calling `ensureToday` again resumes at S5, and the S3 and S4 handlers aren't called again. Add no other test hooks;
- two concurrent `ensureToday` calls give one build;
- a crash in the middle of S3 (the handler throws a non-LlmError after some stories have been inserted), followed by a rerun, leaves no duplicate stories;
- a null `llmFactory` produces a raw digest with `errorCode = 'auth'`;
- the next day gives a new digest whose `windowStart` equals the previous `windowEnd`;
- a 3-day gap gives `kind = 'catchup'` with a cap of 15.

**Spec:**
- `ensureToday(deps)` with `deps = { db, getConfig: () => Config, llmFactory: (c: Config) => Llm | null, fetchFn, now }`. It returns `Promise<{ started: boolean; digestDate: string | null }>`, where `started` is true when this call began or joined a build. It reads config and builds the Llm when the build starts.
  0. If `llmFactory` returns null (no provider or key), skip S3–S7 and produce a raw digest with `errorCode = 'auth'`.
  1. If `!config.onboarded`, do nothing.
  2. If a build is already in progress *in this process*, held by a module-level promise lock, return that promise.
  3. Let `today = localDate(now())`. If a digest for `today` has `status = 'done'`, return it.
  4. If a digest for `today` has `status = 'running'` or `'failed'`, from a crash or an earlier error, **resume** from `stage + 1` (stages 1–2 re-run together, per step 5). Otherwise create it with `computeWindow`.
  5. Run the stages in order, updating `progress` (the current stage number, a human message like `"Grouping 312 items into stories…"`, and counts).
  6. **S8:** set `status = 'done'`, `stage = 8`, `completedAt`, `durationMs`, and the token totals.
- **Fallback:** if S3–S7 throw after retries, run `buildRaw(digest)`. It deletes the partial `digest_entries`, `stories` and `learn_items` for this digest, then creates one story per window item (`title`, `summary = excerpt`, category from the source type), and writes all of them as `more` entries with sections from the mapping, newest first. It sets `isRaw = true`, `status = 'done'`, `errorCode` (`auth` for an auth LlmError, otherwise `llm`), and `errorMessage` as a short message with the key redacted per rule 7. A raw digest has no learn items, and the API returns `learn: null`.
- If S1–S2 throw (not per-source failures, which are handled), set `status = 'failed'` with `errorCode = 'unknown'`. The next `ensureToday` resumes.
- `progress.get()` returns `{ running: boolean; stage: number; message: string }`.
- **Stage idempotency.** Each stage S3–S7 runs in **one SQLite transaction**: delete this digest's prior output for that stage, write the new output, add usage to the token totals, and set `stage`. S3 deletes the digest's `stories`, which cascades. S4, S5 and S6 overwrite columns. S7 deletes `digest_entries` and `learn_items`. All FKs pointing at `stories` and `digests` are `ON DELETE CASCADE`, including `favorites`, `favorite_tags` and `feedback`.
- **`scripts/rerun-stage.ts <date> <stage>`** (dev only, run with tsx) sets that digest to `status = 'running', stage = <stage − 1>`, then calls `ensureToday`. It's for prompt tuning.
- **`scripts/seed-demo.ts`** sets `DAILY_DIFF_HOME=./.demo-home`, writes an onboarded config, seeds fixture sources, and runs the pipeline using the fixture `fetchFn` and `FakeLlm` with `tests/fixtures/llm/handlers.ts`. `npm run demo` runs it, then starts the server with the same home. Add `.demo-home` to `.gitignore`.

**Verify:** baseline.

### Phase 4 — Server

#### Step 13 — API [TDD]
**Files:** `src/server/app.ts`, `src/server/routes/*.ts`, `src/startup.ts`, `src/cli.ts`, `tests/api.test.ts`.
**Tests (write first; using `app.request()`, a temp DB and FakeLlm):** every route's happy path plus one 400; **no `apiKey` in any response body**, checked by asserting the serialized `/api/settings` response doesn't contain the test key; search finds a seeded story; deleting a pack source returns 400; `startup` binds the hostname to `127.0.0.1`, asserted through an injected `serve` fake.
**Spec:** `createApp(deps)` returns a Hono app; export `type AppType`. Validate all JSON input with Zod and return a 400 on bad input. Endpoints:

| Method & path | Behavior |
|---|---|
| `POST /api/ensure` | Calls `ensureToday` and returns its `{ started, digestDate }` as soon as that's known, without waiting for the build to finish (resolve `started` synchronously before the build promise) |
| `GET /api/status` | `{ onboarded, progress, today: {date,status,stage,isRaw,errorCode}|null, latestDoneDate, failedSources: {id,title,lastError}[] }` (from the latest digest's `failedSourceIds`) |
| `GET /api/digests?limit=60&before=YYYY-MM-DD` | `[{ date, kind, isRaw, highlightCount }]`, newest first |
| `GET /api/digests/:date` | `{ meta, highlights: {section, stories[]}[], more: {section, stories[]}[], learn: {concept, quickstart} }`. Each story has `{id,title,category,summary,stats,pros,cons,links:[{url,sourceTitle,discussionUrl,mediaUrl}],favorite:{tags}|null}` |
| `GET /api/search?q=` | FTS over stories, with the query sanitized to plain terms and prefix matching. Returns `[{story, digestDate}]`, limit 50 |
| `GET /api/favorites?tag=` | Favorited stories newest first, plus all tags with counts |
| `PUT /api/favorites/:storyId` | Body `{ tags: string[] }`. Upserts the favorite and replaces its tags |
| `DELETE /api/favorites/:storyId` | Removes the favorite |
| `POST /api/feedback` | `{ storyId, kind:'less_like_this' }`. Records only |
| `GET /api/sources` | All sources with their health fields |
| `POST /api/sources` | `{ feedUrl, title, url, type }`. Custom source, `pack = null` |
| `PATCH /api/sources/:id` | `{ enabled?, title?, type? }` |
| `DELETE /api/sources/:id` | Custom sources only. Pack sources return 400 ("disable instead") |
| `POST /api/sources/discover` | Step 14 |
| `GET /api/packs` | Packs with source counts and an enabled flag (any source in the pack enabled) |
| `POST /api/packs` | `{ enabled: string[] }`. Calls `setPacks` |
| `GET /api/settings` | Config **without `apiKey`**, plus `keySource` (for the current provider), `providers: [{ id, envVar, envKeyPresent }]`, and `suggestedModels` |
| `PUT /api/settings` | Partial config. `apiKey` is write-only. An empty string clears it |
| `POST /api/settings/test` | Body: an **unsaved** partial config (provider, fastModel, apiKey?, baseUrl?) merged over the saved config. Builds an Llm with `createLlm` and calls `json({ tier:'fast', task:'ping', schema: z.object({ ok: z.literal(true) }) })`. Returns `{ ok: true }` or `{ ok:false, code, message }`, with the key redacted |
| `POST /api/onboarding/complete` | Sets `onboarded = true` and calls `ensureToday` |
| `GET /*` | Serves `dist/web`, with SPA fallback to `index.html` |

`startup.ts` runs `paths` → `loadConfig` → `backupIfUpgrading` → migrate → `seedSources` (sources inserted disabled; onboarding enables packs through `setPacks`) → `serve({ hostname: '127.0.0.1', port })` → `ensureToday()` without awaiting it, if onboarded.

**Verify:** baseline, and `npm run build && node dist/cli.js` serves `/api/status`.

#### Step 14 — Feed discovery [TDD]
**Files:** `src/sources/discover.ts`, the `POST /api/sources/discover` route, `tests/discover.test.ts`, `tests/fixtures/html/*.html`.
**Tests (write first):** a direct feed URL; a link tag with a relative href; the candidate fallback; Substack; a YouTube channel id; the not-found case.
**Spec:** `discoverFeed(url, { fetchFn })`:
1. **URL rewrites, with no fetch needed:** `*.substack.com/...` becomes `<origin>/feed`; `medium.com/@user` becomes `https://medium.com/feed/@user`; `youtube.com/channel/<id>` becomes `https://www.youtube.com/feeds/videos.xml?channel_id=<id>`. Then go to step 5 with the rewritten URL.
2. Fetch the URL. If the response parses as RSS or Atom, it's the feed; go to step 5. If it's a `youtube.com/@handle` page, scan it for `"channelId":"<id>"` and rewrite the URL as in step 1.
3. Otherwise scan the HTML `<head>` with regex for `<link rel="alternate" type="application/(rss|atom)+xml" href>` and resolve it relative to the page. Also treat a page with Substack markers (`substackcdn.com`) as `<origin>/feed`.
4. Otherwise try these candidates in order: `/feed`, `/rss`, `/feed.xml`, `/atom.xml`, `/index.xml`, `/rss.xml`.
5. Fetch the candidate and parse it with `rss-parser` to confirm it's a real feed and to build the preview.

It returns `{ found: true, feedUrl, title, suggestedType, preview: [{title,url,publishedAt}] (3) }` or `{ found: false, reason }`. `suggestedType` is video for YouTube, podcast if any item has an enclosure, otherwise blog. **It never scrapes article content.**

**Verify:** baseline.

### Phase 5 — Web UI

Phase 5 is functional UI only. Style it cleanly with Tailwind: readable type, generous spacing, light and dark via `prefers-color-scheme`. Don't add a UI kit or animation library. Visual polish is a separate later task outside this plan.

#### Step 15 — Shell, routing, API client
**Files:** `src/web/index.html`, `main.tsx`, `App.tsx`, `api.ts`, `styles.css`.
**Spec:**
- Use a hand-rolled hash router (about 30 lines, a `useHash` hook). Routes: `#/` (Today), `#/d/:date`, `#/archive`, `#/favorites`, `#/sources`, `#/settings`, `#/onboarding`.
- If `!status.onboarded`, redirect to onboarding.
- `api.ts` uses Hono's `hc<AppType>` client.
- The nav has Today, Archive, Favorites, Sources, Settings.
- On app load, call `POST /api/ensure`, then poll `/api/status` every 2s while `progress.running` and stop when it's done.

**Verify:** baseline, plus a manual check that `npm run dev` loads the shell and the nav works.

#### Step 16 — Today and digest view
**Files:** `pages/Today.tsx`, `components/StoryCard.tsx`, `ProgressStrip.tsx`, `Banner.tsx`, `LearnSection.tsx`, `FavoriteButton.tsx`, `Markdown.tsx`, `markdown.ts`, `tests/markdown.test.ts`.
**Spec:**
- Two tabs, **Highlights** and **More**.
- Highlights shows sections in the order 🧠 Model Releases, 🛠 Tools, 📰 Headlines, 🎬 Watch, then 📚 Learn Something New.
- More is grouped by Long reads, Podcasts, Videos, Other.
- **StoryCard:** title (linking to the first URL), summary, source chips (each linking out, with 💬 for a discussion link and 🎧 for media), a stats table captioned "vendor-reported" (models only), pros and cons lists (models only), a FavoriteButton with a tag popover (free-text tags with existing tags suggested), and a "Less like this" button that records feedback and shows "Thanks — noted".
- **LearnSection:** a concept card with `bodyMd` rendered as markdown (see the note below), `sourceRef`, and an interactive quiz (choose an answer, reveal whether it's right, with no persistence). A quick-start card shows `bodyMd` and `sourceRef`.
- **ProgressStrip:** while building, show `progress.message` above the latest done digest, then swap to today's digest when it's done.
- **Banners:**
  - `isRaw` with `errorCode = 'auth'`: "Your API key was rejected or is out of credits — fix it in Settings" (linked). The raw digest still displays.
  - `isRaw` with `errorCode = 'llm'`: "AI summaries unavailable today — showing raw feed."
  - `failedSources.length > 0`: "N sources failed" opens a list.
- If a non-raw digest has no entries, show "Quiet day — nothing above your relevance threshold."
- `#/d/:date` renders the same view for an archived date.
- **Markdown note [TDD for `markdown.ts` only, rule 9]:** no markdown library is allowed. Write the `tests/markdown.test.ts` cases first (paragraphs, each heading level, both list types, fenced code, inline code, bold, italic, links, and `<script>` escaped to text), see them fail, then implement. Write a ~60-line renderer in `components/Markdown.tsx` supporting paragraphs, `#`–`###` headings, `-` lists, `1.` lists, fenced code blocks, inline `code`, **bold**, *italic*, and links. Escape all HTML; never use `dangerouslySetInnerHTML` with raw model output. Put the pure `parseMarkdown(src) → AST` function in `components/markdown.ts`, and unit-test it in `tests/markdown.test.ts` with no DOM. `Markdown.tsx` only renders the AST.

**Verify:** baseline, plus a manual check that `npm run demo` (step 12) renders every section and the quiz. To check the banners, edit the demo DB row (`isRaw`, `errorCode`, `failedSourceIds`) and reload.

#### Step 17 — Archive and search
**Files:** `pages/Archive.tsx`.
**Spec:** a search box (debounced 250ms, calling `/api/search`) with results showing a date badge; when the box is empty, a date list (paginated with `before`) showing each date's kind and highlight count and linking to `#/d/:date`.
**Verify:** baseline, plus a manual check.

#### Step 18 — Favorites
**Files:** `pages/Favorites.tsx`.
**Spec:** a tag filter bar (All plus each tag with its count) and a list of StoryCards; un-favoriting removes a card immediately.
**Verify:** baseline, plus a manual check.

#### Step 19 — Sources
**Files:** `pages/Sources.tsx`.
**Spec:** sources grouped by pack, plus a Custom group, each with an enable toggle and a health dot (ok, error, or never fetched) with `lastError` in a tooltip. Packs have toggles. Each source has inline editing for `title` and `type` through `PATCH`, and custom sources have a delete button. **Add source:** paste a URL, call discover, show the preview of 3 items and the title, pick a type, then save. When nothing is found, show the reason with the text "No feed found — Daily Diff only supports RSS/Atom feeds."
**Verify:** baseline, plus a manual check.

#### Step 20 — Settings
**Files:** `pages/Settings.tsx`.
**Spec:**
- Provider select. Fast and strong model inputs, prefilled from `suggestedModels`. A key field that shows "Using key from $ENV_VAR" when `keySource = 'env'`; otherwise it's a password input showing "••• saved" or "not set", and it never displays the key. Base URL (ollama only).
- A **Test connection** button.
- A profile textarea with a placeholder example.
- Inputs for `highlightsCap` and `relevanceThreshold`.

**Verify:** baseline, plus a manual check.

#### Step 21 — Onboarding
**Files:** `pages/Onboarding.tsx`.
**Spec:** three steps with a stepper:
1. **Provider and key.** Auto-detect an env key and preselect that provider. *Test connection* must pass before Next is enabled.
2. **Profile.** Show three example profiles as clickable chips that fill the textarea. It can be skipped.
3. **Packs.** Checkboxes, with `defaultEnabled` packs pre-checked.

**Finish** calls `POST /api/packs`, then `POST /api/onboarding/complete`, then navigates to Today, where the progress strip shows the first build.
**Verify:** baseline, plus a manual run from an empty `DAILY_DIFF_HOME` through to a built digest with a real key.

### Phase 6 — Ship

#### Step 22 — CLI, packaging, Docker
**Files:** `src/cli.ts`, `Dockerfile`.
**Spec:**
- The CLI flags are `--port <n>`, `--version` and `--help`. Nothing else.
- Handle `SIGINT` and `SIGTERM` gracefully: stop the server and close the DB.
- **[Δ] Dockerfile:** multi-stage on `node:22-slim`. This is the only exception to localhost-only binding, and it's needed because a container can't port-map a loopback-bound server. It sets `DAILY_DIFF_HOME=/data` with `VOLUME /data` and exposes 4242. **Note:** inside Docker the server must bind `0.0.0.0` for port mapping to work, so add an env var `DAILY_DIFF_HOST`, honored *only* when `/.dockerenv` exists. The README must document running it as `docker run -p 127.0.0.1:4242:4242 …`.

**Verify:** `npm pack` produces a tarball; `DAILY_DIFF_HOME=$(mktemp -d) npx ./daily-diff-*.tgz --port 4300` starts and serves the UI; `docker build` and `docker run` work with the documented command.

#### Step 23 — Measure and document
**Files:** `README.md`, `CONTRIBUTING.md`.
**Spec:**
- Run 3 or more real builds with the default packs on at least one provider. Each build uses a fresh `DAILY_DIFF_HOME` (so each covers a 24h window), and you can run them on the same day. Record `durationMs` and the token totals from `digests`, compute the cost from the provider's published pricing (cite the URL and date), and put a small table in the README. **Don't estimate. Only publish measured numbers.**
- **README:** a 60-second quick start (`npx daily-diff`), supported providers and env vars, the measured cost and build time, the privacy statement (localhost only, no telemetry, the exact list of outbound destinations from rule 7), the data directory and backups, Docker usage, and a link to the architecture doc.
- **CONTRIBUTING:** dev setup, the test commands, and "Adding a source pack" (the JSON format from §B.8, running `verify-packs`, one pack per PR).

**Verify:** a fresh clone, followed by the README's dev-setup commands exactly as written, works. The `npx daily-diff` quick start is verified with the step-22 tarball, because the package isn't on npm yet.

#### Step 24 — Final acceptance audit
Go through `docs/daily-diff-architecture.md` section by section and check each decision against the code. Record the result in `docs/acceptance.md` as a table of decision, where it's implemented (file), and the test that covers it. Any gap goes back as a fix before release. Also confirm that every Part A rule-7 invariant has a test, or a written manual check for Docker.

---

### Phase 7 — Daily habit (added 2026-11-12 at the human's request)

#### Step 25 — Reading log and streaks [TDD]
**Files:** `src/db/schema.ts`, `drizzle/0003_reads.sql`, `src/streak.ts`, `src/server/routes/reads.ts`, `src/server/app.ts`, `tests/streak.test.ts`, `tests/api.test.ts`.
**Schema:** `reads  date text pk ('YYYY-MM-DD' local, the day the reading happened) · finishedAt int null · quizCorrect int null · quizTotal int null`.
**Spec:**
- `computeStreak(readDates: string[], today: string) → { current, best, readToday, freezeAvailable }`. A day counts when it has a `reads` row. One missed day per ISO week (Mon–Sun) is forgiven as a freeze: it keeps the streak alive but doesn't add to it. A second miss in the same week breaks the streak. Today not being read yet is not a miss. `freezeAvailable` is true when the current ISO week has no forgiven miss.
- `POST /api/reads` with body `{ kind: 'finished' }` or `{ kind: 'quiz', correct, total }` (integers, `0 ≤ correct ≤ total ≤ 10`) upserts the row for `localDate(now())`. A quiz result overwrites the previous one for that day. Returns the streak.
- `GET /api/streak` returns `computeStreak` over all `reads` dates and `localDate(now())`.
**Tests (write first):** consecutive days count; today unread keeps yesterday's streak; one missed day in a week is forgiven and not counted; two misses in one week break it; misses in different weeks are each forgiven; `best` survives a break; `freezeAvailable` flips after a forgiven miss; API: `finished` then `GET /api/streak` gives `readToday: true, current: 1`; quiz upsert overwrites; bad body returns 400.
**Verify:** baseline.

#### Step 26 — Since-you-looked, streak chip, and the quiz as a finish line
**Files:** `src/web/pages/Today.tsx`, `src/web/components/LearnSection.tsx`, `src/web/components/FinishLine.tsx`, `src/web/api.ts`.
**Spec:**
- The Today header adds "since {weekday of `meta.windowStart`}" and, when any exist, "{n} model release(s)" (stories with `category = 'model'`).
- A streak chip under the header: "🔥 {current}-day streak" (with "· read today ✓" once read), or "Start a streak today" when `current = 0`.
- Today's digest only (not archive views): when the end of the page scrolls into view, post `{ kind: 'finished' }` once.
- The quiz moves out of Learn into a "Close the diff" card above the sign-off: one question at a time, instant feedback, then a score line ("2/3 · 🔥 5-day streak"). Finishing posts `{ kind: 'quiz', correct, total }` (today's digest only). Learn keeps the concept text and links to the card.
**Verify:** manual in the browser, and baseline.

#### Step 27 — Visuals
**Files:** `src/web/components/StoryCard.tsx`, `src/web/pages/Today.tsx`.
**Spec:**
- **Stat bars:** in `ModelDetails`, stats whose value is a percentage (`/^\d+(\.\d+)?%$/`) render as labeled horizontal bars on a 0–100 scale, each linking its `sourceUrl`. Other stats stay in the table. (A comparison with the previous model is out of scope, because no data for it exists.)
**Verify:** manual in the browser, and baseline.

#### Step 28 — Catch-up notice
**Files:** `src/web/pages/Today.tsx`.
**Spec:** on a digest with `kind = 'catchup'`, one muted line under the header reads "Missed a few days? Catch up in Archive", with "Catch up in Archive" linking to `#/archive`. The header itself is unchanged. Daily digests are unchanged. (This replaces two earlier versions: links from each missed day to its own page, and a "catch-up · nov 3–8 · 6 days" header label. Once step 29 gave each missed day its own digest in Archive, both repeated what Archive already shows.)
**Verify:** manual in the browser on a catch-up and a daily digest, and baseline.

#### Step 29 — Split a catch-up into missed-day digests [TDD]
**Files:** `src/db/schema.ts`, `src/pipeline/split.ts`, `src/pipeline/s7-compose.ts`, `src/web/pages/Today.tsx`, `src/web/pages/Archive.tsx`, `tests/split.test.ts`, `tests/s7.test.ts`.
**Why:** a catch-up shows the best stories across the whole gap, and the rest sit in More. This step gives each missed day its own small digest in Archive, so you can still see what mattered on that day, and no story appears twice. Nothing extra is fetched and no extra model call is made.
**Spec:**
- `DigestKind` gains `'missed'` (§B.4). It's a text enum, so no migration is needed.
- `planSplit(digest: { date, windowStart }, stories: { id, score, publishedAt }[], { highlighted: Set<number>, taken: Set<string>, perDay = 5 }) → { date, storyIds }[]`. Highlighted stories stay in the catch-up. Each other story's day is `localDate(publishedAt)`, clamped up to `localDate(windowStart)`. Stories whose day is on or after `digest.date`, or is a date in `taken` (a digest already exists for it), stay in the catch-up. Each day takes its top `perDay` stories by score (ties broken by lower id), and the rest stay in the catch-up's More. Days with no stories are omitted, and the result is in date order. A story's `publishedAt` is its earliest item's.
- In `runS7`, when `digest.kind = 'catchup'`, inside the same transaction that writes the entries and finishes stage 7: for each planned day, insert a digest `{ date, kind:'missed', status:'done', stage:8, windowStart: max(local midnight of date, catch-up windowStart), windowEnd: next local midnight, completedAt: now }`. Move its stories there (`stories.digestId`), and write their entries: a story goes to Highlights if its category has a Highlights section, otherwise to More, with positions by score. Leave them out of the catch-up's More. Missed-day digests have no Learn items and no token totals. Because the split is in S7's transaction, a resumed build never splits twice.
- **UI:** Today on a `missed` digest: the header's first phrase is "what you missed", and there's no Learn or quiz. Archive labels these digests "Missed day". Reading a missed-day digest never counts toward the streak, because only today's digest does.
**Tests (write first):** `planSplit` puts stories on the right days; earlier dates clamp to the first day; the digest's own day and `taken` days stay in the catch-up; highlighted stories never move; the top `perDay` by score are picked, with ties by id; ordering. S7: a catch-up with stories over 3 days creates missed-day digests with the moved stories and their entries, the catch-up keeps its highlights and leftovers, and the missed-day digests have no Learn; a daily digest creates none; an existing digest for a missed date is left alone.
**Verify:** baseline, plus a manual check in the browser: a catch-up's days appear in Archive as "Missed day", each one opens, and the catch-up no longer lists their stories.

#### Step 30 — Suggested sources from the profile [TDD]
**Files:** `src/llm/types.ts`, `src/sources/suggest.ts`, `src/prompts/suggest.ts`, the `POST /api/sources/suggest` route, `src/web/pages/Sources.tsx`, `tests/suggest.test.ts`, `tests/api.test.ts`, `tests/fixtures/llm/handlers.ts`.
**Why:** the profile only ranks what the enabled sources publish. It can't surface an industry that no source covers. This step lets the model propose sources for that industry, and the user approves each one.
**Spec:**
- Add `'suggest'` to the `task` union in §B.5.
- `suggestSources({ profile, existing: {title, url, feedUrl}[] }, llm) → { title, siteUrl, why }[]`. It makes one `strong` call, which returns at most 8 suggestions, and keeps at most 6. Prompt rules: suggest well-known publications, blogs, newsletters or podcasts that cover the profile's industry and that publish RSS/Atom; give the site's home page, not a guessed feed URL; `why` is one sentence (at most 120 chars) tied to the profile; don't suggest anything already in `existing`. After the call, drop any `siteUrl` that fails `isSafePublicUrl`, any whose host matches an existing source's `url` or `feedUrl` host (ignoring `www.`), and duplicate hosts.
- **Nothing is fetched at suggestion time.** The only network call is the LLM.
- `POST /api/sources/suggest` takes no body and uses the saved profile. An empty profile returns 400 ("add a profile in Settings first"). No LLM configured returns 400. On an `LlmError` it returns `{ ok:false, code, message }` with the key redacted, like `/api/settings/test`.
- **UI (Sources page):** a "Suggest sources for my profile" button, shown only when a profile exists and never run automatically, because each run costs tokens. Results appear as a list: title, host, `why`, and a **Check** button. Check runs the existing `POST /api/sources/discover` on `siteUrl` and then shows the same preview, type picker and Save as Add source. When no feed is found, the row says so and offers nothing else. Each row can be dismissed. Suggestions aren't stored; leaving the page clears them.
- **Rule 7 change:** the allowed outbound calls gain "a site URL suggested in step 30, fetched by feed discovery only after the user clicks Check, and only if it passes `isSafePublicUrl`."
**Tests (write first, with FakeLlm):** suggestions come back trimmed to 6; unsafe URLs (`http:`, `localhost`, a private IP) are dropped; a host already among the sources (with and without `www.`) is dropped; duplicate hosts collapse to one; the profile and existing source titles appear in the prompt; `suggestSources` makes no `fetchFn` call (a throwing fake `fetchFn` passed through the deps); API: the happy path, 400 on an empty profile, an `LlmError` returns `{ ok:false, code }` with no key in the body.
**Verify:** baseline, plus a manual check: with a real key and a non-AI profile (for example "fintech infrastructure engineer"), suggest, check one, add it, and confirm it's fetched in the next build.

### Phase 8 — Shared scrub, hosted app and sync (added 2026-11-17 at the human's request)

**Design:** `docs/superpowers/specs/2026-11-17-shared-scrub-design.md`, approved 2026-11-17 and revised 2026-11-18. Read it before step 31. Where a step and the design differ, the step wins.

**Milestones:**
- **M1 (steps 31–39):** the shared scrub and a hosted, phone-friendly site with no accounts.
- **M2 (steps 40–41):** sign-in, sync, and the import of local data.
- **Step 42 (cleanup):** removes the old local server code, and waits until M2 has been in use.
- Stop and report to the human after step 39.

**Amendments that apply from step 31 on:**
- **Rule 7:**
  - The hosted web app is a static site; there's no server for it to bind.
  - The scrub's outbound calls are the existing list plus the Supabase project URL. The browser's only outbound calls are to the Supabase project URL.
  - The LLM key and `SUPABASE_SERVICE_ROLE_KEY` exist only as GitHub Actions secrets or in the environment of a CLI run. Neither appears in the repo, the web bundle (`VITE_*` variables carry only the URL and the publishable key), logs or error text.
  - Every Supabase table has row-level security turned on.
- **§B.2:** `@supabase/supabase-js` (runtime) and `supabase` (the CLI, dev) are added, approved 2026-11-17.
- **Tests:** they never reach Supabase. Code that writes takes an injected `ScrubStore` or `UserStore` interface, and tests pass in-memory fakes. Code that needs the clock takes `now`.
- **Published field list (§3 of the design):** only the fields in `PublishedStory` (step 32) ever leave the scrub.
- **No Reddit in the shared scrub:** Reddit content is published only by forks that set `SCRUB_INCLUDE_REDDIT=true`. Reddit's terms restrict republishing.
- **The one exception to the onboarding gate:** the explicit "Already have an account? Sign in" action (step 40) may create the client before onboarding is finished.

#### Step 31 — Scrub mode for the pipeline [TDD]
**Files:** `src/pipeline/run.ts`, `src/pipeline/s1-fetch.ts`, `src/pipeline/s6-summarize.ts`, `src/pipeline/context.ts`, `tests/scrub-mode.test.ts`.
**Why:** one run has to cover everyone's possible filters.
**Spec:**
- `StageCtx` gains `scrub: { profile: string; includeReddit: boolean } | null`. When it's set:
  - **S1** fetches every source from the packs, ignoring `sources.enabled`, **except Reddit feeds (`isRedditFeed`) unless `scrub.includeReddit`**. User-added sources don't exist in a scrub, which runs on a fresh database.
  - **S5** skips `redditComments` unless `scrub.includeReddit`.
  - **S4** uses `scrub.profile` in place of `config.profile`.
  - **S6** summarizes `selectForSummary(stories, { threshold, perGroup: 6, cap: 60 })` instead of the top 15.
  - **S7** is unchanged. The Highlights it writes stay local and are never published.
- `selectForSummary(stories: { id, score, category, topic }[], opts) → number[]`:
  - Stories below `threshold` are excluded.
  - Take the top `perGroup` stories by score from each `category` and from each `topic`, merged without duplicates. If that exceeds `cap`, keep the highest scores.
  - Every `model` story above the threshold is always kept, as today.
  - Ties go to the lower id.
**Tests (write first):**
- S1 in scrub mode fetches a disabled source, and outside scrub mode it doesn't.
- In scrub mode a Reddit feed isn't fetched, and S5 makes no Reddit comment call. With `includeReddit` both happen.
- S4's system prompt contains `scrub.profile`.
- `selectForSummary`: per-category picks, per-topic picks, merging without duplicates, the cap, the threshold, `model` stories always kept, ties.
- S6 summarizes exactly the selected ids.
**Verify:** baseline.

#### Step 32 — Published shape and stable keys [TDD]
**Files:** `src/scrub/publish-shape.ts`, `tests/publish-shape.test.ts`.
**Spec:**
- `storyKey(url: string): string`: the first 16 hex characters of the SHA-256 of `canonicalUrl(url)`, using `node:crypto`.
- `PublishedStory`: `{ key, date, title, links: { url, sourceKey, sourceTitle, discussionUrl, mediaUrl }[], sourceKeys: string[], pack: string | null, category, topic, score, summary, stats, pros, cons, readMinutes, publishedAt, repeat: { key, date, update } | null }`. *(2026-12-03: `repeat` added, see plan-issues.)* *(Changed during step 32: `links` replaces `url`/`sourceTitles` because StoryCard renders every outbound link, discussion link and media link.)*
- `PublishedScrub`: `{ date, windowStart, windowEnd, stories: PublishedStory[], learn: { type, conceptKey, title, bodyMd, quiz, relatedStoryKey }[] }`.
- `toPublished(db: Db, digestId: number): PublishedScrub`:
  - It builds every field explicitly. **Never spread a database row.**
  - `url` is the first item's URL. `pack` is the first item's source's pack.
  - Stories without a summary are still published, with `summary: null`, so filters can still find them.
  - With `{ allowReddit: false }` (the default):
    - a story whose items are all from Reddit sources is left out
    - any story with a Reddit item or a Reddit `discussionUrl` is published with `pros` and `cons` set to `null`, and its Reddit source ids left out
    
    This also covers history imported in step 41.
- Signature: `toPublished(db: Db, digestId: number, opts?: { allowReddit?: boolean }): PublishedScrub`.
**Tests (write first):**
- Keys are stable across tracking parameters and `www.`.
- The exact field set: `Object.keys` of a story equals the list above, so `content`, `excerpt`, usage and errors can't leak.
- A planted item `content` string doesn't appear anywhere in `JSON.stringify` of the result.
- Learn items map `relatedStoryId` to a key.
- With `allowReddit` false: a Reddit-only story is dropped, a mixed story loses its pros, cons and Reddit source id, and a Reddit comment string planted in pros doesn't appear in the output.
**Verify:** baseline.

#### Step 33 — Supabase schema and row-level security
**Files:** `supabase/config.toml`, `supabase/migrations/0001_scrub.sql`, `supabase/migrations/0002_users.sql`, `supabase/tests/rls.sql`, `package.json` (`supabase` dev dependency; scripts `db:start`, `db:reset`).
**Spec:**
- **Tables:**
  - `scrubs(date text pk, window_start bigint, window_end bigint, published_at timestamptz)`
  - `scrub_stories(key text pk, date text references scrubs, …PublishedStory columns, fts tsvector generated from title || summary)`, plus a GIN index on `fts`
  - `scrub_learn(date, position, …)`
  - `catalog_sources(key text pk, pack, title, url, type, kind)`
  - `user_settings(user_id uuid pk references auth.users on delete cascade, packs text[], disabled_sources text[], topics text[], keywords text[], highlights_cap int, relevance_threshold int, onboarded bool, updated_at timestamptz)`
  - `favorites(user_id, story_key, created_at, pk(user_id, story_key))`
  - `favorite_tags(user_id, story_key, tag)`
  - `feedback(user_id, story_key, kind, created_at)`
  - `reads(user_id, date, finished_at, quiz_correct, quiz_total, pk(user_id, date))` *(changed in step 36; the streak is computed client-side by `computeStreak`)*
  - The `user_id` foreign keys all cascade on delete.
- **Row-level security:**
  - Scrub and catalog tables: `select` for `anon` and `authenticated`. There's no write policy; the service role bypasses RLS.
  - User tables: every command uses `using (user_id = auth.uid()) with check (user_id = auth.uid())`.
  - `scrub_stories` rows referenced by `favorites` are never deleted, because no delete policy or job exists.
- **`delete_my_account()`:** a `security definer` SQL function that deletes `auth.users where id = auth.uid()`. Grant execute to `authenticated` only.
**Verify:**
- `npx supabase db reset` on a local stack applies both migrations cleanly.
- `supabase/tests/rls.sql`, run with `psql`, shows:
  - `anon` can read `scrub_stories` and can't insert into it.
  - User A can't read or write user B's `favorites`.
  - `anon` can't read `user_settings`.
  - `delete_my_account()` cascades.
- Record the output in the commit body.

#### Step 34 — Publisher and the `scrub` command [TDD]
**Files:** `src/scrub/store.ts`, `src/scrub/publish.ts`, `src/cli.ts`, `tests/publish.test.ts`.
**Spec:**
- `interface ScrubStore { lastPublished(beforeDate): Promise<{ date, windowEnd } | null>; upsertScrub(s: PublishedScrub): Promise<void>; upsertCatalog(rows): Promise<void> }`. `createSupabaseScrubStore(url, serviceKey)` is the real one and isn't unit-tested.
- `upsertScrub`:
  - Upserts `scrubs` by date and `scrub_stories` by key.
  - Replaces that date's `scrub_learn` rows.
  - Re-running the same date is idempotent.
- `runScrub({ store, now, fetchFn, llmFactory, env })`:
  - Uses a fresh temporary `DAILY_DIFF_HOME`.
  - Seeds the packs and runs the pipeline with `scrub: { profile: env.SCRUB_PROFILE ?? '', includeReddit: env.SCRUB_INCLUDE_REDDIT === 'true' }`, and calls `toPublished` with `allowReddit` set to the same value.
  - The window starts at the end of `lastPublishedDate` (capped at 7 days); with none, it's the default first-run window.
  - Then `upsertCatalog` and `upsertScrub(toPublished(...))`.
  - If the pipeline ends raw (`isRaw`), it publishes nothing and throws, so the workflow fails.
  - *(Added during step 34:)* the window comes from a placeholder "done" digest seeded at the last published `windowEnd`. If a gap makes the build a catch-up, the missed-day digests from step 29 are published under their own dates. The catalog leaves out Reddit sources unless `includeReddit`. `lastPublished` looks strictly before today, so re-running today re-scrubs from the previous day's end.
- CLI: `daily-diff scrub` reads `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from the environment and exits non-zero on failure. Error output is redacted (both keys).
**Tests (write first, FakeLlm and an in-memory ScrubStore):**
- One run publishes a scrub whose stories all have keys.
- A second run for the same date doesn't duplicate.
- The window starts at the previous published date's end.
- A raw build publishes nothing and rejects.
- The service key never appears in thrown messages.
**Verify:** baseline, plus a manual check: run against the local Supabase stack with a real LLM key, then query `scrub_stories` and confirm the row count is above 0.

#### Step 35 — Scheduled workflow at 5am ET [TDD for the gate]
**Files:** `src/scrub/schedule.ts`, `.github/workflows/scrub.yml`, `tests/schedule.test.ts`.
**Spec:**
- `isScrubHour(now: Date): boolean` is true from 03:00 to 23:59 in `America/New_York`. *(Changed 2026-12-02 from 05:00, see plan-issues.)* *(Changed 2026-12-01, see plan-issues: GitHub started the 09:17 UTC runs about 10 hours late, so a 05:00–06:59 window published nothing.)* Use `Intl.DateTimeFormat`; no date library. *(Changed during step 35:)* a one-hour window would drop a whole day if the summer 09:17 run started 43+ minutes late. `alreadyPublished(store, date)` makes the second run skip instead. Both run behind `daily-diff scrub --scheduled`; manual runs skip both checks.
- **The workflow:**
  - Triggers: `schedule: cron '17 9 * * *'` and `'17 10 * * *'`, plus `workflow_dispatch`. Running at :17 avoids the top-of-hour queue, so the scrub is ready around 05:30 ET.
  - The first job step runs `node --import tsx -e` on `isScrubHour`, skipped for `workflow_dispatch`, and stops the job when false.
  - Then `npm ci` and `npx tsx src/cli.ts scrub`, with secrets for the LLM key and `SUPABASE_SERVICE_ROLE_KEY`, and variables for `SUPABASE_URL`, the provider and models, `SCRUB_PROFILE` and `SCRUB_INCLUDE_REDDIT`.
  - `permissions: contents: write` (keepalive only).
- **Keepalive:** after a successful scrub, if the last commit on the default branch is older than 50 days, commit `scrub/last-run` (containing the date) as `github-actions[bot]`. Check the 60-day rule against current GitHub docs and note the URL in the workflow comment.
**Tests (write first):**
- January (EST): true at 10:17 UTC and false at 09:17 UTC.
- July (EDT): true at 09:17 UTC and false at 10:17 UTC.
- 04:59 and 06:00 are false.
- Both daylight-saving transition days behave correctly.
**Verify:** baseline, plus `workflow_dispatch` on the repo succeeds and the day's scrub appears in Supabase. Record the run URL.

#### Step 36 — Web data layer and the onboarding gate [TDD]
**Files:** `src/web/data/local.ts`, `src/web/data/supabase.ts`, `src/web/data/index.ts`, `tests/web-data.test.ts`.
**Spec:**
- `LocalSettings`: `{ onboarded, packs, disabledSources, topics: Topic[], keywords: string[], highlightsCap, relevanceThreshold, favorites: {key, createdAt, tags}[], feedback: {key, kind, createdAt}[], streak }`.
- `loadLocal(storage)` and `saveLocal(storage, s)` use the key `daily-diff:v2`. They tolerate a missing or bad value by returning defaults, and a throwing `storage` the same way.
- `getClient(settings, factory): SupabaseClient | null` returns `null` and **never calls `factory`** while `settings.onboarded` is false. `factory` is `createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)`, created once.
- `getClient(settings, factory, { forSignIn: true })` is the single gate exception. It may create the client before onboarding, and it's used only by the sign-in action.
- Read functions `scrubFor(client, date, cache)`, `scrubDates(client)`, `search(client, q)` (`textSearch` on `fts`), `catalog(client)`. Each returns typed rows.
- **Day cache:** a published day never changes, so `scrubFor` reads `localStorage` key `daily-diff:scrub:<date>` first and fetches only on a miss. It stores the 14 most recent dates and evicts the oldest. Storage errors just skip the cache.
**Tests (write first):**
- Before onboarding, `getClient` returns null and a spy factory has 0 calls.
- After onboarding, it's called once even across repeated `getClient` calls.
- `forSignIn` creates the client before onboarding.
- `scrubFor` hits the network once per date, then serves the cache. It evicts the 15th date, and still works when the storage throws.
- `loadLocal` handles a corrupt value and a throwing storage.
- Saving then loading gives back the same settings.
**Verify:** baseline.

#### Step 37 — Ranking on the client [TDD]
**Files:** `src/web/data/rank.ts`, `tests/rank.test.ts`.
**Spec:**
- `rankView(stories: PublishedStory[], s: LocalSettings): { highlights: Record<HighlightSection, PublishedStory[]>, more: PublishedStory[] }`.
- Keep a story when its `pack ∈ s.packs` and not all of its `sourceKeys` are in `disabledSources` (a story with several sources survives if any of them is enabled).
- `rank = score + 2·(topic ∈ topics) + 1·(any keyword, case-insensitive, in title or summary) − 3·(a less_like_this feedback exists for a story with the same topic or the same first source)`.
- Stories with `rank < relevanceThreshold` are dropped first *(made explicit in step 37)*.
- `rank` gets +1 once for any keyword match, not once per keyword.
- Highlights:
  - the top `highlightsCap` by rank, among stories whose category has a Highlights section
  - each section ordered by rank
  - ties go to the higher `score`, then to `key`
- More is everything else with `rank ≥ relevanceThreshold`, in the §B.4 section order.
**Tests (write first):**
- Pack filtering, source filtering, and a story with several sources.
- The topic boost, a keyword match (case-insensitive) and the less-like-this penalty, each moving a story across the threshold.
- The cap, section grouping and tie-breaking.
- Empty settings: no topics or keywords still produces a view.
**Verify:** baseline.

#### Step 38 — Pages on the new data layer
**Files:** `src/web/App.tsx`, `src/web/pages/{Onboarding,Today,Archive,Favorites,Sources,Settings,Privacy}.tsx`, `src/web/components/StoryCard.tsx`, `.github/ISSUE_TEMPLATE/suggest-source.yml`.
**Spec:**
- **Onboarding:** pick packs, topics (the `TOPICS` chips) and keywords. The Finish button sets `onboarded` and only then creates the client. There's no provider or key step. In M1 there is no sign-in link yet; step 40 adds "Already have an account? Sign in".
- **Today and Archive:**
  - Built from `scrubFor` and `rankView`.
  - The Archive date list comes from `scrubDates`, and Archive search uses `search`.
  - Remove the catch-up label, the missed-day UI and the progress strip.
- **Favorites, tags and "Less like this"** write to the local settings (synced in step 40).
- **Sources:**
  - A catalog grouped by pack, with toggles.
  - A **Suggest a source** link: `https://github.com/${VITE_GITHUB_REPO}/issues/new?template=suggest-source.yml`.
  - Remove Add source, feed discovery and suggested sources.
- **Settings:** topics, keywords, the Highlights cap and the threshold. Remove the provider, model and key fields.
- **Privacy:**
  - Lists what's stored on the device and, if signed in, in Supabase, and states there's no analytics.
  - Has a Delete account button that calls `delete_my_account()`. It's shown only when signed in (step 40).
- **Issue template fields:** site URL, feed URL (optional), pack, and why.
**Verify:**
- Baseline.
- Against the local Supabase stack, with a published scrub:
  - Onboard, and confirm in the network panel that **no request goes to Supabase before Finish**.
  - Today shows a filtered view; toggling a pack changes it after a reload.
  - Archive search finds a story.
  - The suggest link opens the issue form with the template.
  - Light, dark and 375px width all work.
- Attach screenshots to the commit.

#### Step 39 — Deploy and the fork guide (end of M1)
**Files:** `.github/workflows/pages.yml`, `vite.config.ts` (`base` from `VITE_BASE`), `docs/self-host.md`, `README.md`.
**Spec:**
- **`pages.yml`:**
  - Runs on pushes to `main` and builds with `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and `VITE_GITHUB_REPO` from repo variables.
  - `VITE_BASE` is `/<repo>/`.
  - Deploys with the official Pages actions; look up current versions.
- **`docs/self-host.md`:**
  1. Fork.
  2. Create a Supabase project and run `supabase db push`.
  3. Add the secrets and variables (an exact list, including `SCRUB_INCLUDE_REDDIT`).
  4. Turn on Actions (schedules are off on forks) and Pages.
  5. Optionally set `SCRUB_PROFILE` and edit the packs.
  6. Run `workflow_dispatch` once.
  
  The GitHub sign-in setup is added in step 40.
- **README:** the hosted site, how filtering works, and forks.
**Verify:**
- Baseline.
- The Pages URL loads on desktop and on a phone, onboards and shows today's scrub.
- `grep` the built `dist/` for the service key's prefix and for `sk-`/`AIza`: no hits.
- A scheduled 05:17/10:17 UTC run publishes on its own; record the run URL.

#### Step 40 — GitHub sign-in and sync [TDD for the merge] (M2)
**Files:** `src/web/data/sync.ts`, `src/web/components/SignIn.tsx`, `src/web/pages/{Settings,Onboarding}.tsx`, `docs/self-host.md`, `tests/sync.test.ts`.
**Spec:**
- **Sign-in is GitHub OAuth only:** `signInWithOAuth({ provider: 'github', options: { redirectTo: location.origin + location.pathname } })`. Look the exact API up in the current Supabase docs. No email sign-in, so no email provider is needed.
- Onboarding gains "Already have an account? Sign in", which uses `getClient(..., { forSignIn: true })`. After sign-in, a remote `user_settings` row with `onboarded = true` completes onboarding on this device.
- `docs/self-host.md` gains the GitHub OAuth app setup: create the app, set the callback URL, and add the client id and secret in Supabase Auth.
- `mergeLocalIntoRemote(local: LocalSettings, remote: RemoteState | null): RemoteState`:
  - With no remote row, local becomes remote.
  - Otherwise, the settings with the newer `updatedAt` win.
  - Favorites, tags and feedback are unioned by `(key)` / `(key, tag)` / `(key, kind, createdAt)`.
  - The streak keeps the higher `best` and the later `last_date`.
- `UserStore` is an interface (`load`, `save`); the Supabase implementation upserts the user tables.
- After the first merge, every change writes through to Supabase and to `localStorage`. Signing out keeps `localStorage`.
- *(Made explicit in step 40:)* a device merges only on its first sign-in for that user (it records `daily-diff:synced-user`). After that the remote state replaces the local copy, so a favorite removed on another device doesn't come back. Auth uses the PKCE flow, so the redirect's `?code=` never touches the hash router, and a `?code=` in the URL counts as the explicit sign-in action for the onboarding gate.
**Tests (write first):** each merge rule; merging twice changes nothing; a remote with an older `updatedAt` doesn't overwrite newer local settings.
**Verify:**
- Baseline.
- Manual, against local Supabase with a GitHub OAuth app:
  - Sign in on two browser profiles; a favorite made on one appears on the other after a reload.
  - Delete account removes the rows.

#### Step 41 — One-time import of local data [TDD] (M2)
**Files:** `src/scrub/import-local.ts`, `src/cli.ts`, `tests/import-local.test.ts`.
**Spec:**
- `importLocal({ db, scrubStore, userStore, userId })`:
  - For every `done` digest, `upsertScrub(toPublished(db, id, { allowReddit: false }))`. The owner's history joins the public archive without Reddit content.
  - Then map favorites, favorite tags and feedback from `story_id` to `storyKey`, and the streak to the user's rows through `userStore`.
  - It returns `{ scrubs, stories, favorites, tags, feedback }` counts.
  - Idempotent. It never writes to the local database.
- CLI: `daily-diff import-local --email <email>`:
  - Looks up the user id by email with the admin API, using the service key from the environment. The email is the one on the GitHub account used to sign in.
  - Fails with "sign in once on the site first" when the user isn't found.
  - Prints the counts.
**Tests (write first, with in-memory stores):**
- The counts.
- Favorites keep their tags.
- A second run changes nothing.
- The local database file is byte-identical after a run.
**Verify:** baseline, plus a manual check: import into the shared project and confirm that Favorites on the hosted site matches the local app.

#### Step 42 — Retire unused local-app code (after M2 has been in use)
**Files:** `src/server/*`, `src/web/api.ts`, `src/pipeline/split.ts`, `docs/daily-diff-architecture.md`.
**Spec:**
- Delete the Hono routes and the pages the hosted app no longer uses, and `src/web/api.ts`.
- Keep the pipeline, the database, the packs and the CLI (`scrub`, `import-local`).
- Remove the step 29 split if scrub mode makes it unreachable, along with its tests. List each removal in the commit body.
- Add a short note to the architecture doc pointing to the design.
**Verify:** baseline; `daily-diff scrub` still publishes against the local stack.

---

## Part D — Source pack contents (step 3)

`FIND` means the agent must locate the official feed URL and verify it, or remove the source and log it. Every URL listed here is a **candidate** that `verify-packs` has to confirm.

| Pack (id) | Default | Source | type | feedUrl candidate |
|---|---|---|---|---|
| ai-news | on | Simon Willison | blog | `https://simonwillison.net/atom/everything/` |
| | | Latent Space | blog | `https://www.latent.space/feed` |
| | | Import AI | blog | `https://importai.substack.com/feed` |
| | | Interconnects | blog | `https://www.interconnects.ai/feed` |
| | | One Useful Thing | blog | `https://www.oneusefulthing.org/feed` |
| | | The Batch | news | FIND |
| | | Ben's Bites | news | FIND |
| | | Hugging Face Blog | blog | `https://huggingface.co/blog/feed.xml` |
| | | OpenAI News | news | `https://openai.com/news/rss.xml` |
| | | Anthropic News | news | FIND (may not exist) |
| | | Google DeepMind | news | `https://deepmind.google/blog/rss.xml` |
| tools | on | Show HN | community | kind `hn`, hnTags `show_hn`, feedUrl `hn:show_hn` |
| | | Product Hunt | news | `https://www.producthunt.com/feed` |
| | | GitHub Blog | blog | `https://github.blog/feed/` |
| | | GitHub Changelog | news | `https://github.blog/changelog/feed/` |
| | | HF Daily Papers | news | FIND (drop if no official feed) |
| headlines | on | Ars Technica | news | `https://feeds.arstechnica.com/arstechnica/index` |
| | | The Verge | news | `https://www.theverge.com/rss/index.xml` |
| | | TechCrunch | news | `https://techcrunch.com/feed/` |
| | | Stratechery | blog | `https://stratechery.com/feed/` |
| | | TLDR Tech | news | FIND |
| engineering | on | The Pragmatic Engineer | blog | `https://newsletter.pragmaticengineer.com/feed` |
| | | Will Larson (lethain.com) | blog | `https://lethain.com/feeds/` |
| | | Martin Fowler | blog | `https://martinfowler.com/feed.atom` |
| | | ByteByteGo | blog | `https://blog.bytebytego.com/feed` |
| | | Julia Evans | blog | `https://jvns.ca/atom.xml` |
| | | Dan Luu | blog | `https://danluu.com/atom.xml` |
| | | Charity Majors | blog | `https://charity.wtf/feed/` |
| | | InfoQ | news | `https://feed.infoq.com/` |
| | | Cloudflare Blog | blog | `https://blog.cloudflare.com/rss/` |
| | | Netflix Tech Blog | blog | `https://netflixtechblog.com/feed` |
| | | Medium: AI tag | blog | `https://medium.com/feed/tag/artificial-intelligence` |
| community | on | Hacker News front page | community | kind `hn`, hnTags `front_page`, feedUrl `hn:front_page` |
| | | r/LocalLLaMA | community | `https://www.reddit.com/r/LocalLLaMA/top/.rss?t=day` |
| | | r/MachineLearning | community | `https://www.reddit.com/r/MachineLearning/top/.rss?t=day` |
| | | r/programming | community | `https://www.reddit.com/r/programming/top/.rss?t=day` |
| podcasts | Lenny's + WSJ on, rest off | Lenny's Podcast | podcast | FIND |
| | | WSJ Tech News Briefing / Today in Tech | podcast | FIND |
| | | Latent Space podcast | podcast | FIND (skip if same feed as ai-news) |
| | | Dwarkesh Podcast | podcast | FIND |
| | | The Changelog | podcast | `https://changelog.com/podcast/feed` |
| | | Hard Fork | podcast | FIND |
| | | Software Engineering Daily | podcast | FIND |
| youtube | off | Anthropic, OpenAI, Google DeepMind, Fireship, AI Explained, Two Minute Papers, ThePrimeagen | video | `https://www.youtube.com/feeds/videos.xml?channel_id=FIND` (look up each channel ID) |
| security | Prompt Armor on, rest off | Prompt Armor | blog | FIND |
| | | Krebs on Security | news | `https://krebsonsecurity.com/feed/` |
| | | Schneier on Security | blog | `https://www.schneier.com/feed/atom/` |
| | | Simon Willison: prompt injection | blog | FIND (tag feed) |

**books.json:** *Designing Data-Intensive Applications* (Martin Kleppmann), *Staff Engineer* (Will Larson), *An Elegant Puzzle* (Will Larson). Concept keys only, for example `write-ahead-log`, `leader-follower-replication`, `consistent-hashing`, `staff-archetypes`, `engineering-strategy`.

---

## Part E — Definition of done (v1)

- Steps 0–41 are committed (step 42 is later cleanup), with the baseline green and every manual check recorded in the step's commit message.
- `docs/acceptance.md` has no gaps.
- The README's cost and build-time numbers are measured, not estimated.
- `docs/plan-issues.md` lists every deviation and mechanical adaptation, and the human has approved each one.
