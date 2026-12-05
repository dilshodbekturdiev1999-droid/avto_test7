import { useTestLang } from './useTestLang';
import { toUzLatinCached } from '@/lib/uzScript';
import type { TestLang } from '@/lib/testLang';

/** The same rule outside React: t(uz, ru) for a given language. */
export function tr(lang: TestLang, uz: string, ru: string): string {
  return lang === 'ru' ? ru : lang === 'uzl' ? toUzLatinCached(uz) : uz;
}

// In-app UI translation helper: t('уз текст', 'рус текст'). Kept inline next
// to each string (no central dictionary) so translations stay easy to spot
// and edit alongside the markup that uses them. Driven by the same
// browser-local test_lang preference as the question content itself.
// Uzbek Latin needs no third argument: it is the Uzbek text in Latin letters.
export function useT() {
  const [lang] = useTestLang();
  return (uz: string, ru: string) => tr(lang, uz, ru);
}
