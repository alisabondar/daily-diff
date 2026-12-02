-- A second, independent trigger for the morning scrub. GitHub's own cron is best-effort: it has started the
-- scheduled runs hours late, early, or not at all. pg_cron (UTC only) calls GitHub's workflow-dispatch API at
-- 07:30, 08:30, 09:30 and 10:30 UTC, which covers 03:30, 04:30 and 05:30 ET in both winter and summer, with
-- `scheduled: true`: a run before 03:00 ET or after today is published skips, exactly like a cron run.
--
-- It needs two Vault secrets, set once by the project owner (never in this file):
--   select vault.create_secret('<fine-grained token: this repo only, Actions: read and write>', 'scrub_dispatch_token');
--   select vault.create_secret('<owner>/<repo>', 'scrub_dispatch_repo');
-- Without them (local stacks, forks that don't want it) the job does nothing.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Not in an exposed schema: PostgREST never offers it as an RPC.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.dispatch_scrub() returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  token text := (select decrypted_secret from vault.decrypted_secrets where name = 'scrub_dispatch_token');
  repo text := (select decrypted_secret from vault.decrypted_secrets where name = 'scrub_dispatch_repo');
begin
  if token is null or repo is null then
    return;
  end if;
  perform net.http_post(
    url := 'https://api.github.com/repos/' || repo || '/actions/workflows/scrub.yml/dispatches',
    body := jsonb_build_object('ref', 'main', 'inputs', jsonb_build_object('scheduled', 'true')),
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || token,
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2026-03-10',
      'User-Agent', 'daily-diff-scrub-trigger'
    ),
    timeout_milliseconds := 10000
  );
end;
$$;

revoke all on function private.dispatch_scrub() from public, anon, authenticated;

select cron.schedule('scrub-dispatch', '30 7-10 * * *', 'select private.dispatch_scrub()');
