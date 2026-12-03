-- A story that covers an event already published in the last 3 days points at the earlier story (its key and day),
-- and says whether it adds real news. The site hides it, or keeps it out of the top 3, for readers who read that day.
alter table public.scrub_stories
  add column repeat_of text,
  add column repeat_date text,
  add column repeat_update boolean not null default false;
