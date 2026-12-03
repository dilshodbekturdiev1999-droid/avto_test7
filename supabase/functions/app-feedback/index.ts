import { corsHeaders } from '../_shared/cors.ts'
import { createDb } from '../_shared/db.ts'
import { validateSession } from '../_shared/session.ts'

// Screen ratings from the Telegram Mini App (the owner checks the app inside Telegram).
//
// POST {session_token, device_id, rating 1-5|null, comment, screen, viewport, platform}
//   -> saved in app_feedback and sent to the admin Telegram chat.
// POST {action:'setup-menu', url, all?} with the service key as Bearer (all: every chat)
//   -> puts a "Prava On" web-app button in the admin chat's bot menu (only that chat),
//      and answers who that chat is, so we can check it is the right person.
// GET with the service key as Bearer -> the last 100 ratings.

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

async function bot(method: string, payload: Record<string, unknown>) {
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN')
  if (!token) return { ok: false, description: 'no bot token' }
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  })
  return await r.json()
}

const isAdmin = (req: Request) => {
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  return !!key && req.headers.get('authorization') === `Bearer ${key}`
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const db = createDb()
    if (req.method === 'GET') {
      if (!isAdmin(req)) return json({ error: 'unauthorized' }, 401)
      const { data, error } = await db.from('app_feedback').select('*').order('created_at', { ascending: false }).limit(100)
      if (error) throw error
      return json({ data })
    }
    const b = await req.json().catch(() => ({}))

    if (b.action === 'setup-menu') {
      if (!isAdmin(req)) return json({ error: 'unauthorized' }, 401)
      if (b.all) {
        // the bot's default menu button: every chat gets "Prava On"
        const set = await bot('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Prava On', web_app: { url: String(b.url) } } })
        const now = await bot('getChatMenuButton', {})
        return json({ set, now: now.result })
      }
      const chatId = Deno.env.get('ADMIN_TELEGRAM_CHAT_ID')
      if (!chatId) return json({ error: 'no admin chat' }, 400)
      const chat = await bot('getChat', { chat_id: chatId })
      const c = chat.result ?? {}
      const who = { id: c.id, first_name: c.first_name, last_name: c.last_name, username: c.username, type: c.type }
      if (b.dry) return json({ chat: who })
      const set = await bot('setChatMenuButton', {
        chat_id: chatId,
        menu_button: { type: 'web_app', text: 'Prava On', web_app: { url: String(b.url) } },
      })
      const now = await bot('getChatMenuButton', { chat_id: chatId })
      return json({ chat: who, set, now: now.result })
    }

    const s = await validateSession(db, b.session_token, b.device_id, req)
    if ('error' in s) return json({ error: s.error }, 401)
    const rating = Number.isInteger(b.rating) && b.rating >= 1 && b.rating <= 5 ? b.rating : null
    const row = {
      user_id: s.user.id,
      login: s.user.login,
      rating,
      comment: String(b.comment ?? '').slice(0, 2000),
      screen: String(b.screen ?? '').slice(0, 200),
      viewport: String(b.viewport ?? '').slice(0, 60),
      platform: String(b.platform ?? '').slice(0, 80),
    }
    const { error } = await db.from('app_feedback').insert(row)
    if (error) throw error
    const chatId = Deno.env.get('ADMIN_TELEGRAM_CHAT_ID')
    if (chatId) {
      const stars = rating ? '★'.repeat(rating) + '☆'.repeat(5 - rating) : '—'
      await bot('sendMessage', {
        chat_id: chatId,
        text: `Баҳо ${stars}\nЭкран: ${row.screen}\n${row.comment || ''}\n(${row.login}, ${row.viewport}, ${row.platform})`,
      }).catch(() => {})
    }
    return json({ ok: true })
  } catch (e) {
    console.error('app-feedback', e)
    return json({ error: 'server_error' }, 500)
  }
})
