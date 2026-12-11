// Requests from the website prava-on.com. On the site the paid extras
// (Avtodrom, 1200+, tournament, final test 50/100/200) are open to every
// signed-in student (owner, 2026-12-11); the app (origin https://localhost /
// capacitor://localhost, or the Telegram Mini App on github.io) keeps the
// paid rules. The Origin header is set by the browser.
const SITE_ORIGINS = new Set(['https://prava-on.com', 'https://www.prava-on.com'])

export function isSiteRequest(req: Request): boolean {
  return SITE_ORIGINS.has(req.headers.get('origin') ?? '')
}
