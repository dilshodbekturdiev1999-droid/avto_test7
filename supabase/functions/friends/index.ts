import { corsHeaders } from '../_shared/cors.ts'
import { createDb } from '../_shared/db.ts'
import { validateSession } from '../_shared/session.ts'
import { broadcastToUser } from '../_shared/realtime.ts'
import { hiddenIds, isBlockedPair } from '../_shared/blocks.ts'
import { sendAdminAlert } from '../_shared/telegram.ts'

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const body = await req.json()
    const { action, session_token, device_id } = body

    const db = createDb()
    const session = await validateSession(db, session_token, device_id, req)
    if ('error' in session) return json({ error: session.error }, 401)
    const userId = session.user.id

    switch (action) {
      case 'search': {
        const { query } = body
        if (!query || typeof query !== 'string' || query.trim().length === 0) {
          return json({ data: [] })
        }

        const { data: users, error } = await db
          .from('app_users')
          .select('id, login, avatar_url')
          .ilike('login', `%${query.trim()}%`)
          .neq('id', userId)
          .limit(20)
        if (error) throw error

        const { data: relations } = await db
          .from('friendships')
          .select('requester_id, addressee_id, status')
          .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)

        const hidden = await hiddenIds(db, userId)
        const result = (users || []).filter((u: any) => !hidden.has(u.id)).map((u: any) => {
          const rel = (relations || []).find(
            (r: any) =>
              (r.requester_id === userId && r.addressee_id === u.id) ||
              (r.addressee_id === userId && r.requester_id === u.id),
          )
          let friendship_status = 'none'
          if (rel) {
            if (rel.status === 'accepted') friendship_status = 'accepted'
            else if (rel.status === 'pending') {
              friendship_status = rel.requester_id === userId ? 'pending_sent' : 'pending_received'
            }
          }
          return { ...u, friendship_status }
        })

        return json({ data: result })
      }

      case 'request': {
        const { addressee_login } = body
        if (!addressee_login || typeof addressee_login !== 'string') return json({ error: 'invalid_input' }, 400)

        const { data: addressee } = await db
          .from('app_users')
          .select('id')
          .ilike('login', addressee_login.trim())
          .maybeSingle()
        if (!addressee) return json({ error: 'user_not_found' }, 404)
        if (addressee.id === userId) return json({ error: 'invalid_input' }, 400)
        if (await isBlockedPair(db, userId, addressee.id)) return json({ error: 'user_not_found' }, 404)

        const { data: existing } = await db
          .from('friendships')
          .select('id, requester_id, status')
          .or(
            `and(requester_id.eq.${userId},addressee_id.eq.${addressee.id}),and(requester_id.eq.${addressee.id},addressee_id.eq.${userId})`,
          )
          .maybeSingle()

        if (existing) {
          if (existing.status === 'accepted' || existing.status === 'pending') {
            return json({ error: 'already_exists' }, 409)
          }
          // declined -> reopen as a pending request from this user
          const { error: updErr } = await db
            .from('friendships')
            .update({ requester_id: userId, addressee_id: addressee.id, status: 'pending', responded_at: null })
            .eq('id', existing.id)
          if (updErr) throw updErr
          await broadcastToUser(addressee.id, 'friend_request', {})
          return json({ data: { ok: true } })
        }

        const { error: insertErr } = await db
          .from('friendships')
          .insert({ requester_id: userId, addressee_id: addressee.id })
        if (insertErr) throw insertErr

        await broadcastToUser(addressee.id, 'friend_request', {})

        return json({ data: { ok: true } })
      }

      case 'respond': {
        const { friendship_id, accept } = body
        if (!friendship_id || typeof accept !== 'boolean') return json({ error: 'invalid_input' }, 400)

        const { data: row } = await db
          .from('friendships')
          .select('id, requester_id, addressee_id')
          .eq('id', friendship_id)
          .maybeSingle()
        if (!row || row.addressee_id !== userId) return json({ error: 'not_found' }, 404)

        const { error: updErr } = await db
          .from('friendships')
          .update({ status: accept ? 'accepted' : 'declined', responded_at: new Date().toISOString() })
          .eq('id', friendship_id)
        if (updErr) throw updErr

        if (accept) await broadcastToUser(row.requester_id, 'friend_accepted', {})

        return json({ data: { ok: true } })
      }

      case 'list': {
        const { data: relations, error } = await db
          .from('friendships')
          .select('id, requester_id, addressee_id, status, created_at')
          .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
        if (error) throw error

        const otherIds = (relations || []).map((r: any) =>
          r.requester_id === userId ? r.addressee_id : r.requester_id,
        )
        const { data: others } = otherIds.length
          ? await db.from('app_users').select('id, login, avatar_url').in('id', otherIds)
          : { data: [] }

        const usersById = new Map((others || []).map((u: any) => [u.id, u]))

        const friends = (relations || [])
          .filter((r: any) => r.status === 'accepted')
          .map((r: any) => usersById.get(r.requester_id === userId ? r.addressee_id : r.requester_id))

        const incoming = (relations || [])
          .filter((r: any) => r.status === 'pending' && r.addressee_id === userId)
          .map((r: any) => ({ friendship_id: r.id, user: usersById.get(r.requester_id) }))

        const outgoing = (relations || [])
          .filter((r: any) => r.status === 'pending' && r.requester_id === userId)
          .map((r: any) => ({ friendship_id: r.id, user: usersById.get(r.addressee_id) }))

        return json({ data: { friends, incoming, outgoing } })
      }

      // Report a player (name / photo / behaviour) and/or hide him. Hidden players disappear from
      // search, leaderboard, challenges and matchmaking for both sides.
      case 'report':
      case 'block': {
        const targetId = typeof body.target_id === 'string' ? body.target_id : null
        if (!targetId || targetId === userId) return json({ error: 'invalid_input' }, 400)
        const { data: target } = await db.from('app_users').select('id, login').eq('id', targetId).maybeSingle()
        if (!target) return json({ error: 'user_not_found' }, 404)
        if (action === 'report') {
          const reason = typeof body.reason === 'string' ? body.reason.slice(0, 40) : 'other'
          const context = typeof body.context === 'string' ? body.context.slice(0, 200) : null
          const { count } = await db.from('user_reports').select('id', { count: 'exact', head: true })
            .eq('reporter_id', userId).gt('created_at', new Date(Date.now() - 3600 * 1000).toISOString())
          if ((count ?? 0) >= 20) return json({ error: 'rate_limited' }, 429)
          await db.from('user_reports').insert({ reporter_id: userId, target_id: targetId, reason, context })
          await sendAdminAlert(`⚠️ Prava On: шикоят / жалоба\nКим ҳақида: ${target.login} (${targetId})\nСабаб: ${reason}${context ? `\n${context}` : ''}\nКимдан: ${session.user.login}`)
        }
        if (action === 'block' || body.block === true) {
          await db.from('user_blocks').upsert({ blocker_id: userId, blocked_id: targetId }, { onConflict: 'blocker_id,blocked_id', ignoreDuplicates: true })
          // no friendship or pending request with someone hidden
          await db.from('friendships').delete()
            .or(`and(requester_id.eq.${userId},addressee_id.eq.${targetId}),and(requester_id.eq.${targetId},addressee_id.eq.${userId})`)
        }
        return json({ data: { ok: true } })
      }

      case 'unblock': {
        const targetId = typeof body.target_id === 'string' ? body.target_id : null
        if (!targetId) return json({ error: 'invalid_input' }, 400)
        await db.from('user_blocks').delete().eq('blocker_id', userId).eq('blocked_id', targetId)
        return json({ data: { ok: true } })
      }

      case 'blocked': {
        const { data } = await db.from('user_blocks').select('blocked_id, app_users!user_blocks_blocked_id_fkey(login, avatar_url)').eq('blocker_id', userId)
        return json({ data: (data ?? []).map((r: any) => ({ id: r.blocked_id, login: r.app_users?.login ?? '', avatar_url: r.app_users?.avatar_url ?? null })) })
      }

      default:
        return json({ error: 'invalid_action' }, 400)
    }
  } catch (error) {
    console.error('friends error:', error)
    return json({ error: 'internal_error' }, 500)
  }
})
