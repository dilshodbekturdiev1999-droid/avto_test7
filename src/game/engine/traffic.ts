// Other cars on the autodrome: white Cobalt / Malibu / Tracker that drive a closed loop of the
// two-way roads on their own, keeping to the right-hand lane, stopping at the railway crossing and
// at the red light of the intersection.
//
// The route is BAKED (scripts/bake_traffic_route.py -> public/game/traffic_route.json): it is
// searched on the real map with every solid thing in it (islands + kerbs, hedges, fence, barriers,
// lamps, signs) and validated, so nothing is computed here and the cars cannot cut a corner over a kerb.
//
// They are KINEMATIC: no physics bodies, so they never push the player, never tip over and never
// break. A car brakes only for something that is really in its way (a car or the student in its own
// lane, close ahead); the student driving past in the other lane or beside it changes nothing.
// When a car and the student touch, only the AI car slides gently out of the way.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { gameFile, gameFileOptional, lowDevice } from './preload';
import { distToIslands, type Course } from './course';
import type { AutodromeMeta } from './assets';
import type { LightController } from './lights';
import { COBALT, MALIBU, TRACKER, withRig, type CarRigJson, type VehicleProfile } from './vehicles';

const BASE = `${import.meta.env.BASE_URL}game/`;
const WHITE = 0xeeeeea;
/** The same three cars, in the same order, every time: they never swap while you play. */
const TRAFFIC_MODELS = [COBALT, MALIBU, TRACKER];
const CRUISE = 6.5; // m/s on a straight (about 23 km/h, like a student on the course)
const SHADOW_RANGE = 40; // only cars this close to the student cast shadows
const SHOW_RANGE = 110;

export interface PlayerState {
  x: number;
  z: number;
  /** unit vector the player's car points at, on the ground plane */
  dx: number;
  dz: number;
  /** m/s along the heading (negative = reversing) */
  speed: number;
  halfW: number;
  front: number; // metres from the centre to the nose
  rear: number;
}

export interface TrafficApi {
  setEnabled(on: boolean): void;
  update(dt: number, player: PlayerState): { contact: number };
  dispose(): void;
  /** for tests: where the cars are and the route they follow */
  debug(): { cars: { x: number; z: number; v: number; idx: number; name: string; uuid: string }[]; route: [number, number][] };
}

interface Route {
  path: THREE.Vector2[]; // closed loop, 1 m apart
  stops: { i: number; s: number }[];
  lights: { i: number; a: 'N' | 'S' | 'E' | 'W' }[];
}

interface Model {
  profile: VehicleProfile;
  scene: THREE.Object3D;
  tail: THREE.MeshStandardMaterial[];
}

interface Agent {
  root: THREE.Object3D;
  meshes: THREE.Mesh[];
  tail: THREE.MeshStandardMaterial[];
  wheels: THREE.Object3D[]; // fl fr rl rr (steering pivots)
  profile: VehicleProfile;
  x: number;
  z: number;
  yaw: number;
  v: number;
  steer: number;
  spin: number;
  nextIdx: number;
  stopLeft: number; // seconds still to wait at a stop point
  served: number; // index of the stop point served last (-1 none)
  accel: number; // smoothed longitudinal acceleration, for the body pitch
  half: { w: number; front: number; rear: number };
  shadows: boolean;
}

// ---------------------------------------------------------------- the cars

async function loadRoute(): Promise<Route | null> {
  try {
    const raw = JSON.parse(new TextDecoder().decode(await gameFile('traffic_route.json'))) as {
      path: [number, number][];
      stops: { i: number; s: number }[];
      lights: { i: number; a: 'N' | 'S' | 'E' | 'W' }[];
    };
    return { path: raw.path.map(([x, z]) => new THREE.Vector2(x, z)), stops: raw.stops, lights: raw.lights };
  } catch (e) {
    console.warn('traffic route unavailable', e);
    return null;
  }
}

/** Gives a traffic car the same look as the student's car (matte plastic, tinted glass, satin paint, steering pivots). */
function prepare(model: THREE.Object3D, profile: VehicleProfile): { tail: THREE.MeshStandardMaterial[] } {
  const matte = new Map<string, THREE.MeshLambertMaterial>();
  const tail: THREE.MeshStandardMaterial[] = [];
  const seen = new Set<THREE.Material>();
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.frustumCulled = true;
    const m = mesh.material as THREE.MeshPhysicalMaterial;
    if (!m || !m.name) return;
    m.name = m.name.replace(/\.\d{3}$/, '');
    if (!/^Interior/.test(mesh.name) && /^(TailLamp|Tail|TailLens)$/.test(m.name)) {
      if (!seen.has(m)) {
        seen.add(m);
        m.emissive = new THREE.Color(0xff1a1a);
        m.emissiveMap = null;
        m.emissiveIntensity = 0;
        m.toneMapped = false;
        tail.push(m);
      }
      mesh.castShadow = false;
      return;
    }
    if (/^(Seat|Dash|DashRed|Trim|Grille|Tire|UnderMetal)$/.test(m.name)) {
      let lm = matte.get(m.name);
      if (!lm) {
        lm = new THREE.MeshLambertMaterial({ color: m.color.clone().multiplyScalar(/^(Seat|Dash)$/.test(m.name) ? 0.45 : 1), name: m.name });
        matte.set(m.name, lm);
      }
      mesh.material = lm;
      return;
    }
    if (m.name === 'Paint' && !seen.has(m)) {
      seen.add(m);
      m.color.setHex(WHITE);
      m.metalness = Math.min(m.metalness, 0.25);
      m.roughness = Math.max(m.roughness, 0.38);
      m.clearcoat = 0.3;
      m.clearcoatRoughness = 0.3;
      m.envMapIntensity = 0.6;
    }
    if (m.name === 'Glass') {
      m.transparent = true;
      m.opacity = 0.8;
      m.depthWrite = false;
      m.envMapIntensity = 0.85;
      m.roughness = 0.08;
      mesh.renderOrder = 2;
      mesh.castShadow = false;
    } else if (m.name === 'Chrome' || m.name === 'Rim') m.envMapIntensity = 0.9;
    else if (m.name !== 'Paint' && m.envMapIntensity > 0.8) m.envMapIntensity = 0.8;
  });
  // steering pivots exactly like the student's car: the pivot sits on the hub, the wheel spins inside it
  for (const k of ['fl', 'fr', 'rl', 'rr']) {
    const w = model.getObjectByName('wheel_' + k);
    if (!w || !w.parent) continue;
    const pivot = new THREE.Object3D();
    pivot.name = 'pivot_' + k;
    pivot.position.copy(w.position);
    w.parent.add(pivot);
    w.position.set(0, 0, 0);
    pivot.add(w);
    const cal = model.getObjectByName('caliper_' + k);
    if (cal) {
      cal.position.set(0, 0, 0);
      pivot.add(cal);
    }
  }
  void profile;
  return { tail };
}

async function loadModel(profile: VehicleProfile): Promise<Model> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const full = `${profile.file}.glb`;
  const low = `${profile.file}_low.glb`;
  const buf = await gameFile(lowDevice() && profile.hasLow ? low : full).catch(() => gameFile(full));
  const gltf = await loader.parseAsync(buf, BASE);
  let rig: CarRigJson | null = null;
  try {
    const rb = await gameFileOptional(`${profile.file}.json`);
    rig = rb ? (JSON.parse(new TextDecoder().decode(rb)) as CarRigJson) : null;
  } catch {
    rig = null;
  }
  const { tail } = prepare(gltf.scene, profile);
  return { profile: withRig(profile, rig), scene: gltf.scene, tail };
}

// Rectangle overlap (SAT) between two cars on the ground plane; returns the shortest push for b.
function overlap(
  ax: number, az: number, ayaw: number, ah: { w: number; f: number; r: number },
  bx: number, bz: number, byaw: number, bh: { w: number; f: number; r: number },
): { x: number; z: number } | null {
  const axes: [number, number][] = [
    [-Math.sin(ayaw), -Math.cos(ayaw)],
    [-Math.cos(ayaw), Math.sin(ayaw)],
    [-Math.sin(byaw), -Math.cos(byaw)],
    [-Math.cos(byaw), Math.sin(byaw)],
  ];
  const corners = (x: number, z: number, yaw: number, h: { w: number; f: number; r: number }) => {
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const lx = -Math.cos(yaw);
    const lz = Math.sin(yaw);
    const pts: [number, number][] = [];
    for (const s of [h.f, -h.r]) for (const t of [h.w, -h.w]) pts.push([x + fx * s + lx * t, z + fz * s + lz * t]);
    return pts;
  };
  const A = corners(ax, az, ayaw, ah);
  const B = corners(bx, bz, byaw, bh);
  let best = Infinity;
  let bestAxis: [number, number] = [0, 0];
  for (const [ux, uz] of axes) {
    let amin = Infinity, amax = -Infinity, bmin = Infinity, bmax = -Infinity;
    for (const [px, pz] of A) { const d = px * ux + pz * uz; amin = Math.min(amin, d); amax = Math.max(amax, d); }
    for (const [px, pz] of B) { const d = px * ux + pz * uz; bmin = Math.min(bmin, d); bmax = Math.max(bmax, d); }
    const o = Math.min(amax, bmax) - Math.max(amin, bmin);
    if (o <= 0) return null;
    if (o < best) {
      best = o;
      const dir = (bmin + bmax) / 2 - (amin + amax) / 2 >= 0 ? 1 : -1;
      bestAxis = [ux * dir, uz * dir];
    }
  }
  return { x: bestAxis[0] * best, z: bestAxis[1] * best };
}

export interface TrafficOptions {
  count?: number;
  /** the intersection's signals: cars wait at a red light */
  signals?: LightController;
  /** phones: no shadows from the other cars */
  shadows?: boolean;
}

export function createTraffic(scene: THREE.Scene, meta: AutodromeMeta, course: Course, opts: TrafficOptions = {}): TrafficApi {
  void course;
  const count = Math.min(opts.count ?? 3, TRAFFIC_MODELS.length);
  const allowShadows = opts.shadows ?? true;
  const group = new THREE.Group();
  group.name = 'traffic';
  scene.add(group);
  let agents: Agent[] = [];
  let route: Route | null = null;
  let enabled = false;
  let loading = false;
  let disposed = false;
  const models: Model[] = [];

  const half = (p: VehicleProfile) => ({ w: p.halfWidth, front: -p.bumperFront, rear: p.bumperRear });

  const spawn = (model: Model, startIdx: number): Agent | null => {
    if (!route) return null;
    const n = route.path.length;
    const root = model.scene;
    const wheels = ['pivot_fl', 'pivot_fr', 'pivot_rl', 'pivot_rr'].map((k) => root.getObjectByName(k) as THREE.Object3D);
    wheels.forEach((w) => w && (w.rotation.order = 'YXZ'));
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.castShadow !== false) meshes.push(m);
    });
    const holder = new THREE.Group();
    holder.add(root);
    group.add(holder);
    const p0 = route.path[startIdx % n];
    const p1 = route.path[(startIdx + 1) % n];
    const yaw = Math.atan2(-(p1.x - p0.x), -(p1.y - p0.y));
    return {
      root: holder, meshes, tail: model.tail, wheels, profile: model.profile, x: p0.x, z: p0.y, yaw, v: 0, steer: 0, spin: 0,
      nextIdx: (startIdx + 1) % n, stopLeft: 0, served: -1, accel: 0, half: half(model.profile), shadows: false,
    };
  };

  const ensure = async () => {
    if (loading || disposed || agents.length) return;
    loading = true;
    try {
      route ??= await loadRoute();
      if (!route) return;
      for (const p of TRAFFIC_MODELS.slice(0, count)) if (!models.find((m) => m.profile.id === p.id)) models.push(await loadModel(p));
      if (disposed || !enabled) return;
      // spread the cars along the loop, never on the student's start spot
      const n = route.path.length;
      const sx = meta.start.x;
      const sz = meta.start.y;
      for (let i = 0; i < models.length; i++) {
        let idx = Math.floor(((i + 0.5) / models.length) * n);
        for (let tries = 0; tries < n; tries++) {
          const p = route.path[idx % n];
          if (Math.hypot(p.x - sx, p.y - sz) > 16) break;
          idx += 9;
        }
        const a = spawn(models[i], idx % n);
        if (a) agents.push(a);
      }
    } catch (e) {
      console.warn('traffic unavailable', e);
    } finally {
      loading = false;
    }
  };

  /** Distance in metres (= points) from index a forward to index b along the loop. */
  const ahead = (a: number, b: number) => {
    const n = route!.path.length;
    return (((b - a) % n) + n) % n;
  };

  const step = (a: Agent, dt: number, player: PlayerState, pyaw: number, others: Agent[]) => {
    const r = route!;
    const path = r.path;
    const n = path.length;
    const L = Math.max(2.2, a.profile.axleRear - a.profile.axleFront || 2.6);
    const fx = -Math.sin(a.yaw);
    const fz = -Math.cos(a.yaw);
    // pass the points behind us
    for (let k = 0; k < 6; k++) {
      const p = path[a.nextIdx];
      const px = p.x - a.x;
      const pz = p.y - a.z;
      if (px * fx + pz * fz < 0 || Math.hypot(px, pz) < 1.6) a.nextIdx = (a.nextIdx + 1) % n;
      else break;
    }
    // aim at a point ahead on the line
    const look = 3.4 + a.v * 0.5;
    const ti = (a.nextIdx + Math.round(look)) % n;
    const target = path[ti];
    const rx = target.x - a.x;
    const rz = target.y - a.z;
    const d2 = Math.max(rx * rx + rz * rz, 0.25);
    const lat = rx * -Math.cos(a.yaw) + rz * Math.sin(a.yaw);
    const kappa = (2 * lat) / d2;
    const steerTo = Math.max(-0.5, Math.min(0.5, Math.atan(L * kappa)));
    a.steer += (steerTo - a.steer) * Math.min(1, dt * 7);

    // speed: cruise, slower in bends (looking further ahead than we steer), stop where we must, keep a gap
    let vmax = CRUISE;
    const bend = path[(a.nextIdx + 8) % n];
    const bx = bend.x - a.x;
    const bz = bend.y - a.z;
    const bd2 = Math.max(bx * bx + bz * bz, 1);
    const bk = Math.abs((2 * (bx * -Math.cos(a.yaw) + bz * Math.sin(a.yaw))) / bd2);
    vmax = Math.min(vmax, Math.max(2.2, Math.sqrt(2.6 / Math.max(bk, 0.001))));
    vmax = Math.min(vmax, Math.max(2.2, Math.sqrt(2.6 / Math.max(Math.abs(kappa), 0.001))));

    const stopAt = (index: number, slack = 0.3) => {
      const dist = ahead(a.nextIdx, index) + Math.hypot(path[a.nextIdx].x - a.x, path[a.nextIdx].y - a.z) - 0.5;
      return Math.sqrt(2 * 3.2 * Math.max(0, dist - slack));
    };
    // railway crossing (and any other baked stop): halt for the set time, then go
    for (const st of r.stops) {
      if (a.served === st.i) continue;
      const d = ahead(a.nextIdx, st.i);
      if (d > 14) continue;
      if (a.stopLeft > 0) {
        vmax = 0;
        a.stopLeft -= dt;
        if (a.stopLeft <= 0) {
          a.stopLeft = 0;
          a.served = st.i;
        }
      } else {
        vmax = Math.min(vmax, stopAt(st.i) + (d < 1.5 ? 0 : 0.5));
        if (a.v < 0.12 && d < 2.2) a.stopLeft = st.s;
      }
      break;
    }
    if (a.served >= 0 && ahead(a.nextIdx, a.served) > 40 && ahead(a.nextIdx, a.served) < n - 40) a.served = -1;
    // the red light of the intersection
    if (opts.signals) {
      for (const lg of r.lights) {
        const d = ahead(a.nextIdx, lg.i);
        if (d > 22) continue;
        const colour = opts.signals.light(lg.a);
        if (colour === 'green') continue;
        const brake = a.v * a.v / (2 * 3.2) + 1;
        if (colour === 'yellow' && d < brake) continue; // too late to stop: go through
        vmax = Math.min(vmax, stopAt(lg.i) + (d < 1.2 ? 0 : 0.4));
        break;
      }
    }
    // something in our way: another car, or the student, straight ahead in our own lane
    const brakeDist = (a.v * a.v) / (2 * 3.5) + 4.5;
    const watch = (ox: number, oz: number, ow: number, back: number, front: number, vOther: number) => {
      const dx = ox - a.x;
      const dz = oz - a.z;
      const along = dx * fx + dz * fz;
      if (along <= 0 || along > brakeDist + 6) return;
      const side = Math.abs(dx * -Math.cos(a.yaw) + dz * Math.sin(a.yaw));
      if (side > a.half.w + ow + 0.15) return;
      void front;
      const gap = along - a.half.front - back;
      vmax = Math.min(vmax, Math.max(0, Math.sqrt(2 * 3.5 * Math.max(0, gap - 1.2))) + Math.max(0, vOther) * 0.5);
    };
    watch(player.x, player.z, player.halfW, Math.max(player.rear, player.front) * 0.9, player.front, player.speed);
    for (const o of others) if (o !== a) watch(o.x, o.z, o.half.w, Math.max(o.half.rear, o.half.front) * 0.9, o.half.front, o.v);
    void pyaw;

    const acc = vmax > a.v ? 2.2 : 5.0;
    const dv = Math.max(-acc * dt, Math.min(acc * dt, vmax - a.v));
    a.v += dv;
    a.accel += (dv / dt - a.accel) * Math.min(1, dt * 4);
    if (a.v < 0.02 && vmax === 0) a.v = 0;

    // bicycle model
    a.yaw += (a.v / L) * Math.tan(a.steer) * dt;
    a.x += -Math.sin(a.yaw) * a.v * dt;
    a.z += -Math.cos(a.yaw) * a.v * dt;
    a.spin -= (a.v * dt) / Math.max(a.profile.radius, 0.25);

    // safety net: the body's corners must never be on an island or kerb; if one is, slide back to the line
    const cx = -Math.cos(a.yaw);
    const cz = Math.sin(a.yaw);
    const corners: [number, number][] = [];
    for (const s of [a.half.front, -a.half.rear]) for (const t of [a.half.w, -a.half.w]) corners.push([a.x + fx * s + cx * t, a.z + fz * s + cz * t]);
    if (corners.some(([px, pz]) => distToIslands(meta.islands, px, pz) < 0.12)) {
      const p = path[a.nextIdx];
      a.x += (p.x - a.x) * 0.25;
      a.z += (p.y - a.z) * 0.25;
      a.v = Math.min(a.v, 1.2);
    }
  };

  const api: TrafficApi = {
    setEnabled(on) {
      enabled = on;
      group.visible = on;
      if (on) void ensure();
    },
    update(dt, player) {
      if (!enabled || !agents.length || dt <= 0) return { contact: 0 };
      dt = Math.min(dt, 0.05);
      let contact = 0;
      const pyaw = Math.atan2(-player.dx, -player.dz);
      agents.forEach((a, i) => {
        step(a, dt, player, pyaw, agents);
        // soft contact with the player: the AI car slides away, the student only slows a little
        const hit = overlap(player.x, player.z, pyaw, { w: player.halfW, f: player.front, r: player.rear }, a.x, a.z, a.yaw, { w: a.half.w, f: a.half.front, r: a.half.rear });
        if (hit) {
          const push = Math.min(Math.hypot(hit.x, hit.z), 0.35);
          const len = Math.hypot(hit.x, hit.z) || 1;
          a.x += (hit.x / len) * push;
          a.z += (hit.z / len) * push;
          a.v = Math.min(a.v, 0.6);
          contact = Math.max(contact, Math.min(1, push / 0.35));
        }
        agents.forEach((b, j) => {
          if (j <= i) return;
          const h2 = overlap(a.x, a.z, a.yaw, { w: a.half.w, f: a.half.front, r: a.half.rear }, b.x, b.z, b.yaw, { w: b.half.w, f: b.half.front, r: b.half.rear });
          if (h2) {
            const len = Math.hypot(h2.x, h2.z) || 1;
            const m = Math.min(len, 0.3) / 2;
            a.x -= (h2.x / len) * m;
            a.z -= (h2.z / len) * m;
            b.x += (h2.x / len) * m;
            b.z += (h2.z / len) * m;
          }
        });
        a.root.position.set(a.x, 0, a.z);
        a.root.rotation.set(-Math.max(-0.03, Math.min(0.03, a.accel * 0.006)), a.yaw, 0, 'YXZ');
        const dist = Math.hypot(a.x - player.x, a.z - player.z);
        a.root.visible = dist < SHOW_RANGE;
        // shadows only for the cars close to the student (three cars with shadows cost a lot on a phone)
        const wantShadow = allowShadows && dist < SHADOW_RANGE;
        if (wantShadow !== a.shadows) {
          a.shadows = wantShadow;
          for (const m of a.meshes) m.castShadow = wantShadow;
        }
        const braking = a.accel < -0.8 || (a.v < 0.1 && a.stopLeft > 0);
        for (const m of a.tail) m.emissiveIntensity = braking ? 3.5 : 0.25;
        a.wheels.forEach((w, k) => {
          if (!w) return;
          const spinner = w.children[0];
          if (spinner) spinner.rotation.x = a.spin;
          if (k < 2) w.rotation.y = a.steer;
        });
      });
      return { contact };
    },
    debug() {
      return {
        cars: agents.map((a) => ({ x: a.x, z: a.z, v: a.v, idx: a.nextIdx, name: a.profile.id, uuid: a.root.uuid })),
        route: (route?.path ?? []).map((p) => [p.x, p.y] as [number, number]),
      };
    },
    dispose() {
      disposed = true;
      scene.remove(group);
      group.clear();
      agents = [];
      for (const m of models) {
        m.scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh) mesh.geometry.dispose();
        });
      }
    },
  };
  return api;
}
