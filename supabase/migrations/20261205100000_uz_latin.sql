-- Uzbek Latin ("O'zbekcha", app language code 'uzl') next to Uzbek Cyrillic.
-- Same rows and ids as the Cyrillic bank: the Latin text is a letter-for-letter
-- conversion (src/lib/uzScript.ts), so mistakes, bookmarks, duels and progress are shared.
alter table public.questions add column if not exists question_uz_lat text;
alter table public.answers add column if not exists answer_uz_lat text;
alter table public.topics add column if not exists title_uz_lat text;

-- Content that so far existed only in Latin gets its Cyrillic form.
alter table public.lessons add column if not exists title_uz_cyr text;
alter table public.traffic_signs add column if not exists title_uz_cyr text;
alter table public.traffic_signs add column if not exists description_uz_cyr text;
alter table public.traffic_signs add column if not exists category_uz_cyr text;
