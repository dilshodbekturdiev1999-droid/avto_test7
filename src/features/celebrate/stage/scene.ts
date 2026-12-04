// The owner's chosen celebration (2026-12-04, "v6 · из искр"): a living brand-blue background and a
// strict sign that sparks assemble into. Ported from the HyperFrames source
// D:/Video-editing/motion-hf/compositions/prava-celebrations-v6/celebrate.html (look=sparks).
// Everything is a pure function of time t (seconds), so it is smooth at any frame rate and can jump
// straight to the end (tap to skip, reduced motion).
import gsap from 'gsap';

export type StageKind = 'passed' | 'failed' | 'crown' | 'lose' | 'examday';
export type StageTheme = 'light' | 'blue' | 'deep';

const NS = 'http://www.w3.org/2000/svg';
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, t: number) => { const x = clamp((t - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const easeOut = (x: number) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);

type Frame = (t: number) => void;

/** Light scenes follow the site (white with blue motion); in the dark theme they go deep blue. */
export function themeFor(kind: StageKind, dark: boolean): StageTheme {
  if (kind === 'passed' || kind === 'examday') return dark ? 'deep' : 'light';
  return kind === 'crown' ? 'deep' : 'blue';
}

const BG = {
  blue: { base: 'linear-gradient(180deg, #3a82ff 0%, #2361f5 38%, #1745dc 70%, #0d2fae 100%)', blobs: ['rgba(96,200,255,.55)', 'rgba(70,60,230,.45)', 'rgba(40,120,255,.5)'], chev: '#fff', chevOp: [.085, .055],
    spot: 'radial-gradient(circle, rgba(170,225,255,.78) 0%, rgba(120,190,255,.38) 26%, rgba(90,160,255,.12) 48%, rgba(80,140,255,0) 66%)' },
  deep: { base: 'linear-gradient(180deg, #2a62f2 0%, #1a45d0 36%, #10309f 70%, #081d6e 100%)', blobs: ['rgba(80,170,255,.42)', 'rgba(60,40,200,.5)', 'rgba(30,100,240,.45)'], chev: '#fff', chevOp: [.07, .045],
    spot: 'radial-gradient(circle, rgba(150,210,255,.6) 0%, rgba(100,170,255,.3) 26%, rgba(80,140,255,.1) 48%, rgba(80,140,255,0) 66%)' },
  light: { base: 'linear-gradient(180deg, #ffffff 0%, #f4f7fd 45%, #e7eefc 100%)', blobs: ['rgba(0,95,254,.16)', 'rgba(76,155,255,.2)', 'rgba(10,47,150,.1)'], chev: '#005FFE', chevOp: [.06, .04],
    spot: 'radial-gradient(circle, rgba(0,95,254,.16) 0%, rgba(60,140,255,.08) 30%, rgba(60,140,255,0) 62%)' },
} as const;

const div = (parent: HTMLElement, css: Partial<CSSStyleDeclaration>) => { const e = document.createElement('div'); Object.assign(e.style, css); parent.appendChild(e); return e; };
function sv<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent?: Element): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  if (parent) parent.appendChild(e);
  return e;
}

/**
 * The approved living background: base gradient, three drifting light blobs, two layers of soft
 * chevrons floating up and a light spot that breathes behind the sign. `spotAt` gives the sign's centre
 * (px, inside `el`) and its size; `pulse()` makes the spot flash once.
 */
export function mountBackground(el: HTMLElement, theme: StageTheme, spotAt: () => { x: number; y: number; size: number }, pulse = { v: 0 }) {
  const P = BG[theme];
  el.innerHTML = '';
  const W = el.clientWidth || window.innerWidth, H = el.clientHeight || window.innerHeight, M = Math.max(W, H);
  div(el, { position: 'absolute', inset: '0', background: P.base });
  const blobs = [
    { c: P.blobs[0], s: 1.25, x: .25, y: .12, ax: .18, ay: .06, sp: .23, ph: 0 },
    { c: P.blobs[1], s: 1.35, x: .85, y: .78, ax: .14, ay: .08, sp: .19, ph: 2.1 },
    { c: P.blobs[2], s: 1.1, x: .1, y: .62, ax: .12, ay: .1, sp: .27, ph: 4.0 },
  ].map((b) => ({ ...b, e: div(el, { position: 'absolute', left: '0', top: '0', borderRadius: '50%', width: M * b.s + 'px', height: M * b.s + 'px',
    background: `radial-gradient(circle, ${b.c} 0%, rgba(0,0,0,0) 62%)`, willChange: 'transform' }) }));
  const chev = ([[1.0, P.chevOp[0], 34], [1.6, P.chevOp[1], 22]] as const).map(([k, op, speed]) => {
    const cw = Math.max(W * 1.25, 640) * k, ch = Math.min(cw * .36, H * .42 * k), gap = ch * 1.22;
    const L = div(el, { position: 'absolute', left: '0', top: '0', width: '100%', height: H + gap * 2 + 'px', willChange: 'transform' });
    const n = Math.ceil((H + gap * 2) / gap) + 1;
    for (let i = 0; i < n; i++) {
      const s = sv('svg', { viewBox: '0 0 100 60', preserveAspectRatio: 'none' }, L);
      Object.assign(s.style, { position: 'absolute', left: W / 2 - cw / 2 + 'px', top: i * gap + 'px', width: cw + 'px', height: ch + 'px', opacity: String(op) });
      s.innerHTML = `<path d="M0 46 L50 12 L100 46 L100 60 L50 26 L0 60 Z" fill="${P.chev}"/>`;
    }
    return { L, gap, speed };
  });
  const spot = div(el, { position: 'absolute', left: '0', top: '0', borderRadius: '50%', background: P.spot, willChange: 'transform, opacity' });
  const frame: Frame = (t) => {
    blobs.forEach((b) => {
      const x = (b.x + b.ax * Math.sin(t * b.sp * 2 * Math.PI / 1.6 + b.ph)) * W - M * b.s / 2;
      const y = (b.y + b.ay * Math.cos(t * b.sp * 2 * Math.PI / 2.0 + b.ph)) * H - M * b.s / 2;
      b.e.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    });
    chev.forEach(({ L, gap, speed }) => { L.style.transform = `translate3d(0, ${-gap - ((t * speed) % gap)}px, 0)`; });
    const s = spotAt(), d = s.size * 3.4;
    const k = (1 + .05 * Math.sin(t * 2.4) + pulse.v * .35) * smooth(.1, .5, t);
    spot.style.width = d + 'px'; spot.style.height = d + 'px';
    spot.style.transform = `translate3d(${s.x - d / 2}px, ${s.y - d / 2}px, 0) scale(${k})`;
    spot.style.opacity = String(clamp(.85 + pulse.v * .15, 0, 1));
  };
  return { frame, pulse };
}

const circ = (cx: number, cy: number, r: number) => `M${cx + r} ${cy} A${r} ${r} 0 1 1 ${cx - r} ${cy} A${r} ${r} 0 1 1 ${cx + r} ${cy} Z`;
const LEAF = 'M0 -6 C-6 -16 -34 -28 -34 -52 C-34 -70 -12 -74 0 -58 C12 -74 34 -70 34 -52 C34 -28 6 -16 0 -6 Z';
interface Part { d: string; fill: boolean; w?: number; g?: string; rot?: number }
interface Sign { parts: Part[]; text?: { s: string; x: number; y: number; size: number; g?: string }; avatar?: { cx: number; cy: number; r: number } }
const SIGNS: Record<StageKind, Sign> = {
  passed: { parts: [{ d: 'M18 -94 L-44 12 L-4 12 L-22 94 L48 -16 L8 -16 L34 -94 Z', fill: true }] },
  failed: { parts: [{ d: 'M61 10.8 A62 62 0 1 1 21.2 -58.3', fill: false, w: 13 }, { d: 'M26.8 -73.7 L45 -50 L14.6 -43 Z', fill: true }] },
  crown: {
    parts: [
      { d: 'M-50 -40 L-56 -84 L-24 -60 L0 -96 L24 -60 L56 -84 L50 -40 Z', fill: true, g: 'crown' },
      { d: 'M-50 -36 H50 V-24 H-50 Z', fill: true, g: 'crown' },
      { d: circ(-56, -88, 6), fill: true, g: 'crown' }, { d: circ(0, -101, 7), fill: true, g: 'crown' }, { d: circ(56, -88, 6), fill: true, g: 'crown' },
      { d: circ(0, 40, 58), fill: false, w: 6, g: 'ava' },
    ],
    avatar: { cx: 0, cy: 40, r: 50 },
  },
  lose: {
    parts: [
      { d: 'M-42 -100 L-26 -100 L-4 -40 L-20 -40 Z', fill: true },
      { d: 'M42 -100 L26 -100 L4 -40 L20 -40 Z', fill: true },
      { d: circ(0, 22, 58), fill: false, w: 6, g: 'disk' },
      { d: circ(0, 22, 46), fill: true, g: 'disk' },
    ],
    text: { s: '2', x: 0, y: 44, size: 62, g: 'disk' },
  },
  examday: { parts: [{ d: 'M0 4 C4 34 12 60 28 88', fill: false, w: 8, g: 'stem' }, ...[45, 135, 225, 315].map((r, i) => ({ d: LEAF, fill: true, rot: r, g: 'leaf' + i }))] },
};

export interface SignOptions { avatarUrl?: string | null; letter?: string; text?: string }

/**
 * Draws the sign into `svg` (viewBox -170 -170 340 340; the sign itself is 200 units) and returns a
 * paused GSAP timeline plus a per-frame function. Sparks fly in on spirals (0.1-1.0 s), the solid sign
 * appears at 1.0 s with a small pop, then the scene's own accent (bolt crackle, arrow wind-up and whip,
 * crown landing, medal swing and coin flip, clover leaves) and a slow breathing idle.
 */
export function mountSign(svg: SVGSVGElement, kind: StageKind, theme: StageTheme, opts: SignOptions, onFlash: (t0: number, tl: gsap.core.Timeline) => void) {
  const light = theme === 'light';
  const ink = light ? '#005FFE' : '#ffffff', glow = light ? 'rgba(0,95,254,.55)' : 'rgba(190,228,255,.95)', spark = light ? '#3b84ff' : '#ffffff';
  const engrave = light ? '#ffffff' : theme === 'deep' ? '#0f2e9e' : '#1d4fe0';
  const id = 'pv' + Math.random().toString(36).slice(2, 7);
  svg.innerHTML = '';
  svg.setAttribute('viewBox', '-170 -170 340 340');
  const defs = sv('defs', {}, svg);
  defs.innerHTML = `
    <filter id="${id}gs" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="2.2"/></filter>
    <filter id="${id}sf" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="10" stdDeviation="10" flood-color="${light ? '#0a3fb8' : '#061a6e'}" flood-opacity="${light ? .22 : .35}"/></filter>
    <linearGradient id="${id}sg" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="${ink}"/><stop offset="1" stop-color="${light ? '#0a3fc4' : '#d9e8ff'}"/></linearGradient>
    <linearGradient id="${id}sh" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <clipPath id="${id}cs"></clipPath><clipPath id="${id}av"><circle cx="0" cy="40" r="50"/></clipPath>`;
  const tl = gsap.timeline({ paused: true });
  const frames: Frame[] = [];
  const hero = sv('g', {}, svg), spin = sv('g', {}, hero);
  const S = SIGNS[kind];
  const groups: Record<string, SVGGElement> = {};
  const grp = (k?: string) => (k ? (groups[k] ||= sv('g', {}, spin)) : spin);
  const clip = defs.querySelector('clipPath')!;
  const measure = sv('path', { d: '' }, svg);

  // avatar first, so the ring and the crown sit on top of it
  if (S.avatar) {
    const g = grp('ava'), a = S.avatar;
    sv('circle', { cx: a.cx, cy: a.cy, r: a.r, fill: `url(#${id}sg)` }, g);
    if (opts.avatarUrl) sv('image', { href: opts.avatarUrl, x: a.cx - a.r, y: a.cy - a.r, width: a.r * 2, height: a.r * 2, preserveAspectRatio: 'xMidYMid slice', 'clip-path': `url(#${id}av)` }, g);
    else { const t = sv('text', { x: a.cx, y: a.cy + 18, 'text-anchor': 'middle', 'font-family': 'Inter Tight Variable, Inter Variable, sans-serif', 'font-weight': 700, 'font-size': 52, fill: engrave }, g); t.textContent = (opts.letter || '?').slice(0, 1).toUpperCase(); }
    gsap.set(g.children, { opacity: 0 }); tl.to(g.children, { opacity: 1, duration: .3 }, .98);
  }
  const built = S.parts.map((p) => {
    const tr = p.rot ? `rotate(${p.rot})` : '';
    if (p.fill) sv('path', { d: p.d, transform: tr }, clip);
    const solid = p.fill
      ? sv('path', { d: p.d, transform: tr, fill: `url(#${id}sg)`, stroke: ink, 'stroke-width': 3, 'stroke-linejoin': 'round', filter: `url(#${id}sf)`, opacity: 0 }, grp(p.g))
      : sv('path', { d: p.d, transform: tr, fill: 'none', stroke: `url(#${id}sg)`, 'stroke-width': p.w ?? 6, 'stroke-linecap': 'round', filter: `url(#${id}sf)`, opacity: 0 }, grp(p.g));
    measure.setAttribute('d', p.d);
    return { p, solid, len: measure.getTotalLength() };
  });
  let textEl: SVGTextElement | null = null;
  if (S.text) {
    textEl = sv('text', { x: S.text.x, y: S.text.y, 'text-anchor': 'middle', 'font-family': 'Inter Tight Variable, Inter Variable, sans-serif', 'font-weight': 700, 'font-size': S.text.size, fill: engrave, opacity: 0 }, grp(S.text.g));
    textEl.textContent = opts.text ?? S.text.s;
  }
  // shine sweep across the closed parts
  const shineG = sv('g', { 'clip-path': `url(#${id}cs)` }, spin);
  const shine = sv('rect', { x: -30, y: -200, width: 34, height: 400, fill: `url(#${id}sh)`, transform: 'rotate(24)', opacity: .7 }, shineG);
  gsap.set(shine, { x: -220 });
  const shineAt = (t0: number, d = .6) => { tl.fromTo(shine, { x: -220 }, { x: 220, duration: d, ease: 'power2.inOut', immediateRender: false }, t0); };
  const twG = sv('g', {}, svg);
  const twinkles = (list: [number, number, number, number][]) => list.forEach(([x, y, s, t0]) => {
    const p = sv('path', { d: 'M0 -10 C1.2 -2.4 2.4 -1.2 10 0 C2.4 1.2 1.2 2.4 0 10 C-1.2 2.4 -2.4 1.2 -10 0 C-2.4 -1.2 -1.2 -2.4 0 -10Z', fill: spark }, twG);
    gsap.set(p, { x, y, scale: 0, transformOrigin: '50% 50%' });
    tl.to(p, { scale: s, rotation: 45, duration: .22, ease: 'back.out(3)' }, t0).to(p, { scale: 0, rotation: 90, duration: .35, ease: 'power2.in' }, t0 + .28);
  });

  // ---- sparks fly in on spirals and become the sign
  const total = built.reduce((a, b) => a + b.len, 0), N = 110, pts: [number, number][] = [];
  built.forEach((b) => {
    const k = Math.max(2, Math.round(N * b.len / total)), r = (b.p.rot || 0) * Math.PI / 180;
    measure.setAttribute('d', b.p.d);
    for (let i = 0; i < k; i++) { const q = measure.getPointAtLength(b.len * (i + .5) / k); pts.push([q.x * Math.cos(r) - q.y * Math.sin(r), q.x * Math.sin(r) + q.y * Math.cos(r)]); }
  });
  measure.remove();
  const pg = sv('g', {}, spin);
  const parts = pts.map(([tx, ty], i) => ({ tx, ty, a: i * 2.39996, r0: 140 + (i % 7) * 18, s: .12 + (i % 13) * .035, z: .7 + (i % 5) * .25,
    c: sv('circle', { r: 2, fill: spark }, pg), cg: i % 3 === 0 ? sv('circle', { r: 5, fill: glow, filter: `url(#${id}gs)`, opacity: .7 }, pg) : null }));
  frames.push((t) => {
    if (t > 1.45) { if (pg.style.display !== 'none') pg.style.display = 'none'; return; }
    pg.style.display = '';
    const fade = 1 - smooth(1.05, 1.4, t);
    parts.forEach((p) => {
      const e = easeOut((t - p.s) / .78), ang = p.a + (1 - e) * 2.8, rad = p.r0 * (1 - e);
      const x = p.tx + Math.cos(ang) * rad, y = p.ty + Math.sin(ang) * rad, o = smooth(p.s, p.s + .12, t) * fade;
      p.c.setAttribute('cx', x.toFixed(1)); p.c.setAttribute('cy', y.toFixed(1)); p.c.setAttribute('r', ((1.3 + 1.2 * (1 - e)) * p.z).toFixed(2)); p.c.setAttribute('opacity', o.toFixed(3));
      if (p.cg) { p.cg.setAttribute('cx', x.toFixed(1)); p.cg.setAttribute('cy', y.toFixed(1)); p.cg.setAttribute('opacity', (o * .7).toFixed(3)); }
    });
  });
  built.forEach((b) => tl.fromTo(b.solid, { opacity: 0 }, { opacity: 1, duration: .3, ease: 'power2.out' }, .98));
  if (textEl) tl.to(textEl, { opacity: 1, duration: .3 }, 1.05);
  gsap.set(hero, { svgOrigin: '0 0' });
  tl.fromTo(hero, { scale: 1 }, { keyframes: [{ scale: 1.1, duration: .12, ease: 'power2.out' }, { scale: 1, duration: .6, ease: 'elastic.out(1, .4)' }] }, 1.0);
  onFlash(1.0, tl);
  // three sparks keep circling once it has formed
  const orb = [0, .33, .66].map((ph) => ({ ph, c: sv('circle', { r: 2.6, fill: spark }, svg), g: sv('circle', { r: 6, fill: glow, filter: `url(#${id}gs)`, opacity: .7 }, svg) }));
  frames.push((t) => {
    const o = smooth(1.3, 1.7, t);
    orb.forEach((s) => {
      const th = (t * .55 + s.ph) * Math.PI * 2, x = 128 * Math.cos(th), y = 40 * Math.sin(th), a = -.35;
      const X = x * Math.cos(a) - y * Math.sin(a), Y = x * Math.sin(a) + y * Math.cos(a);
      [s.c, s.g].forEach((c) => { c.setAttribute('cx', X.toFixed(1)); c.setAttribute('cy', Y.toFixed(1)); });
      s.c.setAttribute('opacity', o.toFixed(3)); s.g.setAttribute('opacity', (o * .7).toFixed(3));
    });
  });

  // ---- the scene's own accent (approved v5 motion)
  const FORM = 1.05;
  let idleFrom = 2.2;
  gsap.set(spin, { svgOrigin: '0 0' });
  if (kind === 'passed') {
    const a = 1.62;
    tl.to(spin, { keyframes: [{ rotation: -7, duration: .07 }, { rotation: 6, duration: .07 }, { rotation: -4, duration: .07 }, { rotation: 2, duration: .07 }, { rotation: 0, duration: .3, ease: 'back.out(2)' }] }, a);
    onFlash(a, tl); shineAt(FORM + .15); shineAt(3.4);
  } else if (kind === 'failed') {
    const a = 1.15;
    tl.to(spin, { rotation: -48, duration: .38, ease: 'power2.inOut' }, a)
      .to(hero, { scale: .9, duration: .38, ease: 'power2.inOut' }, a)
      .to(spin, { rotation: 360, duration: .62, ease: 'back.out(1.5)' }, a + .38)
      .to(hero, { scale: 1.08, duration: .2, ease: 'power2.out' }, a + .38).to(hero, { scale: 1, duration: .5, ease: 'elastic.out(1, .4)' }, a + .6);
    onFlash(a + .9, tl); shineAt(a + 1.05);
    [3.4, 4.4].forEach((t0) => { tl.to(spin, { rotation: 386, duration: .2, ease: 'power2.out' }, t0).to(spin, { rotation: 360, duration: .6, ease: 'elastic.out(1, .35)' }, t0 + .2); });
    idleFrom = a + 1.4;
  } else if (kind === 'crown') {
    const c = groups.crown; gsap.set(c, { svgOrigin: '0 -24' });
    tl.to(c, { keyframes: [{ y: -26, rotation: -6, duration: .25, ease: 'power2.out' }, { y: 0, rotation: 0, duration: .2, ease: 'power2.in' }, { scaleX: 1.12, scaleY: .88, duration: .07 }, { scaleX: 1, scaleY: 1, duration: .5, ease: 'elastic.out(1, .4)' }] }, FORM + .2);
    onFlash(FORM + .45, tl); shineAt(FORM + .5); shineAt(3.5);
    twinkles([[-80, -100, .9, 1.5], [84, -96, .7, 1.62], [-92, 70, .7, 3.1]]);
  } else if (kind === 'lose') {
    gsap.set(hero, { svgOrigin: '0 -100' }); const disk = groups.disk; gsap.set(disk, { svgOrigin: '0 22' });
    let t0 = FORM + .1;
    ([[17, .3], [-12, .42], [8, .4], [-5, .38], [2.5, .36], [0, .4]] as const).forEach(([r, d]) => { tl.to(hero, { rotation: r, duration: d, ease: 'sine.inOut' }, t0); t0 += d; });
    const f = FORM + .45;
    tl.to(disk, { scaleX: 0, duration: .14, ease: 'power1.in' }, f).to(disk, { scaleX: 1, duration: .16, ease: 'power1.out' }, f + .14)
      .to(disk, { scaleX: 0, duration: .16, ease: 'power1.in' }, f + .3).to(disk, { scaleX: 1, duration: .3, ease: 'back.out(2)' }, f + .46);
    shineAt(f + .85); shineAt(3.7); idleFrom = 2.8;
  } else {
    [0, 1, 2, 3].forEach((i) => { const l = groups['leaf' + i]; gsap.set(l, { svgOrigin: '0 0' }); tl.to(l, { scale: 1.12, duration: .16, ease: 'power2.out' }, FORM + .1 + i * .06).to(l, { scale: 1, duration: .5, ease: 'elastic.out(1, .4)' }, FORM + .26 + i * .06); });
    tl.to(hero, { keyframes: [{ y: -24, scaleX: .96, scaleY: 1.05, duration: .2, ease: 'power2.out' }, { y: 0, scaleX: 1.05, scaleY: .95, duration: .16, ease: 'power2.in' }, { scaleX: 1, scaleY: 1, duration: .5, ease: 'elastic.out(1, .4)' }] }, 1.7);
    shineAt(FORM + .2); shineAt(3.5);
    twinkles([[-92, -80, .8, 1.3], [96, -40, .7, 1.45], [92, -92, .8, 3.0]]);
  }
  tl.set({}, {}, 5);
  // gentle breathing after the intro
  frames.push((t) => {
    const k = smooth(idleFrom, idleFrom + .6, t), u = t - idleFrom;
    svg.style.transform = k > 0 ? `translate3d(0, ${(-5 * Math.sin(u * 2.6) * k).toFixed(2)}px, 0) scale(${(1 + .02 * Math.sin(u * 2.6 + 1.2) * k).toFixed(4)}) rotate(${(1.4 * Math.sin(u * 1.7) * k).toFixed(2)}deg)` : '';
  });
  return { tl, frame: (t: number) => frames.forEach((f) => f(t)) };
}
