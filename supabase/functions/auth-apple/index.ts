import { corsHeaders } from '../_shared/cors.ts'
import { createDb } from '../_shared/db.ts'
import { issueSession } from '../_shared/issueSession.ts'

// Sign in with Apple for the iPhone app (App Store 4.8: an app with Telegram sign-in must also
// offer an equivalent private option). The app sends Apple's identity token; we check its
// signature against Apple's public keys, the issuer, the audience (our bundle id) and the expiry,
// then sign the student into the account linked to Apple's stable user id ("sub"), creating it
// the first time. Only the name is asked from Apple (no e-mail), nothing else is collected.
const BUNDLE_ID = 'uz.pravaon.app'
const APPLE_ISS = 'https://appleid.apple.com'

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

const b64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0))

let keysCache: { at: number; keys: JsonWebKey[] } | null = null
async function appleKeys(): Promise<JsonWebKey[]> {
  if (keysCache && Date.now() - keysCache.at < 3600_000) return keysCache.keys
  const res = await fetch(`${APPLE_ISS}/auth/keys`)
  const body = await res.json()
  keysCache = { at: Date.now(), keys: body.keys ?? [] }
  return keysCache.keys
}

async function verifyAppleToken(token: string): Promise<{ sub: string } | null> {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const header = JSON.parse(new TextDecoder().decode(b64url(parts[0])))
  const payload = JSON.parse(new TextDecoder().decode(b64url(parts[1])))
  if (header.alg !== 'RS256') return null
  const jwk = (await appleKeys()).find((k) => (k as { kid?: string }).kid === header.kid)
  if (!jwk) return null
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`))
  if (!ok) return null
  if (payload.iss !== APPLE_ISS) return null
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud]
  if (!aud.includes(BUNDLE_ID)) return null
  if (typeof payload.exp !== 'number' || payload.exp * 1000 < Date.now()) return null
  if (typeof payload.sub !== 'string' || !payload.sub) return null
  return { sub: payload.sub }
}

const cleanName = (s: unknown) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, 80) : '')

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const body = await req.json()
    const { identity_token, device_id } = body
    if (!identity_token || typeof identity_token !== 'string' || !device_id || typeof device_id !== 'string') {
      return json({ error: 'invalid_input' }, 400)
    }
    const apple = await verifyAppleToken(identity_token)
    if (!apple) return json({ error: 'bad_token' }, 403)

    const db = createDb()
    const { data: existing } = await db.from('app_users').select('id').eq('apple_sub', apple.sub).is('deleted_at', null).maybeSingle()
    if (existing) return json({ data: await issueSession(db, existing.id, device_id) })

    // Apple gives the name only the first time; fall back to a neutral one.
    const fullName = cleanName([body.given_name, body.family_name].filter(Boolean).join(' ')) || 'Prava On'
    let login = ''
    for (let i = 0; i < 8 && !login; i++) {
      const c = `user${Math.floor(100000 + Math.random() * 899999)}`
      const { data } = await db.from('app_users').select('id').ilike('login', c).maybeSingle()
      if (!data) login = c
    }
    if (!login) login = `apple${Date.now()}`
    const { data: user, error } = await db
      .from('app_users')
      .insert({
        login,
        full_name: fullName,
        apple_sub: apple.sub,
        trial_expires_at: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
      })
      .select('id')
      .single()
    if (error) throw error
    await db.from('user_stats').insert({ user_id: user.id })
    return json({ data: await issueSession(db, user.id, device_id) })
  } catch (error) {
    console.error('auth-apple error:', error)
    return json({ error: 'internal_error' }, 500)
  }
})
