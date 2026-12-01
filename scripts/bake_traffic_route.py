"""Bakes the route of the traffic cars (public/game/traffic_route.json) from the autodrome map.

The cars used to find their own way at run time over a rough grid that only knew the grass islands,
so they cut corners over kerbs and drove through barriers, hedges and lamps. Here every obstacle of
the map (islands + kerbs, hedges, fence, railway barriers, ramp walls, lamps, signs) is rasterised
into a 0.5 m grid, a clearance map is made, and the route is searched / smoothed / validated so
that every metre of it keeps the whole car (half width + margin) on the asphalt.

Usage: python scripts/bake_traffic_route.py   (writes the json and traffic_route_debug.png)
"""
import heapq
import json
import math
import os
import struct

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GAME = os.path.join(ROOT, 'public', 'game')
CELL = 0.5
HALF_W = 0.95          # widest of the three cars (Tracker) + mirrors
MIN_CLEAR = 1.85       # centre line must stay this far from anything solid
SOLID = ('HedgeRows', 'FenceFrame', 'Barrier', 'Ramp_wall', 'Ramp_rails', 'Lamp', 'Sign_', 'StartBoard')

meta = json.load(open(os.path.join(GAME, 'autodrome.json')))
W, D = meta['width'], meta['depth']
NX, NZ = int(math.ceil(W / CELL)), int(math.ceil(D / CELL))


# ------------------------------------------------------------------ glb reader (quantised)
def read_glb(path):
    d = open(path, 'rb').read()
    jl = struct.unpack('<I', d[12:16])[0]
    j = json.loads(d[20:20 + jl])
    off = 20 + jl
    bl = struct.unpack('<I', d[off:off + 4])[0]
    blob = d[off + 8:off + 8 + bl]
    return j, blob


CT = {5120: ('b', 1), 5121: ('B', 1), 5122: ('h', 2), 5123: ('H', 2), 5125: ('I', 4), 5126: ('f', 4)}
NP = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}


def accessor(j, blob, idx):
    a = j['accessors'][idx]
    bv = j['bufferViews'][a['bufferView']]
    n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    dt = np.dtype(NP[a['componentType']])
    stride = bv.get('byteStride') or dt.itemsize * n
    start = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    out = np.empty((a['count'], n), dtype=dt)
    raw = np.frombuffer(blob, dtype=np.uint8)
    for i in range(a['count']):
        o = start + i * stride
        out[i] = np.frombuffer(raw[o:o + dt.itemsize * n].tobytes(), dtype=dt)
    vals = out.astype(np.float64)
    if a.get('normalized'):
        vals = np.maximum(vals / np.iinfo(dt).max, -1.0)
    return vals


def node_matrix(n):
    t = np.array(n.get('translation', [0, 0, 0]), float)
    s = np.array(n.get('scale', [1, 1, 1]), float)
    x, y, z, w = n.get('rotation', [0, 0, 0, 1])
    r = np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])
    return t, r * s


def solid_triangles():
    j, blob = read_glb(os.path.join(GAME, 'autodrome.glb'))
    tris = []
    for n in j['nodes']:
        name = n.get('name', '')
        if 'mesh' not in n or not name.startswith(SOLID):
            continue
        t, m = node_matrix(n)
        for p in j['meshes'][n['mesh']]['primitives']:
            pos = accessor(j, blob, p['attributes']['POSITION'])
            if 'indices' in p:
                ix = accessor(j, blob, p['indices']).astype(int).ravel()
            else:
                ix = np.arange(len(pos))
            w = pos @ m.T + t
            tris.append((name, w[ix].reshape(-1, 3, 3)))
    return tris


# ------------------------------------------------------------------ obstacle grid
def build_blocked():
    img = Image.new('L', (NX, NZ), 0)
    dr = ImageDraw.Draw(img)
    for poly in meta['islands']:
        dr.polygon([(x / CELL, z / CELL) for x, z in poly], fill=1)
    blocked = np.array(img, bool)
    # solid things: any triangle that rises above 12 cm blocks the cells it covers
    for name, tr in solid_triangles():
        for t3 in tr:
            if t3[:, 1].max() < 0.12:
                continue
            im2 = Image.new('L', (NX, NZ), 0)
            ImageDraw.Draw(im2).polygon([(p[0] / CELL, p[2] / CELL) for p in t3], fill=1)
            # a degenerate (edge-on) triangle still marks its centre line
            ImageDraw.Draw(im2).line([(t3[0][0] / CELL, t3[0][2] / CELL), (t3[1][0] / CELL, t3[1][2] / CELL)], fill=1)
            ImageDraw.Draw(im2).line([(t3[1][0] / CELL, t3[1][2] / CELL), (t3[2][0] / CELL, t3[2][2] / CELL)], fill=1)
            blocked |= np.array(im2, bool)
    # the fence line and everything outside the field
    ii, jj = np.meshgrid(np.arange(NX), np.arange(NZ))
    x, z = (ii + 0.5) * CELL, (jj + 0.5) * CELL
    edge = np.minimum.reduce([x, z, W - x, D - z])
    blocked |= edge < 0.6
    # the ramp is an exercise, not a route
    r = meta['ramp']
    blocked |= (x > r['x0'] - 2) & (x < r['x1'] + 2) & (z > r['foot_n'] - 3) & (z < r['foot_s'] + 3)
    return blocked


blocked = build_blocked()
clear = ndimage.distance_transform_edt(~blocked) * CELL
# the margin from the field edge counts as solid too (already in `blocked`)


def cl(x, z):
    i = min(NX - 1, max(0, int(x / CELL)))
    j = min(NZ - 1, max(0, int(z / CELL)))
    return clear[j, i]


# ------------------------------------------------------------------ course anchors (port of course.ts)
S = meta['plan']['scale']
OX, OY = meta['plan']['origin']
mx = lambda px: (px - OX) * S
mz = lambda py: (py - OY) * S
R = lambda x0, y0, x1, y1: (mx(x0), mz(y0), mx(x1), mz(y1))
mid = lambda r: ((r[0] + r[2]) / 2, (r[1] + r[3]) / 2)
zebra, zebra_line = R(578, 476, 642, 600), mz(520)
cross = R(305, 455, 370, 523)
snake, turns90 = R(140, 196, 346, 468), R(398, 196, 552, 486)
rail, rail_line = R(140, 122, 245, 165), mx(197)
accel, emergency = R(57, 290, 118, 505), R(57, 515, 118, 640)
finish, finish_line = R(440, 640, 508, 760), mz(695)
NOSE = 2.4
px_ = lambda x, y: (x / 6.0, y / 6.0)  # points read off scripts/traffic_route_debug.png (6 px per metre)
# One closed loop of the two-way roads (no dead ends, no U-turns): the junction -> west -> the snake S-bend ->
# the top road with the railway stop -> down the west road -> along the south road -> up to the junction.
ANCHORS = [
    (mid(cross), 0),
    # east lobe: out across the big asphalt yard on the right and back (a rounded rectangle, clockwise)
    (px_(470, 496), 0),
    (px_(570, 506), 0),
    (px_(636, 524), 0),
    (px_(652, 610), 0),
    (px_(650, 760), 0),
    (px_(628, 850), 0),
    (px_(572, 856), 0),
    (px_(548, 760), 0),
    (px_(548, 600), 0),
    (px_(510, 520), 0),
    (px_(430, 488), 0),
    (mid(cross), 0),
    (px_(65, 487), 0),
    (px_(50, 400), 0),
    (px_(112, 372), 0),
    (px_(238, 262), 0),
    (px_(212, 165), 0),
    (px_(290, 125), 0),
    (px_(362, 64), 0),
    (((rail_line + 0.5 + NOSE), (rail[1] + rail[3]) / 2), 3.0),
    (px_(48, 62), 0),
    (px_(45, 300), 0),
    (px_(48, 487), 0),
    (px_(40, 650), 0),
    (px_(200, 662), 0),
    (px_(362, 650), 0),
    (px_(368, 560), 0),
]


def nearest_free(x, z, need=3.2):
    ci, cj = int(x / CELL), int(z / CELL)
    best, bd = None, 1e9
    for r in range(0, 80):
        for j in range(cj - r, cj + r + 1):
            for i in range(ci - r, ci + r + 1):
                if max(abs(i - ci), abs(j - cj)) != r or not (0 <= i < NX and 0 <= j < NZ):
                    continue
                if clear[j, i] < need:
                    continue
                d = (i - ci) ** 2 + (j - cj) ** 2
                if d < bd:
                    best, bd = (i, j), d
        if best:
            return best
    return None


# ------------------------------------------------------------------ routing
def astar(a, b):
    N8 = [(-1, 0, 1), (1, 0, 1), (0, -1, 1), (0, 1, 1), (-1, -1, 1.414), (1, -1, 1.414), (-1, 1, 1.414), (1, 1, 1.414)]
    g = {a: 0.0}
    prev = {}
    heap = [(0.0, a)]
    seen = set()
    while heap:
        _, k = heapq.heappop(heap)
        if k in seen:
            continue
        seen.add(k)
        if k == b:
            break
        for di, dj, step in N8:
            i, j = k[0] + di, k[1] + dj
            if not (0 <= i < NX and 0 <= j < NZ):
                continue
            c = clear[j, i]
            if c < MIN_CLEAR + 0.15:
                continue
            if di and dj and (clear[k[1], i] < MIN_CLEAR or clear[j, k[0]] < MIN_CLEAR):
                continue
            cost = step * (1 + 14 * math.exp(-(c - MIN_CLEAR) / 1.6))
            ng = g[k] + cost
            if ng < g.get((i, j), 1e18):
                g[(i, j)] = ng
                prev[(i, j)] = k
                heapq.heappush(heap, (ng + math.hypot(i - b[0], j - b[1]), (i, j)))
    if b not in prev and a != b:
        return None
    out = [b]
    while out[-1] != a:
        out.append(prev[out[-1]])
    return out[::-1]


def resample(pts, step):
    pts = np.asarray(pts, float)
    seg = np.hypot(*np.diff(pts, axis=0).T)
    s = np.concatenate([[0], np.cumsum(seg)])
    t = np.arange(0, s[-1], step)
    return np.stack([np.interp(t, s, pts[:, 0]), np.interp(t, s, pts[:, 1])], 1)


def smooth_checked(pts, sigma_m):
    """Gaussian smoothing that never lets a point lose clearance below MIN_CLEAR."""
    p = resample(pts, 0.5)
    k = max(1, int(sigma_m / 0.5))
    sm = np.stack([ndimage.gaussian_filter1d(p[:, 0], k, mode='nearest'), ndimage.gaussian_filter1d(p[:, 1], k, mode='nearest')], 1)
    sm[0], sm[-1] = p[0], p[-1]
    for _ in range(25):
        bad = np.array([cl(x, z) < MIN_CLEAR for x, z in sm])
        if not bad.any():
            break
        # pull the offending points (and neighbours) back towards the raw path
        idx = np.where(bad)[0]
        for i in idx:
            for q in range(max(0, i - 4), min(len(sm), i + 5)):
                sm[q] = 0.5 * sm[q] + 0.5 * p[q]
    return sm


def build():
    cells = [nearest_free(*a[0]) for a in ANCHORS]
    order = [i for i, c in enumerate(cells) if c]
    order.append(order[0])
    path, stops, cum = [], [], 0
    raw_all = []
    for n, idx in enumerate(order):
        c = cells[idx]
        if n == 0:
            raw_all.append([(c[0] + 0.5) * CELL, (c[1] + 0.5) * CELL])
        else:
            seg = astar(cells[order[n - 1]], c)
            if not seg:
                raise SystemExit(f'no route to anchor {idx}')
            pts = [((i + 0.5) * CELL, (j + 0.5) * CELL) for i, j in seg]
            raw_all.extend(pts[1:])
        stops.append((len(raw_all) - 1, ANCHORS[idx][1], idx, n == 0))
    raw = np.array(raw_all)
    sm = smooth_checked(raw, 3.0)
    # keep the stop anchors: locate them on the smoothed line
    out = resample(sm, 1.0)
    st = []
    for (ri, sec, idx, first) in stops:
        if not sec or first or idx == order[0]:
            continue
        p = raw[ri]
        d = np.hypot(out[:, 0] - p[0], out[:, 1] - p[1])
        st.append({'i': int(np.argmin(d)), 's': sec})
    # the first anchor (zebra) is served at the end of the lap, where the loop closes on it
    if ANCHORS[order[0]][1]:
        st.append({'i': len(out) - 1, 's': ANCHORS[order[0]][1]})
    return out, sorted(st, key=lambda s: s['i'])


def keep_right(path, lane=1.5):
    """Shift the line to the right of the driving direction (right-hand traffic) wherever the
    road is wide enough, so cars driving the same road in opposite directions pass each other."""
    p = np.asarray(path, float)
    d = np.gradient(p, axis=0)
    d /= np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-6)[:, None]
    right = np.stack([-d[:, 1], d[:, 0]], 1)
    off = np.zeros(len(p))
    for i, (pt, r) in enumerate(zip(p, right)):
        for o in (lane, 1.1, 0.7, 0.35):
            q = pt + r * o
            if cl(*q) >= MIN_CLEAR + 0.35 and cl(*(pt + r * o * 0.5)) >= MIN_CLEAR + 0.2:
                off[i] = o
                break
    off = ndimage.gaussian_filter1d(off, 5, mode='nearest')
    q = p + right * off[:, None]
    for _ in range(20):
        bad = [i for i, (x, z) in enumerate(q) if cl(x, z) < MIN_CLEAR]
        if not bad:
            break
        for i in bad:
            off[max(0, i - 3):i + 4] *= 0.5
        q = p + right * off[:, None]
    return q


def lights_on(path):
    """Where the route enters the signal box: approach letter and the index of the stop line."""
    x0, z0, x1, z1 = cross
    out = []
    inside = False
    for i, (x, z) in enumerate(path):
        now = x0 <= x <= x1 and z0 <= z <= z1
        if now and not inside and i > 0:
            px, pz = path[i - 1]
            dx, dz = x - px, z - pz
            if abs(dz) > abs(dx):
                a = 'N' if dz > 0 else 'S'   # driving +z = coming from the north side
            else:
                a = 'W' if dx > 0 else 'E'
            out.append({'i': max(0, i - 3), 'a': a})
        inside = now
    return out


def validate(path):
    worst = min(cl(x, z) for x, z in path)
    print('points', len(path), 'length m', len(path), 'worst clearance', round(worst, 2))
    assert worst >= MIN_CLEAR - 0.05, 'route too close to something solid'


def main():
    path, stops = build()
    # the loop closes on itself: wrap the line so the lane shift is continuous across the seam
    path = keep_right(np.vstack([path[-25:], path, path[:25]]))[25:-25]
    validate(path)
    lights = lights_on(path)
    out = {'step': 1.0, 'path': [[round(float(x), 2), round(float(z), 2)] for x, z in path], 'stops': stops, 'lights': lights}
    json.dump(out, open(os.path.join(GAME, 'traffic_route.json'), 'w'), separators=(',', ':'))
    # debug picture: 6 px per metre
    k = 6
    img = Image.new('RGB', (int(W * k), int(D * k)), (40, 40, 40))
    px = img.load()
    for j in range(NZ):
        for i in range(NX):
            c = (200, 60, 60) if blocked[j, i] else ((60, 90, 60) if clear[j, i] < MIN_CLEAR else (95, 95, 105))
            for yy in range(int(j * CELL * k), int((j + 1) * CELL * k)):
                for xx in range(int(i * CELL * k), int((i + 1) * CELL * k)):
                    if xx < img.width and yy < img.height:
                        px[xx, yy] = c
    d = ImageDraw.Draw(img)
    d.line([(x * k, z * k) for x, z in path], fill=(255, 230, 0), width=3)
    for s in stops:
        x, z = path[s['i']]
        d.ellipse([x * k - 6, z * k - 6, x * k + 6, z * k + 6], outline=(0, 255, 255), width=3)
    for l in lights:
        x, z = path[l['i']]
        d.rectangle([x * k - 5, z * k - 5, x * k + 5, z * k + 5], outline=(255, 0, 255), width=3)
        d.text((x * k + 8, z * k), l['a'], fill=(255, 0, 255))
    img.save(os.path.join(ROOT, 'scripts', 'traffic_route_debug.png'))
    print('stops', stops, 'lights', lights)


if __name__ == '__main__':
    main()
