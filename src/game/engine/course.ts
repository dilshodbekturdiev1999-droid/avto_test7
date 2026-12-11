// Where the exam exercises are on the autodrome. Numbers are plan pixels of
// blender/ref/video_plan.png, the top view of the category B exam video (the same
// ones blender/trace_video_plan.py and build_autodrome.py use); they are turned into
// metres with the plan scale stored in autodrome.json. World x = plan x, world z =
// plan y (down the plan).
import type { AutodromeMeta } from './assets';
import type { Category } from './vehicles';

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface Course {
  /** Start road and the start line (cars drive north, -z). */
  start: Rect;
  startLine: number; // z
  /** Exercise 2: zebra stop line on the start road (northbound). */
  zebra: Rect;
  zebraLine: number;
  /** Exercise 1: estakada (northbound climb). */
  ramp: Rect;
  rampLine: number;
  rampTopS: number;
  rampFootS: number;
  /** Exercise 3 and 5: yellow-line corridors with a 2 minute limit. */
  turns90: Rect;
  snake: Rect;
  /** Exercise 4: intersection box with traffic lights; approaches by side. */
  cross: Rect;
  /** Exercise 6: boxes (reverse in, rear wheels on the line). Line is a z. */
  box: Record<Category, { rect: Rect; line: number }>;
  /** Exercise 7: railway crossing, westbound stop line (x). */
  rail: Rect;
  railLine: number;
  /** Exercise 8: acceleration lane (southbound). */
  accel: Rect;
  /** Emergency stop stretch after the acceleration lane. */
  emergency: Rect;
  /** Exercise 9: parallel parking (right wheels on the line). Line is an x. B has three
   * bays in a row (any one will do); rect spans them all. */
  parallel: Record<Category, { rect: Rect; bays: Rect[]; line: number }>;
  /** Finish line (southbound), z. */
  finish: Rect;
  finishLine: number;
  /** Each category's own 90° corridor and snake (past the entry bar). The exam videos: "the first
   * turn after the estakada is the trucks' lane, yours is the second" (B) / "the first left turn is
   * the trucks' lane, yours" (C); "the first snake on the right is yours, the second the trucks'".
   * Driving into the other category's = off route (100). */
  lanes: Record<Category, Rect[]>;
  /** Island outlines in metres, for the yellow-line checks. */
  islands: [number, number][][];
  /** Yellow lines (yellow kerbs + the bays' painted open sides) as polylines, metres. */
  yellow: [number, number][][];
}

export function buildCourse(meta: AutodromeMeta): Course {
  const S = meta.plan?.scale ?? 0.04;
  const [ox, oy] = meta.plan?.origin ?? [36, 214];
  const mx = (px: number) => (px - ox) * S;
  const mz = (py: number) => (py - oy) * S;
  const R = (x0: number, y0: number, x1: number, y1: number): Rect => ({ x0: mx(x0), z0: mz(y0), x1: mx(x1), z1: mz(y1) });
  const ramp = meta.ramp;
  // parallel parking: three car bays on the west side of the long island, one truck bay on its east side
  const bayB = [R(1229, 2312, 1300, 2512), R(1229, 2722, 1300, 2930), R(1229, 3140, 1300, 3342)];
  const bayC = R(1385, 2150, 1478, 2560);
  const union = (rs: Rect[]): Rect => ({
    x0: Math.min(...rs.map((r) => r.x0)),
    z0: Math.min(...rs.map((r) => r.z0)),
    x1: Math.max(...rs.map((r) => r.x1)),
    z1: Math.max(...rs.map((r) => r.z1)),
  });
  const yellow: [number, number][][] = (meta.yellow_kerbs ?? []).map((l) => l.map(([x, z]) => [x, z] as [number, number]));
  // the bays' open sides are painted yellow on the road
  for (const b of bayB) yellow.push([[b.x0, b.z0], [b.x0, b.z1]]);
  yellow.push([[bayC.x1, bayC.z0], [bayC.x1, bayC.z1]]);
  return {
    start: R(1950, 2200, 2121, 2760),
    startLine: mz(2477),
    zebra: R(1950, 1950, 2121, 2330),
    zebraLine: mz(2201),
    ramp: ramp ? { x0: ramp.x0, z0: ramp.foot_n, x1: ramp.x1, z1: ramp.foot_s } : R(1967, 711, 2110, 1699),
    rampLine: ramp ? ramp.line : mz(1373),
    rampTopS: ramp ? ramp.top_s : mz(1287),
    rampFootS: ramp ? ramp.foot_s : mz(1699),
    turns90: R(1150, 440, 1935, 1730),
    snake: R(180, 400, 1010, 1650),
    cross: R(968, 1788, 1178, 2012),
    // boxes: the second dead-end street is the cars' (B), the first the trucks' (C); reverse in to the left
    box: {
      C: { rect: R(492, 2575, 622, 2796), line: mz(2744) },
      B: { rect: R(398, 3160, 480, 3290), line: mz(3253) },
    },
    rail: R(300, 214, 720, 304),
    railLine: mx(448),
    accel: R(36, 520, 125, 1950),
    emergency: R(36, 1950, 125, 3380),
    parallel: {
      B: { rect: union(bayB), bays: bayB, line: mx(1286) },
      C: { rect: bayC, bays: [bayC], line: mx(1405) },
    },
    lanes: {
      // 90° corridor: the second left turn off the top road (west); snake: the upper one
      B: [R(1203, 850, 1313, 1133), R(1203, 1008, 1583, 1133), R(1470, 1008, 1583, 1292),
        R(550, 483, 983, 617), R(550, 617, 683, 1083), R(333, 1083, 567, 1233)],
      // 90° corridor: the first left turn after the estakada; snake: the lower one
      C: [R(1392, 617, 1503, 913), R(1392, 778, 1873, 913), R(1750, 778, 1873, 1080),
        R(700, 1140, 985, 1255), R(667, 1250, 790, 1500), R(470, 1500, 700, 1615)],
    },
    finish: R(1480, 2950, 1650, 3330),
    finishLine: mz(3185),
    islands: meta.islands,
    yellow,
  };
}

/** Distance from a point to the closest of a set of polylines. */
export function distToLines(lines: [number, number][][], x: number, z: number): number {
  let best = 1e9;
  for (const l of lines) {
    for (let i = 1; i < l.length; i++) {
      const [ax, az] = l[i - 1];
      const [bx, bz] = l[i];
      const dx = bx - ax;
      const dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / Math.max(dx * dx + dz * dz, 1e-9)));
      const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
      if (d < best) best = d;
    }
  }
  return best;
}

export const inRect = (r: Rect, x: number, z: number, pad = 0) =>
  x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad;

/** Distance from a point to the closest island outline (0 inside an island). */
export function distToIslands(islands: [number, number][][], x: number, z: number): number {
  let best = 1e9;
  for (const poly of islands) {
    let inside = false;
    const n = poly.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const [ax, az] = poly[j];
      const [bx, bz] = poly[i];
      if ((az > z) !== (bz > z) && x < ax + ((z - az) * (bx - ax)) / (bz - az)) inside = !inside;
      const dx = bx - ax;
      const dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / Math.max(dx * dx + dz * dz, 1e-9)));
      const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
      if (d < best) best = d;
    }
    if (inside) return 0;
  }
  return best;
}

/** Distance from a point inside an island to that island's edge (-1 when on the road). */
export function depthInIsland(islands: [number, number][][], x: number, z: number): number {
  for (const poly of islands) {
    let inside = false;
    let best = 1e9;
    const n = poly.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const [ax, az] = poly[j];
      const [bx, bz] = poly[i];
      if ((az > z) !== (bz > z) && x < ax + ((z - az) * (bx - ax)) / (bz - az)) inside = !inside;
      const dx = bx - ax;
      const dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / Math.max(dx * dx + dz * dz, 1e-9)));
      best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
    }
    if (inside) return best;
  }
  return -1;
}

/**
 * Where a pole may stand: the nearest point to (x, z) that is on an island at least
 * `margin` metres in from the kerb (so a sign or signal never stands on the road
 * or hangs over it). Returns the point unchanged when it is already fine.
 */
export function onIsland(islands: [number, number][][], x: number, z: number, margin = 0.9, maxMove = 8): { x: number; z: number } {
  if (depthInIsland(islands, x, z) >= margin) return { x, z };
  for (let r = 0.25; r <= maxMove; r += 0.25) {
    let found: { x: number; z: number; d: number } | null = null;
    const steps = Math.max(12, Math.round(r * 12));
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * Math.PI * 2;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      const d = depthInIsland(islands, px, pz);
      if (d >= margin && (!found || d > found.d)) found = { x: px, z: pz, d };
    }
    if (found) return { x: found.x, z: found.z };
  }
  return { x, z };
}
