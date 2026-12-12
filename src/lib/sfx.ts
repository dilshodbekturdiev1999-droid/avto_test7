// Sound of the result scenes (the same sounds as the approved v6 videos, public/sfx/*.m4a).
// Browsers and WebViews only let audio start after a tap, so initSfx() is called at start-up:
// the first tap anywhere creates / resumes one AudioContext and loads the sounds, and every
// later tap resumes it again (iOS suspends it after calls, Siri or a trip to the background).
// On iPhone the ring/silent switch mutes it like any other app sound.

export type SfxName = 'passed' | 'failed' | 'crown' | 'lose' | 'examday';
const NAMES: SfxName[] = ['passed', 'failed', 'crown', 'lose', 'examday'];

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
const buffers = new Map<SfxName, Promise<AudioBuffer | null>>();
let current: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
let started = false;

function context(): AudioContext | null {
  try {
    if (!ctx || ctx.state === 'closed') {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      ctx = new Ctx({ latencyHint: 'interactive' });
      out = ctx.createGain();
      out.gain.value = 0.9;
      out.connect(ctx.destination);
    }
    return ctx;
  } catch {
    return null;
  }
}

function resume() {
  const c = context();
  if (c && c.state !== 'running') void c.resume().catch(() => undefined);
}

function load(name: SfxName): Promise<AudioBuffer | null> {
  let p = buffers.get(name);
  if (!p) {
    const c = context();
    if (!c) return Promise.resolve(null);
    p = fetch(`${import.meta.env.BASE_URL}sfx/${name}.m4a`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((data) => new Promise<AudioBuffer>((ok, fail) => c.decodeAudioData(data, ok, fail)))
      .catch(() => {
        buffers.delete(name); // try again next time (e.g. it was offline before the files were cached)
        return null;
      });
    buffers.set(name, p);
  }
  return p;
}

/** Call once at start-up. */
export function initSfx() {
  if (started || typeof window === 'undefined') return;
  started = true;
  const opts = { capture: true, passive: true } as AddEventListenerOptions;
  const onTap = () => {
    resume();
    NAMES.forEach((n) => void load(n));
  };
  for (const ev of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(ev, onTap, opts);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopSfx();
  });
}

/** Play one scene's sound from its start; stops the previous one. */
export function playSfx(name: SfxName) {
  const c = context();
  if (!c || !out) return;
  stopSfx();
  resume();
  const at = performance.now();
  void load(name).then((buf) => {
    // no tap yet (exam-day greeting on app open): stay silent instead of playing late on the first tap
    if (!buf || !out || document.hidden || c.state !== 'running') return;
    // keep it in step with the picture: if loading took a moment, start that far into the sound
    const late = (performance.now() - at) / 1000;
    if (late > 0.6) return; // too late to match the scene, better silent than off-beat
    const src = c.createBufferSource();
    const gain = c.createGain();
    src.buffer = buf;
    src.connect(gain).connect(out);
    src.start(0, late > 0.05 ? late : 0);
    current = { src, gain };
    src.onended = () => { if (current?.src === src) current = null; };
  });
}

/** Fade out whatever is playing (leaving the screen, app to background). */
export function stopSfx() {
  const cur = current;
  current = null;
  if (!cur || !ctx) return;
  try {
    const t = ctx.currentTime;
    cur.gain.gain.setValueAtTime(cur.gain.gain.value, t);
    cur.gain.gain.linearRampToValueAtTime(0, t + 0.15);
    cur.src.stop(t + 0.16);
  } catch {
    /* already stopped */
  }
}
