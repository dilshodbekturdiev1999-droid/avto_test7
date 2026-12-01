import { useMemo } from 'react';
import { Swords } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useOnlinePeers, type OnlinePeer } from '@/hooks/usePresence';
import { safeStorage } from '@/lib/safeStorage';
import { cn } from '@/lib/utils';
import './tournament.css';

/** How many students get a face and a name; everybody else is a small dot, so 100+ online still fit. */
const MAX_FACES = 14;
const MAX_DOTS = 150;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A stable spot for a face: spread round the dial (golden angle) over three rings. */
function faceSpot(id: string, index: number) {
  const h = hash(id);
  const angle = index * 2.399963 + ((h % 100) / 100 - 0.5) * 0.35;
  const ring = [0.42, 0.68, 0.9][index % 3];
  return { angle, x: 50 + Math.sin(angle) * ring * 40, y: 50 - Math.cos(angle) * ring * 40 };
}

/** Dots fill the dial evenly (sunflower spiral), so any number up to MAX_DOTS stays readable. */
function dotSpot(index: number, total: number) {
  const angle = index * 2.399963;
  const r = 0.12 + 0.82 * Math.sqrt((index + 0.5) / Math.max(total, 1));
  return { x: 50 + Math.sin(angle) * r * 44, y: 50 - Math.cos(angle) * r * 44, angle };
}

function devPeers(): OnlinePeer[] | undefined {
  return import.meta.env.DEV ? (window as unknown as { __peers?: OnlinePeer[] }).__peers : undefined;
}

/** How many students are online (from the same presence list the radar draws). */
export function useOnlineCount(): number {
  const live = useOnlinePeers();
  return Math.max((devPeers() ?? live).length, 1);
}

/** How many students are waiting for an opponent right now: `others` does not count you. */
export function useSearchingCount(): { all: number; others: number } {
  const live = useOnlinePeers();
  const peers = devPeers() ?? live;
  const myId = safeStorage.getItem('user_id');
  const all = peers.filter((p) => p.searching).length;
  const others = peers.filter((p) => p.searching && p.id !== myId).length;
  return { all, others };
}

/**
 * "Sea battle" scan of everybody online right now. The data is the presence list that the app
 * already holds over its realtime socket, so drawing it costs no server request at all.
 * The sweep passes each dot once per turn and makes it flash. Students who are waiting for an
 * opponent get a face with a pulsing ring and crossed swords, so you can see who is up for a battle.
 */
export function OnlineRadar({ className }: { className?: string }) {
  const livePeers = useOnlinePeers();
  const peers = devPeers() || livePeers;
  const myId = safeStorage.getItem('user_id');

  const { faces, dots, hidden } = useMemo(() => {
    const me = peers.find((p) => p.id === myId);
    const seekers = peers.filter((p) => p.id !== myId && p.searching).sort((a, b) => hash(a.id) - hash(b.id));
    const rest = peers.filter((p) => p.id !== myId && !p.searching).sort((a, b) => hash(a.id) - hash(b.id));
    const ordered: OnlinePeer[] = [...(me ? [me] : []), ...seekers, ...rest];
    const withFaces = ordered.slice(0, MAX_FACES).map((p, i) => ({ p, ...faceSpot(p.id, i) }));
    const others = ordered.slice(MAX_FACES);
    const shownDots = others.slice(0, MAX_DOTS);
    return {
      faces: withFaces,
      dots: shownDots.map((p, i) => ({ p, ...dotSpot(i, shownDots.length) })),
      hidden: Math.max(0, others.length - shownDots.length),
    };
  }, [peers, myId]);

  return (
    <div className={cn('t-radar', className)} role="img" aria-label={`${peers.length} online`}>
      <div className="t-radar-sweep" />
      {dots.map(({ p, x, y, angle }) => (
        <span
          key={p.id}
          className={cn('t-dot', p.searching && 't-dot-search')}
          style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${(angle / (Math.PI * 2)) * 4}s` }}
        />
      ))}
      {faces.map(({ p, x, y, angle }) => (
        <div
          key={p.id}
          className={cn('t-peer', p.id === myId && 't-peer-me', p.searching && 't-peer-search')}
          style={{ left: `${x}%`, top: `${y}%` }}
        >
          <div className="relative">
            <Avatar className="t-peer-dot h-7 w-7" style={{ animationDelay: `${(angle / (Math.PI * 2)) * 4}s` }}>
              <AvatarImage src={p.avatar ?? undefined} />
              <AvatarFallback className="bg-white/90 text-[11px] font-black text-primary">{(p.login || '·').slice(0, 1).toUpperCase()}</AvatarFallback>
            </Avatar>
            {p.searching && (
              <span className="t-sword">
                <Swords className="h-2.5 w-2.5" />
              </span>
            )}
          </div>
          <span className="t-peer-name">{p.login}</span>
        </div>
      ))}
      {hidden > 0 && <span className="t-more">+{hidden}</span>}
    </div>
  );
}
