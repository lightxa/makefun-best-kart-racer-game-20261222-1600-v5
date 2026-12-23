// Kart physics and rival drivers: arcade grip and drift, surfaces, canyon
// walls, lap progress, and the AI that steers each rival around the circuit.

import {
  CENTRELINE, SAMPLE_COUNT, SHORTCUT, TRACK_HALF_WIDTH,
  gridSlot, indexDelta, pointAt, surfaceAt,
} from './track.js';

export const DRIVERS = [
  { name: 'YOU', body: '#ffb703', trim: '#7c2d12', helmet: '#fff3d6', skill: 1.0, lane: 0, shortcut: 0, itemDelay: 0 },
  { name: 'Pico', body: '#14b8a6', trim: '#134e4a', helmet: '#ccfbf1', skill: 0.965, lane: -26, shortcut: 0.35, itemDelay: 1.4 },
  { name: 'Mira', body: '#ec4899', trim: '#831843', helmet: '#ffe4f1', skill: 0.985, lane: 22, shortcut: 0.55, itemDelay: 1.1 },
  { name: 'Juno', body: '#8b5cf6', trim: '#3b1470', helmet: '#ede9fe', skill: 0.955, lane: -8, shortcut: 0.25, itemDelay: 1.8 },
  { name: 'Tito', body: '#84cc16', trim: '#365314', helmet: '#f7fee7', skill: 0.945, lane: 34, shortcut: 0.45, itemDelay: 2.1 },
  { name: 'Sana', body: '#fb7185', trim: '#881337', helmet: '#fff1f2', skill: 0.975, lane: -38, shortcut: 0.6, itemDelay: 1.2 },
  { name: 'Ravi', body: '#3b82f6', trim: '#172554', helmet: '#dbeafe', skill: 0.935, lane: 8, shortcut: 0.2, itemDelay: 2.4 },
  { name: 'Noa', body: '#f8fafc', trim: '#b45309', helmet: '#fde68a', skill: 0.995, lane: -18, shortcut: 0.5, itemDelay: 0.9 },
];

const BASE_TOP_SPEED = 438;
const BOOST_TOP_SPEED = 612;
const ACCELERATION = 372;

export function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

export function angleWrap(angle) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

/** A fresh kart for a driver, placed on its grid slot. */
export function createKart(driver, slot, isPlayer) {
  const spot = gridSlot(slot);
  return {
    driver,
    isPlayer,
    slot,
    x: spot.x,
    y: spot.y,
    angle: spot.angle,
    vx: 0,
    vy: 0,
    steerVisual: 0,
    sampleIndex: spot.index,
    // Progress is measured in centreline samples from the finish line, so
    // the grid sits at a small negative value and laps unwrap cleanly.
    progress: -6 - Math.floor(slot / 2) * 5,
    lap: 1,
    position: slot + 1,
    coins: 0,
    item: null,
    itemAge: 0,
    boostTimer: 0,
    boostPower: 0,
    shieldTimer: 0,
    spinTimer: 0,
    spinDirection: 1,
    invulnerableTimer: 0,
    drifting: false,
    driftCharge: 0,
    driftDirection: 0,
    surface: 'asphalt',
    finished: false,
    finishTime: 0,
    bestLap: 0,
    lapStartTime: 0,
    takeShortcut: false,
    shortcutStage: 0,
    aiPhase: slot * 1.37,
    wheelSpin: 0,
  };
}

export function kartSpeed(kart) {
  return Math.hypot(kart.vx, kart.vy);
}

export function forwardSpeed(kart) {
  return kart.vx * Math.cos(kart.angle) + kart.vy * Math.sin(kart.angle);
}

/** Top speed right now, after coins, boost and surface are counted. */
export function topSpeedOf(kart) {
  let top = BASE_TOP_SPEED * kart.driver.skill * (1 + Math.min(kart.coins, 10) * 0.004);
  if (kart.boostTimer > 0) top = Math.max(top, BOOST_TOP_SPEED * (0.9 + kart.boostPower * 0.1));
  if (kart.surface === 'sand') top = Math.min(top, kart.boostTimer > 0 ? 330 : 205);
  if (kart.surface === 'dirt') top = Math.min(top, kart.boostTimer > 0 ? 560 : 352);
  return top;
}

export function grantBoost(kart, seconds, power = 1) {
  kart.boostTimer = Math.max(kart.boostTimer, seconds);
  kart.boostPower = Math.max(kart.boostPower, power);
}

/** Spin a kart exactly once from an item hit, unless it is protected. */
export function spinKart(kart, direction = 1) {
  if (kart.invulnerableTimer > 0 || kart.finished) return false;
  kart.spinTimer = 0.95;
  kart.spinDirection = direction;
  kart.invulnerableTimer = 1.7;
  kart.drifting = false;
  kart.driftCharge = 0;
  kart.boostTimer = 0;
  kart.coins = Math.max(0, kart.coins - 3);
  return true;
}

/**
 * Advance one kart by dt under a control {throttle, steer, drift}.
 * Returns event names the race layer turns into sound and particles.
 */
export function updateKart(kart, control, dt, raceTime) {
  const events = [];
  kart.itemAge += dt;
  kart.boostTimer = Math.max(0, kart.boostTimer - dt);
  if (kart.boostTimer === 0) kart.boostPower = 0;
  kart.shieldTimer = Math.max(0, kart.shieldTimer - dt);
  kart.invulnerableTimer = Math.max(0, kart.invulnerableTimer - dt);

  const surface = surfaceAt(kart.x, kart.y, kart.sampleIndex);
  kart.surface = surface.kind;
  const delta = indexDelta(kart.sampleIndex, surface.index);
  if (Math.abs(delta) <= 70) kart.progress += delta;
  kart.sampleIndex = surface.index;

  const speed = kartSpeed(kart);
  const fwd = forwardSpeed(kart);
  kart.steerVisual += (control.steer - kart.steerVisual) * Math.min(1, dt * 12);
  kart.wheelSpin += fwd * dt * 0.09;

  if (kart.spinTimer > 0) {
    kart.spinTimer -= dt;
    kart.angle += kart.spinDirection * 9.5 * dt * Math.min(1, kart.spinTimer * 2);
    kart.vx *= Math.pow(0.12, dt);
    kart.vy *= Math.pow(0.12, dt);
  } else {
    // Drift starts with intent: button held, steering, real speed. Charge
    // builds while sliding and pays out as a mini turbo on release.
    const wantsDrift = control.drift && Math.abs(control.steer) > 0.25 && fwd > 185;
    if (wantsDrift && !kart.drifting) {
      kart.drifting = true;
      kart.driftDirection = Math.sign(control.steer);
      kart.driftCharge = 0;
    }
    if (kart.drifting) {
      if (!control.drift || fwd < 120) {
        if (kart.driftCharge >= 1.45) {
          grantBoost(kart, 1.5, 1);
          events.push('driftBoostStrong');
        } else if (kart.driftCharge >= 0.65) {
          grantBoost(kart, 0.85, 0.7);
          events.push('driftBoost');
        }
        kart.drifting = false;
        kart.driftCharge = 0;
      } else {
        kart.driftCharge += dt * (0.75 + Math.abs(control.steer) * 0.55);
      }
    }

    const speedFactor = clamp(Math.abs(fwd) / 150, 0, 1);
    let turnRate = 2.55 * speedFactor;
    if (kart.drifting) turnRate = 3.45 * speedFactor;
    if (kart.surface === 'sand') turnRate *= 0.82;
    const reverseSign = fwd < -8 ? -1 : 1;
    kart.angle += control.steer * turnRate * reverseSign * dt;

    const top = topSpeedOf(kart);
    const cos = Math.cos(kart.angle);
    const sin = Math.sin(kart.angle);
    if (control.throttle > 0) {
      const push = ACCELERATION * control.throttle * (kart.boostTimer > 0 ? 1.45 : 1);
      if (fwd < top) {
        kart.vx += cos * push * dt;
        kart.vy += sin * push * dt;
      }
    } else if (control.throttle < 0) {
      if (fwd > 24) {
        kart.vx -= cos * 520 * dt;
        kart.vy -= sin * 520 * dt;
      } else if (fwd > -128) {
        kart.vx -= cos * 240 * dt;
        kart.vy -= sin * 240 * dt;
      }
    }
    if (kart.boostTimer > 0 && fwd < top) {
      kart.vx += cos * 330 * dt;
      kart.vy += sin * 330 * dt;
    }

    // Grip: kill sideways velocity. Drifting and dirt keep more of it, so
    // the kart slides wide and the driver has to catch it.
    const lateralX = -sin;
    const lateralY = cos;
    const lateralSpeed = kart.vx * lateralX + kart.vy * lateralY;
    let grip = kart.drifting ? 2.1 : 8.5;
    if (kart.surface === 'dirt') grip *= 0.55;
    if (kart.surface === 'sand') grip *= 0.7;
    const kept = Math.exp(-grip * dt);
    kart.vx -= lateralX * lateralSpeed * (1 - kept);
    kart.vy -= lateralY * lateralSpeed * (1 - kept);

    // Drag and the soft top speed cap.
    let drag = control.throttle === 0 ? 0.55 : 0.12;
    if (kart.surface === 'sand') drag += 1.15;
    if (kart.surface === 'dirt') drag += 0.3;
    const dragKept = Math.exp(-drag * dt);
    kart.vx *= dragKept;
    kart.vy *= dragKept;
    const newSpeed = kartSpeed(kart);
    const cap = top * 1.04;
    if (newSpeed > cap) {
      const scale = cap / newSpeed;
      kart.vx *= scale;
      kart.vy *= scale;
    }
  }

  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;

  // Canyon walls: far from both the circuit and the shortcut, the rock
  // pushes the kart back instead of letting it wander the whole desert.
  const after = surfaceAt(kart.x, kart.y, kart.sampleIndex);
  const wallLimit = TRACK_HALF_WIDTH + 118;
  const cutLimit = SHORTCUT.halfWidth + 118;
  if (after.kind === 'sand' && after.distance > wallLimit && after.cutDistance > cutLimit) {
    const sample = CENTRELINE[after.index];
    let anchorX = sample.x;
    let anchorY = sample.y;
    let limit = wallLimit;
    if (after.cutDistance < after.distance) {
      anchorX = after.cutX;
      anchorY = after.cutY;
      limit = cutLimit;
    }
    const dx = kart.x - anchorX;
    const dy = kart.y - anchorY;
    const dist = Math.hypot(dx, dy) || 1;
    kart.x = anchorX + (dx / dist) * limit;
    kart.y = anchorY + (dy / dist) * limit;
    const outward = (kart.vx * dx + kart.vy * dy) / dist;
    if (outward > 0) {
      kart.vx -= (dx / dist) * outward * 1.35;
      kart.vy -= (dy / dist) * outward * 1.35;
      if (outward > 90) events.push('scrape');
    }
  }

  kart.lap = clamp(1 + Math.floor(Math.max(0, kart.progress) / SAMPLE_COUNT), 1, 3);
  void raceTime;
  return events;
}

/** Soft kart to kart contact: push apart, trade a little momentum. */
export function collideKarts(karts) {
  const events = [];
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i];
      const b = karts[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = 46;
      if (dist > 0.01 && dist < minDist) {
        const push = (minDist - dist) / 2;
        const nx = dx / dist;
        const ny = dy / dist;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        const relative = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (relative < 0) {
          const impulse = -relative * 0.42;
          a.vx -= nx * impulse;
          a.vy -= ny * impulse;
          b.vx += nx * impulse;
          b.vy += ny * impulse;
          if (Math.abs(relative) > 130) events.push({ type: 'bump', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, a, b });
        }
      }
    }
  }
  return events;
}

function curvatureAhead(index) {
  const a = CENTRELINE[(index + 6) % SAMPLE_COUNT];
  const b = CENTRELINE[(index + 46) % SAMPLE_COUNT];
  return Math.abs(angleWrap(b.angle - a.angle));
}

/**
 * Steering and throttle for a rival. Follows a personal racing line, slows
 * for curvature, takes the shortcut on laps it fancies, and rubber bands
 * gently so the pack stays a race rather than a procession.
 */
export function aiControl(kart, context) {
  const { playerProgress, time } = context;
  const speed = kartSpeed(kart);
  let target;

  const nearShortcutEntry = Math.hypot(kart.x - SHORTCUT.a.x, kart.y - SHORTCUT.a.y) < 210;
  if (kart.takeShortcut && nearShortcutEntry) kart.shortcutStage = 1;
  if (kart.shortcutStage === 1) {
    target = { x: (SHORTCUT.a.x + SHORTCUT.b.x) / 2, y: (SHORTCUT.a.y + SHORTCUT.b.y) / 2 };
    if (Math.hypot(kart.x - target.x, kart.y - target.y) < 90) kart.shortcutStage = 2;
  } else if (kart.shortcutStage === 2) {
    target = { x: SHORTCUT.b.x + 130, y: SHORTCUT.b.y + 16 };
    if (Math.hypot(kart.x - target.x, kart.y - target.y) < 110) {
      kart.shortcutStage = 0;
      kart.takeShortcut = false;
    }
  } else {
    const lookahead = 12 + speed / 26;
    const weave = Math.sin(time * 0.35 + kart.aiPhase) * 16;
    target = pointAt(kart.sampleIndex + lookahead, kart.driver.lane + weave);
  }

  const desired = Math.atan2(target.y - kart.y, target.x - kart.x);
  const steer = clamp(angleWrap(desired - kart.angle) / 0.42, -1, 1);

  const curve = curvatureAhead(kart.sampleIndex);
  const gap = playerProgress - kart.progress;
  const rubber = clamp(1 + gap / 5200, 0.94, 1.065);
  let targetSpeed = BASE_TOP_SPEED * kart.driver.skill * rubber
    * clamp(1.18 - curve * 0.95, 0.5, 1);
  if (kart.surface === 'sand') targetSpeed = Math.min(targetSpeed, 200);
  if (kart.shortcutStage > 0) targetSpeed = Math.max(targetSpeed, 345);

  let throttle = 1;
  if (speed > targetSpeed + 46) throttle = -0.55;
  else if (speed > targetSpeed + 8) throttle = 0;

  const drift = curve > 0.72 && speed > 300 && Math.abs(steer) > 0.55
    && kart.driver.skill > 0.955;
  return { throttle, steer, drift };
}
