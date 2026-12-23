// Item lanterns and what comes out of them: Turbo Chili, Coconut Bomb,
// Bubble Shield and the Homing Firefly. Pickups favour racers who are
// behind, so a bad lap is a comeback waiting to happen.

import { grantBoost, spinKart } from './karts.js';

export const ITEMS = {
  chili: { name: 'Turbo Chili', short: 'CHILI', colour: '#ef4444', glyph: '🌶' },
  bomb: { name: 'Coconut Bomb', short: 'BOMB', colour: '#92400e', glyph: '●' },
  shield: { name: 'Bubble Shield', short: 'SHIELD', colour: '#38bdf8', glyph: '○' },
  firefly: { name: 'Homing Firefly', short: 'FIREFLY', colour: '#facc15', glyph: '✦' },
};

const ITEM_KEYS = Object.keys(ITEMS);

/** Weighted item roll: leaders defend, trailers attack and boost. */
export function rollItem(position, fieldSize, rng) {
  const behind = fieldSize <= 1 ? 0 : (position - 1) / (fieldSize - 1);
  const weights = {
    chili: 26 + behind * 30,
    bomb: 30 - behind * 12,
    shield: 34 - behind * 20,
    firefly: 10 + behind * 34,
  };
  let total = 0;
  for (const key of ITEM_KEYS) total += weights[key];
  let roll = rng() * total;
  for (const key of ITEM_KEYS) {
    roll -= weights[key];
    if (roll <= 0) return key;
  }
  return 'chili';
}

/**
 * Check every kart against the item lanterns. Returns pickup events.
 * A kart already holding an item drives through without taking another.
 */
export function collectItemBoxes(karts, boxes, time, rng) {
  const events = [];
  for (const box of boxes) {
    if (!box.active) {
      if (time >= box.respawnAt) box.active = true;
      continue;
    }
    for (const kart of karts) {
      if (kart.item || kart.finished) continue;
      const dx = kart.x - box.x;
      const dy = kart.y - box.y;
      if (dx * dx + dy * dy < 42 * 42) {
        kart.item = rollItem(kart.position, karts.length, rng);
        kart.itemAge = 0;
        box.active = false;
        box.respawnAt = time + 5;
        events.push({ type: 'itemPickup', kart, item: kart.item, x: box.x, y: box.y });
        break;
      }
    }
  }
  return events;
}

/** Sun coins: a small permanent top speed edge, capped, lost on a spin. */
export function collectCoins(karts, coins) {
  const events = [];
  for (const coin of coins) {
    if (!coin.active) continue;
    for (const kart of karts) {
      const dx = kart.x - coin.x;
      const dy = kart.y - coin.y;
      if (dx * dx + dy * dy < 36 * 36) {
        coin.active = false;
        kart.coins = Math.min(12, kart.coins + 1);
        events.push({ type: 'coin', kart, x: coin.x, y: coin.y });
        break;
      }
    }
  }
  return events;
}

/** Chevron pads give a short, honest boost to whoever lines one up. */
export function applyBoostPads(karts, pads) {
  const events = [];
  for (const kart of karts) {
    if (kart.spinTimer > 0) continue;
    for (const pad of pads) {
      const dx = kart.x - pad.x;
      const dy = kart.y - pad.y;
      if (dx * dx + dy * dy < 52 * 52 && kart.boostTimer < 0.55) {
        grantBoost(kart, 1.05, 0.85);
        events.push({ type: 'boostPad', kart, x: pad.x, y: pad.y });
      }
    }
  }
  return events;
}

/**
 * Use the held item. Chili and shield act at once, the bomb drops behind,
 * and the firefly is launched at the kart one place ahead. Hazards are
 * pushed into the shared list the race updates each frame.
 */
export function useItem(kart, karts, hazards) {
  if (!kart.item || kart.spinTimer > 0) return null;
  const item = kart.item;
  kart.item = null;
  kart.itemAge = 0;
  if (item === 'chili') {
    grantBoost(kart, 2.3, 1);
    return { type: 'chili', kart };
  }
  if (item === 'shield') {
    kart.shieldTimer = 12;
    return { type: 'shieldUp', kart };
  }
  if (item === 'bomb') {
    const back = 52;
    hazards.push({
      kind: 'bomb',
      owner: kart,
      x: kart.x - Math.cos(kart.angle) * back,
      y: kart.y - Math.sin(kart.angle) * back,
      vx: 0,
      vy: 0,
      age: 0,
      life: 22,
      target: null,
    });
    return { type: 'bombDrop', kart };
  }
  // Homing Firefly: hunt the kart directly ahead on progress.
  let target = null;
  for (const other of karts) {
    if (other === kart || other.finished) continue;
    if (other.progress > kart.progress
      && (!target || other.progress < target.progress)) {
      target = other;
    }
  }
  hazards.push({
    kind: 'firefly',
    owner: kart,
    x: kart.x + Math.cos(kart.angle) * 44,
    y: kart.y + Math.sin(kart.angle) * 44,
    vx: Math.cos(kart.angle) * 520,
    vy: Math.sin(kart.angle) * 520,
    age: 0,
    life: 7,
    target,
  });
  return { type: 'fireflyLaunch', kart, target };
}

function hitKart(victim, hazard, events) {
  if (victim.shieldTimer > 0) {
    victim.shieldTimer = 0;
    victim.invulnerableTimer = Math.max(victim.invulnerableTimer, 1.1);
    events.push({ type: 'shieldPop', kart: victim, x: victim.x, y: victim.y });
    return true;
  }
  if (spinKart(victim, hazard.x < victim.x ? 1 : -1)) {
    events.push({ type: 'itemHit', kart: victim, by: hazard.owner, kind: hazard.kind, x: victim.x, y: victim.y });
    return true;
  }
  return victim.invulnerableTimer > 0;
}

/** Move fireflies, age bombs, and resolve every hazard contact. */
export function updateHazards(hazards, karts, dt) {
  const events = [];
  for (let i = hazards.length - 1; i >= 0; i--) {
    const hazard = hazards[i];
    hazard.age += dt;
    hazard.life -= dt;
    let consumed = hazard.life <= 0;

    if (hazard.kind === 'firefly') {
      const target = hazard.target;
      if (target && !target.finished) {
        const desired = Math.atan2(target.y - hazard.y, target.x - hazard.x);
        const current = Math.atan2(hazard.vy, hazard.vx);
        let turn = desired - current;
        while (turn > Math.PI) turn -= Math.PI * 2;
        while (turn < -Math.PI) turn += Math.PI * 2;
        const next = current + Math.max(-3.4 * dt, Math.min(3.4 * dt, turn));
        const speed = 640;
        hazard.vx = Math.cos(next) * speed;
        hazard.vy = Math.sin(next) * speed;
      }
      hazard.x += hazard.vx * dt;
      hazard.y += hazard.vy * dt;
      for (const kart of karts) {
        if (kart === hazard.owner && hazard.age < 0.6) continue;
        const dx = kart.x - hazard.x;
        const dy = kart.y - hazard.y;
        if (dx * dx + dy * dy < 40 * 40) {
          if (hitKart(kart, hazard, events)) consumed = true;
          break;
        }
      }
    } else {
      // Coconut Bomb: armed shortly after the drop, owner safe at first.
      if (hazard.age > 0.45) {
        for (const kart of karts) {
          if (kart === hazard.owner && hazard.age < 1.6) continue;
          const dx = kart.x - hazard.x;
          const dy = kart.y - hazard.y;
          if (dx * dx + dy * dy < 42 * 42) {
            if (hitKart(kart, hazard, events)) {
              events.push({ type: 'bombBlast', x: hazard.x, y: hazard.y });
              consumed = true;
            }
            break;
          }
        }
      }
    }
    if (consumed) hazards.splice(i, 1);
  }
  return events;
}
