// A proper cabin for cars whose model comes without one (the Malibu is an outside-only model: its inside was a black void).
// Built from simple shapes in car space (x right, y up, z back; the driver sits on the left), lit softly from inside,
// so the dashboard, steering wheel, screens, seats, doors and roof lining all read from the driver's seat and through the windows.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { VehicleProfile } from './vehicles';

interface Palette {
  dash: number;
  seat: number;
  trim: number;
  roof: number;
  floor: number;
  door: number;
  accent: number;
}

const PALETTES: Record<string, Palette> = {
  // Malibu: graphite dashboard and doors, light grey headliner, warm leather seats, chrome accents
  malibu: { dash: 0x3b3e44, seat: 0x6b5a4a, trim: 0x9ea2a8, roof: 0xb7b7b2, floor: 0x2a2b2e, door: 0x484b51, accent: 0xd4d6da },
};

/** Soft matte material that never goes black in the shade of the cabin. */
function matte(color: number, fill = 0.55) {
  const c = new THREE.Color(color);
  return new THREE.MeshLambertMaterial({ color: c, emissive: c.clone().multiplyScalar(fill) });
}

export function buildInterior(profile: VehicleProfile): THREE.Group | null {
  const pal = PALETTES[profile.id];
  if (!pal) return null;
  const [ex, ey, ez] = profile.eye;
  const g = new THREE.Group();
  g.name = 'CabinInterior';
  const mDash = matte(pal.dash);
  const mSeat = matte(pal.seat, 0.5);
  const mTrim = matte(pal.trim, 0.6);
  const mRoof = matte(pal.roof, 0.7);
  const mFloor = matte(pal.floor, 0.5);
  const mDoor = matte(pal.door, 0.55);
  const mChrome = new THREE.MeshStandardMaterial({ color: pal.accent, metalness: 0.9, roughness: 0.3, emissive: new THREE.Color(pal.accent).multiplyScalar(0.25) });
  const mScreen = new THREE.MeshBasicMaterial({ color: 0x0b1626, toneMapped: false });
  const mScreenGlow = new THREE.MeshBasicMaterial({ color: 0x1f4f9c, toneMapped: false });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    g.add(m);
    return m;
  };
  const halfW = Math.min(profile.halfWidth - 0.16, 0.8);
  const wsBase = ez - 1.0; // where the windscreen meets the dashboard

  // ---- dashboard: top slab with a soft front edge, a lower body down to the knees, and a brow over the instruments
  const dz = wsBase; // windscreen base
  add(new RoundedBoxGeometry(halfW * 2, 0.12, 0.5, 4, 0.05), mDash, 0, 0.94, dz + 0.3, 0.07, 0, 0);
  add(new RoundedBoxGeometry(halfW * 2, 0.46, 0.34, 4, 0.05), mDash, 0, 0.68, dz + 0.34);
  add(new RoundedBoxGeometry(0.46, 0.07, 0.2, 3, 0.03), mDash, ex, 1.0, dz + 0.4, 0.2, 0, 0);
  add(new THREE.BoxGeometry(halfW * 2 - 0.1, 0.012, 0.3), mTrim, 0, 0.84, dz + 0.5); // chrome-look trim line across the dash

  // ---- instrument cluster (behind the wheel) and the centre screen
  const cluster = add(new THREE.PlaneGeometry(0.28, 0.11), mScreen, ex, 0.97, dz + 0.465, -0.5, 0, 0);
  cluster.renderOrder = 1;
  add(new THREE.CircleGeometry(0.04, 20), mScreenGlow, ex - 0.07, 0.97, dz + 0.468, -0.5, 0, 0);
  add(new THREE.CircleGeometry(0.04, 20), mScreenGlow, ex + 0.07, 0.97, dz + 0.468, -0.5, 0, 0);
  add(new THREE.PlaneGeometry(0.34, 0.19), mScreen, 0.24, 0.99, dz + 0.45, -0.55, 0, 0);
  add(new THREE.PlaneGeometry(0.26, 0.12), mScreenGlow, 0.24, 0.99, dz + 0.452, -0.55, 0, 0);

  // ---- air vents
  for (const vx of [ex - 0.34, 0.52, 0.0, 0.62]) {
    const v = add(new THREE.CylinderGeometry(0.04, 0.04, 0.02, 20), mChrome, vx, 0.84, dz + 0.52, Math.PI / 2 - 0.3, 0, 0);
    v.renderOrder = 1;
  }

  // ---- steering wheel (rim, hub, three spokes) tilted towards the driver
  const wheel = new THREE.Group();
  wheel.position.set(ex, ey - 0.33, ez - 0.5);
  wheel.rotation.x = -0.42;
  const mWheel = matte(0x161719, 0.7);
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.018, 12, 40), mWheel));
  wheel.add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.05, 20).rotateX(Math.PI / 2), mWheel));
  for (const a of [Math.PI / 2 + 0.0, Math.PI * 1.08, -Math.PI * 0.08]) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.03, 0.02), mWheel);
    sp.position.set(Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0);
    sp.rotation.z = a;
    wheel.add(sp);
  }
  g.add(wheel);
  // steering column
  add(new THREE.CylinderGeometry(0.04, 0.05, 0.3, 14), mDash, ex, ey - 0.42, ez - 0.7, 1.15, 0, 0);

  // ---- centre console with gear lever and handbrake
  add(new RoundedBoxGeometry(0.26, 0.34, 0.9, 3, 0.04), mDoor, 0.0, 0.52, ez + 0.02);
  add(new THREE.CylinderGeometry(0.018, 0.022, 0.22, 10), mWheel, 0.0, 0.8, ez - 0.28, -0.25, 0, 0);
  add(new THREE.SphereGeometry(0.035, 12, 10), mWheel, 0.0, 0.92, ez - 0.31);
  add(new THREE.BoxGeometry(0.05, 0.03, 0.22), mTrim, 0.0, 0.72, ez + 0.28);

  // ---- seats: cushion, back, head restraint (driver, passenger, rear bench)
  const seat = (x: number, z: number, wide = 0.5) => {
    add(new RoundedBoxGeometry(wide, 0.14, 0.52, 3, 0.05), mSeat, x, 0.46, z);
    const back = add(new RoundedBoxGeometry(wide, 0.62, 0.13, 3, 0.05), mSeat, x, 0.84, z + 0.28);
    back.rotation.x = 0.16;
    add(new RoundedBoxGeometry(wide * 0.5, 0.2, 0.1, 3, 0.04), mSeat, x, 1.22, z + 0.33);
  };
  seat(ex, ez + 0.16);
  seat(-ex, ez + 0.16);
  const rz = ez + 1.05;
  seat(-0.36, rz, 0.5);
  seat(0.36, rz, 0.5);

  // ---- door cards with a chrome handle, both sides, front and rear
  for (const s of [-1, 1]) {
    const x = s * (halfW + 0.02);
    add(new RoundedBoxGeometry(0.08, 0.5, 1.15, 3, 0.03), mDoor, x, 0.78, ez - 0.05);
    add(new RoundedBoxGeometry(0.08, 0.5, 0.95, 3, 0.03), mDoor, x, 0.78, ez + 1.2);
    add(new THREE.BoxGeometry(0.05, 0.03, 0.2), mChrome, x - s * 0.05, 0.92, ez + 0.3);
    add(new THREE.BoxGeometry(0.05, 0.03, 0.2), mChrome, x - s * 0.05, 0.92, ez + 1.35);
  }

  // ---- roof lining, pillars trim and the floor
  add(new RoundedBoxGeometry(halfW * 2 - 0.1, 0.03, 2.1, 2, 0.012), mRoof, 0, ey + 0.085, ez + 0.65);
  add(new THREE.BoxGeometry(halfW * 2 - 0.1, 0.04, 2.6), mFloor, 0, 0.24, ez + 0.3);
  // rear-view mirror inside
  add(new RoundedBoxGeometry(0.26, 0.07, 0.03, 2, 0.012), mDash, 0.0, ey + 0.12, wsBase + 0.1);
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = false;
      m.receiveShadow = false;
    }
  });
  return g;
}
