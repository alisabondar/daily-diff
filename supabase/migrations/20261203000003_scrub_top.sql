-- Each published day's top story, for the archive list: the highest-scored story that isn't a plain repeat of an
-- earlier day. security_invoker makes the view respect scrub_stories' row-level security (public read).
create view public.scrub_top with (security_invoker = true) as
select distinct on (date)
  key, date, title, links, source_keys, pack, category, topic, score, summary, stats, pros, cons, read_minutes, published_at,
  repeat_of, repeat_date, repeat_update
from public.scrub_stories
order by date desc, (repeat_of is not null and not repeat_update), score desc, key;

grant select on public.scrub_top to anon, authenticated;
