import { createDb } from '../_shared/db.ts'
import { getLast7Digits, samePhone } from '../_shared/phone.ts'

// The app (same build as the browser preview) opened inside Telegram as a Mini App.
const MINI_APP_URL = 'https://dilshodbekturdiev1999-droid.github.io/prava-on-app-preview/'

const SITE_URL = 'https://prava-on.com/#/auth'

// Embedding verification_id in the return link means the site can resume
// the right flow purely from the URL -- works even if the phone's browser
// opens the link in a brand new tab (losing any in-page/session state),
// which is common on Android when returning from the Telegram app.
function returnToSiteMarkup(verificationId?: string) {
  const url = verificationId ? `${SITE_URL}?verify=${verificationId}` : SITE_URL
  return { inline_keyboard: [[{ text: '🌐 Сайтга қайтиш', url }]] }
}

async function sendMessage(chatId: number | string, text: string, extra: Record<string, unknown> = {}) {
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN')
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, ...extra }),
  })
}

Deno.serve(async (req) => {
  try {
    // Optional webhook authentication: once TELEGRAM_WEBHOOK_SECRET is set (in the
    // function's env) AND registered via setWebhook(secret_token=...), reject any
    // request that doesn't carry the matching header. Until then this is a no-op,
    // so the bot keeps working unchanged.
    const webhookSecret = Deno.env.get('TELEGRAM_WEBHOOK_SECRET')
    if (webhookSecret && req.headers.get('x-telegram-bot-api-secret-token') !== webhookSecret) {
      return new Response('unauthorized', { status: 401 })
    }

    const update = await req.json()
    const db = createDb()
    const message = update.message

    if (!message) return new Response('ok')

    const chatId = message.chat.id

    // /start <verification_id> deep link -> ask user to share their contact
    if (typeof message.text === 'string' && message.text.startsWith('/start')) {
      const verificationId = message.text.split(' ')[1]?.trim()
      if (!verificationId) {
        if (message.from?.id) {
          await db.from('app_users').update({ telegram_chat_id: String(chatId), telegram_username: message.from.username ?? null })
            .eq('telegram_id', message.from.id)
        }
        // Plain /start: the Prava On app opens right here in Telegram (Mini App).
        await sendMessage(chatId, 'Prava On — ҳайдовчилик гувоҳномаси имтиҳонига тайёргарлик. Иловани шу ерда очинг:', {
          reply_markup: { inline_keyboard: [[{ text: '📱 Prava On', web_app: { url: MINI_APP_URL } }]] },
        })
        return new Response('ok')
      }

      const { data: row } = await db
        .from('phone_verifications')
        .select('id, expires_at, verified, purpose')
        .eq('id', verificationId)
        .maybeSingle()

      // App: a signed-in student confirms his number (paid access follows a confirmed number).
      if (row && row.purpose === 'tg_phone') {
        if (row.verified || new Date(row.expires_at).getTime() < Date.now()) {
          await sendMessage(chatId, 'Ҳавола эскирган. Иловага қайтиб, «Рақамни тасдиқлаш»ни қайта босинг.')
          return new Response('ok')
        }
        const from = message.from || {}
        await db.from('phone_verifications').update({
          telegram_chat_id: String(chatId),
          telegram_user_id: from.id,
          telegram_username: from.username ?? null,
          first_name: [from.first_name, from.last_name].filter(Boolean).join(' ').trim() || null,
        }).eq('id', verificationId)
        await sendMessage(chatId, 'Рақамингизни тасдиқлаш учун қуйидаги тугмани босинг:', {
          reply_markup: {
            keyboard: [[{ text: '📱 Рақамни юбориш', request_contact: true }]],
            resize_keyboard: true,
            one_time_keyboard: true,
          },
        })
        return new Response('ok')
      }

      // App sign-in with Telegram: remember who tapped Start. Nothing is asked (2026-12-11):
      // a known student is signed in, a new one gets an account named after his Telegram name.
      if (row && row.purpose === 'tg_login') {
        if (row.verified || new Date(row.expires_at).getTime() < Date.now()) {
          await sendMessage(chatId, 'Ҳавола эскирган. Иловага қайтиб, «Telegram орқали кириш»ни қайта босинг.')
          return new Response('ok')
        }
        const from = message.from || {}
        const firstName = [from.first_name, from.last_name].filter(Boolean).join(' ').trim()
        const { data: known } = await db.from('app_users').select('id').eq('telegram_id', from.id).is('deleted_at', null).maybeSingle()
        await db.from('phone_verifications').update({
          telegram_chat_id: String(chatId),
          telegram_user_id: from.id,
          telegram_username: from.username ?? null,
          first_name: firstName || null,
          verified: true,
        }).eq('id', verificationId)
        if (known) {
          await db.from('app_users').update({ telegram_chat_id: String(chatId), telegram_username: from.username ?? null }).eq('id', known.id)
        }
        await sendMessage(chatId, '✅ Тайёр! Prava On иловасига қайтинг — сиз ҳисобингизга кирдингиз.', {
          reply_markup: { remove_keyboard: true },
        })
        return new Response('ok')
      }

      if (!row || row.verified || new Date(row.expires_at).getTime() < Date.now()) {
        await sendMessage(chatId, 'Havola eskirgan yoki noto‘g‘ri. Saytga qaytib qayta urinib ko‘ring.', {
          reply_markup: returnToSiteMarkup(),
        })
        return new Response('ok')
      }

      await db.from('phone_verifications').update({ telegram_chat_id: String(chatId) }).eq('id', verificationId)

      await sendMessage(chatId, 'Телефон рақамингизни тасдиқлаш учун қуйидаги тугмани босинг:', {
        reply_markup: {
          keyboard: [[{ text: '📱 Рақамни юбориш', request_contact: true }]],
          resize_keyboard: true,
          one_time_keyboard: true,
        },
      })
      return new Response('ok')
    }

    // User tapped "share contact"
    if (message.contact) {
      if (message.contact.user_id !== message.from.id) {
        await sendMessage(chatId, 'Илтимос, фақат ўзингизнинг рақамингизни улашинг.', {
          reply_markup: returnToSiteMarkup(),
        })
        return new Response('ok')
      }

      const { data: pending } = await db
        .from('phone_verifications')
        .select('id, phone, expires_at, purpose')
        .eq('telegram_chat_id', String(chatId))
        .eq('verified', false)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      const sharedPhone = String(message.contact.phone_number || '').replace(/[^\d+]/g, '')
      const from = message.from || {}
      const live = pending && new Date(pending.expires_at).getTime() >= Date.now()

      // App: number confirmation of a signed-in student (the app picks it up on its own).
      if (live && pending.purpose === 'tg_phone') {
        await db.from('phone_verifications').update({ phone: sharedPhone, verified: true }).eq('id', pending.id)
        await sendMessage(chatId, '✅ Рақамингиз тасдиқланди! Prava On иловасига қайтинг.', {
          reply_markup: { remove_keyboard: true },
        })
        return new Response('ok')
      }

      // App sign-in: any number is accepted, the app picks it up on its own.
      if (live && pending.purpose === 'tg_login') {
        await db.from('phone_verifications').update({ phone: sharedPhone, verified: true }).eq('id', pending.id)
        await sendMessage(chatId, '✅ Рақамингиз қабул қилинди! Prava On иловасига қайтинг.', {
          reply_markup: { remove_keyboard: true },
        })
        return new Response('ok')
      }

      // No bot link waiting: the number came from inside the app (Mini App "send my number").
      if (!live) {
        const { data: known } = await db.from('app_users').select('id, phone').eq('telegram_id', from.id).is('deleted_at', null).maybeSingle()
        if (known) {
          if (!known.phone) {
            const last7 = getLast7Digits(sharedPhone)
            const { data: cands } = await db.from('app_users').select('id, phone').ilike('phone', `%${last7}`).neq('id', known.id).limit(10)
            const taken = (cands ?? []).some((c) => samePhone(c.phone, sharedPhone))
            await db.from('app_users').update(taken ? { contact_phone: sharedPhone } : { phone: sharedPhone }).eq('id', known.id)
          }
        } else {
          await db.from('phone_verifications').insert({
            purpose: 'tg_login',
            phone: sharedPhone,
            verified: true,
            telegram_chat_id: String(chatId),
            telegram_user_id: from.id,
            telegram_username: from.username ?? null,
            first_name: [from.first_name, from.last_name].filter(Boolean).join(' ').trim() || null,
            expires_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
          })
        }
        await sendMessage(chatId, '✅ Рақамингиз қабул қилинди.', { reply_markup: { remove_keyboard: true } })
        return new Response('ok')
      }

      if (!pending) {
        await sendMessage(chatId, 'Тасдиқлаш сессияси топилмади ёки муддати ўтган. Сайтга қайтиб қайта уриниб кўринг.', {
          reply_markup: returnToSiteMarkup(),
        })
        return new Response('ok')
      }

      const sharedLast7 = getLast7Digits(message.contact.phone_number)
      const expectedLast7 = getLast7Digits(pending.phone)

      if (sharedLast7 !== expectedLast7) {
        await sendMessage(
          chatId,
          'Бу рақам сайтда киритилган рақам билан мос келмади. Илтимос, сайтда киритилган рақамдан фойдаланинг.',
          { reply_markup: returnToSiteMarkup(pending.id) },
        )
        return new Response('ok')
      }

      await db.from('phone_verifications').update({ verified: true }).eq('id', pending.id)
      await sendMessage(chatId, '✅ Рақамингиз тасдиқланди! Давом этиш учун тугмани босинг:', {
        reply_markup: returnToSiteMarkup(pending.id),
      })
      return new Response('ok')
    }

    return new Response('ok')
  } catch (error) {
    console.error('telegram-webhook error:', error)
    return new Response('ok') // always 200 so Telegram doesn't retry-storm us
  }
})
