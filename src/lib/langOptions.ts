import type { TestLang } from './testLang';

/** The three languages, each named in its own letters (as language pickers do). */
export const LANG_OPTIONS: { code: TestLang; short: string; name: string; script: string }[] = [
  { code: 'uz', short: 'Ўзб', name: 'Ўзбекча', script: 'Кирилл' },
  { code: 'uzl', short: 'O‘zb', name: 'O‘zbekcha', script: 'Lotin' },
  { code: 'ru', short: 'Рус', name: 'Русский', script: 'Кириллица' },
];
