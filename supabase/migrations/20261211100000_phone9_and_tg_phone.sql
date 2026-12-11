-- 1) allowed_phones.phone9: the last 9 digits of the number (operator code +
--    subscriber), whatever way it was typed (+998, spaces, dashes). Access is
--    looked up by exact phone9 instead of "ends with the last 7 digits", which
--    mixed up numbers of different operators (90/91/93 ...) and missed numbers
--    typed with spaces.
ALTER TABLE public.allowed_phones
  ADD COLUMN IF NOT EXISTS phone9 text
  GENERATED ALWAYS AS (right(regexp_replace(coalesce(telefon_raqami, ''), '\D', '', 'g'), 9)) STORED;
CREATE INDEX IF NOT EXISTS allowed_phones_phone9_idx ON public.allowed_phones (phone9);

-- 2) App: a signed-in Telegram student confirms his number in the bot
--    (purpose 'tg_phone'); user_id = the account that asked.
ALTER TABLE public.phone_verifications ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.phone_verifications DROP CONSTRAINT IF EXISTS phone_verifications_purpose_check;
ALTER TABLE public.phone_verifications ADD CONSTRAINT phone_verifications_purpose_check
  CHECK (purpose = ANY (ARRAY['register'::text, 'login'::text, 'reset'::text, 'tg_login'::text, 'tg_phone'::text]));
