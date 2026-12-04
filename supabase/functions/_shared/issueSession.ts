import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getAccessInfo } from './access.ts'

// Signs a (non-shared) account in on this device: adds the device to the small allowlist
// (newest 3, the oldest drops off and signs out on its own), rotates the session token and
// returns the same answer shape as auth-login, so the app handles every sign-in alike.
export const MAX_DEVICES = 3

export async function issueSession(db: SupabaseClient, userId: string, deviceId: string) {
  const { data: user, error } = await db
    .from('app_users')
    .select('id, phone, device_ids, trial_expires_at')
    .eq('id', userId)
    .single()
  if (error) throw error

  const known: string[] = Array.isArray(user.device_ids)
    ? user.device_ids.filter((d: unknown): d is string => typeof d === 'string' && d.length > 0)
    : []
  const nextDevices = known.includes(deviceId) ? known : [...known, deviceId].slice(-MAX_DEVICES)
  const sessionToken = crypto.randomUUID()

  const { data: updated, error: updateErr } = await db
    .from('app_users')
    .update({
      device_id: deviceId,
      device_ids: nextDevices,
      session_token: sessionToken,
      session_created_at: new Date().toISOString(),
    })
    .eq('id', userId)
    .select('id, phone, login, avatar_url, full_name, telegram_id')
    .single()
  if (updateErr) throw updateErr

  const access = await getAccessInfo(db, user.phone ?? '')
  return {
    user: updated,
    session_token: sessionToken,
    full_access: access.fullAccess,
    tariff: access.tariff,
    access_expires_at: access.expiresAt,
    trial_expires_at: access.fullAccess ? null : user.trial_expires_at,
  }
}
