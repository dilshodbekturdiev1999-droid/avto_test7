-- Sign in with Apple (iPhone app, App Store 4.8): Apple's stable user id ("sub").
ALTER TABLE public.app_users ADD COLUMN IF NOT EXISTS apple_sub text;
CREATE UNIQUE INDEX IF NOT EXISTS app_users_apple_sub_key ON public.app_users (apple_sub) WHERE apple_sub IS NOT NULL;
