import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { DEFAULT_STATE, type LocalState } from '../../src/web/data/local.js';
import { createUserStore } from '../../src/web/data/supabase-user.js';
import { syncOnSignIn } from '../../src/web/data/sync.js';

// Sign-in sync end to end against the local stack: the app's own syncOnSignIn and createUserStore, real Postgres,
// real row-level security. Email/password users stand in for GitHub sign-in, which only the hosted project has.

const URL = 'http://127.0.0.1:54321';
let anon = '';
let admin: SupabaseClient;
const users: string[] = [];

/** The local stack's demo keys (fixed, public values printed by `supabase status`; not secrets). */
function localKeys(): { anon: string; service: string } {
  const env = execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const get = (k: string) => env.match(new RegExp(`^${k}="(.*)"$`, 'm'))?.[1] ?? '';
  return { anon: get('ANON_KEY'), service: get('SERVICE_ROLE_KEY') };
}

async function signedInUser() {
  const email = `sync-${randomUUID().slice(0, 8)}@example.test`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  const client = createClient(URL, anon, { auth: { persistSession: false } });
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
  return { id: data.user.id, client };
}

const device1: LocalState = {
  ...structuredClone(DEFAULT_STATE),
  onboarded: true, topics: ['ai', 'security'], keywords: ['claude'], packs: ['ai-news', 'security'], disabledSources: ['src1'],
  highlightsCap: 8, relevanceThreshold: 7, updatedAt: 1000,
  favorites: [{ key: 'k1', createdAt: 1, tags: ['models', 'later'] }],
  feedback: [{ key: 'k2', kind: 'less_like_this', createdAt: 2, topic: 'security', sourceKey: 'src9' }],
  reads: [{ date: '2026-12-01', finishedAt: 3, quizCorrect: 2, quizTotal: 3 }],
};

beforeAll(() => {
  const keys = localKeys();
  if (!keys.anon || !keys.service) throw new Error('Local Supabase is not running. Start it with `npm run db:start`.');
  anon = keys.anon;
  admin = createClient(URL, keys.service, { auth: { persistSession: false } });
});

afterAll(async () => {
  for (const id of users) await admin?.auth.admin.deleteUser(id).catch(() => {});
});

test('two devices: first sign-in uploads, a new device receives, changes and removals round-trip', async () => {
  const a = await signedInUser();
  const store = createUserStore(a.client, a.id);
  expect(await store.load()).toBeNull();

  const merged1 = await syncOnSignIn(device1, store, true);
  const up = await store.load();
  expect(up).toMatchObject({ onboarded: true, topics: ['ai', 'security'], keywords: ['claude'], packs: ['ai-news', 'security'], disabledSources: ['src1'], highlightsCap: 8, relevanceThreshold: 7 });
  expect(up!.favorites.map((f) => [f.key, [...f.tags].sort()])).toEqual([['k1', ['later', 'models']]]);
  expect(up!.feedback).toEqual([expect.objectContaining({ key: 'k2', kind: 'less_like_this', topic: 'security', sourceKey: 'src9' })]);
  expect(up!.reads).toEqual([{ date: '2026-12-01', finishedAt: 3, quizCorrect: 2, quizTotal: 3 }]);
  expect(merged1).toMatchObject({ highlightsCap: 8, favorites: [expect.objectContaining({ key: 'k1' })] });

  // A brand-new browser signs in from onboarding and gets everything.
  const device2 = await syncOnSignIn(structuredClone(DEFAULT_STATE), store, true);
  expect(device2).toMatchObject({ onboarded: true, highlightsCap: 8, keywords: ['claude'] });
  expect(device2.favorites[0]!.tags).toHaveLength(2);
  expect([device2.feedback.length, device2.reads.length]).toEqual([1, 1]);

  // Device 2 changes settings and unsaves the story (the write-through save).
  await store.save({ ...device2, highlightsCap: 5, relevanceThreshold: 3, keywords: ['rust'], favorites: [], updatedAt: 2000 });
  expect(await store.load()).toMatchObject({ highlightsCap: 5, relevanceThreshold: 3, keywords: ['rust'], favorites: [] });

  // Device 1 comes back (not its first sign-in on that device): Supabase wins.
  expect(await syncOnSignIn(merged1, store, false)).toMatchObject({ highlightsCap: 5, favorites: [] });
});

test('row-level security: another user can neither read nor change your rows', async () => {
  const a = await signedInUser();
  const b = await signedInUser();
  await createUserStore(a.client, a.id).save({ ...device1, updatedAt: 1000 });

  expect(await createUserStore(b.client, a.id).load()).toBeNull();
  expect((await b.client.from('favorites').insert({ user_id: a.id, story_key: 'evil' })).error).not.toBeNull();
  expect((await b.client.from('user_settings').update({ highlights_cap: 20 }).eq('user_id', a.id).select()).data ?? []).toEqual([]);
  expect(await createUserStore(a.client, a.id).load()).toMatchObject({ highlightsCap: 8, favorites: [expect.objectContaining({ key: 'k1' })] });
});

test('delete_my_account removes every synced row', async () => {
  const a = await signedInUser();
  await createUserStore(a.client, a.id).save({ ...device1, updatedAt: 1000 });
  expect((await a.client.rpc('delete_my_account')).error).toBeNull();
  for (const table of ['user_settings', 'favorites', 'favorite_tags', 'feedback', 'reads']) {
    const { count } = await admin.from(table).select('user_id', { count: 'exact', head: true }).eq('user_id', a.id);
    expect(count, table).toBe(0);
  }
});
