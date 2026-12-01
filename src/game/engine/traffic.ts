// Other cars on the autodrome: white Cobalt / Malibu / Tracker that drive the exam route
// on their own (stop at the zebra and the railway, cross the junction, finish, start again).
//
// They are KINEMATIC: no physics bodies, so they never push the player, never tip over and
// never break. They keep their distance (a car ahead, the player, another car -> slow down and
// stop), and when a car and the player touch, only the AI car slides gently out of the way while
// the player loses a little speed. Students can test our physics without anything flying.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { gameFile, gameFileOptional } from './preload';
import { distToIslands, depthInIsland, type Course } from './course';
import type { AutodromeMeta } from './assets';
import { COBALT, MALIBU, TRACKER, withRig, type CarRigJson, type VehicleProfile } from './vehicles';

const BASE = `${import.meta.env.BASE_URL}game/`;
const CELL = 1; // metres per path-finding cell
const WHITE = 0xeeeeea;
const TRAFFIC_MODELS = [COBALT, MALIBU, TRACKER];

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
  debug(): { cars: { x: number; z: number; v: number; idx: number; name: string }[]; route: [number, number][] };
}

interface Model {
  profile: VehicleProfile;
  scene: THREE.Object3D;
}

interface Agent {
  root: THREE.Object3D;
  wheels: THREE.Object3D[]; // fl fr rl rr
  profile: VehicleProfile;
  x: number;
  z: number;
  yaw: number;
  v: number;
  steer: number;
  spin: number;
  path: THREE.Vector2[];
  nextIdx: number;
  stopLeft: number; // seconds still to wait at a stop point
  done: Set<number>; // stop points already served on this lap
  blocked: number;
  half: { w: number; front: number; rear: number };
}

type Stop = { index: number; seconds: number };

// ---------------------------------------------------------------- path finding

interface Grid {
  w: number;
  h: number;
  clear: Float32Array; // metres to the nearest island or fence (0 = not drivable)
}

function buildGrid(meta: AutodromeMeta, course: Course): Grid {
  const w = Math.ceil(meta.width / CELL);
  const h = Math.ceil(meta.depth / CELL);
  const clear = new Float32Array(w * h);
  const ramp = course.ramp;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x = (i + 0.5) * CELL;
      const z = (j + 0.5) * CELL;
      const edge = Math.min(x, z, meta.width - x, meta.depth - z) - 2; // keep off the fence
      if (edge <= 0) continue;
      if (x > ramp.x0 - 2 && x < ramp.x1 + 2 && z > ramp.z0 - 3 && z < ramp.z1 + 3) continue; // the ramp is an exercise, not a route
      if (depthInIsland(meta.islands, x, z) >= 0) continue;
      clear[j * w + i] = Math.min(edge, distToIslands(meta.islands, x, z));
    }
  }
  return { w, h, clear };
}

function nearestFree(g: Grid, x: number, z: number, minClear = 2.2): [number, number] | null {
  const ci = Math.floor(x / CELL);
  const cj = Math.floor(z / CELL);
  for (let r = 0; r < 40; r++) {
    let best: [number, number] | null = null;
    let bestD = 1e9;
    for (let j = cj - r; j <= cj + r; j++) {
      for (let i = ci - r; i <= ci + r; i++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r) continue;
        if (i < 0 || j < 0 || i >= g.w || j >= g.h) continue;
        if (g.clear[j * g.w + i] < minClear) continue;
        const d = (i - ci) ** 2 + (j - cj) ** 2;
        if (d < bestD) {
          bestD = d;
          best = [i, j];
        }
      }
    }
    if (best) return best;
  }
  return null;
}

/** A* on the grid; cells close to islands cost more so cars keep to the middle of the road. */
function findPath(g: Grid, a: [number, number], b: [number, number]): [number, number][] | null {
  const N = g.w * g.h;
  const gScore = new Float32Array(N).fill(Infinity);
  const from = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const open: { f: number; k: number }[] = [];
  const push = (f: number, k: number) => {
    open.push({ f, k });
    let c = open.length - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (open[p].f <= open[c].f) break;
      [open[p], open[c]] = [open[c], open[p]];
      c = p;
    }
  };
  const pop = () => {
    const top = open[0];
    const last = open.pop()!;
    if (open.length) {
      open[0] = last;
      let c = 0;
      for (;;) {
        const l = c * 2 + 1;
        const r = l + 1;
        let m = c;
        if (l < open.length && open[l].f < open[m].f) m = l;
        if (r < open.length && open[r].f < open[m].f) m = r;
        if (m === c) break;
        [open[m], open[c]] = [open[c], open[m]];
        c = m;
      }
    }
    return top;
  };
  const ka = a[1] * g.w + a[0];
  const kb = b[1] * g.w + b[0];
  gScore[ka] = 0;
  push(0, ka);
  while (open.length) {
    const { k } = pop();
    if (closed[k]) continue;
    closed[k] = 1;
    if (k === kb) break;
    const ci = k % g.w;
    const cj = (k / g.w) | 0;
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const i = ci + di;
        const j = cj + dj;
        if (i < 0 || j < 0 || i >= g.w || j >= g.h) continue;
        const nk = j * g.w + i;
        const cl = g.clear[nk];
        if (cl < 2.0 || closed[nk]) continue;
        // diagonals must not cut a corner
        if (di && dj && (g.clear[cj * g.w + i] < 2.0 || g.clear[j * g.w + ci] < 2.0)) continue;
        const step = di && dj ? 1.414 : 1;
        const near = cl < 4.5 ? (4.5 - cl) * 2.2 : 0;
        const ng = gScore[k] + step * (1 + near);
        if (ng < gScore[nk]) {
          gScore[nk] = ng;
          from[nk] = k;
          push(ng + Math.hypot(i - b[0], j - b[1]), nk);
        }
      }
    }
  }
  if (!closed[kb]) return null;
  const out: [number, number][] = [];
  for (let k = kb; k !== -1; k = from[k]) out.push([k % g.w, (k / g.w) | 0]);
  return out.reverse();
}

/** Thin the cell path into smooth waypoints (every ~3 m, corners rounded). */
function smooth(cells: [number, number][]): THREE.Vector2[] {
  const pts = cells.map(([i, j]) => new THREE.Vector2((i + 0.5) * CELL, (j + 0.5) * CELL));
  // moving average removes the grid staircase
  const avg = pts.map((p, n) => {
    let sx = 0;
    let sz = 0;
    let c = 0;
    for (let k = -3; k <= 3; k++) {
      const q = pts[Math.min(pts.length - 1, Math.max(0, n + k))];
      sx += q.x;
      sz += q.y;
      c++;
    }
    return new THREE.Vector2(sx / c, sz / c);
  });
  avg[0].copy(pts[0]);
  avg[avg.length - 1].copy(pts[pts.length - 1]);
  const out: THREE.Vector2[] = [avg[0]];
  for (const p of avg) if (p.distanceTo(out[out.length - 1]) >= 2.5) out.push(p);
  if (out[out.length - 1].distanceTo(avg[avg.length - 1]) > 0.2) out.push(avg[avg.length - 1]);
  return out;
}

/** The whole loop: zebra (stop) -> junction -> snake -> 90 turns -> railway (stop) -> accel -> finish (stop) -> back. */
function buildRoute(meta: AutodromeMeta, course: Course): { path: THREE.Vector2[]; stops: Stop[] } | null {
  const g = buildGrid(meta, course);
  const mid = (r: { x0: number; z0: number; x1: number; z1: number }): [number, number] => [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2];
  const nose = 2.4;
  const anchors: { at: [number, number]; stop?: number }[] = [
    { at: [(course.zebra.x0 + course.zebra.x1) / 2, course.zebraLine + 0.5 + nose], stop: 3 },
    { at: mid(course.cross) },
    { at: mid(course.snake) },
    { at: mid(course.turns90) },
    { at: [course.railLine + 0.5 + nose, (course.rail.z0 + course.rail.z1) / 2], stop: 3 },
    { at: mid(course.accel) },
    { at: mid(course.emergency) },
    { at: [(course.finish.x0 + course.finish.x1) / 2, course.finishLine - 0.5 - nose], stop: 2.5 },
  ];
  const cells: ([number, number] | null)[] = anchors.map((a) => nearestFree(g, a.at[0], a.at[1]));
  const path: THREE.Vector2[] = [];
  const stops: Stop[] = [];
  let prev: [number, number] | null = null;
  const first = cells.findIndex((c) => c);
  if (first < 0) return null;
  const order = [...cells.keys()].filter((i) => cells[i]);
  // close the loop back to the first anchor
  order.push(order[0]);
  for (const idx of order) {
    const cell = cells[idx]!;
    if (prev) {
      const seg = findPath(g, prev, cell);
      if (seg) {
        const pts = smooth(seg);
        path.push(...(path.length ? pts.slice(1) : pts));
      }
    } else {
      path.push(new THREE.Vector2((cell[0] + 0.5) * CELL, (cell[1] + 0.5) * CELL));
    }
    const stop = anchors[idx].stop;
    // the first anchor's stop is served at the END of the lap (the loop closes on it)
    if (stop && path.length && !(idx === order[0] && !prev)) stops.push({ index: path.length - 1, seconds: stop });
    prev = cell;
  }
  return path.length > 4 ? { path, stops } : null;
}

// ---------------------------------------------------------------- the cars

async function loadModel(profile: VehicleProfile): Promise<Model> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const buf = await gameFile(`${profile.file}_low.glb`).catch(() => gameFile(`${profile.file}.glb`));
  const gltf = await loader.parseAsync(buf, BASE);
  let rig: CarRigJson | null = null;
  try {
    const rb = await gameFileOptional(`${profile.file}.json`);
    rig = rb ? (JSON.parse(new TextDecoder().decode(rb)) as CarRigJson) : null;
  } catch {
    rig = null;
  }
  const seen = new Set<THREE.Material>();
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.frustumCulled = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (seen.has(m)) continue;
      seen.add(m);
      const std = m as THREE.MeshStandardMaterial;
      if (m.name === 'Paint' && std.color) std.color.setHex(WHITE);
      if (std.envMapIntensity !== undefined && m.name !== 'Glass') std.envMapIntensity = 0.8;
    }
  });
  return { profile: withRig(profile, rig), scene: gltf.scene };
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

export function createTraffic(scene: THREE.Scene, meta: AutodromeMeta, course: Course, count = 3): TrafficApi {
  const group = new THREE.Group();
  group.name = 'traffic';
  scene.add(group);
  let agents: Agent[] = [];
  let route: { path: THREE.Vector2[]; stops: Stop[] } | null = null;
  let enabled = false;
  let loading = false;
  let disposed = false;
  const models: Model[] = [];

  const half = (p: VehicleProfile) => ({ w: p.halfWidth, front: -p.bumperFront, rear: p.bumperRear });

  const spawn = (model: Model, startIdx: number): Agent | null => {
    if (!route) return null;
    const root = model.scene.clone(true);
    const wheels = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'].map((n) => root.getObjectByName(n) as THREE.Object3D);
    wheels.forEach((w) => w && (w.rotation.order = 'YXZ'));
    group.add(root);
    const p0 = route.path[startIdx];
    const p1 = route.path[Math.min(startIdx + 1, route.path.length - 1)];
    const yaw = Math.atan2(-(p1.x - p0.x), -(p1.y - p0.y));
    const h = half(model.profile);
    return { root, wheels, profile: model.profile, x: p0.x, z: p0.y, yaw, v: 0, steer: 0, spin: 0, path: route.path, nextIdx: startIdx + 1, stopLeft: 0, done: new Set<number>(), blocked: 0, half: h };
  };

  const ensure = async () => {
    if (loading || disposed || agents.length) return;
    loading = true;
    try {
      route ??= buildRoute(meta, course);
      if (!route) return;
      for (const p of TRAFFIC_MODELS) if (!models.find((m) => m.profile.id === p.id)) models.push(await loadModel(p));
      if (disposed || !enabled) return;
      // spread the cars along the loop so they never start on top of each other
      const n = route.path.length;
      const picks = [0, 1, 2].map((i) => models[(i + Math.floor(Math.random() * 3)) % models.length]);
      for (let i = 0; i < count; i++) {
        const idx = Math.floor(((i + 0.5) / count) * (n - 2)) + 1;
        const a = spawn(picks[i % picks.length], idx);
        if (a) agents.push(a);
      }
    } catch (e) {
      console.warn('traffic unavailable', e);
    } finally {
      loading = false;
    }
  };

  const step = (a: Agent, dt: number, others: { x: number; z: number; yaw: number; w: number; f: number; r: number; self: boolean }[]) => {
    const path = a.path;
    const L = Math.max(2.2, (a.profile.axleRear - a.profile.axleFront) || 2.6);
    const fx = -Math.sin(a.yaw);
    const fz = -Math.cos(a.yaw);
    const stops = route!.stops;
    const pending = (idx: number) => stops.some((st) => st.index === idx && !a.done.has(idx));
    // pass the points behind us, but never walk past a stop that has not been served
    while (a.nextIdx < path.length - 1 && !pending(a.nextIdx)) {
      const px = path[a.nextIdx].x - a.x;
      const pz = path[a.nextIdx].y - a.z;
      if (px * fx + pz * fz < 0 || Math.hypot(px, pz) < 2.2) a.nextIdx++;
      else break;
    }
    // aim at a point ahead on the path (never beyond an unserved stop)
    const look = 3.2 + a.v * 0.45;
    let ti = a.nextIdx;
    while (ti < path.length - 1 && !pending(ti) && Math.hypot(path[ti].x - a.x, path[ti].y - a.z) < look) ti++;
    const target = path[ti];
    const rx = target.x - a.x;
    const rz = target.y - a.z;
    const d2 = Math.max(rx * rx + rz * rz, 0.25);
    const lat = rx * -Math.cos(a.yaw) + rz * Math.sin(a.yaw);
    const kappa = (2 * lat) / d2;
    const steerTo = Math.max(-0.5, Math.min(0.5, Math.atan(L * kappa)));
    a.steer += (steerTo - a.steer) * Math.min(1, dt * 6);

    // speed: cruise, slower in bends, stop at stop points, keep a gap
    let vmax = 5.2;
    const curve = Math.abs(kappa);
    if (curve > 0.02) vmax = Math.min(vmax, Math.sqrt(2.2 / curve));
    vmax = Math.max(vmax, 1.6);
    const stopAt = stops.find((st) => !a.done.has(st.index) && st.index >= a.nextIdx && st.index <= a.nextIdx + 12);
    if (stopAt) {
      const sp = path[stopAt.index];
      const toStop = (sp.x - a.x) * fx + (sp.y - a.z) * fz;
      if (a.stopLeft > 0) {
        vmax = 0;
        a.stopLeft -= dt;
        if (a.stopLeft <= 0) {
          a.stopLeft = 0;
          a.done.add(stopAt.index);
        }
      } else if (toStop < 12) {
        vmax = Math.min(vmax, Math.sqrt(2 * 3.0 * Math.max(0, toStop - 0.15)) + (toStop < 1.5 ? 0 : 0.6));
        if (a.v < 0.12 && toStop < 1.8) a.stopLeft = stopAt.seconds;
      }
    }
    let gap = Infinity;
    for (const o of others) {
      if (o.self) continue;
      const ox = o.x - a.x;
      const oz = o.z - a.z;
      const ahead = ox * fx + oz * fz;
      if (ahead <= 0 || ahead > 24) continue;
      const side = Math.abs(ox * -Math.cos(a.yaw) + oz * Math.sin(a.yaw));
      if (side > a.half.w + o.w + 0.5) continue;
      gap = Math.min(gap, ahead - a.half.front - Math.max(o.r, o.f) * 0.9);
    }
    if (gap < Infinity) {
      const room = Math.max(0, gap - 1.2);
      vmax = Math.min(vmax, Math.sqrt(2 * 4.0 * room));
      a.blocked = gap < 3 && a.v < 0.2 ? a.blocked + dt : 0;
    } else a.blocked = 0;

    const acc = vmax > a.v ? 2.0 : 5.0;
    a.v += Math.max(-acc * dt, Math.min(acc * dt, vmax - a.v));
    if (a.v < 0.02 && vmax === 0) a.v = 0;

    // bicycle model
    a.yaw += (a.v / L) * Math.tan(a.steer) * dt;
    a.x += -Math.sin(a.yaw) * a.v * dt;
    a.z += -Math.cos(a.yaw) * a.v * dt;
    a.spin -= (a.v * dt) / Math.max(a.profile.radius, 0.25);

    // end of the lap: the loop closes on the first anchor, so just start counting again
    if (a.nextIdx >= path.length - 1 && !pending(path.length - 1) && Math.hypot(path[path.length - 1].x - a.x, path[path.length - 1].y - a.z) < 3.5) {
      a.nextIdx = 1;
      a.done.clear();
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
      const others = [
        { x: player.x, z: player.z, yaw: pyaw, w: player.halfW, f: player.front, r: player.rear, self: false },
        ...agents.map((o) => ({ x: o.x, z: o.z, yaw: o.yaw, w: o.half.w, f: o.half.front, r: o.half.rear, self: false })),
      ];
      agents.forEach((a, i) => {
        // when two cars wait for each other, the one with the lower number yields; "self" skips the car's own entry
        const view = others.map((o, k) => ({ ...o, self: k === i + 1 }));
        step(a, dt, view);
        // soft contact with the player: the AI car slides away, the player only slows a little
        const hit = overlap(player.x, player.z, pyaw, { w: player.halfW, f: player.front, r: player.rear }, a.x, a.z, a.yaw, { w: a.half.w, f: a.half.front, r: a.half.rear });
        if (hit) {
          const push = Math.min(Math.hypot(hit.x, hit.z), 0.35);
          const len = Math.hypot(hit.x, hit.z) || 1;
          a.x += (hit.x / len) * push;
          a.z += (hit.z / len) * push;
          a.v = Math.min(a.v, 0.6);
          contact = Math.max(contact, Math.min(1, push / 0.35));
        }
        // and with the other cars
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
        a.root.rotation.set(0, a.yaw, 0);
        a.wheels.forEach((w, k) => {
          if (!w) return;
          w.rotation.x = a.spin;
          if (k < 2) w.rotation.y = a.steer;
        });
      });
      return { contact };
    },
    debug() {
      return { cars: agents.map((a) => ({ x: a.x, z: a.z, v: a.v, idx: a.nextIdx, name: a.profile.id })), route: (route?.path ?? []).map((p) => [p.x, p.y] as [number, number]) };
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

