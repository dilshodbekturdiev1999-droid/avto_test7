-- Report / hide a player (App Store 1.2: user-generated content needs a way to report
-- objectionable content and to block abusive users). Logins and photos of other students
-- are shown in the tournament, the leaderboard, duels and friend search.
CREATE TABLE IF NOT EXISTS public.user_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  target_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  reason text NOT NULL,
  context text,
  created_at timestamptz NOT NULL DEFAULT now(),
  handled_at timestamptz
);
CREATE INDEX IF NOT EXISTS user_reports_target_idx ON public.user_reports (target_id);
ALTER TABLE public.user_reports ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.user_blocks (
  blocker_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id)
);
CREATE INDEX IF NOT EXISTS user_blocks_blocked_idx ON public.user_blocks (blocked_id);
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;

-- Matchmaking never pairs two students when one has hidden the other.
CREATE OR REPLACE FUNCTION public.duel_match_or_enqueue(p_user uuid, p_lang text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  partner uuid;
  new_id uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('duel_queue'));

  DELETE FROM public.duel_queue WHERE heartbeat_at < now() - interval '30 seconds';
  DELETE FROM public.duel_queue WHERE user_id = p_user;

  -- Already in a live duel: nothing to match.
  IF EXISTS (
    SELECT 1 FROM public.duels
    WHERE status IN ('pending', 'active') AND (challenger_id = p_user OR opponent_id = p_user)
  ) THEN
    RETURN NULL;
  END IF;

  SELECT q.user_id INTO partner
  FROM public.duel_queue q
  WHERE q.lang = p_lang
    AND q.user_id <> p_user
    -- not the same person again within 10 minutes
    AND NOT EXISTS (
      SELECT 1 FROM public.duels d
      WHERE d.created_at > now() - interval '10 minutes'
        AND ((d.challenger_id = p_user AND d.opponent_id = q.user_id)
          OR (d.challenger_id = q.user_id AND d.opponent_id = p_user))
    )
    -- neither has hidden the other
    AND NOT EXISTS (
      SELECT 1 FROM public.user_blocks b
      WHERE (b.blocker_id = p_user AND b.blocked_id = q.user_id)
         OR (b.blocker_id = q.user_id AND b.blocked_id = p_user)
    )
  ORDER BY q.enqueued_at
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF partner IS NULL THEN
    INSERT INTO public.duel_queue (user_id, lang) VALUES (p_user, p_lang);
    RETURN NULL;
  END IF;

  DELETE FROM public.duel_queue WHERE user_id = partner;

  INSERT INTO public.duels
    (challenger_id, opponent_id, status, source, lang, question_ids, start_at, responded_at, total_questions)
  VALUES
    (partner, p_user, 'active', 'random', p_lang, public.duel_pick_questions(p_lang, 10),
     now() + interval '6 seconds', now(), 10)
  RETURNING id INTO new_id;

  RETURN new_id;
END
$function$;
