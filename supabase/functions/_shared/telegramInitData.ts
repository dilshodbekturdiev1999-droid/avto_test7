// Checks the signed launch data Telegram gives a Mini App (Telegram.WebApp.initData):
// HMAC-SHA256 over the sorted "key=value" lines with the key HMAC("WebAppData", bot token).
// Returns the Telegram user only when the signature is right and the data is fresh.
export interface TgUser { id: number; first_name?: string; last_name?: string; username?: string }

const enc = new TextEncoder()

async function hmac(key: Uint8Array, data: string): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(data)))
}

const hex = (b: Uint8Array) => Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join('')

export async function verifyInitData(initData: unknown, maxAgeSec = 7 * 24 * 3600): Promise<TgUser | null> {
  if (!initData || typeof initData !== 'string' || initData.length > 4096) return null
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN')
  if (!token) return null
  const params = new URLSearchParams(initData)
  const hash = params.get('hash')
  if (!hash) return null
  const lines: string[] = []
  for (const [k, v] of params.entries()) if (k !== 'hash') lines.push(`${k}=${v}`)
  lines.sort()
  const secret = await hmac(enc.encode('WebAppData'), token)
  const check = hex(await hmac(secret, lines.join('\n')))
  if (check !== hash.toLowerCase()) return null
  const authDate = Number(params.get('auth_date') || 0)
  if (!authDate || Date.now() / 1000 - authDate > maxAgeSec) return null
  try {
    const user = JSON.parse(params.get('user') || 'null')
    return user && typeof user.id === 'number' ? user : null
  } catch {
    return null
  }
}

export function tgFullName(u: { first_name?: string | null; last_name?: string | null }): string {
  return [u.first_name, u.last_name].filter(Boolean).join(' ').trim()
}
