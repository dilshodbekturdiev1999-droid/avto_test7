import { useMemo } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useOnlinePeers, type OnlinePeer } from '@/hooks/usePresence';
import { safeStorage } from '@/lib/safeStorage';
import { cn } from '@/lib/utils';
import './tournament.css';

const MAX_SHOWN = 12;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A stable spot on the radar: players are spread round the dial (golden angle) over three rings,
 *  so dots and names stay apart; the id only shakes the angle a little so the picture feels alive. */
function spot(id: string, index: number) {
  const h = hash(id);
  const angle = index * 2.399963 + ((h % 100) / 100 - 0.5) * 0.35;
  const ring = [0.42, 0.68, 0.9][index % 3];
  return { angle, x: 50 + Math.sin(angle) * ring * 40, y: 50 - Math.cos(angle) * ring * 40 };
}

/**
 * "Sea battle" scan of everybody online right now. The data is the presence list that the app
 * already holds over its realtime socket, so drawing it costs no server request at all.
 * The sweep passes each dot once per turn and makes it flash.
 */
/** How many students are online (from the same presence list the radar draws). */
export function useOnlineCount(): number {
  const live = useOnlinePeers();
  const fake = import.meta.env.DEV ? (window as unknown as { __peers?: OnlinePeer[] }).__peers : undefined;
  return Math.max((fake ?? live).length, 1);
}

export function OnlineRadar({ className }: { className?: string }) {
  const livePeers = useOnlinePeers();
  // dev screenshots: window.__peers = [{id, login, avatar}] fakes who is online
  const peers = (import.meta.env.DEV && (window as unknown as { __peers?: OnlinePeer[] }).__peers) || livePeers;
  const myId = safeStorage.getItem('user_id');

  const shown = useMemo(() => {
    const me = peers.find((p) => p.id === myId);
    const others = peers.filter((p) => p.id !== myId).sort((a, b) => hash(a.id) - hash(b.id));
    const list: OnlinePeer[] = [...(me ? [me] : []), ...others].slice(0, MAX_SHOWN);
    return list.map((p, i) => ({ p, ...spot(p.id, i) }));
  }, [peers, myId]);

  return (
    <div className={cn('t-radar', className)} role="img" aria-label={`${peers.length} online`}>
      <div className="t-radar-sweep" />
      {shown.map(({ p, x, y, angle }) => (
        <div
          key={p.id}
          className={cn('t-peer', p.id === myId && 't-peer-me')}
          style={{ left: `${x}%`, top: `${y}%` }}
        >
          <Avatar className="t-peer-dot h-7 w-7" style={{ animationDelay: `${(angle / (Math.PI * 2)) * 4}s` }}>
            <AvatarImage src={p.avatar ?? undefined} />
            <AvatarFallback className="bg-white/90 text-[11px] font-black text-primary">{(p.login || '·').slice(0, 1).toUpperCase()}</AvatarFallback>
          </Avatar>
          <span className="t-peer-name">{p.login}</span>
        </div>
      ))}
    </div>
  );
}
