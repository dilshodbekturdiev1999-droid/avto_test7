// Exam day greeting from the bot (called by pg_cron at 08:00 Tashkent, see migration
// 20261203210000_exam_day_greet.sql). Each student is greeted once per exam date.
import { createDb } from '../_shared/db.ts'

const BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? ''
const SECRET = Deno.env.get('EXAM_GREET_SECRET') ?? ''

function text(login: string) {
  return `🍀 Омад, ${login}!\n\nБугун — имтиҳон куни. Prava On жамоаси сизга ишонади: шошилманг, ҳар бир саволни охиригача ўқинг ва ўзингизга ишонинг.\n\nСиз тайёрсиз! 💪🚗`
}

Deno.serve(async (req) => {
  if (!SECRET || req.headers.get('x-cron-secret') !== SECRET) return new Response('forbidden', { status: 403 })
  const db = createDb()
  const { data: rows, error } = await db.rpc('exam_day_targets')
  if (error) {
    console.error('exam_day_targets', error)
    return new Response(JSON.stringify({ error: error.message }), { status: 500 })
  }
  let sent = 0
  for (const r of (rows ?? []) as { user_id: string; login: string; chat_id: string }[]) {
    const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: r.chat_id, text: text(r.login) }),
    })
    // a blocked bot / deleted chat is not retried tomorrow either: the date is marked anyway
    const today = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10)
    await db.from('app_users').update({ exam_greeted_on: today }).eq('id', r.user_id)
    if (res.ok) sent++
    await new Promise((ok) => setTimeout(ok, 60))
  }
  return new Response(JSON.stringify({ targets: rows?.length ?? 0, sent }), { headers: { 'Content-Type': 'application/json' } })
})
