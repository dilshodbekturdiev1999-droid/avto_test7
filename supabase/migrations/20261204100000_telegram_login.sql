-- Telegram sign-in (app): a student signs in with his Telegram account, no password.
-- app_users keeps the student's name and Telegram identity so the bot can reach him
-- (news, offers). phone = only a number confirmed by Telegram (paid access follows it);
-- a number typed by hand goes to contact_phone and is used only for contact.
ALTER TABLE public.app_users
  ADD COLUMN IF NOT EXISTS full_name text,
  ADD COLUMN IF NOT EXISTS telegram_id bigint,
  ADD COLUMN IF NOT EXISTS telegram_username text,
  ADD COLUMN IF NOT EXISTS telegram_chat_id text,
  ADD COLUMN IF NOT EXISTS contact_phone text;

ALTER TABLE public.app_users ALTER COLUMN phone DROP NOT NULL;
ALTER TABLE public.app_users ALTER COLUMN password_hash DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_app_users_telegram_id ON public.app_users (telegram_id) WHERE telegram_id IS NOT NULL;

ALTER TABLE public.phone_verifications
  ADD COLUMN IF NOT EXISTS telegram_user_id bigint,
  ADD COLUMN IF NOT EXISTS telegram_username text,
  ADD COLUMN IF NOT EXISTS first_name text,
  ALTER COLUMN phone DROP NOT NULL;

ALTER TABLE public.phone_verifications
  DROP CONSTRAINT IF EXISTS phone_verifications_purpose_check;
ALTER TABLE public.phone_verifications
  ADD CONSTRAINT phone_verifications_purpose_check CHECK (purpose IN ('register', 'login', 'reset', 'tg_login'));

-- Deleted (anonymised) students no longer appear in the tournament table.
CREATE OR REPLACE FUNCTION public.get_duel_leaderboard()
 RETURNS TABLE(user_id uuid, login text, avatar_url text, battles bigint, correct_answers bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT
    u.id AS user_id,
    u.login,
    u.avatar_url,
    count(d.id) AS battles,
    sum(CASE WHEN d.challenger_id = u.id THEN coalesce(d.challenger_score, 0) ELSE coalesce(d.opponent_score, 0) END) AS correct_answers
  FROM public.app_users u
  JOIN public.duels d ON (d.challenger_id = u.id OR d.opponent_id = u.id) AND d.status = 'completed'
  WHERE u.deleted_at IS NULL
  GROUP BY u.id, u.login, u.avatar_url
  ORDER BY correct_answers DESC, battles ASC, u.login ASC
  LIMIT 100
$function$;
