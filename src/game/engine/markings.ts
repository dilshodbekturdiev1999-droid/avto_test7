// Road paint drawn as geometry on the asphalt (data: public/game/markings.json, made by blender/make_markings.py).
// It used to be part of the baked ground picture (~4 cm per pixel), where 16-20 cm lines came out grey and wobbly.
// Here every line is a smooth ribbon and every arrow, stripe or letter a flat shape: crisp at any distance.
import * as THREE from 'three';

export interface MarkingsJson {
  white: MarkingSet;
  yellow: MarkingSet;
  /** the start lanes' green lines (as in the exam video) */
  green?: MarkingSet;
}
interface MarkingSet {
  /** shapes: rings of flat x,z pairs, the first ring is the outline, the rest are holes */
  polys: number[][][];
  /** lines: width, closed flag, flat x,z pairs along the centre */
  lines: { w: number; c: 0 | 1; p: number[] }[];
}

const HEIGHT = 0.006; // just above the asphalt; polygonOffset does the rest
const PAINT = {
  white: new THREE.Color().setRGB(0.92, 0.92, 0.9),
  yellow: new THREE.Color().setRGB(0.86, 0.6, 0.06),
  green: new THREE.Color().setRGB(0.05, 0.2, 0.08), // the dark road green of the exam video
};

function build(set: MarkingSet): THREE.BufferGeometry {
  const pos: number[] = [];
  const side: number[] = []; // unit direction a ribbon edge may be pushed out along (0 for shapes)
  const half: number[] = []; // the ribbon's half width (shapes: large, never widened)
  const idx: number[] = [];

  for (const rings of set.polys) {
    const toV = (r: number[]) => {
      const v: THREE.Vector2[] = [];
      for (let i = 0; i < r.length; i += 2) v.push(new THREE.Vector2(r[i], r[i + 1]));
      return v;
    };
    const outer = toV(rings[0]);
    const holes = rings.slice(1).map(toV);
    const tris = THREE.ShapeUtils.triangulateShape(outer, holes);
    const all = [outer, ...holes].flat();
    const base = pos.length / 3;
    for (const p of all) {
      pos.push(p.x, HEIGHT, p.y);
      side.push(0, 0);
      half.push(10);
    }
    for (const t of tris) idx.push(base + t[0], base + t[1], base + t[2]);
  }

  for (const ln of set.lines) {
    const n = ln.p.length / 2;
    if (n < 2) continue;
    const P = (i: number) => new THREE.Vector2(ln.p[2 * i], ln.p[2 * i + 1]);
    const closed = ln.c === 1 && n > 2;
    // the closing point repeats the first one: drop it and wrap instead
    const m = closed && P(0).distanceTo(P(n - 1)) < 1e-3 ? n - 1 : n;
    const h = ln.w / 2;
    const base = pos.length / 3;
    for (let i = 0; i < m; i++) {
      const prev = i > 0 ? P(i - 1) : closed ? P(m - 1) : null;
      const next = i < m - 1 ? P(i + 1) : closed ? P(0) : null;
      const cur = P(i);
      const dirIn = prev ? cur.clone().sub(prev).normalize() : null;
      const dirOut = next ? next.clone().sub(cur).normalize() : null;
      const nIn = dirIn ? new THREE.Vector2(-dirIn.y, dirIn.x) : null;
      const nOut = dirOut ? new THREE.Vector2(-dirOut.y, dirOut.x) : null;
      let nm = nIn && nOut ? nIn.clone().add(nOut) : (nIn ?? nOut)!.clone();
      if (nm.lengthSq() < 1e-8) nm = (nOut ?? nIn)!.clone();
      nm.normalize();
      // mitre: keep the ribbon the same width through bends (capped for sharp corners)
      const k = nIn && nOut ? Math.min(2.0, 1 / Math.max(0.5, nm.dot(nOut))) : 1;
      for (const s of [1, -1]) {
        pos.push(cur.x + nm.x * h * k * s, HEIGHT, cur.y + nm.y * h * k * s);
        side.push(nm.x * s, nm.y * s);
        half.push(h);
      }
    }
    const segs = closed ? m : m - 1;
    for (let i = 0; i < segs; i++) {
      const a = base + 2 * i;
      const b = base + 2 * ((i + 1) % m);
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 2));
  g.setAttribute('aHalf', new THREE.Float32BufferAttribute(half, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

function paintMaterial(colour: THREE.Color, viewH: { value: number }) {
  const m = new THREE.MeshBasicMaterial({
    color: colour,
    toneMapped: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.viewH = viewH;
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec2 aSide;
attribute float aHalf;
uniform float viewH;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  // far away a thin line would break into dashes and flicker: never let it get thinner than ~1.3 pixels
  {
    vec4 wp = modelMatrix * vec4(transformed, 1.0);
    float dist = distance(cameraPosition, wp.xyz);
    float worldPerPx = 2.0 * dist / (projectionMatrix[1][1] * viewH);
    float extra = max(0.0, 0.65 * worldPerPx - aHalf);
    transformed.xz += aSide * extra;
  }`,
      );
  };
  return m;
}

/** The paint meshes (white, yellow, green), ready to add to the scene. */
export function buildMarkings(data: MarkingsJson): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Markings';
  const viewH = { value: 800 };
  for (const key of ['white', 'yellow', 'green'] as const) {
    const set = data[key];
    if (!set || (!set.polys.length && !set.lines.length)) continue;
    const mesh = new THREE.Mesh(build(set), paintMaterial(PAINT[key], viewH));
    mesh.name = 'Markings_' + key;
    mesh.renderOrder = 1;
    mesh.onBeforeRender = (renderer) => {
      viewH.value = renderer.getContext().drawingBufferHeight || 800;
    };
    g.add(mesh);
  }
  return g;
}
