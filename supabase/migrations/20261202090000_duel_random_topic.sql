-- Tournament duels: a random TOPIC, not 10 random questions.
-- Every random match and every friend challenge now plays all questions of one randomly chosen topic
-- (shuffled), however many there are. Both call duel_pick_questions(), so the function is replaced in place
-- (the count argument is kept for the old callers and ignored); the duel's total_questions follows the real
-- number of questions through a trigger, so neither duel_match_or_enqueue nor the edge function needs to change.

CREATE OR REPLACE FUNCTION public.duel_pick_questions(p_lang text, p_count integer DEFAULT 10)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  tid uuid;
  ids jsonb;
BEGIN
  IF p_lang = 'ru' THEN
    SELECT topic_id INTO tid FROM public.questions_ru GROUP BY topic_id ORDER BY random() LIMIT 1;
    SELECT coalesce(jsonb_agg(id ORDER BY random()), '[]'::jsonb) INTO ids FROM public.questions_ru WHERE topic_id = tid;
  ELSE
    SELECT topic_id INTO tid FROM public.questions GROUP BY topic_id ORDER BY random() LIMIT 1;
    SELECT coalesce(jsonb_agg(id ORDER BY random()), '[]'::jsonb) INTO ids FROM public.questions WHERE topic_id = tid;
  END IF;
  RETURN ids;
END
$$;

CREATE OR REPLACE FUNCTION public.duels_set_total_questions()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.question_ids IS NOT NULL AND jsonb_typeof(NEW.question_ids) = 'array' THEN
    NEW.total_questions := jsonb_array_length(NEW.question_ids);
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS duels_set_total_questions ON public.duels;
CREATE TRIGGER duels_set_total_questions
  BEFORE INSERT ON public.duels
  FOR EACH ROW EXECUTE FUNCTION public.duels_set_total_questions();
