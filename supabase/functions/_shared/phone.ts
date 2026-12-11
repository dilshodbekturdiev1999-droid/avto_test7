// Phone numbers are entered/stored with inconsistent formatting (+998 or
// not, spaces, a stray extra digit, etc). Lookups first narrow down by the
// last 7 digits (cheap ilike), then samePhone() compares the last 9 digits
// (operator code + subscriber number): two numbers with the same last 7
// digits but different operators (90 / 91 / 93 ...) are different people.
export function getLast7Digits(input: string): string {
  return (input || '').replace(/\D/g, '').slice(-7)
}

// Uzbek local number: operator code (2 digits) + subscriber (7 digits).
export function getLast9Digits(input: string): string {
  return (input || '').replace(/\D/g, '').slice(-9)
}

// Same number? Last 9 digits when both have them; a short legacy entry
// (fewer than 9 digits) falls back to the old last-7 rule.
export function samePhone(a: string | null | undefined, b: string | null | undefined): boolean {
  const da = (a || '').replace(/\D/g, '')
  const db = (b || '').replace(/\D/g, '')
  if (da.length < 7 || db.length < 7) return false
  if (da.length >= 9 && db.length >= 9) return da.slice(-9) === db.slice(-9)
  return da.slice(-7) === db.slice(-7)
}
