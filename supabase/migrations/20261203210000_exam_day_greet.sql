-- Exam day: every morning (08:00 Tashkent) the bot wishes luck to students whose exam is today.
-- The chat is the one that verified the student's phone (phone_verifications), so no new link
-- is needed; exam_greeted_on makes it once per exam date.
ALTER TABLE public.app_users ADD COLUMN IF NOT EXISTS exam_greeted_on date;

CREATE OR REPLACE FUNCTION public.exam_day_targets()
 RETURNS TABLE(user_id uuid, login text, chat_id text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT u.id, u.login, v.telegram_chat_id
  FROM public.app_users u
  JOIN LATERAL (
    SELECT telegram_chat_id FROM public.phone_verifications pv
    WHERE pv.phone = u.phone AND pv.verified AND pv.telegram_chat_id IS NOT NULL
    ORDER BY pv.created_at DESC LIMIT 1
  ) v ON true
  WHERE u.exam_date = (now() AT TIME ZONE 'Asia/Tashkent')::date
    AND (u.exam_greeted_on IS NULL OR u.exam_greeted_on < u.exam_date)
$function$;
REVOKE ALL ON FUNCTION public.exam_day_targets() FROM anon, authenticated;

-- Schedule (set up directly in the database, like expire-access / reconcile-payments, because
-- the call carries the function's secret, which must not be in this public repo):
--   cron.schedule('exam-day-greet', '0 3 * * *', net.http_post(.../functions/v1/exam-day-greet,
--   headers {"x-cron-secret": <EXAM_GREET_SECRET>})) -- 03:00 UTC = 08:00 in Tashkent.
