import { corsHeaders } from '../_shared/cors.ts'
import { createDb } from '../_shared/db.ts'
import { getLast7Digits, samePhone } from '../_shared/phone.ts'
import { botUrlFor } from '../_shared/telegram.ts'
import { issueSession } from '../_shared/issueSession.ts'
import { validateSession } from '../_shared/session.ts'
import { verifyInitData, tgFullName, type TgUser } from '../_shared/telegramInitData.ts'

// Sign-in with Telegram (app). No password, no "the number must match" rule:
//  - inside Telegram (Mini App) the signed launch data says who the student is;
//  - in the APK / a browser the student taps Start in our bot, which tells us his Telegram account.
// Since 2026-12-11 nothing is asked: a new student gets an account named after his Telegram
// name right away (App Store 5.1.1: no personal data that the app does not need).
// A paid student confirms his number later ("phone_start" / "phone_status": the bot asks him to
// share his contact). A Telegram-confirmed number that already belongs to an older
// login+password account signs into THAT account (progress and payments stay) and links it.
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

type Db = ReturnType<typeof createDb>

interface Identity {
  tgId: number
  username: string | null
  firstName: string
  chatId: string | null
  phone: string | null // confirmed by Telegram (shared contact)
}

const cleanName = (s: unknown) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, 80) : '')
const typedPhone = (s: unknown) => {
  const d = typeof s === 'string' ? s.replace(/\D/g, '') : ''
  const local = d.length >= 12 && d.startsWith('998') ? d.slice(3) : d
  return local.length === 9 ? `+998${local}` : null
}

// A number the student shared from Telegram in the last day (Mini App requestContact or the bot).
async function sharedPhone(db: Db, tgId: number): Promise<string | null> {
  const { data } = await db
    .from('phone_verifications')
    .select('phone')
    .eq('telegram_user_id', tgId)
    .eq('verified', true)
    .not('phone', 'is', null)
    .gt('created_at', new Date(Date.now() - 24 * 3600 * 1000).toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  return (data?.phone as string | undefined) ?? null
}

async function userByTelegram(db: Db, tgId: number) {
  const { data } = await db.from('app_users').select('id, full_name, phone').eq('telegram_id', tgId).is('deleted_at', null).maybeSingle()
  return data
}

async function userByPhone(db: Db, phone: string, exceptId?: string) {
  const last7 = getLast7Digits(phone)
  if (!last7) return null
  const { data } = await db
    .from('app_users')
    .select('id, full_name, telegram_id, is_shared, phone')
    .ilike('phone', `%${last7}`)
    .is('deleted_at', null)
    .limit(10)
  const hit = (data ?? []).find((u) => u.id !== exceptId && samePhone(u.phone, phone))
  return hit && !hit.is_shared ? hit : null
}

async function createUser(db: Db, id: Identity, fullName: string, phone: string | null, contact: string | null) {
  const { data: user, error } = await db
    .from('app_users')
    .insert({
      login: await uniqueLogin(db, id),
      phone,
      contact_phone: contact,
      full_name: fullName,
      telegram_id: id.tgId,
      telegram_username: id.username,
      telegram_chat_id: id.chatId,
      trial_expires_at: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
    })
    .select('id')
    .single()
  if (error) throw error
  await db.from('user_stats').insert({ user_id: user.id })
  return user.id as string
}

const nameOf = (id: Identity) => cleanName(id.firstName) || cleanName(id.username) || 'Prava On'

async function uniqueLogin(db: Db, id: Identity): Promise<string> {
  const base = (id.username || '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20)
  const candidates = base.length >= 3 ? [base] : []
  for (let i = 0; i < 6; i++) candidates.push(`${base.length >= 3 ? base : 'user'}${Math.floor(1000 + Math.random() * 899000)}`)
  for (const c of candidates) {
    const { data } = await db.from('app_users').select('id').ilike('login', c).maybeSingle()
    if (!data) return c
  }
  return `user${id.tgId}`
}

async function linkTelegram(db: Db, userId: string, id: Identity, extra: Record<string, unknown> = {}) {
  // The Telegram account moves to this student: unlink it from any other (old) account first.
  await db.from('app_users').update({ telegram_id: null }).eq('telegram_id', id.tgId).neq('id', userId)
  await db.from('app_users').update({
    telegram_id: id.tgId,
    telegram_username: id.username,
    ...(id.chatId ? { telegram_chat_id: id.chatId } : {}),
    ...extra,
  }).eq('id', userId)
}

// Signed in already, or what the profile screen needs.
async function signInOrAsk(db: Db, id: Identity, deviceId: string) {
  const existing = await userByTelegram(db, id.tgId)
  if (existing) {
    await linkTelegram(db, existing.id, id)
    return json({ data: await issueSession(db, existing.id, deviceId) })
  }
  const phone = id.phone ?? (await sharedPhone(db, id.tgId))
  if (phone) {
    const old = await userByPhone(db, phone)
    if (old) {
      await linkTelegram(db, old.id, id)
      return json({ data: await issueSession(db, old.id, deviceId) })
    }
  }
  // New student: an account right away, nothing asked.
  const userId = await createUser(db, id, nameOf(id), phone, null)
  return json({ data: await issueSession(db, userId, deviceId) })
}

function identityFromTg(u: TgUser): Identity {
  // In a private chat with the bot the chat id equals the user id.
  return { tgId: u.id, username: u.username ?? null, firstName: tgFullName(u), chatId: String(u.id), phone: null }
}

async function identityFromVerification(db: Db, verificationId: unknown): Promise<Identity | 'pending' | 'expired'> {
  if (!verificationId || typeof verificationId !== 'string') return 'expired'
  const { data: row } = await db
    .from('phone_verifications')
    .select('purpose, verified, expires_at, phone, telegram_user_id, telegram_username, first_name, telegram_chat_id')
    .eq('id', verificationId)
    .maybeSingle()
  if (!row || row.purpose !== 'tg_login') return 'expired'
  if (new Date(row.expires_at).getTime() < Date.now()) return 'expired'
  if (!row.verified || !row.telegram_user_id) return 'pending'
  return {
    tgId: Number(row.telegram_user_id),
    username: row.telegram_username,
    firstName: row.first_name || '',
    chatId: row.telegram_chat_id,
    phone: row.phone,
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const body = await req.json()
    const { action, device_id } = body
    const db = createDb()

    if (action === 'start') {
      const { data: row, error } = await db
        .from('phone_verifications')
        .insert({ purpose: 'tg_login', expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString() })
        .select('id')
        .single()
      if (error) throw error
      return json({ data: { verification_id: row.id, bot_url: botUrlFor(row.id) } })
    }

    // A signed-in student confirms his number in the bot (paid access follows a confirmed number).
    if (action === 'phone_start' || action === 'phone_status') {
      const session = await validateSession(db, body.session_token, device_id, req)
      if ('error' in session) return json({ error: session.error }, 401)
      if (session.user.isShared) return json({ error: 'not_allowed' }, 403)
      const me = session.user.id

      if (action === 'phone_start') {
        await db.from('phone_verifications').delete().eq('user_id', me).eq('purpose', 'tg_phone')
        const { data: row, error } = await db
          .from('phone_verifications')
          .insert({ purpose: 'tg_phone', user_id: me, expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString() })
          .select('id')
          .single()
        if (error) throw error
        return json({ data: { verification_id: row.id, bot_url: botUrlFor(row.id) } })
      }

      const { data: row } = await db
        .from('phone_verifications')
        .select('id, purpose, user_id, verified, expires_at, phone, telegram_user_id, telegram_username, first_name, telegram_chat_id')
        .eq('id', body.verification_id ?? '')
        .maybeSingle()
      if (!row || row.purpose !== 'tg_phone' || row.user_id !== me || new Date(row.expires_at).getTime() < Date.now()) {
        return json({ data: { state: 'expired' } })
      }
      if (!row.verified || !row.phone || !row.telegram_user_id) return json({ data: { state: 'pending' } })
      await db.from('phone_verifications').delete().eq('id', row.id)

      const tgIdentity: Identity = {
        tgId: Number(row.telegram_user_id),
        username: row.telegram_username,
        firstName: row.first_name || '',
        chatId: row.telegram_chat_id,
        phone: row.phone,
      }
      // The number belongs to an older account (the one he paid on, e.g. on the site):
      // move Telegram to that account and sign the app into it.
      const old = await userByPhone(db, row.phone, me)
      if (old) {
        await linkTelegram(db, old.id, tgIdentity)
        return json({ data: { state: 'switched', session: await issueSession(db, old.id, device_id) } })
      }
      await db.from('app_users').update({ phone: row.phone, contact_phone: null }).eq('id', me)
      return json({ data: { state: 'done' } })
    }

    if (action === 'link' || action === 'profile') {
      const session = await validateSession(db, body.session_token, device_id, req)
      if ('error' in session) return json({ error: session.error }, 401)
      if (session.user.isShared) return json({ data: { ok: true } })
      if (action === 'link') {
        const tg = await verifyInitData(body.init_data)
        if (!tg) return json({ error: 'bad_init_data' }, 403)
        const other = await userByTelegram(db, tg.id)
        // A Telegram account that already has its own Prava On account stays with it.
        if (!other || other.id === session.user.id) await linkTelegram(db, session.user.id, identityFromTg(tg))
        return json({ data: { ok: true } })
      }
      const update: Record<string, unknown> = {}
      const name = cleanName(body.full_name)
      if (name.length >= 2) update.full_name = name
      const phone = typedPhone(body.phone)
      if (phone) update.contact_phone = phone
      if (Object.keys(update).length) await db.from('app_users').update(update).eq('id', session.user.id)
      return json({ data: { ok: true } })
    }

    if (!device_id || typeof device_id !== 'string') return json({ error: 'invalid_input' }, 400)

    let id: Identity
    if (body.init_data) {
      const tg = await verifyInitData(body.init_data)
      if (!tg) return json({ error: 'bad_init_data' }, 403)
      id = identityFromTg(tg)
    } else {
      const v = await identityFromVerification(db, body.verification_id)
      if (v === 'pending' || v === 'expired') return json({ data: { state: v } })
      id = v
    }

    if (action === 'miniapp' || action === 'status') {
      const res = await signInOrAsk(db, id, device_id)
      // A bot link signs in once: after that its id is worthless.
      if (action === 'status' && res.status === 200) {
        const out = await res.clone().json()
        if (out?.data?.session_token) await db.from('phone_verifications').delete().eq('id', body.verification_id)
      }
      return res
    }

    if (action === 'register') {
      const fullName = cleanName(body.full_name).length >= 2 ? cleanName(body.full_name) : nameOf(id)
      const existing = await userByTelegram(db, id.tgId)
      if (existing) {
        await linkTelegram(db, existing.id, id, existing.full_name ? {} : { full_name: fullName })
        return json({ data: await issueSession(db, existing.id, device_id) })
      }
      const confirmed = id.phone ?? (await sharedPhone(db, id.tgId))
      if (confirmed) {
        const old = await userByPhone(db, confirmed)
        if (old) {
          await linkTelegram(db, old.id, id, old.full_name ? {} : { full_name: fullName })
          return json({ data: await issueSession(db, old.id, device_id) })
        }
      }
      // Older app builds still send a typed number: kept for the bot, never for access.
      const contact = confirmed ? null : typedPhone(body.phone)
      const userId = await createUser(db, id, fullName, confirmed, contact)
      if (body.verification_id) await db.from('phone_verifications').delete().eq('id', body.verification_id)
      return json({ data: await issueSession(db, userId, device_id) })
    }

    return json({ error: 'invalid_action' }, 400)
  } catch (error) {
    console.error('auth-telegram error:', error)
    return json({ error: 'internal_error' }, 500)
  }
})
