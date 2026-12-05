import type { TestLang } from '@/lib/testLang';
import { toUzLatinCached } from '@/lib/uzScript';
import { SHEET_RU, UNIT_RU, VALUE_RU } from './ru';
import { SHEET_CYR, UNIT_CYR, VALUE_CYR } from './cyr';

type Dict = Record<string, string>;
const pick = (s: string, lang: TestLang, ru: Dict, cyr: Dict): string => {
  if (lang === 'ru') return ru[s] ?? s;
  const c = cyr[s] ?? s;
  return lang === 'uzl' ? toUzLatinCached(c) : c;
};

/** A cheat-sheet line in the student's language (the source lines are keys). */
export const sheetText = (s: string, lang: TestLang) => pick(s, lang, SHEET_RU, SHEET_CYR);
export const sheetUnit = (s: string, lang: TestLang) => pick(s, lang, UNIT_RU, UNIT_CYR);
export const sheetValue = (s: string, lang: TestLang) => pick(s, lang, VALUE_RU, VALUE_CYR);
