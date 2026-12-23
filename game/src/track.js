// The Sunset Cove circuit: a closed Catmull-Rom spline around a little
// island, sampled once into a centreline with tangents, normals, arc
// lengths and curvature. Everything else (physics, AI, minimap, painting)
// reads from these samples, so the road the karts feel is the road drawn.

import { makeRng, range } from './random.js';

export const HALF_WIDTH = 82; // asphalt half-width, world units
export const SAND_WIDTH = 118; // sand shoulder beyond the asphalt
const SAMPLES = 1100;

// Hand-placed control points: a fast harbour straight along the south
// shore (start/finish), a lighthouse hairpin in the north-east, a dip
// through the palm grove in the west.
const CONTROL = [
  [-760, 540], [-260, 585], [300, 570], [760, 470], [960, 210],
  [905, -90], [640, -235], [610, -520], [300, -700], [-90, -665],
  [-375, -430], [-720, -455], [-985, -210], [-950, 180], [-860, 430],
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrack(seed) {
  const pts = [];
  const n = CONTROL.length;
  const per = Math.ceil(SAMPLES / n);
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < per; j++) pts.push(catmull(p0, p1, p2, p3, j / per));
  }
  const m = pts.length;
  const samples = new Array(m);
  let length = 0;
  for (let i = 0; i < m; i++) {
    const [x, y] = pts[i];
    const [px, py] = pts[(i - 1 + m) % m];
    length += Math.hypot(x - px, y - py);
    samples[i] = { x, y, s: length };
  }
  // Shift so s=0 sits on the harbour straight, a little east of the
  // western bend: find the sample nearest to (-430, 578).
  let startIdx = 0;
  let best = Infinity;
  for (let i = 0; i < m; i++) {
    const d = (samples[i].x + 430) ** 2 + (samples[i].y - 578) ** 2;
    if (d < best) { best = d; startIdx = i; }
  }
  const rotated = samples.slice(startIdx).concat(samples.slice(0, startIdx));
  length = 0;
  for (let i = 0; i < m; i++) {
    const cur = rotated[i];
    const prev = rotated[(i - 1 + m) % m];
    if (i > 0) length += Math.hypot(cur.x - prev.x, cur.y - prev.y);
    cur.s = length;
    const next = rotated[(i + 1) % m];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    cur.tx = dx / len;
    cur.ty = dy / len;
    cur.nx = -cur.ty;
    cur.ny = cur.tx;
    cur.angle = Math.atan2(cur.ty, cur.tx);
  }
  const total = length + Math.hypot(rotated[0].x - rotated[m - 1].x, rotated[0].y - rotated[m - 1].y);
  for (let i = 0; i < m; i++) {
    const a = rotated[(i - 6 + m) % m].angle;
    const b = rotated[(i + 6) % m].angle;
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    rotated[i].curve = d; // signed heading change over ~12 samples
  }

  const track = {
    samples: rotated,
    length: total,
    halfWidth: HALF_WIDTH,
    // Point at arc length s (wraps) plus a lateral offset along the normal.
    pointAt(s, lateral = 0) {
      const wrapped = ((s % total) + total) % total;
      // Binary search the sample table.
      let lo = 0;
      let hi = m - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (rotated[mid].s <= wrapped) lo = mid; else hi = mid - 1;
      }
      const a = rotated[lo];
      const b = rotated[(lo + 1) % m];
      const segLen = (lo === m - 1 ? total - a.s : b.s - a.s) || 1;
      const t = Math.min(1, Math.max(0, (wrapped - a.s) / segLen));
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t;
      const nx = a.nx + (b.nx - a.nx) * t;
      const ny = a.ny + (b.ny - a.ny) * t;
      const tx = a.tx + (b.tx - a.tx) * t;
      const ty = a.ty + (b.ty - a.ty) * t;
      return {
        x: x + nx * lateral,
        y: y + ny * lateral,
        cx: x, cy: y, nx, ny, tx, ty,
        angle: Math.atan2(ty, tx),
        idx: lo,
      };
    },
    // Nearest centreline sample to (x, y), searching a window around a hint.
    nearest(x, y, hint = -1) {
      let bestIdx = 0;
      let bestD = Infinity;
      const scan = (i) => {
        const p = rotated[((i % m) + m) % m];
        const d = (p.x - x) ** 2 + (p.y - y) ** 2;
        if (d < bestD) { bestD = d; bestIdx = ((i % m) + m) % m; }
      };
      if (hint >= 0) {
        for (let k = -70; k <= 70; k++) scan(hint + k);
        if (bestD > 320 * 320) { bestD = Infinity; for (let i = 0; i < m; i += 2) scan(i); }
      } else {
        for (let i = 0; i < m; i++) scan(i);
      }
      const p = rotated[bestIdx];
      // Signed lateral offset: positive to the left of travel.
      const lateral = (x - p.x) * p.nx + (y - p.y) * p.ny;
      const along = (x - p.x) * p.tx + (y - p.y) * p.ty;
      return { idx: bestIdx, s: p.s + along, lateral, dist: Math.sqrt(bestD), sample: p };
    },
    // Sharpest bend in the next `ahead` units from arc length s.
    bendAhead(s, ahead) {
      let worst = 0;
      const from = track.pointAt(s).idx;
      const steps = Math.floor(ahead / (total / m));
      for (let k = 0; k < steps; k += 4) {
        const c = Math.abs(rotated[(from + k) % m].curve);
        if (c > worst) worst = c;
      }
      return worst;
    },
  };

  track.decor = buildDecor(track, seed);
  track.itemRows = [0.045, 0.27, 0.5, 0.72, 0.9].map((f) => f * total);
  return track;
}

// Palms, umbrellas, rocks, cottages and buoys scattered deterministically,
// kept clear of the asphalt and its sand shoulder.
function buildDecor(track, seed) {
  const rng = makeRng(seed * 7919 + 13);
  const items = [];
  const clear = (x, y, pad) => track.nearest(x, y).dist > HALF_WIDTH + pad;
  let guard = 0;
  while (items.length < 150 && guard++ < 4000) {
    const x = range(rng, -1250, 1250);
    const y = range(rng, -950, 900);
    const d = track.nearest(x, y).dist;
    const roll = rng();
    if (d > HALF_WIDTH + SAND_WIDTH + 26 && d < HALF_WIDTH + SAND_WIDTH + 330) {
      // Shoreline and shallows.
      if (roll < 0.42) items.push({ kind: 'palm', x, y, r: range(rng, 30, 46), rot: range(rng, 0, 6.28), sway: range(rng, 0, 6.28) });
      else if (roll < 0.58) items.push({ kind: 'umbrella', x, y, r: range(rng, 22, 30), hue: Math.floor(range(rng, 0, 5)), rot: range(rng, 0, 6.28) });
      else if (roll < 0.74) items.push({ kind: 'rock', x, y, r: range(rng, 14, 30), rot: range(rng, 0, 6.28) });
      else if (roll < 0.86) items.push({ kind: 'buoy', x, y, r: range(rng, 9, 13), rot: 0, sway: range(rng, 0, 6.28) });
      else items.push({ kind: 'grass', x, y, r: range(rng, 16, 30), rot: range(rng, 0, 6.28) });
    } else if (d > HALF_WIDTH + SAND_WIDTH + 60 && Math.abs(x) < 760 && Math.abs(y) < 560) {
      // The island interior: grove, cottages, flower beds.
      if (roll < 0.5) items.push({ kind: 'palm', x, y, r: range(rng, 34, 52), rot: range(rng, 0, 6.28), sway: range(rng, 0, 6.28) });
      else if (roll < 0.62) items.push({ kind: 'cottage', x, y, r: range(rng, 34, 46), rot: range(rng, 0, 6.28), hue: Math.floor(range(rng, 0, 4)) });
      else if (roll < 0.82) items.push({ kind: 'flowers', x, y, r: range(rng, 20, 38), hue: Math.floor(range(rng, 0, 4)), rot: range(rng, 0, 6.28) });
      else items.push({ kind: 'grass', x, y, r: range(rng, 18, 34), rot: range(rng, 0, 6.28) });
    }
  }
  // The lighthouse stands inside the north-east hairpin.
  const lh = track.pointAt(track.length * 0.585, -(HALF_WIDTH + SAND_WIDTH + 150));
  if (clear(lh.x, lh.y, SAND_WIDTH + 60)) items.push({ kind: 'lighthouse', x: lh.x, y: lh.y, r: 54, rot: 0, sway: 0 });
  // Two little sailboats anchored off the south shore.
  items.push({ kind: 'boat', x: -180, y: 1010, r: 46, rot: 0.5, sway: 1.2 });
  items.push({ kind: 'boat', x: 640, y: 940, r: 38, rot: -0.7, sway: 3.9 });
  items.push({ kind: 'boat', x: -1230, y: -420, r: 42, rot: 1.9, sway: 5.1 });
  return items;
}
