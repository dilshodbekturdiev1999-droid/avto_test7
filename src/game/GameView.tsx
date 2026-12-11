import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { buzz, lockLandscape, unlockOrientation } from './engine/platform';
import { gpuLabel, isTouchDevice, pickQuality } from './engine/device';
import { ArrowBigLeft, ArrowBigRight, ArrowLeft, Camera, CircleParking, FlipHorizontal2, KeyRound, Menu, RotateCcw, Smartphone, TriangleAlert, Volume2, VolumeX } from 'lucide-react';
import { useT } from '@/hooks/useT';
import { loadGameAssets } from './engine/assets';
import { buildCourse, type Rect } from './engine/course';
import { createExam, type Approach, type Exam, type ExamFrame, type ExamStatus, type Penalty } from './engine/exam';
import { buildTrafficLights, createLightController } from './engine/lights';
import { createPhysics, initRapier, type DriveInput, type Gear } from './engine/physics';
import { buildScene, type MirrorRect } from './engine/scene';
import { createSkids } from './engine/skids';
import { EngineSound } from './engine/sound';
import { VEHICLES, examGears, withRig } from './engine/vehicles';
import { gameFile, lowDevice } from './engine/preload';
import ResultScreen from './ui/ResultScreen';
import { COLORS, type GameSetup } from './ui/SetupScreen';
import HandPicker, { loadHand } from './ui/HandPicker';

type CamMode = 'chase' | 'top';

function BeltIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <circle cx="12" cy="4.5" r="2.2" />
      <path d="M7 21v-6.5A4.5 4.5 0 0 1 11.5 10h1A4.5 4.5 0 0 1 17 14.5V21" />
      <path d="M8.5 9.5 16 20" strokeWidth="2.6" />
    </svg>
  );
}

/** Free room for the side mirrors, measured off the real controls (CSS px): below the top bar
 *  (back button + minimap on one side, time / penalty / camera / menu on the other), above the
 *  wheel, pedals, gear selector and button strip, inside the notch insets. */
interface MirrorRoom {
  top: number;
  bottom: number;
  left: number;
  right: number;
  phone: boolean;
}

/** Where the two side-mirror windows go (CSS px, origin top-left): the top corners, under the top
 *  bar, never over a control; the middle stays free for the exercise hint and penalty toasts.
 *  Phone ≤ 200 px wide, computer ≤ 260 px, never over 22% of the width; shrunk when the screen is low. */
function mirrorRects(vw: number, vh: number, room: MirrorRoom | null = null): { left: MirrorRect; right: MirrorRect } {
  const top = room?.top ?? 96;
  const bottom = room?.bottom ?? vh - 200;
  let w = Math.round(Math.min(vw * 0.22, room?.phone ? 200 : 260));
  let h = Math.round(w * 0.5);
  const fit = Math.floor(bottom - top);
  if (h > fit) {
    h = Math.max(36, fit);
    w = h * 2;
  }
  const y = Math.round(top);
  const l = Math.round(room?.left ?? 12);
  const r = Math.round(room?.right ?? 12);
  return { left: { x: l, y, w, h }, right: { x: vw - r - w, y, w, h } };
}

/** Prava On look for the in-game controls: white panels, blue = on. */
const BLUE = '#2563EB';
const panel = 'bg-white/90 text-slate-900 shadow-[0_2px_12px_rgba(15,23,42,0.22)]';
const roundBtn = 'grid h-10 w-10 place-items-center rounded-full transition-colors active:scale-95';
const phoneBtn = 'grid h-9 w-9 place-items-center rounded-full transition-colors active:scale-95';

/** Notch / Telegram side insets in px (index.css --safe-left / --safe-right). */
function readSideInsets() {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding-left:var(--safe-left,0px);padding-right:var(--safe-right,0px)';
  document.body.appendChild(el);
  const cs = getComputedStyle(el);
  const m = { l: Math.round(parseFloat(cs.paddingLeft) || 0), r: Math.round(parseFloat(cs.paddingRight) || 0) };
  el.remove();
  return m;
}

/**
 * Where the touch controls go, from the real screen size and its notch insets, so that no
 * group ever touches another: wheel on one side; pedals, then the gear selector on the other;
 * the button strip centred in the room left between them (one row if it fits, else two).
 * When even that does not fit, everything is scaled down until it does.
 */
export function layoutControls(w: number, h: number, touchUi: boolean, ins: { l: number; r: number }, hand: 'left' | 'right') {
  const wheelIns = hand === 'left' ? ins.l : ins.r;
  const padIns = hand === 'left' ? ins.r : ins.l;
  const GAP = 12;
  let ui = touchUi ? Math.min(1.7, Math.max(0.9, Math.min(h / 390, w / 700))) : 1;
  for (;;) {
    const wheel = Math.round((touchUi ? 124 : 146) * ui);
    const wheelOff = Math.max(12, wheelIns + 6);
    const padOff = Math.max(16, padIns + 6);
    const pedals = 156 * ui; // brake 84 + gap 12 + gas 60
    const gearOff = Math.round(padOff + pedals + GAP);
    const gear = 52 * ui;
    const from = wheelOff + wheel + GAP; // free room, measured from the wheel's side
    const to = w - (gearOff + gear + GAP);
    const room = to - from;
    const one = (touchUi ? 295 : 330) * ui;
    const two = (touchUi ? 162 : 178) * ui;
    const twoRows = room < one;
    const fits = room >= (twoRows ? two : one);
    if (fits || ui <= 0.7) {
      const mid = from + room / 2;
      const stripX = Math.round(hand === 'left' ? mid : w - mid);
      return { ui, wheel, wheelOff, padOff, gearOff, twoRows, stripX };
    }
    ui = Math.round((ui - 0.05) * 100) / 100;
  }
}

/** Game buttons act the moment a finger touches them. A phone sends no 'click' while another
 * finger is still down (on the wheel or a pedal), so the indicator / gear / belt did nothing until
 * every finger was lifted. Each finger now works on its own; the keyboard still uses click. */
function press(act: () => void) {
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      act();
    },
    onClick: (e: React.MouseEvent) => { if (e.detail === 0) act(); },
    style: { touchAction: 'none' as const },
  };
}
/** Same, on lifting the finger off the button (exit / menu / camera: no accidental exit). */
function release(act: () => void) {
  return {
    onPointerUp: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) act();
    },
    onClick: (e: React.MouseEvent) => { if (e.detail === 0) act(); },
    style: { touchAction: 'none' as const },
  };
}

export default function GameView({
  setup,
  onExit,
  onSetup,
  onRestart,
}: {
  setup: GameSetup;
  onExit: () => void;
  onSetup: () => void;
  onRestart: () => void;
}) {
  const t = useT();
  const exam = setup.mode === 'exam';
  const baseProfile = VEHICLES.find((v) => v.id === setup.vehicleId) ?? VEHICLES[0];
  const hostRef = useRef<HTMLDivElement>(null);
  const miniRef = useRef<HTMLCanvasElement>(null);
  const input = useRef<DriveInput>({ throttle: 0, brake: 0, steer: 0, gear: exam ? 'N' : '1', handbrake: exam, engineOn: !exam });
  const keys = useRef<Record<string, boolean>>({});
  const colorRef = useRef<number | null>(setup.color);
  const camRef = useRef<CamMode>('chase');
  const pausedRef = useRef(false);
  const resetRef = useRef<() => void>(() => {});
  const soundRef = useRef<EngineSound | null>(null);

  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [gear, setGearState] = useState<Gear>(exam ? 'N' : '1');
  const [cam, setCam] = useState<CamMode>('chase');
  const [menu, setMenu] = useState(false);
  // which side the wheel is on (left- / right-handed); gears and pedals take the other side
  const [hand, setHand] = useState(loadHand);
  const wheelSide = hand === 'left' ? 'left' : 'right';
  const padSide = hand === 'left' ? 'right' : 'left';
  const [finished, setFinished] = useState(false);
  const [result, setResult] = useState<{ total: number; list: Penalty[]; reason: 'finish' | 'fail' } | null>(null);
  const [colorHex, setColorHex] = useState<number | null>(setup.color);
  const [belt, setBelt] = useState(!exam);
  const [engineOn, setEngineOn] = useState(!exam);
  const [handbrake, setHandbrake] = useState(exam);
  const [examView, setExamView] = useState<Pick<ExamStatus, 'where' | 'alarm' | 'finishTodo' | 'next'>>({ where: null, alarm: false, finishTodo: null, next: null });
  const [startFlash, setStartFlash] = useState(exam);
  const beltRef = useRef(belt);
  const engineRef = useRef(engineOn);
  const handbrakeRef = useRef(handbrake);
  const [muted, setMuted] = useState(false);
  const touch = useRef(isTouchDevice()).current;
  const [portrait, setPortrait] = useState(() => window.innerHeight > window.innerWidth);
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight });
  // Touch controls on any touch screen (phones and tablets of every size).
  const touchUi = touch || (window.matchMedia?.('(pointer: coarse)').matches ?? false);
  // Real screen edges: notch / Telegram insets (px), measured from --safe-* (index.css).
  const [ins, setIns] = useState({ l: 0, r: 0 });
  const lay = layoutControls(vp.w, vp.h, touchUi, ins, hand);
  const ui = lay.ui;
  const narrow = lay.twoRows;
  const wheelSvgRef = useRef<SVGSVGElement>(null);
  const brakePedRef = useRef<HTMLDivElement>(null);
  const gasPedRef = useRef<HTMLDivElement>(null);
  const speedRef = useRef<HTMLDivElement>(null);
  const arcRef = useRef<SVGCircleElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const penRef = useRef<HTMLSpanElement>(null);
  const rotateBlock = touch && portrait;
  // phones get a slightly smaller wheel so the car and the road stay in view
  const wheelSize = lay.wheel;
  const [mirrors, setMirrors] = useState(false);
  const [signal, setSignalState] = useState<-1 | 0 | 1>(0);
  const [hazard, setHazard] = useState(false);
  const mirrorsRef = useRef(false);
  const signalRef = useRef<-1 | 0 | 1>(0);
  const hazardRef = useRef(false);
  const [mirrorRoom, setMirrorRoom] = useState<MirrorRoom | null>(null);
  const rectsRef = useRef(mirrorRects(window.innerWidth, window.innerHeight));
  // mirrors switched on by themselves for reversing (off again when leaving R)
  const autoMirror = useRef(false);
  const topRightRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const gearBoxRef = useRef<HTMLDivElement>(null);
  const pedalsRef = useRef<HTMLDivElement>(null);
  const wheelRef = useRef<HTMLDivElement>(null);
  const wheelDrag = useRef<{ id: number; last: number; angle: number } | null>(null);

  const setGear = useCallback((g: Gear) => {
    input.current.gear = g;
    setGearState(g);
  }, []);

  useEffect(() => {
    pausedRef.current = menu || finished || rotateBlock;
  }, [menu, finished, rotateBlock]);
  // phones: landscape only
  useEffect(() => {
    if (!touch) return;
    void lockLandscape();
    return () => {
      void unlockOrientation();
    };
  }, [touch]);
  useEffect(() => {
    colorRef.current = colorHex;
  }, [colorHex]);
  useEffect(() => {
    beltRef.current = belt;
  }, [belt]);
  useEffect(() => {
    engineRef.current = engineOn;
    input.current.engineOn = engineOn;
  }, [engineOn]);
  useEffect(() => {
    handbrakeRef.current = handbrake;
    input.current.handbrake = handbrake;
  }, [handbrake]);
  useEffect(() => {
    if (!startFlash) return;
    const id = setTimeout(() => setStartFlash(false), 2200);
    return () => clearTimeout(id);
  }, [startFlash]);
  useEffect(() => {
    camRef.current = cam;
  }, [cam]);
  useEffect(() => {
    soundRef.current?.setMuted(muted);
  }, [muted]);
  useEffect(() => {
    mirrorsRef.current = mirrors;
  }, [mirrors]);
  useEffect(() => {
    signalRef.current = signal;
  }, [signal]);
  useEffect(() => {
    hazardRef.current = hazard;
  }, [hazard]);
  useEffect(() => {
    rectsRef.current = mirrorRects(vp.w, vp.h, mirrorRoom);
  }, [vp, mirrorRoom]);
  // Reverse gear: the side mirrors come up by themselves (a driver looks in them to reverse) and go
  // away again in another gear, unless the player had them on already or touched the button.
  useEffect(() => {
    if (gear === 'R') {
      if (!mirrorsRef.current) {
        autoMirror.current = true;
        mirrorsRef.current = true;
        setMirrors(true);
      }
    } else if (autoMirror.current) {
      autoMirror.current = false;
      mirrorsRef.current = false;
      setMirrors(false);
    }
  }, [gear]);
  // Room for the mirrors, off the controls as laid out on this screen right now.
  useLayoutEffect(() => {
    if (!ready) return;
    const measure = () => {
      const rects = [miniRef.current, topRightRef.current].filter(Boolean).map((e) => e!.getBoundingClientRect());
      const lows = [wheelRef.current, stripRef.current, gearBoxRef.current, pedalsRef.current].filter(Boolean).map((e) => e!.getBoundingClientRect());
      if (!rects.length || !lows.length) return;
      const next: MirrorRoom = {
        top: Math.max(...rects.map((r) => r.bottom)) + 10,
        bottom: Math.min(...lows.map((r) => r.top)) - 10,
        left: Math.max(12, ins.l + 6),
        right: Math.max(12, ins.r + 6),
        phone: touchUi && Math.min(window.innerWidth, window.innerHeight) < 600,
      };
      setMirrorRoom((o) => (o && o.top === next.top && o.bottom === next.bottom && o.left === next.left && o.right === next.right && o.phone === next.phone ? o : next));
    };
    measure();
    const id = window.setTimeout(measure, 300); // after fonts / scale settle
    return () => window.clearTimeout(id);
  }, [ready, vp, ui, hand, narrow, ins, touchUi, exam]);

  // Phones are played in landscape; when held upright the game waits behind a "rotate" screen.
  useEffect(() => {
    // The 1 s poll used to set a new vp object every time: the whole HUD re-rendered and the
    // mirror room was measured again once a second (a hitch per second on phones). Now state
    // changes only when the size or the insets really changed; the insets are read on resize only.
    const update = (insetsToo = true) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setPortrait(h > w);
      setVp((o) => (o.w === w && o.h === h ? o : { w, h }));
      if (insetsToo) {
        const m = readSideInsets();
        setIns((o) => (o.l === m.l && o.r === m.r ? o : m));
      }
    };
    const onResize = () => update(true);
    update();
    const poll = window.setInterval(() => update(false), 1000);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.clearInterval(poll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  // Keyboard for desktop testing.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      keys.current[e.code] = true;
      if (e.code === 'Digit1') setGear('1');
      if (e.code === 'Digit2') setGear('2');
      if (e.code === 'KeyR') setGear('R');
      if (e.code === 'KeyN') setGear('N');
      if (e.code === 'KeyC') setCam((c) => (c === 'chase' ? 'top' : 'chase'));
      if (e.code === 'KeyB') setBelt((v) => !v);
      if (e.code === 'KeyE') setEngineOn((v) => !v);
      if (e.code === 'KeyH') setHandbrake((v) => !v);
      if (e.code === 'KeyQ') setSignalState((v) => (v === -1 ? 0 : -1));
      if (e.code === 'KeyF') setSignalState((v) => (v === 1 ? 0 : 1));
      if (e.code === 'KeyZ') setHazard((v) => !v);
    };
    const up = (e: KeyboardEvent) => {
      keys.current[e.code] = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [setGear]);

  useEffect(() => {
    let disposed = false;
    let raf = 0;
    let cleanup = () => {};
    const host = hostRef.current!;

    (async () => {
      try {
        await initRapier();
        const quality = pickQuality();
        const assets = await loadGameAssets((p) => !disposed && setProgress(p), lowDevice(), baseProfile.file, baseProfile.hasLow);
        if (disposed) return;
        const profile = exam ? examGears(withRig(baseProfile, assets.carRig)) : withRig(baseProfile, assets.carRig);
        const gs = buildScene(host, assets, quality, profile);
        const start = { x: assets.meta.start.x, z: assets.meta.start.y, heading: assets.meta.start.heading };
        const phys = createPhysics(gs.staticRoot, assets.meta, start, profile);
        const course = buildCourse(assets.meta);
        const signals = createLightController(course.cross);
        const lights = buildTrafficLights(gs.scene, course.cross, signals, assets.meta.islands);
        // posts are solid: signal poles and the level-crossing masts
        for (const p of lights.poles) phys.addPole(p.x, p.z, 0.12, 3.4);
        for (const p of gs.barrierPoles) phys.addPole(p.x, p.z, 0.14, 6);
        let examRun: Exam | null = exam ? createExam(setup.category, course) : null;
        let lastStatus: ExamStatus | null = null;
        if (import.meta.env.DEV) (window as unknown as { __game: unknown }).__game = { gs, phys, input: input.current, course, exam: () => examRun, profile, quality };
        const sound = new EngineSound(profile);
        soundRef.current = sound;
        // the "start" tap already unlocked the page's audio: sound from the first frame
        sound.unlock();
        const skids = createSkids(gs.scene, assets.skidTexture, quality !== 'low');
        let clock = 0;
        let lastBlink = false;
        let signalTurned = false;
        const contact = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
        let lastEv: ReturnType<typeof phys.step> | null = null;
        const skidIn = [0, 1, 2, 3].map((i) => ({ pos: null as THREE.Vector3 | null, strength: 0, smoke: i >= 2 }));
        const tmpV = new THREE.Vector3();

        // Sharp picture at the screen's density; lowered only if the frame rate really
        // drops (measured over 3 s), raised back at most once, so it never pumps.
        const maxRatio = Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : quality === 'medium' ? 2 : 1.25);
        // Medium phones (e.g. Mali-G57 Androids: 40-47 fps and up to 30 stutters a game at 1.75, each
        // lowering of the sharpness is itself a stutter) start right away where they hold 60.
        const weakTouch = touchUi && quality === 'medium';
        // 2026-12-11: with the lighter cars/campus on phones and no per-second HUD re-render, medium
        // phones start sharper (1.35 looked blurry on 2.6-3x screens) and never drop below 1.25.
        const minRatio = Math.min(quality === 'low' ? 1 : 1.25, maxRatio);
        let ratio = Math.min(maxRatio, quality === 'low' ? 1 : weakTouch ? 1.5 : quality === 'medium' ? 1.75 : 2);
        gs.renderer.setPixelRatio(ratio);
        let frames = 0;
        let frameClock = 0;
        let runClock = 0;
        let raised = false;
        let slow = 0; // 3-second windows in a row under 45 fps
        let perfSent = false;
        let fpsSum = 0;
        let fpsN = 0;
        let hitches = 0;
        let worstMs = 0;
        let shownColor: number | null = null;
        // physics pose before / after the last step, drawn interpolated
        const prevP = new THREE.Vector3();
        const curP = new THREE.Vector3();
        const prevQ = new THREE.Quaternion();
        const curQ = new THREE.Quaternion();
        const readPose = (pv: THREE.Vector3, qv: THREE.Quaternion) => {
          const a = phys.chassis.translation();
          const b = phys.chassis.rotation();
          pv.set(a.x, a.y, a.z);
          qv.set(b.x, b.y, b.z, b.w);
        };
        readPose(curP, curQ);
        prevP.copy(curP);
        prevQ.copy(curQ);
        const STEP = 1 / 60;
        const resize = () => gs.resize(host.clientWidth, host.clientHeight);
        resize();
        const ro = new ResizeObserver(resize);
        ro.observe(host);

        // Free look by dragging the scene.
        let look: { id: number; x: number; y: number } | null = null;
        let lookYaw = 0;
        let lookPitch = 0;
        const el = gs.renderer.domElement;
        // One finger turns the camera (a second touch on the picture is ignored); the finger is
        // captured so it keeps turning even over the buttons, and a cancelled touch lets go.
        // Touch: turning follows the screen size (a swipe across the screen = about 220°),
        // the mouse keeps the computer's feel.
        let lookFree = 0; // seconds since the finger let go: the view eases back only after a pause
        const onDown = (e: PointerEvent) => {
          sound.unlock();
          if (look) return;
          look = { id: e.pointerId, x: e.clientX, y: e.clientY };
          try { el.setPointerCapture(e.pointerId); } catch { /* old browsers */ }
        };
        const onMove = (e: PointerEvent) => {
          if (!look || e.pointerId !== look.id) return;
          const dx = e.clientX - look.x;
          const dy = e.clientY - look.y;
          const tch = e.pointerType !== 'mouse';
          lookYaw -= tch ? (dx / Math.max(320, window.innerWidth)) * 3.8 : dx * 0.006;
          lookPitch = Math.max(-0.35, Math.min(0.6, lookPitch + (tch ? (dy / Math.max(240, window.innerHeight)) * 1.4 : dy * 0.004)));
          look.x = e.clientX;
          look.y = e.clientY;
        };
        const onUp = (e: PointerEvent) => {
          if (look && e.pointerId === look.id) {
            look = null;
            lookFree = 0;
          }
        };
        el.addEventListener('pointerdown', onDown);
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);

        let penalty = 0;
        let elapsed = 0;
        let curbCooldown = 0;
        let hitCooldown = 0;
        let toastTimer = 0;
        let alarmClock = 0;
        let stallT = 0;
        const flash = (msg: string, points: number) => {
          setToast(`${msg}  +${points}`);
          toastTimer = 2.8;
          sound.penalty();
          buzz();
        };
        if (exam) {
          // start signal
          setTimeout(() => {
            sound.unlock();
            sound.beep(1046, 0.5, 0.14);
          }, 300);
        }
        resetRef.current = () => {
          phys.reset(start.x, start.z, start.heading);
          signals.reset();
          penalty = 0;
          elapsed = 0;
          examRun = exam ? createExam(setup.category, course) : null;
          lastStatus = null;
          setResult(null);
          setFinished(false);
          if (exam) {
            setBelt(false);
            setEngineOn(false);
            setHandbrake(true);
            setGear('N');
            setSignalState(0);
            setHazard(false);
            setStartFlash(true);
            sound.beep(1046, 0.5, 0.14);
          }
        };
        // exam helpers: key points of the car in plan axes
        const carPt = (lx: number, lz: number) => {
          tmpV.set(lx, 0, lz).applyQuaternion(gs.car.root.quaternion).add(gs.car.root.position);
          return { x: tmpV.x, z: tmpV.z };
        };
        const contacts = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
        const wheelLocalX = profile.wheels ? profile.wheels.map((w) => w.x) : [-profile.track, profile.track, -profile.track, profile.track];
        const wheelLocalZ = profile.wheels ? profile.wheels.map((w) => w.z) : [profile.axleFront, profile.axleFront, profile.axleRear, profile.axleRear];

        const camPos = new THREE.Vector3();
        const camLook = new THREE.Vector3();
        const tmpQ = new THREE.Quaternion();
        const tmpE = new THREE.Euler();
        const fwd = new THREE.Vector3();
        const wheelPos = new THREE.Vector3();
        let camInit = false;
        let camYaw = 0;
        let camH = 0;
        let acc = 0;
        let hudTimer = 0;
        let statusClock = 0;
        let last = performance.now();
        let lastCam: CamMode = camRef.current;

        const miniImg = new Image();
        void gameFile('minimap.jpg').then((buf) => {
          miniImg.src = URL.createObjectURL(new Blob([buf], { type: 'image/jpeg' }));
        });
        const W = assets.meta.width;
        const D = assets.meta.depth;

        // 120 Hz screens: the game draws every other refresh (60 fps). Drawing at 120 doubled the
        // GPU load and the frames came unevenly. The refresh rate is measured on the first frames.
        let vsyncSamples: number[] = [];
        let vsyncPrev = 0;
        let skipOdd = false;
        let odd = false;
        let pausedDrawn = 0;
        const frame = (now: number) => {
          raf = requestAnimationFrame(frame);
          if (vsyncSamples && vsyncPrev) {
            vsyncSamples.push(now - vsyncPrev);
            if (vsyncSamples.length >= 40) {
              const sorted = [...vsyncSamples].sort((a, b) => a - b);
              skipOdd = sorted[20] < 10; // median refresh under 10 ms = 100 Hz and up
              vsyncSamples = null as unknown as number[];
            }
          }
          vsyncPrev = now;
          if (skipOdd) {
            odd = !odd;
            if (odd) return;
          }
          // paused: the picture stands still behind the menu, a redraw 4 times a second is plenty
          if (pausedRef.current && now - pausedDrawn < 250) { last = now; return; }
          if (pausedRef.current) pausedDrawn = now;
          const rawMs = now - last;
          const dt = Math.min(rawMs / 1000, 0.05);
          last = now;
          // stutters a player would feel (a frame over 50 ms) and the worst one, for the report
          if (runClock > 3 && !pausedRef.current) {
            if (rawMs > 50) hitches++;
            if (rawMs > worstMs) worstMs = rawMs;
          }
          // the paused picture redraws 4 times a second: not a slow frame rate
          if (!pausedRef.current) {
            frames++;
            frameClock += dt;
            runClock += dt;
          }
          if (frameClock >= 3) {
            const fps = frames / frameClock;
            frames = 0;
            frameClock = 0;
            let next = ratio;
            if (runClock > 3) { fpsSum += fps; fpsN++; }
            // lower the sharpness only when it is really slow (6 s in a row), and gently
            slow = fps < 45 ? slow + 1 : 0;
            if (slow >= 2) { next = Math.max(minRatio, Math.round((ratio - 0.15) * 100) / 100); slow = 0; }
            else if (fps > 58 && !raised && !touchUi && runClock > 8 && ratio < maxRatio) {
              next = Math.min(maxRatio, ratio + 0.25);
              raised = true;
            }
            // one line per game on phones/tablets: how smooth it really is (client_errors 'game-perf')
            if (!perfSent && runClock > 15 && touchUi && fpsN > 0) {
              perfSent = true;
              const avg = Math.round(fpsSum / fpsN);
              void import('@/lib/clientLog').then((m) => m.logClientError('game-perf', quality,
                `fps=${avg} hitch=${hitches} worst=${Math.round(worstMs)}ms ratio=${ratio} dpr=${window.devicePixelRatio} win=${window.innerWidth}x${window.innerHeight} car=${profile.id} gpu=${gpuLabel()}`));
            }
            if (next !== ratio) {
              ratio = next;
              gs.renderer.setPixelRatio(ratio);
              resize();
            }
          }
          const k = keys.current;
          const inp = input.current;
          const drive: DriveInput = {
            gear: inp.gear,
            handbrake: handbrakeRef.current,
            engineOn: engineRef.current,
            throttle: Math.max(inp.throttle, k.ArrowUp || k.KeyW ? 1 : 0),
            brake: Math.max(inp.brake, k.ArrowDown || k.KeyS || k.Space ? 1 : 0),
            steer: (k.ArrowRight || k.KeyD ? 1 : 0) - (k.ArrowLeft || k.KeyA ? 1 : 0) || inp.steer,
          };
          // The wheel on the screen turns with the real steering (keyboard too), by as many degrees as the car steers;
          // the pedals show when W/S/arrows/Space are held. A finger on the wheel keeps its own angle.
          if (!wheelDrag.current && inp.steer === 0 && wheelSvgRef.current) {
            wheelSvgRef.current.style.transform = `rotate(${(-phys.steerAngle() / profile.maxSteer) * (Math.PI * 1.5)}rad)`;
          }
          if (brakePedRef.current) brakePedRef.current.dataset.on = drive.brake > 0.5 ? '1' : '0';
          if (gasPedRef.current) gasPedRef.current.dataset.on = drive.throttle > 0.5 ? '1' : '0';

          if (!pausedRef.current) {
            acc += dt;
            while (acc >= STEP) {
              prevP.copy(curP);
              prevQ.copy(curQ);
              const ev = phys.step(drive, STEP);
              readPose(curP, curQ);
              lastEv = ev;
              acc -= STEP;
              if (!exam && ev.wheelOnCurb && curbCooldown <= 0) {
                setToast(t('Бордюрга чиқиш', 'Наезд на бордюр'));
                toastTimer = 1.6;
                curbCooldown = 2.5;
              }
              if (!exam && ev.bodyHit && hitCooldown <= 0 && Math.abs(phys.speedKmh()) > 2) {
                setToast(t('Тўқнашув', 'Столкновение'));
                toastTimer = 1.6;
                hitCooldown = 2.5;
              }
            }
            curbCooldown -= dt;
            hitCooldown -= dt;
            elapsed += dt;
            {
              const cp = phys.chassis.translation();
              const cq = phys.chassis.rotation();
              const fw = tmpV.set(0, 0, -1).applyQuaternion(tmpQ.set(cq.x, cq.y, cq.z, cq.w));
              const fl = Math.hypot(fw.x, fw.z) || 1;
              signals.update(dt, { x: cp.x, z: cp.z, dx: fw.x / fl, dz: fw.z / fl });
            }
            lights.update();
            // Engine stall (exam): pulling away on the parking brake, or from rest in 2nd gear.
            if (exam && engineRef.current) {
              const kmhNow = Math.abs(phys.speedKmh());
              const lugging =
                (drive.gear !== 'N' && handbrakeRef.current && drive.throttle > 0.3 && kmhNow < 2) ||
                (drive.gear === '2' && drive.throttle > 0.3 && kmhNow < 3);
              stallT = lugging ? stallT + dt : 0;
              if (stallT > (handbrakeRef.current ? 3 : 2)) {
                stallT = 0;
                engineRef.current = false;
                input.current.engineOn = false;
                setEngineOn(false);
                setToast(t('Двигатель ўчиб қолди', 'Двигатель заглох'));
                toastTimer = 2;
              }
            }

            if (examRun) {
              // pose straight from the physics body (the mesh is updated after this block)
              const ct = phys.chassis.translation();
              const cr = phys.chassis.rotation();
              gs.car.root.position.set(ct.x, ct.y, ct.z);
              gs.car.root.quaternion.set(cr.x, cr.y, cr.z, cr.w);
              const q = gs.car.root.quaternion;
              const f3 = fwd.set(0, 0, -1).applyQuaternion(q);
              const fl = Math.hypot(f3.x, f3.z) || 1;
              const wheels = [0, 1, 2, 3].map((i) => {
                const c = phys.wheelContact(i, contacts[i]);
                return c ? { x: c.x, z: c.z } : carPt(wheelLocalX[i], wheelLocalZ[i]);
              }) as ExamFrame['wheels'];
              const frame: ExamFrame = {
                dt,
                pos: { x: gs.car.root.position.x, z: gs.car.root.position.z },
                dir: { x: f3.x / fl, z: f3.z / fl },
                bumperFront: carPt(0, profile.bumperFront),
                bumperRear: carPt(0, profile.bumperRear),
                axleFront: carPt(0, profile.axleFront),
                axleRear: carPt(0, profile.axleRear),
                wheels,
                kmh: phys.speedKmh(),
                gear: drive.gear,
                throttle: drive.throttle,
                handbrake: handbrakeRef.current,
                engineOn: engineRef.current,
                belt: beltRef.current,
                signal: hazardRef.current ? 0 : signalRef.current,
                hazard: hazardRef.current,
                light: (a: Approach) => signals.light(a),
              };
              const got = examRun.update(frame);
              for (const p of got) flash(t(p.uz, p.ru), p.points);
              statusClock -= dt;
              if (statusClock <= 0 || got.length) {
                statusClock = 0.1;
                lastStatus = examRun.status(frame);
                penalty = lastStatus.total;
              }
              if (lastStatus.alarm) {
                alarmClock -= dt;
                if (alarmClock <= 0) {
                  sound.beep(1320, 0.22, 0.16, 'square');
                  alarmClock = 0.45;
                }
              }
              if (lastStatus.ended) {
                const ls = lastStatus;
                examRun = null;
                setTimeout(() => {
                  setResult({ total: ls.total, list: ls.list, reason: ls.ended ?? 'fail' });
                  setFinished(true);
                }, ls.ended === 'fail' ? 900 : 300);
              }
            }
          } else {
            acc = 0;
            prevP.copy(curP);
            prevQ.copy(curQ);
          }
          if (toastTimer > 0) {
            toastTimer -= dt;
            if (toastTimer <= 0) setToast(null);
          }

          // Car pose, interpolated between the last two physics steps (smooth at any refresh rate).
          const alpha = Math.min(1, acc / STEP);
          gs.car.root.position.lerpVectors(prevP, curP, alpha);
          gs.car.root.quaternion.slerpQuaternions(prevQ, curQ, alpha);
          const tr = gs.car.root.position;
          if (colorRef.current !== null && colorRef.current !== shownColor) {
            shownColor = colorRef.current;
            gs.car.setColor(shownColor);
          }
          const steer = phys.steerAngle();
          gs.car.wheels.forEach((w, i) => {
            phys.wheelLocal(i, wheelPos);
            w.position.copy(wheelPos);
            w.rotation.set(0, i < 2 ? steer : 0, 0);
            const spinner = w.children[0];
            if (spinner) spinner.rotation.x = phys.wheelSpin(i);
          });
          fwd.set(0, 0, -1).applyQuaternion(gs.car.root.quaternion);
          const yaw = Math.atan2(-fwd.x, -fwd.z);
          gs.setBlob(tr.x, tr.z, yaw, Math.max(0, tr.y - 0.05), tr.y > 0.15 ? gs.car.root.quaternion : undefined);
          gs.followSun(tr.x, tr.z, tr.y);

          // Camera.
          const mode = camRef.current;
          if (mode !== lastCam) {
            camInit = false;
            lookYaw = 0;
            lookPitch = 0;
            lastCam = mode;
          }
          const kmh = phys.speedKmh();
          const tall = gs.camera.aspect < 1;
          // Keep the same horizontal view on a tall screen (vertical fov grows as it narrows).
          const fovFor = (landscapeFov: number) =>
            tall ? Math.min(88, (2 * Math.atan(Math.tan((72 * Math.PI) / 360) / gs.camera.aspect) * 180) / Math.PI) : landscapeFov;
          const heading = yaw + lookYaw;
          // Phone (touch): the car is closer and bigger, and sits in the upper-middle of the picture so the
          // pedals, wheel and button row never cover it. Computers keep the original camera.
          const ph = touch && mode !== 'top';
          // Only a small, capped pull-back with speed (it used to grow and the car ran away from the camera).
          // Exam mode drives at 10-20 km/h: the camera tucks in a little lower and closer as the car
          // gets going and the view widens sooner, so 20 km/h reads as 20 (the speed itself is untouched).
          const feel = exam && mode !== 'top' ? Math.min(Math.abs(kmh) / 20, 1) * 0.08 : 0;
          const dist = (1 - feel) * (mode === 'top' ? 16 + profile.chaseDist - 6.4 : (ph ? profile.chaseDist * 0.82 : profile.chaseDist) + Math.min(Math.abs(kmh) * (ph ? 0.006 : 0.01), ph ? 0.35 : 0.6)) * (tall && mode !== 'top' ? 1.1 : 1);
          const height = (1 - feel) * ((mode === 'top' ? 15 : (ph ? profile.chaseHeight * 0.86 : profile.chaseHeight) + lookPitch * 5) + (tall && mode !== 'top' ? 0.8 : 0));
          // The camera rides on the car: its position is rebuilt from the car every frame, only the
          // angle behind the car and the height are smoothed. The old world-space lag trailed by
          // speed/5 m (3 m at 60 km/h), so at speed the car pulled away from the camera.
          const camHTarget = height + Math.max(0, tr.y);
          if (!camInit) {
            camYaw = heading;
            camH = camHTarget;
            camInit = true;
          } else {
            let dy = heading - camYaw;
            dy = Math.atan2(Math.sin(dy), Math.cos(dy));
            camYaw += dy * (1 - Math.exp(-dt * (look ? 14 : mode === 'top' ? 3 : 6)));
            camH += (camHTarget - camH) * (1 - Math.exp(-dt * 6));
          }
          camPos.set(tr.x + Math.sin(camYaw) * dist, camH, tr.z + Math.cos(camYaw) * dist);
          gs.camera.position.copy(camPos);
          camLook.set(tr.x - Math.sin(yaw) * (ph ? 3.0 : 2.5), tr.y + (ph ? -0.9 : 0.9), tr.z - Math.cos(yaw) * (ph ? 3.0 : 2.5));
          gs.camera.lookAt(camLook);
          gs.camera.fov = fovFor((ph ? 50 : 55) + Math.min(Math.abs(kmh) * (exam ? 0.3 : 0.12), 6));
          gs.camera.near = 0.3;
          if (import.meta.env.DEV) {
            // screenshot scripts: window.__cam = { p: [x,y,z], l: [x,y,z], fov }
            const o = (window as unknown as { __cam?: { p: number[]; l: number[]; fov?: number } }).__cam;
            if (o) {
              gs.camera.position.set(o.p[0], o.p[1], o.p[2]);
              gs.camera.lookAt(o.l[0], o.l[1], o.l[2]);
              gs.camera.fov = o.fov ?? 50;
            }
          }
          if (!look) {
            lookFree += dt;
            if (lookFree > 0.8) {
              lookYaw *= Math.exp(-dt * 1.8);
              lookPitch *= Math.exp(-dt * 1.8);
            }
          }
          gs.camera.updateProjectionMatrix();

          // Lights, indicators (auto-cancel after the turn), tyre marks, smoke, squeal.
          clock += dt;
          const sig = signalRef.current;
          if (sig !== 0) {
            const sa = phys.steerAngle();
            if (Math.abs(sa) > 0.22 && Math.sign(-sa) === sig) signalTurned = true;
            else if (signalTurned && Math.abs(sa) < 0.06) {
              signalTurned = false;
              signalRef.current = 0;
              setSignalState(0);
            }
          } else signalTurned = false;
          const mode2: -1 | 0 | 1 | 2 = hazardRef.current ? 2 : signalRef.current;
          const blinkOn = mode2 !== 0 && Math.floor(clock * 3) % 2 === 0;
          if (blinkOn !== lastBlink) {
            lastBlink = blinkOn;
            if (mode2 !== 0) sound.tick();
          }
          gs.car.setLights({ engine: engineRef.current, brake: drive.brake > 0.15, reverse: drive.gear === 'R', signal: mode2, time: clock });
          const ev2 = lastEv;
          skids.update(
            dt,
            clock,
            skidIn.map((w, i) => {
              w.pos = ev2 && ev2.onRoad[i] ? phys.wheelContact(i, contact[i]) : null;
              w.strength = ev2 ? ev2.skid[i] : 0;
              return w;
            }),
            ev2 ? ev2.drift : 0,
            Math.abs(kmh) / 3.6,
          );
          sound.setSlide(ev2 ? Math.max(ev2.skid[2], ev2.skid[3]) : 0, Math.abs(kmh));

          gs.renderFrame(mirrorsRef.current ? rectsRef.current : null, true);

          sound.update(Math.abs(kmh), drive.throttle, drive.gear, engineRef.current);

          hudTimer += dt;
          if (hudTimer > 0.1) {
            hudTimer = 0;
            const sp = Math.round(Math.abs(kmh));
            if (speedRef.current) speedRef.current.textContent = String(sp);
            if (arcRef.current) arcRef.current.setAttribute('stroke-dasharray', `${Math.min(sp / 60, 1) * 207} 400`);
            if (barRef.current) barRef.current.style.transform = `scaleX(${Math.min(sp / 55, 1)})`;
            const secs = Math.floor(elapsed);
            if (timeRef.current) timeRef.current.textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
            if (penRef.current) {
              penRef.current.textContent = String(penalty);
              penRef.current.style.color = penalty > 0 ? '#dc2626' : '';
            }
            if (lastStatus) {
              const ls = lastStatus;
              setExamView((v) =>
                v.where?.uz === ls.where?.uz && v.next?.uz === ls.next?.uz && v.alarm === ls.alarm && JSON.stringify(v.finishTodo) === JSON.stringify(ls.finishTodo)
                  ? v
                  : { where: ls.where, alarm: ls.alarm, finishTodo: ls.finishTodo, next: ls.next },
              );
            }
            const mini = miniRef.current;
            const mctx = mini?.getContext('2d') ?? null;
            if (mctx && mini) {
              const mw = mini.width;
              const mh = mini.height;
              if (miniImg.complete && miniImg.naturalWidth) mctx.drawImage(miniImg, 0, 0, mw, mh);
              else {
                mctx.fillStyle = '#4a4d55';
                mctx.fillRect(0, 0, mw, mh);
              }
              if (exam) {
                const box = (r: Rect, c: string) => {
                  mctx.strokeStyle = c;
                  mctx.lineWidth = 1.5;
                  mctx.strokeRect((r.x0 / W) * mw, (r.z0 / D) * mh, ((r.x1 - r.x0) / W) * mw, ((r.z1 - r.z0) / D) * mh);
                };
                const other = setup.category === 'B' ? 'C' : 'B';
                box(course.box[setup.category].rect, '#22c55e');
                box(course.parallel[setup.category].rect, '#22c55e');
                box(course.box[other].rect, '#f87171');
                box(course.parallel[other].rect, '#f87171');
                const nx = lastStatus?.next;
                if (nx) {
                  const pulse = 3 + 2 * Math.abs(Math.sin(clock * 3));
                  mctx.fillStyle = '#facc15';
                  mctx.strokeStyle = '#000';
                  mctx.lineWidth = 1;
                  mctx.beginPath();
                  mctx.arc((nx.x / W) * mw, (nx.z / D) * mh, pulse, 0, Math.PI * 2);
                  mctx.fill();
                  mctx.stroke();
                }
              }
              mctx.save();
              mctx.translate((tr.x / W) * mw, (tr.z / D) * mh);
              mctx.rotate(-yaw);
              mctx.fillStyle = BLUE;
              mctx.strokeStyle = '#fff';
              mctx.lineWidth = 1.5;
              mctx.beginPath();
              mctx.moveTo(0, -7);
              mctx.lineTo(5, 5);
              mctx.lineTo(0, 2.5);
              mctx.lineTo(-5, 5);
              mctx.closePath();
              mctx.fill();
              mctx.stroke();
              mctx.restore();
            }
          }
        };
        gs.car.root.position.copy(curP);
        gs.car.root.quaternion.copy(curQ);
        gs.camera.position.set(curP.x, curP.y + 3, curP.z + 7);
        gs.camera.lookAt(curP);
        // Shaders of hidden things (lamp glows, mirrors' objects) compiled now as well, and every
        // texture sent to the GPU before the first frame: otherwise each one uploads the first
        // time it comes into view (turning, looking around) and the phone stutters (2026-12-11).
        const hidden: THREE.Object3D[] = [];
        gs.scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
        try {
          await gs.renderer.compileAsync(gs.scene, gs.camera);
        } catch {
          gs.renderer.compile(gs.scene, gs.camera);
        }
        for (const o of hidden) o.visible = false;
        if (disposed) return;
        {
          const seen = new Set<THREE.Texture>();
          gs.scene.traverse((o) => {
            const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
            for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) {
              for (const v of Object.values(m)) if (v instanceof THREE.Texture && !(v as THREE.CubeTexture).isCubeTexture) seen.add(v);
            }
          });
          for (const tex of seen) {
            try { gs.renderer.initTexture(tex); } catch { /* render target or unsupported: uploads on first use */ }
          }
        }
        if (disposed) return;
        raf = requestAnimationFrame(frame);
        setReady(true);

        cleanup = () => {
          cancelAnimationFrame(raf);
          ro.disconnect();
          el.removeEventListener('pointerdown', onDown);
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
          skids.dispose();
          sound.dispose();
          phys.dispose();
          gs.dispose();
        };
      } catch (e) {
        console.error('avtodrom: failed to start', e);
        if (!disposed) setError(String(e));
      }
    })();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setWheelAngle = (a: number) => {
    if (wheelSvgRef.current) wheelSvgRef.current.style.transform = `rotate(${a}rad)`;
  };

  // ---- Steering wheel: rotate by dragging around its centre (540° lock to lock). ----
  const MAX_WHEEL = Math.PI * 1.5;
  const angleAt = (e: React.PointerEvent) => {
    const r = wheelRef.current!.getBoundingClientRect();
    return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2));
  };
  const onWheelDown = (e: React.PointerEvent) => {
    wheelRef.current!.setPointerCapture(e.pointerId);
    wheelDrag.current = { id: e.pointerId, last: angleAt(e), angle: input.current.steer * MAX_WHEEL };
    soundRef.current?.unlock();
  };
  const onWheelMove = (e: React.PointerEvent) => {
    const d = wheelDrag.current;
    if (!d || d.id !== e.pointerId) return;
    const a = angleAt(e);
    let delta = a - d.last;
    if (delta > Math.PI) delta -= Math.PI * 2;
    if (delta < -Math.PI) delta += Math.PI * 2;
    d.last = a;
    d.angle = Math.max(-MAX_WHEEL, Math.min(MAX_WHEEL, d.angle + delta));
    setWheelAngle(d.angle);
    input.current.steer = d.angle / MAX_WHEEL;
  };
  const onWheelUp = () => {
    wheelDrag.current = null;
    const from = input.current.steer * MAX_WHEEL;
    const t0 = performance.now();
    const tick = (now: number) => {
      if (wheelDrag.current) return;
      const p = Math.min(1, (now - t0) / 450);
      const a = from * (1 - p) * (1 - p);
      setWheelAngle(a);
      input.current.steer = a / MAX_WHEEL;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  const pedal = (key: 'throttle' | 'brake') => ({
    onPointerDown: (e: React.PointerEvent) => {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      input.current[key] = 1;
      soundRef.current?.unlock();
    },
    onPointerUp: () => {
      input.current[key] = 0;
    },
    onPointerCancel: () => {
      input.current[key] = 0;
    },
  });

  const top = 'calc(max(0.6rem, var(--safe-top)) + 86px)';
  const onOff = (on: boolean, kind: 'blue' | 'red' | 'amber' = 'blue') =>
    on ? (kind === 'red' ? 'bg-red-500 text-white' : kind === 'amber' ? 'bg-amber-400 text-slate-900' : 'text-white') : panel;
  const onStyle = (on: boolean, kind: 'blue' | 'red' | 'amber' = 'blue') => (on && kind === 'blue' ? { background: BLUE } : undefined);

  return (
    <div className="absolute inset-0 select-none overflow-hidden bg-[#dfe7f1]" style={{ touchAction: 'none' }}>
      <div ref={hostRef} className="absolute inset-0" />

      {!ready && (
        <div className="absolute inset-0 grid place-items-center bg-[#f2f4f7] text-slate-900">
          <div className="w-72 text-center">
            <div className="mb-1 text-lg font-semibold">{t('Автодром тайёрланмоқда', 'Готовим автодром')}</div>
            <div className="mb-4 text-sm text-slate-500">{baseProfile.name} · {setup.category}</div>
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-200">
              <div className="h-full rounded-full transition-all" style={{ width: `${Math.round(progress * 100)}%`, background: BLUE }} />
            </div>
            {error && <div className="mt-3 text-sm text-red-600">{error}</div>}
          </div>
        </div>
      )}

      {ready && (
        <>
          {/* Side mirrors (drawn into the canvas; these are just the frames) */}
          {mirrors && (['left', 'right'] as const).map((k) => {
            const r = mirrorRects(vp.w, vp.h, mirrorRoom)[k];
            return (
              <div
                key={k}
                className="pointer-events-none absolute rounded-2xl border-[3px] border-white shadow-[0_4px_14px_rgba(15,23,42,0.35)]"
                style={{ left: r.x - 3, top: r.y - 3, width: r.w + 6, height: r.h + 6 }}
              />
            );
          })}

          {/* Top bar */}
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between pt-[max(0.6rem,var(--safe-top))]" style={{ paddingLeft: 'max(0.75rem, var(--safe-left))', paddingRight: 'max(0.75rem, var(--safe-right))' }}>
            <div className="pointer-events-auto flex items-start gap-2" style={{ transform: `scale(${ui})`, transformOrigin: 'top left' }}>
              <button {...release(onExit)} className={`${roundBtn} ${panel}`} aria-label={t('Орқага', 'Назад')}>
                <ArrowLeft className="h-5 w-5" />
              </button>
              <canvas ref={miniRef} width={66} height={106} className="h-[80px] w-[50px] rounded-2xl border-2 border-white shadow-[0_2px_12px_rgba(15,23,42,0.22)]" />
            </div>

            {touchUi ? (
              // Touch screens: just the number, like the speed projected on a modern car's windscreen
              <div className="absolute left-1/2 -translate-x-1/2 text-white" style={{ top: 'max(0.4rem, env(safe-area-inset-top, 0px), var(--tg-safe-area-inset-top, 0px))', textShadow: '0 1px 2px rgba(15,23,42,0.55), 0 0 14px rgba(15,23,42,0.35)' }}>
                <div ref={speedRef} className="text-center font-semibold tabular-nums leading-[1]" style={{ fontFamily: "'Montserrat Variable', Inter, sans-serif", fontSize: Math.round(44 * ui) }}>0</div>
              </div>
            ) : (
            <div className={`absolute left-1/2 flex h-[70px] w-[70px] -translate-x-1/2 flex-col items-center justify-center rounded-full ${panel}`}>
              <svg viewBox="0 0 100 100" className="absolute h-[70px] w-[70px] -rotate-[225deg]">
                <circle cx="50" cy="50" r="44" fill="none" stroke="#e2e8f0" strokeWidth="6" strokeDasharray="207 400" strokeLinecap="round" />
                <circle ref={arcRef} cx="50" cy="50" r="44" fill="none" stroke={BLUE} strokeWidth="6" strokeDasharray="0 400" strokeLinecap="round" />
              </svg>
              <div ref={speedRef} className="text-[22px] font-semibold tabular-nums leading-none">0</div>
              <div className="mt-0.5 text-[9px] text-slate-500">{t('км/соат', 'км/ч')}</div>
            </div>
            )}

            <div ref={topRightRef} className="pointer-events-auto flex items-start gap-2" style={{ transform: `scale(${ui})`, transformOrigin: 'top right' }}>
              <div className={`flex h-11 items-center rounded-full px-3.5 text-sm font-semibold tabular-nums ${panel}`}>
                <span ref={timeRef}>0:00</span>
              </div>
              {exam && (
                <div className={`flex h-11 items-center gap-1 rounded-full px-3.5 text-sm font-semibold ${panel}`}>
                  {t('Жарима', 'Штраф')} <span ref={penRef} className="tabular-nums">0</span>
                </div>
              )}
              <button {...release(() => setCam((c) => (c === 'chase' ? 'top' : 'chase')))} className={`${roundBtn} ${panel}`} aria-label={t('Камера', 'Камера')}>
                <Camera className="h-5 w-5" />
              </button>
              <button {...release(() => setMenu(true))} className={`${roundBtn} ${panel}`} aria-label={t('Меню', 'Меню')}>
                <Menu className="h-5 w-5" />
              </button>
            </div>
          </div>

          {exam && (examView.where || examView.next) && (
            <div className={`pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full px-3.5 py-1.5 text-xs font-semibold ${panel}`} style={{ top }}>
              {examView.where ? (
                <span style={{ color: BLUE }}>{t(examView.where.uz, examView.where.ru)}</span>
              ) : (
                examView.next && (
                  <>
                    <span className="text-slate-500">{t('Кейинги', 'Далее')}: </span>
                    <span style={{ color: BLUE }}>{t(examView.next.uz, examView.next.ru)}</span>
                  </>
                )
              )}
            </div>
          )}

          {toast && (
            <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-[0_4px_16px_rgba(220,38,38,0.35)]" style={{ top: `calc(${top} + 36px)` }}>
              {toast}
            </div>
          )}

          {startFlash && (
            <div className="pointer-events-none absolute inset-x-0 top-[30%] text-center">
              <div className="inline-block rounded-2xl px-6 py-2.5 text-2xl font-bold tracking-wider text-white shadow-xl" style={{ background: BLUE }}>START</div>
              <div className={`mx-auto mt-3 w-[min(90vw,26rem)] rounded-2xl px-4 py-2.5 text-sm ${panel}`}>
                {t('Камар, двигатель, қўл тормози, чап чироқ — 30 сония ичида қўзғалинг', 'Ремень, двигатель, ручник, левый поворотник — тронуться за 30 секунд')}
              </div>
            </div>
          )}

          {examView.alarm && (
            <div className="pointer-events-none absolute inset-x-0 top-[36%] text-center">
              <div className="inline-flex animate-pulse items-center gap-2 rounded-2xl bg-red-600 px-5 py-3 text-base font-semibold text-white shadow-xl">
                <TriangleAlert className="h-5 w-5" />
                {t('АВАРИЯ! Тўхтанг ва авария чироғини ёқинг', 'АВАРИЯ! Остановитесь и включите аварийку')}
              </div>
            </div>
          )}

          {examView.finishTodo && (
            <div className="pointer-events-none absolute inset-x-0 top-[32%] text-center">
              <div className={`mx-auto inline-block rounded-2xl px-5 py-3 text-left text-sm ${panel}`}>
                <div className="mb-1 font-semibold">{t('Финиш: тўхтагач', 'Финиш: после остановки')}</div>
                {[
                  [examView.finishTodo.handbrake, t('Қўл тормозини тортинг', 'Затяните ручник')],
                  [examView.finishTodo.engine, t('Двигателни ўчиринг', 'Заглушите двигатель')],
                  [examView.finishTodo.belt, t('Камарни ечинг', 'Отстегните ремень')],
                ].map(([ok, label], i) => (
                  <div key={i} className={ok ? 'font-medium text-emerald-600' : 'text-slate-600'}>
                    {ok ? '✓' : '○'} {label}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Steering wheel */}
          <div
            ref={wheelRef}
            onPointerDown={onWheelDown}
            onPointerMove={onWheelMove}
            onPointerUp={onWheelUp}
            onPointerCancel={onWheelUp}
            className="absolute bottom-3"
            style={{ width: wheelSize, height: wheelSize, [wheelSide]: lay.wheelOff, marginBottom: 'var(--safe-bottom)', touchAction: 'none' }}
          >
            <svg ref={wheelSvgRef} viewBox="0 0 100 100" className="h-full w-full drop-shadow-[0_4px_10px_rgba(15,23,42,0.35)]">
              <circle cx="50" cy="50" r="43" fill="none" stroke="#1e293b" strokeWidth="9" />
              <circle cx="50" cy="50" r="43" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="1.2" />
              <path d="M10 55 Q50 45 90 55 L87 64 Q50 57 13 64 Z" fill="#334155" />
              <path d="M43 61 L57 61 L55 89 L45 89 Z" fill="#334155" />
              <circle cx="50" cy="57" r="12.5" fill="#1e293b" stroke="#475569" strokeWidth="1.2" />
              <circle cx="50" cy="57" r="5" fill={BLUE} />
              <rect x="47" y="3.5" width="6" height="9" rx="2" fill={BLUE} />
            </svg>
          </div>

          {/* Car controls (belt, engine, parking brake) above the light switches */}
          {/* narrow phones (iPhone in landscape): two rows, so the gear selector never covers them */}
          <div ref={stripRef} className={`absolute flex items-center ${touchUi ? 'gap-1' : 'gap-1.5'} ${narrow ? 'flex-col' : ''}`} style={{ left: lay.stripX, bottom: 'calc(12px + var(--safe-bottom))', transform: `translateX(-50%) scale(${ui})`, transformOrigin: 'bottom center' }}>
            <div className="flex gap-1.5">
              {([
                { key: 'belt', on: belt, icon: <BeltIcon className="h-5 w-5" />, act: () => setBelt((v) => !v), label: t('Камар', 'Ремень'), kind: 'blue' as const },
                { key: 'engine', on: engineOn, icon: <KeyRound className="h-5 w-5" />, act: () => setEngineOn((v) => !v), label: t('Двигатель', 'Двигатель'), kind: 'blue' as const },
                { key: 'hand', on: handbrake, icon: <CircleParking className="h-5 w-5" />, act: () => setHandbrake((v) => !v), label: t('Қўл тормози', 'Ручник'), kind: 'red' as const },
              ]).map((b) => (
                <button key={b.key} {...press(() => { soundRef.current?.unlock(); b.act(); })} aria-label={b.label} className={`${touchUi ? phoneBtn : roundBtn} ${onOff(b.on, b.kind)}`} style={onStyle(b.on, b.kind)}>
                  {b.icon}
                </button>
              ))}
            </div>
            {!narrow && <div className="mx-0.5 h-7 w-px bg-white/70" />}
            <div className="flex gap-1.5">
              {([
                { key: 'mirrors', on: mirrors, icon: <FlipHorizontal2 className="h-5 w-5" />, act: () => { autoMirror.current = false; setMirrors((v) => !v); }, label: t('Кўзгу', 'Зеркала'), kind: 'blue' as const },
                { key: 'left', on: signal === -1 && !hazard, icon: <ArrowBigLeft className="h-5 w-5" />, act: () => { setHazard(false); setSignalState((v) => (v === -1 ? 0 : -1)); }, label: t('Чап', 'Влево'), kind: 'amber' as const },
                { key: 'hazard', on: hazard, icon: <TriangleAlert className="h-5 w-5" />, act: () => { setHazard((v) => !v); setSignalState(0); }, label: t('Авария', 'Аварийка'), kind: 'red' as const },
                { key: 'right', on: signal === 1 && !hazard, icon: <ArrowBigRight className="h-5 w-5" />, act: () => { setHazard(false); setSignalState((v) => (v === 1 ? 0 : 1)); }, label: t('Ўнг', 'Вправо'), kind: 'amber' as const },
              ]).map((b) => (
                <button key={b.key} {...press(() => { soundRef.current?.unlock(); b.act(); })} aria-label={b.label} className={`${touchUi ? phoneBtn : roundBtn} ${onOff(b.on, b.kind)}`} style={onStyle(b.on, b.kind)}>
                  {b.icon}
                </button>
              ))}
            </div>
          </div>

          {/* Gear selector */}
          <div ref={gearBoxRef} className={`absolute flex flex-col gap-1 rounded-2xl p-1.5 ${panel}`} style={{ [padSide]: lay.gearOff, bottom: 'calc(16px + var(--safe-bottom))', transform: `scale(${ui})`, transformOrigin: `bottom ${padSide}` }}>
            {(['R', 'N', '1', '2'] as Gear[]).map((g) => (
              <button
                key={g}
                {...press(() => setGear(g))}
                className={`h-9 w-10 rounded-xl text-sm font-semibold transition-colors ${gear === g ? 'text-white' : 'text-slate-600 active:bg-slate-100'}`}
                style={gear === g ? { background: g === 'R' ? '#ef4444' : BLUE } : undefined}
              >
                {g}
              </button>
            ))}
          </div>

          {/* Pedals */}
          <div ref={pedalsRef} className={`absolute flex items-end gap-3 ${hand === 'right' ? 'flex-row-reverse' : ''}`} style={{ [padSide]: lay.padOff, bottom: 'calc(12px + var(--safe-bottom))', transform: `scale(${ui})`, transformOrigin: `bottom ${padSide}` }}>
            <div {...pedal('brake')} ref={brakePedRef} className="group flex flex-col items-center" style={{ touchAction: 'none' }}>
              <div className={`flex h-[78px] w-[84px] flex-col justify-evenly rounded-2xl px-3 transition-transform group-active:scale-95 group-data-[on=1]:scale-95 ${panel}`}>
                {[0, 1, 2, 3].map((i) => <div key={i} className="h-1.5 rounded-full bg-slate-300 group-active:bg-red-400 group-data-[on=1]:bg-red-400" />)}
              </div>
              <div className="mt-1 text-[10px] font-semibold text-white drop-shadow">{t('Тормоз', 'Тормоз')}</div>
            </div>
            <div {...pedal('throttle')} ref={gasPedRef} className="group flex flex-col items-center" style={{ touchAction: 'none' }}>
              <div className={`flex h-[112px] w-[60px] flex-col justify-evenly rounded-2xl px-3 transition-transform group-active:scale-95 group-data-[on=1]:scale-95 ${panel}`}>
                {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="h-1.5 rounded-full bg-slate-300 group-active:bg-blue-500 group-data-[on=1]:bg-blue-500" />)}
              </div>
              <div className="mt-1 text-[10px] font-semibold text-white drop-shadow">{t('Газ', 'Газ')}</div>
            </div>
          </div>
        </>
      )}

      {/* Phones: landscape only */}
      {rotateBlock && (
        <div className="absolute inset-0 z-10 grid place-items-center bg-[#f2f4f7] p-8 text-center text-slate-900">
          <div>
            <Smartphone className="mx-auto mb-4 h-14 w-14 rotate-90" style={{ color: BLUE }} />
            <div className="mb-1 text-lg font-semibold">{t('Телефонни ётқизиб ушланг', 'Поверните телефон горизонтально')}</div>
            <div className="text-sm text-slate-500">{t('Автодром фақат горизонтал ҳолатда ўйналади', 'Автодром работает только в горизонтальном положении')}</div>
          </div>
        </div>
      )}

      {/* Pause menu: everything visible on any screen. Phones held sideways get two columns,
          kept inside the notch / Telegram insets; "Continue" and "Exit" are always on screen at the bottom. */}
      {menu && (
        <div
          className="absolute inset-0 z-30 flex items-center justify-center bg-slate-900/45"
          style={{ padding: 'max(0.75rem, var(--safe-top)) max(0.75rem, var(--safe-right)) max(0.75rem, var(--safe-bottom)) max(0.75rem, var(--safe-left))' }}
          onPointerDown={(e) => { if (e.target === e.currentTarget) setMenu(false); }}
        >
          <div className="flex max-h-full w-[min(100%,28rem)] flex-col overflow-hidden rounded-[24px] bg-white text-slate-900 shadow-2xl short:w-[min(100%,44rem)]">
            <div className="min-h-0 flex-1 overflow-y-auto p-5 short:px-5 short:pb-2 short:pt-4">
              <h2 className="mb-3 text-lg font-semibold short:mb-2 short:text-base">{baseProfile.name} · {t('тоифа', 'категория')} {setup.category}</h2>
              <div className="short:grid short:grid-cols-2 short:gap-5">
                <div>
                  {colorHex !== null && (
                    <>
                      <p className="mb-2 text-sm text-slate-500">{t('Машина ранги', 'Цвет машины')}</p>
                      <div className="mb-4 flex flex-wrap gap-2.5 short:mb-3">
                        {COLORS.map((c) => (
                          <button
                            key={c.name}
                            onClick={() => setColorHex(c.hex)}
                            className="h-10 w-10 rounded-full border border-slate-200 short:h-9 short:w-9"
                            style={{ background: `#${c.hex.toString(16).padStart(6, '0')}`, boxShadow: colorHex === c.hex ? `0 0 0 3px #fff, 0 0 0 5px ${BLUE}` : undefined }}
                            aria-label={t(c.uz, c.ru)}
                          />
                        ))}
                      </div>
                    </>
                  )}
                  <div className="mb-3 grid grid-cols-2 gap-2">
                    <button onClick={() => setMuted((m) => !m)} className="flex items-center justify-center gap-2 rounded-2xl bg-slate-100 py-3 text-sm font-semibold short:py-2.5">
                      {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                      {muted ? t('Овоз ўчиқ', 'Звук выкл') : t('Овоз ёқиқ', 'Звук вкл')}
                    </button>
                    <button
                      onClick={() => {
                        resetRef.current();
                        setMenu(false);
                      }}
                      className="flex items-center justify-center gap-2 rounded-2xl bg-slate-100 py-3 text-sm font-semibold short:py-2.5"
                    >
                      <RotateCcw className="h-4 w-4" />
                      {t('Қайта бошлаш', 'Заново')}
                    </button>
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-sm text-slate-500">{t('Бошқарув', 'Управление')}</p>
                  <div className="mb-3">
                    <HandPicker value={hand} onChange={setHand} compact />
                  </div>
                  <button onClick={onSetup} className="mb-3 w-full rounded-2xl bg-slate-100 py-3 text-sm font-semibold short:py-2.5">
                    {t('Машина ва режимни алмаштириш', 'Сменить машину и режим')}
                  </button>
                  {!touch && (
                    <p className="mb-3 text-xs leading-relaxed text-slate-500">
                      {t('Клавиатура', 'Клавиатура')}: ↑↓←→ · 1 2 N R · B {t('камар', 'ремень')} · E {t('двигатель', 'двигатель')} · H {t('қўл тормози', 'ручник')} · Q / F {t('бурилиш', 'поворотники')} · Z {t('авария', 'аварийка')} · C {t('камера', 'камера')}
                    </p>
                  )}
                  <p className="text-[10px] leading-snug text-slate-400">3D: {baseProfile.credit}. Trees, textures — Poly Haven (CC0).</p>
                </div>
              </div>
            </div>
            <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-slate-100 px-5 py-3.5 short:py-2.5">
              <button onClick={() => setMenu(false)} className="rounded-2xl py-3 font-semibold text-white short:py-2.5" style={{ background: BLUE }}>
                {t('Давом этиш', 'Продолжить')}
              </button>
              <button onClick={onExit} className="rounded-2xl bg-slate-100 py-3 font-semibold short:py-2.5">
                {t('Чиқиш', 'Выйти')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Result */}
      {finished && result && (
        <ResultScreen
          total={result.total}
          list={result.list}
          reason={result.reason}
          onAgain={() => {
            resetRef.current();
            onRestart();
          }}
          onSetup={onSetup}
          onExit={onExit}
        />
      )}
    </div>
  );
}
