-- Move the scrub trigger earlier: 07:30, 08:30, 09:30 and 10:30 UTC, which covers 03:30, 04:30 and 05:30 ET in
-- both winter and summer (pg_cron runs in UTC). `scrub --scheduled` publishes from 03:00 ET and skips once today
-- is published, so the extra slots cost about a minute each. cron.schedule replaces the job with the same name.
select cron.schedule('scrub-dispatch', '30 7-10 * * *', 'select private.dispatch_scrub()');
