import { safeStorage } from './safeStorage';
import { toUzLatin } from './uzScript';

/**
 * The student's language: Uzbek in Cyrillic ('uz', the default), Uzbek in Latin ('uzl')
 * or Russian ('ru'). Both Uzbek scripts are the same Uzbek bank (same questions, ids,
 * answers) — only the letters differ — so the server and everything stored by id
 * (mistakes, bookmarks, duels, progress) treat them as one language: contentLang().
 */
export type TestLang = 'uz' | 'uzl' | 'ru';
export type ContentLang = 'uz' | 'ru';

const KEY = 'test_lang';
const CHANGE_EVENT = 'test_lang_change';

function parse(v: string | null): TestLang | null {
  return v === 'uz' || v === 'uzl' || v === 'ru' ? v : null;
}

export function getTestLang(): TestLang {
  return parse(safeStorage.getItem(KEY)) ?? 'uz';
}

/** True once the student picked a language (the first screen asks before anything else). */
export function hasChosenLang(): boolean {
  return parse(safeStorage.getItem(KEY)) !== null;
}

/** The bank/server language: both Uzbek scripts are 'uz'. */
export function contentLang(lang: TestLang = getTestLang()): ContentLang {
  return lang === 'ru' ? 'ru' : 'uz';
}

/** Locale for dates. Browsers have no short Uzbek-Latin month names (they print "M12"), so the
 *  Latin script formats in Uzbek Cyrillic and the text goes through toUzLatin (see formatDate). */
export function langLocale(lang: TestLang = getTestLang()): string {
  return lang === 'ru' ? 'ru-RU' : 'uz-Cyrl-UZ';
}

/** A date in the student's language and letters: «29 дек», «29 dek», «29 дек.». */
export function formatDate(date: Date | number, lang: TestLang, opts: Intl.DateTimeFormatOptions): string {
  const s = new Intl.DateTimeFormat(langLocale(lang), opts).format(date);
  return lang === 'uzl' ? toUzLatin(s) : s;
}

function applyDocumentLang(lang: TestLang) {
  if (typeof document !== 'undefined') document.documentElement.lang = lang === 'ru' ? 'ru' : lang === 'uzl' ? 'uz-Latn' : 'uz-Cyrl';
}
applyDocumentLang(getTestLang());

export function setTestLang(lang: TestLang) {
  safeStorage.setItem(KEY, lang);
  // the offer / privacy pages and the site's landing use their own setting: keep them in step
  safeStorage.setItem('landing_lang', lang);
  applyDocumentLang(lang);
  window.dispatchEvent(new Event(CHANGE_EVENT));
  window.dispatchEvent(new Event('landing_lang_change'));
}

export { CHANGE_EVENT as TEST_LANG_CHANGE_EVENT };
