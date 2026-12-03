-- Tournament table: places by points (correct answers in finished duels with real players);
-- equal points still get distinct places in a fixed order (fewer duels first = better
-- accuracy, then name), so the list never reshuffles between visits.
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
  GROUP BY u.id, u.login, u.avatar_url
  ORDER BY correct_answers DESC, battles ASC, u.login ASC
  LIMIT 100
$function$;
