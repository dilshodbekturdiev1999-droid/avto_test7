import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Players hidden by a student (and players who hid him): kept out of each other's search,
// leaderboard, challenges and matchmaking (App Store 1.2, 2026-12-11).
export async function hiddenIds(db: SupabaseClient, userId: string): Promise<Set<string>> {
  const { data } = await db
    .from('user_blocks')
    .select('blocker_id, blocked_id')
    .or(`blocker_id.eq.${userId},blocked_id.eq.${userId}`)
  const out = new Set<string>()
  for (const r of data ?? []) out.add(r.blocker_id === userId ? r.blocked_id : r.blocker_id)
  return out
}

export async function isBlockedPair(db: SupabaseClient, a: string, b: string): Promise<boolean> {
  const { data } = await db
    .from('user_blocks')
    .select('blocker_id')
    .or(`and(blocker_id.eq.${a},blocked_id.eq.${b}),and(blocker_id.eq.${b},blocked_id.eq.${a})`)
    .limit(1)
  return (data ?? []).length > 0
}
