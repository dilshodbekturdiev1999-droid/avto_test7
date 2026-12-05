/**
 * Uzbek Cyrillic ⇄ Latin, by the official 1995 alphabet.
 *
 * toUzLatin() is the one converter for everything shown in «O‘zbekcha (lotin)»: UI strings
 * (useT), question/answer/topic texts (the DB `_lat` columns are filled with it, and it is the
 * fallback for anything added later). Rules:
 *   Е → ye at the start of a word, after a vowel, after ъ/ь; otherwise e
 *   Ц → ts after a vowel; otherwise s
 *   Ъ → ’ (tutuq) — but before е/ё/ю/я (Russian words: подъём, объезд) it only makes the y
 *   Ь → dropped; Ў/Ғ → o‘/g‘ with «‘» (U+2018), the mark the sign data already uses
 *   digraphs follow the word's case: Шарт → Shart, ШАРТ → SHART
 * A word that mixes Latin look-alike letters into Cyrillic (typos like «pухсат») is read as
 * Cyrillic first. Latin words, digits and punctuation pass through unchanged.
 *
 * toUzCyrillic() is only for the one-time conversion of content that exists in Latin only
 * (signs, cheat sheets, exam centres); its output is reviewed by hand before it is used.
 * No imports: the data scripts run this file directly with Node.
 */

export const OQ = '‘'; // o‘ g‘
export const TUTUQ = '’'; // ъ

const RU_PREFIX = /^(об|под|над|в|с|из|раз|от|пред|суб|ин|кон|ад|меж|сверх|двух|трёх|трех)$/;
const VOWELS = new Set('аеёиоуэюяўыaeiou'.split(''));
const CYR_LETTER = /[Ѐ-ӿ]/;
const LAT_LETTER = /[A-Za-z]/;

// Latin letters that look like Cyrillic ones (only used inside mixed-script words)
const LOOKALIKE: Record<string, string> = {
  a: 'а', e: 'е', o: 'о', p: 'р', c: 'с', x: 'х', y: 'у', k: 'к', m: 'м', t: 'т',
  A: 'А', E: 'Е', O: 'О', P: 'Р', C: 'С', X: 'Х', Y: 'У', K: 'К', M: 'М', T: 'Т', H: 'Н', B: 'В',
};

const BASE: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l',
  м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ч: 'ch',
  ш: 'sh', щ: 'sh', ы: 'i', э: 'e', ю: 'yu', я: 'ya', ё: 'yo', ў: 'o' + OQ, қ: 'q', ғ: 'g' + OQ,
  ҳ: 'h', һ: 'h', ь: '',
};

/** Normalise a mixed-script word (Cyrillic with Latin look-alikes) to pure Cyrillic. */
export function fixLookalikes(word: string): string {
  if (!CYR_LETTER.test(word) || !LAT_LETTER.test(word)) return word;
  let out = '';
  for (const ch of word) out += LOOKALIKE[ch] ?? ch;
  return out;
}

function isUpper(ch: string): boolean {
  return ch !== ch.toLowerCase() && ch === ch.toUpperCase();
}

function convertWord(word: string): string {
  const w = fixLookalikes(word);
  const chars = [...w];
  const letters = chars.filter((c) => c.toLowerCase() !== c.toUpperCase());
  const allCaps = letters.length > 1 && letters.every(isUpper);
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const lo = ch.toLowerCase();
    const prev = i > 0 ? chars[i - 1].toLowerCase() : '';
    const next = i + 1 < chars.length ? chars[i + 1].toLowerCase() : '';
    let lat: string;
    if (lo === 'е') {
      lat = i === 0 || VOWELS.has(prev) || prev === 'ъ' || prev === 'ь' ? 'ye' : 'e';
    } else if (lo === 'ц') {
      lat = VOWELS.has(prev) ? 'ts' : 's';
    } else if (lo === 'ъ') {
      // Russian prefix words (объезд, въезд, подъём, съезд) → only the y; Uzbek words keep ’ (меъёр → me’yor)
      const head = chars.slice(0, i).join('').toLowerCase();
      lat = 'еёюя'.includes(next) && RU_PREFIX.test(head) ? '' : TUTUQ;
    } else if (lo === 'с' && next === 'ҳ') {
      lat = 's' + TUTUQ; // сҳ → s’h, so it is not read as «sh»
    } else if (lo in BASE) {
      lat = BASE[lo];
    } else {
      out += ch; // Latin, digits, punctuation
      continue;
    }
    if (isUpper(ch) && lat) {
      lat = allCaps ? lat.toUpperCase() : lat[0].toUpperCase() + lat.slice(1);
    }
    out += lat;
  }
  return out;
}

// A "word" = letters (any script) and apostrophes inside it; everything else is passed through.
const WORD = /[\p{L}\p{M}]+/gu;

/** Uzbek Cyrillic → Uzbek Latin. Text with no Cyrillic is returned unchanged. */
export function toUzLatin(text: string): string {
  if (!text || !CYR_LETTER.test(text)) return text;
  return text.replace(WORD, (w) => (CYR_LETTER.test(w) ? convertWord(w) : w));
}

const cache = new Map<string, string>();
/** Same as toUzLatin, memoised (UI strings are converted on every render). */
export function toUzLatinCached(text: string): string {
  let v = cache.get(text);
  if (v === undefined) {
    v = toUzLatin(text);
    if (cache.size > 5000) cache.clear();
    cache.set(text, v);
  }
  return v;
}

// ---------- Latin → Cyrillic (one-time conversion, reviewed by hand) ----------

const APOS = /[‘’'ʻʼ`´]/;
const L2C_SINGLE: Record<string, string> = {
  a: 'а', b: 'б', d: 'д', f: 'ф', g: 'г', h: 'ҳ', i: 'и', j: 'ж', k: 'к', l: 'л', m: 'м', n: 'н',
  o: 'о', p: 'п', q: 'қ', r: 'р', s: 'с', t: 'т', u: 'у', v: 'в', x: 'х', y: 'й', z: 'з', c: 'ц', w: 'в',
};
const L2C_VOWELS = new Set('aeiou'.split(''));

function convertLatinWord(word: string): string {
  const chars = [...word];
  const letters = chars.filter((c) => c.toLowerCase() !== c.toUpperCase());
  const allCaps = letters.length > 1 && letters.every(isUpper);
  let out = '';
  let i = 0;
  const lc = (k: number) => (chars[k] ?? '').toLowerCase();
  const prevLetter = () => {
    for (let k = i - 1; k >= 0; k--) if (!APOS.test(chars[k])) return lc(k);
    return '';
  };
  const emit = (cyr: string, srcUpper: boolean) => {
    out += srcUpper ? (allCaps ? cyr.toUpperCase() : cyr[0].toUpperCase() + cyr.slice(1)) : cyr;
  };
  while (i < chars.length) {
    const c = lc(i);
    const up = isUpper(chars[i]);
    const n1 = lc(i + 1);
    if ((c === 'o' || c === 'g') && APOS.test(chars[i + 1] ?? '')) {
      emit(c === 'o' ? 'ў' : 'ғ', up); i += 2; continue;
    }
    if (c === 's' && n1 === 'h') { emit('ш', up); i += 2; continue; }
    // ts before i is the loanword ц (mototsikl, stansiya → no; statsionar, evakuatsiya, mototsikl)
    if (c === 't' && n1 === 's' && lc(i + 2) === 'i') { emit('ц', up); i += 2; continue; }
    if (c === 'c' && n1 === 'h') { emit('ч', up); i += 2; continue; }
    if (c === 'y' && 'oaue'.includes(n1) && n1) {
      // yo‘ = й + ў (yo‘l → йўл)
      if (n1 === 'o' && APOS.test(chars[i + 2] ?? '')) { emit('й', up); i += 1; continue; }
      const map: Record<string, string> = { o: 'ё', a: 'я', u: 'ю', e: 'е' };
      // consonant + ye inside a word = Russian ъе (obyekt → объект, podyezd → подъезд)
      const p = prevLetter();
      if (n1 === 'e' && p && !L2C_VOWELS.has(p)) out += allCaps ? 'Ъ' : 'ъ';
      emit(map[n1], up); i += 2; continue;
    }
    if (c === 'e') {
      const p = prevLetter();
      emit(i === 0 || L2C_VOWELS.has(p) ? 'э' : 'е', up); i += 1; continue;
    }
    if (APOS.test(chars[i])) { out += 'ъ'; i += 1; continue; }
    if (c in L2C_SINGLE) { emit(L2C_SINGLE[c], up); i += 1; continue; }
    out += chars[i]; i += 1;
  }
  return out;
}

const LAT_WORD = /[A-Za-z][A-Za-z‘’'ʻʼ`´]*/g;

/** Uzbek Latin → Uzbek Cyrillic (for the one-time conversion; review the result). */
export function toUzCyrillic(text: string): string {
  if (!text) return text;
  return text.replace(LAT_WORD, (w) => {
    return convertLatinWord(w); // a trailing ’ is the tutuq too (Jome’ → Жомеъ)
  });
}
