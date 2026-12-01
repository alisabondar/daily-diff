import { defineConfig } from 'vitest/config';

// Opt-in integration tests against the local Supabase stack (`npm run db:start` first). Run with `npm run db:sync`.
// Kept out of `npm test`, which never touches the network.
export default defineConfig({
  test: { include: ['supabase/tests/**/*.test.ts'], testTimeout: 30_000, hookTimeout: 60_000 },
});
