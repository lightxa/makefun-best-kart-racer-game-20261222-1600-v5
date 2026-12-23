// Lantern Canyon circuit geometry: a closed spline, its surfaces, the dirt
// shortcut, item rows, sun coins, boost pads and seeded scenery placement.
// Everything here is pure data and maths; drawing lives in render.js.

export const WORLD = { width: 2800, height: 2000 };
export const TRACK_HALF_WIDTH = 92;
export const TOTAL_LAPS = 3;

// Control points of the canyon loop, starting on the southern start straight
// and running east, up the hairpin, through the northern valley S-curves,
// down the western kink and around the south-west loop back to the line.
const CONTROL_POINTS = [
  [720, 1570], [1280, 1600], [1760, 1530], [2180, 1320], [2380, 980],
  [2240, 620], [2150, 300], [1680, 380], [1320, 640], [980, 340],
  [560, 300], [300, 620], [380, 1020], [760, 1120], [470, 1430],
];

const SAMPLES_PER_SEGMENT = 44;

/** Deterministic seeded random generator so scenery and races repeat. */
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t
      + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
      + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    y: 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t
      + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
      + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  };
}

/** Build the sampled centreline with tangent and normal at every sample. */
export function buildCentreline() {
  const points = [];
  const count = CONTROL_POINTS.length;
  for (let seg = 0; seg < count; seg++) {
    const p0 = CONTROL_POINTS[(seg + count - 1) % count];
    const p1 = CONTROL_POINTS[seg];
    const p2 = CONTROL_POINTS[(seg + 1) % count];
    const p3 = CONTROL_POINTS[(seg + 2) % count];
    for (let step = 0; step < SAMPLES_PER_SEGMENT; step++) {
      points.push(catmullRom(p0, p1, p2, p3, step / SAMPLES_PER_SEGMENT));
    }
  }
  for (let i = 0; i < points.length; i++) {
    const prev = points[(i + points.length - 1) % points.length];
    const next = points[(i + 1) % points.length];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    points[i].tx = dx / len;
    points[i].ty = dy / len;
    points[i].nx = -dy / len;
    points[i].ny = dx / len;
    points[i].angle = Math.atan2(dy, dx);
  }
  return points;
}

export const CENTRELINE = buildCentreline();
export const SAMPLE_COUNT = CENTRELINE.length;

/** A point on the circuit at a fractional sample index, offset sideways. */
export function pointAt(indexFloat, lateral = 0) {
  const wrapped = ((indexFloat % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT;
  const i = Math.floor(wrapped);
  const frac = wrapped - i;
  const a = CENTRELINE[i];
  const b = CENTRELINE[(i + 1) % SAMPLE_COUNT];
  const x = a.x + (b.x - a.x) * frac;
  const y = a.y + (b.y - a.y) * frac;
  const nx = a.nx + (b.nx - a.nx) * frac;
  const ny = a.ny + (b.ny - a.ny) * frac;
  return {
    x: x + nx * lateral,
    y: y + ny * lateral,
    angle: a.angle,
    tx: a.tx,
    ty: a.ty,
    nx: a.nx,
    ny: a.ny,
    index: wrapped,
  };
}

/** Nearest centreline sample to a position, searching around a hint first. */
export function nearestSample(x, y, hint = -1) {
  let bestIndex = 0;
  let bestDistSq = Infinity;
  const consider = (i) => {
    const p = CENTRELINE[i];
    const dx = x - p.x;
    const dy = y - p.y;
    const distSq = dx * dx + dy * dy;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestIndex = i;
    }
  };
  if (hint >= 0) {
    for (let offset = -110; offset <= 110; offset++) {
      consider(((hint + offset) % SAMPLE_COUNT + SAMPLE_COUNT) % SAMPLE_COUNT);
    }
    if (bestDistSq < 420 * 420) {
      return { index: bestIndex, distance: Math.sqrt(bestDistSq) };
    }
  }
  for (let i = 0; i < SAMPLE_COUNT; i++) consider(i);
  return { index: bestIndex, distance: Math.sqrt(bestDistSq) };
}

// The dirt shortcut: a chord from the western kink across the sand to the
// start straight, cutting out the whole south-west loop. Shorter, but the
// surface is loose and the entry angle is awkward.
export const SHORTCUT = {
  a: { x: 760, y: 1120 },
  b: { x: 1180, y: 1585 },
  halfWidth: 58,
};

function distanceToSegment(x, y, a, b) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lengthSq = abx * abx + aby * aby;
  const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (y - a.y) * aby) / lengthSq));
  const px = a.x + abx * t;
  const py = a.y + aby * t;
  return { distance: Math.hypot(x - px, y - py), t, x: px, y: py };
}

/**
 * What a kart is driving on at a position: asphalt, the dirt shortcut or
 * open sand. Also reports the nearest sample and the lateral offset.
 */
export function surfaceAt(x, y, hint = -1) {
  const near = nearestSample(x, y, hint);
  const sample = CENTRELINE[near.index];
  const lateral = (x - sample.x) * sample.nx + (y - sample.y) * sample.ny;
  if (near.distance <= TRACK_HALF_WIDTH) {
    return { kind: 'asphalt', index: near.index, distance: near.distance, lateral };
  }
  const cut = distanceToSegment(x, y, SHORTCUT.a, SHORTCUT.b);
  const cutInfo = { cutDistance: cut.distance, cutT: cut.t, cutX: cut.x, cutY: cut.y };
  if (cut.distance <= SHORTCUT.halfWidth) {
    return { kind: 'dirt', index: near.index, distance: near.distance, lateral, ...cutInfo };
  }
  return { kind: 'sand', index: near.index, distance: near.distance, lateral, ...cutInfo };
}

/** Signed smallest difference between two sample indices, in samples. */
export function indexDelta(from, to) {
  let delta = (to - from) % SAMPLE_COUNT;
  if (delta > SAMPLE_COUNT / 2) delta -= SAMPLE_COUNT;
  if (delta < -SAMPLE_COUNT / 2) delta += SAMPLE_COUNT;
  return delta;
}

// Rows of floating item lanterns across the track, by lap fraction.
const ITEM_ROW_FRACTIONS = [0.045, 0.24, 0.47, 0.7, 0.88];
const ITEM_ROW_LANES = [-58, -20, 20, 58];

export function buildItemBoxes() {
  const boxes = [];
  for (const fraction of ITEM_ROW_FRACTIONS) {
    for (const lane of ITEM_ROW_LANES) {
      const spot = pointAt(fraction * SAMPLE_COUNT, lane);
      boxes.push({
        x: spot.x, y: spot.y, lane, index: spot.index,
        active: true, respawnAt: 0, phase: boxes.length * 0.7,
      });
    }
  }
  return boxes;
}

// Sun coins in arcs on the racing line through the interesting corners.
const COIN_ARCS = [
  { fraction: 0.13, lane: -34, count: 5 },
  { fraction: 0.31, lane: 30, count: 5 },
  { fraction: 0.52, lane: -28, count: 6 },
  { fraction: 0.63, lane: 34, count: 5 },
  { fraction: 0.79, lane: -30, count: 5 },
  { fraction: 0.95, lane: 26, count: 5 },
];

export function buildCoins() {
  const coins = [];
  for (const arc of COIN_ARCS) {
    for (let i = 0; i < arc.count; i++) {
      const spot = pointAt(arc.fraction * SAMPLE_COUNT + i * 3.2, arc.lane + Math.sin(i * 0.9) * 12);
      coins.push({ x: spot.x, y: spot.y, active: true, phase: coins.length * 0.45 });
    }
  }
  // A tempting line of coins down the middle of the shortcut.
  for (let i = 0; i < 5; i++) {
    const t = 0.22 + i * 0.14;
    coins.push({
      x: SHORTCUT.a.x + (SHORTCUT.b.x - SHORTCUT.a.x) * t,
      y: SHORTCUT.a.y + (SHORTCUT.b.y - SHORTCUT.a.y) * t,
      active: true,
      phase: coins.length * 0.45,
    });
  }
  return coins;
}

// Chevron boost pads: on the start straight, the eastern climb, the valley
// exit, and one in the middle of the shortcut for the brave.
export function buildBoostPads() {
  const pads = [];
  const spots = [
    { fraction: 0.085, lane: 0 },
    { fraction: 0.27, lane: -18 },
    { fraction: 0.565, lane: 14 },
    { fraction: 0.815, lane: 0 },
  ];
  for (const spot of spots) {
    const p = pointAt(spot.fraction * SAMPLE_COUNT, spot.lane);
    pads.push({ x: p.x, y: p.y, angle: p.angle, index: p.index });
  }
  const cutAngle = Math.atan2(SHORTCUT.b.y - SHORTCUT.a.y, SHORTCUT.b.x - SHORTCUT.a.x);
  pads.push({
    x: (SHORTCUT.a.x + SHORTCUT.b.x) / 2,
    y: (SHORTCUT.a.y + SHORTCUT.b.y) / 2,
    angle: cutAngle,
    index: -1,
  });
  return pads;
}

/** The starting grid: two columns, four rows, behind the finish line. */
export function gridSlot(slot) {
  const row = Math.floor(slot / 2);
  const column = slot % 2;
  const back = 34 + row * 62;
  const lane = column === 0 ? -42 : 42;
  // Walk backwards from sample 0 along the centreline by arc length.
  let index = 0;
  let travelled = 0;
  let cursor = 0;
  while (travelled < back) {
    const a = CENTRELINE[cursor];
    const b = CENTRELINE[(cursor - 1 + SAMPLE_COUNT) % SAMPLE_COUNT];
    travelled += Math.hypot(a.x - b.x, a.y - b.y);
    cursor = (cursor - 1 + SAMPLE_COUNT) % SAMPLE_COUNT;
    index = cursor;
  }
  const spot = pointAt(index, lane);
  return { x: spot.x, y: spot.y, angle: spot.angle, index, lane, back };
}

/**
 * Seeded scenery anchors kept clear of the racing surface: cacti, rocks,
 * shrubs, flowers and palms, plus lantern posts along both track edges.
 */
export function buildScenery(seed = 20261223) {
  const rng = makeRng(seed);
  const clearOfTrack = (x, y, margin) => {
    const near = nearestSample(x, y);
    if (near.distance < TRACK_HALF_WIDTH + margin) return false;
    const cut = distanceToSegment(x, y, SHORTCUT.a, SHORTCUT.b);
    if (cut.distance <= SHORTCUT.halfWidth + margin * 0.7) return false;
    const oasis = ((x - 1390) / 470) ** 2 + ((y - 945) / 272) ** 2;
    return oasis > 1;
  };
  const scatter = (count, margin) => {
    const items = [];
    let guard = 0;
    while (items.length < count && guard < count * 40) {
      guard++;
      const x = 60 + rng() * (WORLD.width - 120);
      const y = 60 + rng() * (WORLD.height - 120);
      if (clearOfTrack(x, y, margin)) {
        items.push({ x, y, size: 0.7 + rng() * 0.8, turn: rng() * Math.PI * 2, tone: rng() });
      }
    }
    return items;
  };
  const lanterns = [];
  for (let i = 0; i < SAMPLE_COUNT; i += 26) {
    const side = (i / 26) % 2 === 0 ? 1 : -1;
    const spot = pointAt(i, side * (TRACK_HALF_WIDTH + 34));
    lanterns.push({ x: spot.x, y: spot.y, hue: (i / 26) % 4 });
  }
  return {
    cacti: scatter(90, 46),
    rocks: scatter(110, 30),
    shrubs: scatter(130, 26),
    flowers: scatter(160, 18),
    lanterns,
  };
}
