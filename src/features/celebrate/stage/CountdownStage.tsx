import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { mountBackground } from './scene';

interface Side { name: string; avatarUrl?: string | null }
interface Props {
  me: Side;
  rival: Side;
  /** whole seconds left, shown big */
  count: number;
  ready: string;
  exitLabel: string;
  onExit: () => void;
  children?: ReactNode;
}

function Face({ side }: { side: Side }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center">
      <div
        className="flex items-center justify-center overflow-hidden rounded-full"
        style={{ width: 'min(22vw, 92px)', aspectRatio: '1', background: 'linear-gradient(160deg,#fff,#d9e8ff)', boxShadow: '0 0 0 3px rgba(255,255,255,.9), 0 14px 30px -14px rgba(3,15,80,.7)' }}
      >
        {side.avatarUrl ? (
          <img src={side.avatarUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <span style={{ fontFamily: "'Inter Tight Variable', 'Inter Variable', sans-serif", fontWeight: 700, fontSize: 34, color: '#0f2e9e' }}>
            {(side.name || '?').slice(0, 1).toUpperCase()}
          </span>
        )}
      </div>
      <div className="mt-2.5 max-w-full truncate text-base font-semibold text-white">{side.name}</div>
    </div>
  );
}

/** The few seconds before a duel: the same living deep-blue scene as the results, full screen, no scroll. */
export function CountdownStage({ me, rival, count, ready, exitLabel, onExit, children }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const numRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = rootRef.current, bgEl = bgRef.current, num = numRef.current;
    if (!root || !bgEl || !num) return;
    const spotAt = () => {
      const r = num.getBoundingClientRect(), o = root.getBoundingClientRect();
      return { x: r.left - o.left + r.width / 2, y: r.top - o.top + r.height / 2, size: Math.max(120, r.height) };
    };
    let bg = mountBackground(bgEl, 'deep', spotAt);
    const start = performance.now();
    let raf = 0;
    const loop = (now: number) => { bg.frame((now - start) / 1000 + 1); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    const onResize = () => { bg = mountBackground(bgEl, 'deep', spotAt, bg.pulse); };
    window.addEventListener('resize', onResize);
    (root as HTMLDivElement & { __pulse?: { v: number } }).__pulse = bg.pulse;
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); };
  }, []);

  // every new number springs in and the light behind it flashes
  useEffect(() => {
    const num = numRef.current;
    if (!num || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    num.animate(
      [
        { transform: 'scale(.4)', opacity: 0 },
        { transform: 'scale(1.12)', opacity: 1, offset: 0.45 },
        { transform: 'scale(.97)', offset: 0.72 },
        { transform: 'scale(1)', opacity: 1 },
      ],
      { duration: 620, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
    const p = (rootRef.current as (HTMLDivElement & { __pulse?: { v: number } }) | null)?.__pulse;
    if (p) {
      const t0 = performance.now();
      const step = (now: number) => {
        const k = (now - t0) / 700;
        p.v = k < 0.15 ? k / 0.15 : Math.max(0, 1 - (k - 0.15) / 0.85);
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  }, [count]);

  useEffect(() => {
    const html = document.documentElement, prev = html.style.overflow;
    html.style.overflow = 'hidden';
    return () => { html.style.overflow = prev; };
  }, []);

  return (
    <div ref={rootRef} className="select-none" style={{ position: 'fixed', inset: 0, zIndex: 40, overflow: 'hidden', height: '100dvh' }}>
      <div ref={bgRef} aria-hidden style={{ position: 'absolute', inset: 0, overflow: 'hidden' }} />
      <div
        className="relative mx-auto flex h-full w-full max-w-[460px] flex-col items-center px-6 text-center"
        style={{ paddingTop: 'calc(var(--safe-top) + 24px)', paddingBottom: 'calc(var(--safe-bottom) + 20px)' }}
      >
        <div className="flex w-full items-start justify-center gap-4">
          <Face side={me} />
          <div className="self-center text-lg font-bold" style={{ color: 'rgba(255,255,255,.75)', marginTop: -18 }}>VS</div>
          <Face side={rival} />
        </div>
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center">
          <div
            ref={numRef}
            key="n"
            style={{ fontFamily: "'Inter Tight Variable', 'Inter Variable', sans-serif", fontWeight: 700, color: '#fff', lineHeight: 1, letterSpacing: '-0.04em', fontSize: 'clamp(110px, 24dvh, 200px)', textShadow: '0 18px 40px rgba(3,15,80,.45)' }}
          >
            {Math.max(1, count)}
          </div>
          <div className="mt-2 text-xl font-semibold text-white">{ready}</div>
        </div>
        <button
          type="button"
          onClick={onExit}
          className="flex h-[52px] w-full items-center justify-center rounded-2xl text-base font-semibold text-white active:scale-[.98]"
          style={{ background: 'rgba(255,255,255,.13)', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.32)' }}
        >
          {exitLabel}
        </button>
      </div>
      {children}
    </div>
  );
}

export default CountdownStage;
