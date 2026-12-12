import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTheme } from '@/hooks/useTheme';
import { mountBackground, mountSign, themeFor, type StageKind, type StageTheme } from './scene';
import { playSfx, stopSfx } from '@/lib/sfx';

export interface StageAction {
  label: string;
  onClick: () => void;
  /** primary = filled, secondary = soft, link = text only */
  kind?: 'primary' | 'secondary' | 'link';
  disabled?: boolean;
  icon?: ReactNode;
}

interface Props {
  kind: StageKind;
  /** Counted up from 0, shown with `unit` (e.g. 96 + "%"). */
  value?: number;
  unit?: string;
  /** Shown as is instead of a counted number (e.g. "8 : 5", "Омад!"). */
  big?: string;
  title: string;
  /** One short extra line (a new record, the opponent left). Keep it rare. */
  note?: string;
  actions: StageAction[];
  avatarUrl?: string | null;
  letter?: string;
  /** Replaces the figure engraved in the sign (the medal's "2"). */
  signText?: string;
  /** Show it over the page (for the home-screen moments) instead of as the page. */
  overlay?: boolean;
  children?: ReactNode;
}

const HERO = 'min(76vw, 36dvh, 330px)';
const SETTLE = 2.5; // the sign moves up and the buttons come in
const SETTLE_DUR = 0.7;
const END = 5;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const inOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const backOut = (x: number) => { const c = 1.8; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };

const BTN: Record<StageTheme, Record<'primary' | 'secondary' | 'link', React.CSSProperties>> = {
  light: {
    primary: { background: '#005FFE', color: '#fff', boxShadow: '0 10px 24px -12px rgba(0,70,200,.55)' },
    secondary: { background: '#fff', color: '#0B1220', boxShadow: 'inset 0 0 0 1px #E3E8F2, 0 6px 18px -12px rgba(20,30,60,.25)' },
    link: { background: 'transparent', color: '#005FFE' },
  },
  blue: {
    primary: { background: '#fff', color: '#1d55f0', boxShadow: '0 12px 26px -14px rgba(3,15,80,.6)' },
    secondary: { background: 'rgba(255,255,255,.13)', color: '#fff', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.32)' },
    link: { background: 'transparent', color: 'rgba(255,255,255,.88)' },
  },
  deep: {
    primary: { background: '#fff', color: '#0f36c4', boxShadow: '0 12px 26px -14px rgba(3,15,80,.6)' },
    secondary: { background: 'rgba(255,255,255,.13)', color: '#fff', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.32)' },
    link: { background: 'transparent', color: 'rgba(255,255,255,.88)' },
  },
};

/**
 * The result screen and its celebration as one full-screen scene (owner's pick 2026-12-04, v6 "из искр"):
 * sparks assemble into the sign, the number counts up, then the sign moves up and the screen's own
 * buttons slide in. Never scrolls; tap anywhere to skip to the end.
 */
export function ResultStage({ kind, value, unit = '%', big, title, note, actions, avatarUrl, letter, signText, overlay, children }: Props) {
  const { theme: appTheme } = useTheme();
  const theme = themeFor(kind, appTheme === 'dark');
  const light = theme === 'light';
  const rootRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const upperRef = useRef<HTMLDivElement>(null);
  const numRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const btnsRef = useRef<HTMLDivElement>(null);
  const skip = useRef<() => void>(() => {});
  const [done, setDone] = useState(false);

  useLayoutEffect(() => {
    const root = rootRef.current, bgEl = bgRef.current, svg = svgRef.current, hero = heroRef.current;
    const upper = upperRef.current, num = numRef.current, ttl = titleRef.current, btns = btnsRef.current;
    if (!root || !bgEl || !svg || !hero || !upper || !num || !ttl || !btns) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const spotAt = () => {
      const r = hero.getBoundingClientRect(), o = root.getBoundingClientRect();
      return { x: r.left - o.left + r.width / 2, y: r.top - o.top + r.height / 2, size: r.width * 0.6 };
    };
    let bg = mountBackground(bgEl, theme, spotAt);
    const sign = mountSign(svg, kind, theme, { avatarUrl, letter, text: signText }, (t0, tl) => {
      tl.to(bg.pulse, { v: 1, duration: 0.12, ease: 'power2.out' }, t0).to(bg.pulse, { v: 0, duration: 0.6, ease: 'power2.in' }, t0 + 0.12);
    });
    const btnEls = Array.from(btns.children) as HTMLElement[];
    const paint = (t: number) => {
      sign.tl.seek(Math.min(t, END), false);
      sign.frame(t);
      bg.frame(t);
      // number + title come in with the sign
      const n = clamp01((t - 0.08) / 0.45), tt = clamp01((t - 0.14) / 0.4);
      num.style.opacity = String(n);
      num.style.transform = `translate3d(0, ${(1 - n) * 26}px, 0) scale(${0.9 + 0.1 * backOut(n)})`;
      ttl.style.opacity = String(tt);
      ttl.style.transform = `translate3d(0, ${(1 - (1 - Math.pow(1 - tt, 3))) * 22}px, 0)`;
      if (value !== undefined && !big) {
        const c = 1 - Math.pow(1 - clamp01((t - 0.3) / 0.85), 2);
        num.firstChild!.textContent = String(Math.round(value * c));
      }
      // settle: the block was centred on the whole screen, it moves up to make room for the buttons
      const s = inOut(clamp01((t - SETTLE) / SETTLE_DUR));
      const lift = btns.offsetHeight / 2;
      upper.style.transform = `translate3d(0, ${(lift * (1 - s)).toFixed(1)}px, 0)`;
      hero.style.transform = `scale(${(1.18 - 0.18 * s).toFixed(4)})`;
      btnEls.forEach((b, i) => {
        const k = 1 - Math.pow(1 - clamp01((t - SETTLE - 0.35 - i * 0.07) / 0.5), 3);
        b.style.opacity = String(k);
        b.style.transform = `translate3d(0, ${((1 - k) * 24).toFixed(1)}px, 0)`;
      });
      if (t >= SETTLE + 0.4 && !btns.dataset.live) { btns.dataset.live = '1'; setDone(true); }
    };

    let start = performance.now() - (reduce ? END * 1000 : 0);
    let raf = 0;
    const loop = (now: number) => {
      paint((now - start) / 1000);
      raf = requestAnimationFrame(loop);
    };
    skip.current = () => {
      const t = (performance.now() - start) / 1000;
      if (t < SETTLE + 1.2) start = performance.now() - (SETTLE + 1.2) * 1000;
    };
    const onVis = () => {
      if (document.hidden) cancelAnimationFrame(raf);
      else raf = requestAnimationFrame(loop);
    };
    const onResize = () => { bg = mountBackground(bgEl, theme, spotAt, bg.pulse); };
    if (reduce) paint(END);
    else { raf = requestAnimationFrame(loop); playSfx(kind); }
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      sign.tl.kill();
      stopSfx();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('resize', onResize);
    };
    // the scene is built once per result; buttons keep their own handlers
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, theme, avatarUrl, letter, signText]);

  // nothing behind it scrolls while it is up
  useEffect(() => {
    const html = document.documentElement, prev = html.style.overflow;
    html.style.overflow = 'hidden';
    return () => { html.style.overflow = prev; };
  }, []);

  const text = light ? '#0B1220' : '#fff';
  const soft = light ? '#6b7280' : 'rgba(255,255,255,.75)';
  const bigLen = big?.length ?? 0;

  return (
    <div
      ref={rootRef}
      onPointerDown={() => skip.current()}
      className="select-none"
      style={{ position: 'fixed', inset: 0, zIndex: overlay ? 70 : 40, overflow: 'hidden', height: '100dvh', touchAction: 'none' }}
    >
      <div ref={bgRef} aria-hidden style={{ position: 'absolute', inset: 0, overflow: 'hidden' }} />
      <div
        className="relative mx-auto flex h-full w-full max-w-[460px] flex-col px-6"
        style={{ paddingTop: 'calc(var(--safe-top) + 12px)', paddingBottom: 'calc(var(--safe-bottom) + 20px)' }}
      >
        <div ref={upperRef} className="flex min-h-0 flex-1 flex-col items-center justify-center text-center" style={{ willChange: 'transform' }}>
          <div
            ref={heroRef}
            aria-hidden
            style={{ width: HERO, aspectRatio: '1', willChange: 'transform', flexShrink: 1, minHeight: 0 }}
          >
            <svg ref={svgRef} style={{ width: '100%', height: '100%', overflow: 'visible', display: 'block' }} />
          </div>
          <div
            ref={numRef}
            style={{
              fontFamily: "'Inter Tight Variable', 'Inter Variable', sans-serif", color: text, fontWeight: 700, letterSpacing: '-0.045em', lineHeight: 0.95, whiteSpace: 'nowrap', opacity: 0,
              fontSize: big && /\p{L}/u.test(big) ? 'clamp(38px, 6.5dvh, 56px)' : bigLen > 5 ? 'clamp(44px, 8dvh, 68px)' : 'clamp(56px, 10.5dvh, 92px)', marginTop: `calc(${HERO} * -0.1)`,
            }}
          >
            <span>{big ?? '0'}</span>
            {!big && value !== undefined && <small style={{ fontSize: '.42em', fontWeight: 600, marginLeft: '.04em', letterSpacing: 0, color: soft }}>{unit}</small>}
          </div>
          <div ref={titleRef} style={{ color: text, fontWeight: 600, letterSpacing: '-0.015em', lineHeight: 1.2, fontSize: 22, marginTop: 10, opacity: 0 }}>
            {title}
          </div>
          {note && (
            <div style={{ color: soft, fontSize: 14, marginTop: 6 }}>{note}</div>
          )}
        </div>
        <div
          ref={btnsRef}
          className="flex w-full shrink-0 flex-col gap-2.5 pt-4"
          style={{ pointerEvents: done ? 'auto' : 'none' }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {actions.map((a, i) => {
            const k = a.kind ?? (i === 0 ? 'primary' : 'secondary');
            return (
              <button
                key={a.label}
                type="button"
                disabled={a.disabled}
                onClick={a.onClick}
                className="flex w-full items-center justify-center gap-2 font-semibold transition-[filter,transform] active:scale-[.98] disabled:opacity-60"
                style={{ height: k === 'link' ? 40 : 52, borderRadius: 16, fontSize: 16, padding: '0 22px', opacity: 0, ...BTN[theme][k] }}
              >
                {a.icon}
                {a.label}
              </button>
            );
          })}
        </div>
      </div>
      {children}
    </div>
  );
}

export default ResultStage;
