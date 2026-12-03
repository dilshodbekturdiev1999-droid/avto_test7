import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { functionsSupabase } from '@/integrations/supabase/functionsClient';
import { safeStorage } from '@/lib/safeStorage';

// Every event the backend can push to a user's private channel (see
// supabase/functions/_shared/realtime.ts broadcastToUser). Listed explicitly
// because supabase-js binds broadcast listeners per event name -- there's no
// wildcard subscription. '__reconnected' is synthetic (fired locally below,
// never sent by the server) -- consumers use it to re-sync once right after
// a dropped socket comes back, instead of blindly polling the whole time in
// between.
const USER_EVENTS = ['duel_invite', 'duel_updated', 'duel_matched', 'friend_request', 'friend_accepted', 'access_granted'] as const;
const RECONNECTED_EVENT = '__reconnected' as const;
type UserEvent = (typeof USER_EVENTS)[number] | typeof RECONNECTED_EVENT;
type EventListener = (payload: Record<string, unknown>) => void;

export interface OnlinePeer {
  id: string;
  login: string;
  avatar: string | null;
  /** pressed "find an opponent" and is waiting in the queue right now */
  searching?: boolean;
}

const PresenceContext = createContext<Set<string>>(new Set());
// Who is online, with the name and picture each client shares through the same presence
// channel (no extra queries: the data rides on the realtime socket that is already open).
const PeersContext = createContext<OnlinePeer[]>([]);
const SearchingContext = createContext<(on: boolean) => void>(() => {});
const UserEventsContext = createContext<{ on: (event: UserEvent, cb: EventListener) => () => void }>({
  on: () => () => {},
});

// PresenceProvider is mounted ONCE at the app root (see App.tsx) so the
// realtime channel survives client-side navigation. If it were mounted
// per-route, every page change would unsubscribe + resubscribe, making the
// user flicker offline to everyone else during the gap.
//
// It now does double duty: presence ("who's online") AND a per-user event
// bus (duel invites, friend requests, "your payment went through"). Both
// ride the SAME channel/socket instead of opening a second one -- the app
// used to poll edge functions every few seconds to discover these events;
// now the server pushes them the moment they happen (see
// supabase/functions/_shared/realtime.ts) and consumers (useDuels,
// useFriends, useAuth) just subscribe via useUserEvents() below instead of
// polling. Consumers also re-sync on tab focus and on '__reconnected'
// (below) instead of a blind interval, so a dropped socket (backgrounded
// tab, flaky mobile network) still gets caught -- just event-driven instead
// of ticking constantly regardless of whether anything could have changed.
export function PresenceProvider({ children }: { children: ReactNode }) {
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());
  const [peers, setPeers] = useState<OnlinePeer[]>([]);
  const [userId, setUserId] = useState<string | null>(() => safeStorage.getItem('user_id'));
  const listenersRef = useRef<Map<UserEvent, Set<EventListener>>>(new Map());
  // what we share about ourselves on the presence channel; `searching` is flipped while waiting for an opponent
  const presenceChannel = useRef<ReturnType<typeof functionsSupabase.channel> | null>(null);
  const searchingRef = useRef(false);
  const trackPayload = useCallback(
    () => ({
      online_at: new Date().toISOString(),
      login: safeStorage.getItem('login') ?? '',
      avatar: safeStorage.getItem('avatar_url') ?? null,
      searching: searchingRef.current,
    }),
    [],
  );
  const setSearching = useCallback(
    (on: boolean) => {
      if (searchingRef.current === on) return;
      searchingRef.current = on;
      void presenceChannel.current?.track(trackPayload()).catch(() => {});
    },
    [trackPayload],
  );

  // Track the logged-in user id from localStorage so presence starts
  // broadcasting right after login and stops after logout — without a full
  // page reload. 'storage' fires for cross-tab changes; the interval catches
  // same-tab login/logout (localStorage writes don't emit 'storage' locally).
  // A new photo (uploaded here, or brought by session-check from another device) is sent to
  // everyone at once: before, others kept seeing the letter until this player reconnected.
  const sentAvatar = useRef<string | null>(safeStorage.getItem('avatar_url'));
  useEffect(() => {
    const read = () => {
      const id = safeStorage.getItem('user_id');
      setUserId((prev) => (prev === id ? prev : id));
      const av = safeStorage.getItem('avatar_url');
      if (av !== sentAvatar.current) {
        sentAvatar.current = av;
        void presenceChannel.current?.track(trackPayload()).catch(() => {});
      }
    };
    window.addEventListener('storage', read);
    const interval = setInterval(read, 2000);
    return () => {
      window.removeEventListener('storage', read);
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (!userId) {
      setOnlineIds(new Set());
      setPeers([]);
      return;
    }

    const channel = functionsSupabase.channel('online-users', {
      config: { presence: { key: userId } },
    });

    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState() as Record<string, { login?: string; avatar?: string | null; searching?: boolean }[]>;
      setOnlineIds(new Set(Object.keys(state)));
      setPeers(
        Object.entries(state).map(([id, metas]) => ({
          id,
          login: metas[0]?.login || '···',
          avatar: metas[0]?.avatar ?? null,
          searching: !!metas[0]?.searching,
        })),
      );
    });

    // Second channel: this user's private event topic (see broadcastToUser).
    // Not "private" in Realtime's RLS sense -- this app has no Supabase Auth
    // to authorize against, so the uuid-named topic is itself the access
    // control (unguessable, same trust model as session_token elsewhere).
    const userChannel = functionsSupabase.channel(`user-${userId}`);
    for (const event of USER_EVENTS) {
      userChannel.on('broadcast', { event }, ({ payload }: { payload: Record<string, unknown> }) => {
        listenersRef.current.get(event)?.forEach((cb) => cb(payload));
      });
    }

    presenceChannel.current = channel;
    channel.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await channel.track(trackPayload());
      }
    });

    // Fire '__reconnected' on every SUBSCRIBED after the first one -- that
    // transition only happens after the socket was actually dropped and
    // came back (network blip, backgrounded tab), which is exactly when a
    // push could have been missed. Listeners use it to do one refetch
    // instead of a blind interval running the whole time in between.
    let everSubscribed = false;
    userChannel.subscribe((status) => {
      if (status !== 'SUBSCRIBED') return;
      if (everSubscribed) {
        listenersRef.current.get(RECONNECTED_EVENT)?.forEach((cb) => cb({}));
      }
      everSubscribed = true;
    });

    return () => {
      presenceChannel.current = null;
      functionsSupabase.removeChannel(channel);
      functionsSupabase.removeChannel(userChannel);
    };
  }, [userId, trackPayload]);

  // Stable across renders: a presence 'sync' (any student anywhere going
  // online/offline) re-renders this provider, and a fresh { on } object used
  // to re-render every useUserEvent consumer (useAuth, useDuels, useFriends,
  // App) and re-subscribe all their listeners each time.
  const on = useCallback((event: UserEvent, cb: EventListener) => {
    if (!listenersRef.current.has(event)) listenersRef.current.set(event, new Set());
    listenersRef.current.get(event)!.add(cb);
    return () => {
      listenersRef.current.get(event)?.delete(cb);
    };
  }, []);
  const events = useMemo(() => ({ on }), [on]);

  return (
    <PresenceContext.Provider value={onlineIds}>
      <PeersContext.Provider value={peers}>
        <SearchingContext.Provider value={setSearching}>
          <UserEventsContext.Provider value={events}>{children}</UserEventsContext.Provider>
        </SearchingContext.Provider>
      </PeersContext.Provider>
    </PresenceContext.Provider>
  );
}

export function useOnlinePeers(): OnlinePeer[] {
  return useContext(PeersContext);
}

/** Tell everybody online whether we are waiting for an opponent (shown on their radar). */
export function useSetSearching(): (on: boolean) => void {
  return useContext(SearchingContext);
}

export function useOnlineUsers(): Set<string> {
  return useContext(PresenceContext);
}

/** Subscribe to a server-pushed event for the current user; auto-unsubscribes on unmount. */
export function useUserEvent(event: UserEvent, callback: EventListener): void {
  const { on } = useContext(UserEventsContext);
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => on(event, (payload) => callbackRef.current(payload)), [event, on]);
}
