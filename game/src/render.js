// Rendering: the canyon world is painted once onto an offscreen canvas
// (sand, mesas, oasis, market, the circuit itself), then each frame draws
// the camera view plus the living layer of karts, items and particles.

import {
  CENTRELINE, SAMPLE_COUNT, SHORTCUT, TRACK_HALF_WIDTH, WORLD,
  buildScenery, gridSlot, makeRng, pointAt,
} from './track.js';
import { clamp } from './karts.js';

export const VIEW = { width: 1280, height: 720 };

const LANTERN_COLOURS = ['#fbbf24', '#f472b6', '#38bdf8', '#a3e635'];

/** A tiny pooled particle system for sparks, dust, flames and confetti. */
export class Particles {
  constructor() {
    this.list = [];
  }

  spawn(options) {
    if (this.list.length > 900) this.list.splice(0, this.list.length - 900);
    this.list.push({
      x: options.x, y: options.y,
      vx: options.vx ?? 0, vy: options.vy ?? 0,
      life: options.life ?? 0.6, maxLife: options.life ?? 0.6,
      size: options.size ?? 4,
      colour: options.colour ?? '#ffffff',
      gravity: options.gravity ?? 0,
      drag: options.drag ?? 0,
      shape: options.shape ?? 'circle',
      turn: options.turn ?? 0,
      spin: options.spin ?? 0,
    });
  }

  burst(x, y, count, colours, speed, life, size, shape = 'circle') {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const velocity = speed * (0.3 + Math.random() * 0.9);
      this.spawn({
        x, y,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity,
        life: life * (0.5 + Math.random() * 0.8),
        size: size * (0.6 + Math.random() * 0.8),
        colour: colours[i % colours.length],
        drag: 2.2,
        shape,
        turn: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 14,
      });
    }
  }

  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.list.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      const kept = Math.exp(-p.drag * dt);
      p.vx *= kept;
      p.vy *= kept;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.turn += p.spin * dt;
    }
  }

  draw(ctx) {
    for (const p of this.list) {
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.colour;
      if (p.shape === 'rect') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.turn);
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + alpha * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
}

function roundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

export { roundedRect };

function centrelinePath() {
  const path = new Path2D();
  for (let i = 0; i < SAMPLE_COUNT; i += 2) {
    const p = CENTRELINE[i];
    if (i === 0) path.moveTo(p.x, p.y);
    else path.lineTo(p.x, p.y);
  }
  path.closePath();
  return path;
}

function paintSand(ctx, rng) {
  const gradient = ctx.createLinearGradient(0, 0, WORLD.width, WORLD.height);
  gradient.addColorStop(0, '#f6cf8f');
  gradient.addColorStop(0.45, '#efb96f');
  gradient.addColorStop(1, '#e39a52');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  // Wind ripples and pebble speckle so the desert is never flat.
  for (let i = 0; i < 260; i++) {
    const x = rng() * WORLD.width;
    const y = rng() * WORLD.height;
    ctx.strokeStyle = `rgba(180, 110, 50, ${0.05 + rng() * 0.09})`;
    ctx.lineWidth = 2 + rng() * 3;
    ctx.beginPath();
    ctx.arc(x, y, 24 + rng() * 70, rng() * 2, rng() * 2 + 1.4);
    ctx.stroke();
  }
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(146, 84, 36, 0.16)' : 'rgba(255, 238, 196, 0.2)';
    ctx.beginPath();
    ctx.arc(rng() * WORLD.width, rng() * WORLD.height, 1 + rng() * 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintMesa(ctx, x, y, width, height, rng) {
  const layers = ['#9a3412', '#b45309', '#c2622d', '#d97742'];
  for (let layer = 0; layer < layers.length; layer++) {
    const inset = layer * 16;
    ctx.fillStyle = layers[layer];
    ctx.beginPath();
    const top = y + inset;
    const bottom = y + height - inset * 0.4;
    ctx.moveTo(x + inset, bottom);
    ctx.lineTo(x + inset + 26, top + 18);
    ctx.lineTo(x + width * (0.3 + rng() * 0.1), top);
    ctx.lineTo(x + width - inset - 30, top + 14);
    ctx.lineTo(x + width - inset, bottom);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255, 220, 170, 0.35)';
  ctx.fillRect(x + 40, y + 34, width - 90, 5);
}

function paintOasis(ctx, rng) {
  const cx = 1390;
  const cy = 945;
  ctx.fillStyle = '#e8c07a';
  ctx.beginPath();
  ctx.ellipse(cx, cy, 452, 252, -0.08, 0, Math.PI * 2);
  ctx.fill();
  const water = ctx.createRadialGradient(cx - 90, cy - 60, 60, cx, cy, 470);
  water.addColorStop(0, '#5eead4');
  water.addColorStop(0.55, '#14b8a6');
  water.addColorStop(1, '#0f766e');
  ctx.fillStyle = water;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 424, 226, -0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(240, 253, 250, 0.5)';
  for (let i = 0; i < 26; i++) {
    const angle = rng() * Math.PI * 2;
    const radius = 0.25 + rng() * 0.65;
    const x = cx + Math.cos(angle) * 400 * radius;
    const y = cy + Math.sin(angle) * 205 * radius;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 12 + rng() * 26, 0.2, 2.4);
    ctx.stroke();
  }
  // Lily pads with one pink bloom each.
  for (let i = 0; i < 16; i++) {
    const angle = rng() * Math.PI * 2;
    const radius = 0.2 + rng() * 0.68;
    const x = cx + Math.cos(angle) * 390 * radius;
    const y = cy + Math.sin(angle) * 198 * radius;
    ctx.fillStyle = '#15803d';
    ctx.beginPath();
    ctx.arc(x, y, 13 + rng() * 9, 0.4, Math.PI * 2 - 0.4);
    ctx.lineTo(x, y);
    ctx.fill();
    ctx.fillStyle = '#f9a8d4';
    ctx.beginPath();
    ctx.arc(x + 4, y - 4, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintPalm(ctx, x, y, size, turn) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale(size, size);
  ctx.fillStyle = 'rgba(90, 45, 15, 0.25)';
  ctx.beginPath();
  ctx.ellipse(10, 8, 30, 12, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 10);
  ctx.quadraticCurveTo(4, -8, 10, -20);
  ctx.stroke();
  ctx.strokeStyle = '#16a34a';
  ctx.lineWidth = 5;
  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(10, -20);
    ctx.quadraticCurveTo(
      10 + Math.cos(angle) * 26, -20 + Math.sin(angle) * 26 - 8,
      10 + Math.cos(angle) * 44, -20 + Math.sin(angle) * 44 + 8,
    );
    ctx.stroke();
  }
  ctx.fillStyle = '#a16207';
  ctx.beginPath();
  ctx.arc(6, -16, 5, 0, Math.PI * 2);
  ctx.arc(15, -14, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function paintShortcut(ctx, rng) {
  const { a, b } = SHORTCUT;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#b97e3e';
  ctx.lineWidth = SHORTCUT.halfWidth * 2 + 22;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.strokeStyle = '#d9a05b';
  ctx.lineWidth = SHORTCUT.halfWidth * 2;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  // Twin tyre ruts down the dirt.
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  const nx = -Math.sin(angle);
  const ny = Math.cos(angle);
  ctx.strokeStyle = 'rgba(120, 72, 28, 0.4)';
  ctx.lineWidth = 9;
  ctx.setLineDash([30, 20]);
  for (const side of [-24, 24]) {
    ctx.beginPath();
    ctx.moveTo(a.x + nx * side, a.y + ny * side);
    ctx.lineTo(b.x + nx * side, b.y + ny * side);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  // Edge stones.
  for (let t = 0.03; t < 1; t += 0.045) {
    for (const side of [-1, 1]) {
      const x = a.x + (b.x - a.x) * t + nx * side * (SHORTCUT.halfWidth + 8) + (rng() - 0.5) * 8;
      const y = a.y + (b.y - a.y) * t + ny * side * (SHORTCUT.halfWidth + 8) + (rng() - 0.5) * 8;
      ctx.fillStyle = '#8d6e63';
      ctx.beginPath();
      ctx.arc(x, y, 5 + rng() * 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // A hand painted sign at the entry so the shortcut reads as a choice.
  ctx.save();
  ctx.translate(a.x - 96, a.y + 66);
  ctx.rotate(0.5);
  ctx.fillStyle = '#78350f';
  ctx.fillRect(-4, 0, 8, 44);
  ctx.fillStyle = '#fef3c7';
  roundedRect(ctx, -74, -34, 148, 38, 8);
  ctx.fill();
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#7c2d12';
  ctx.font = '900 21px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SHORTCUT →', 0, -14);
  ctx.restore();
}

function paintTrack(ctx) {
  const path = centrelinePath();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const stroke = (width, style, dash = null, offset = 0) => {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.setLineDash(dash ?? []);
    ctx.lineDashOffset = offset;
    ctx.stroke(path);
    ctx.setLineDash([]);
  };
  stroke(TRACK_HALF_WIDTH * 2 + 44, 'rgba(120, 58, 20, 0.35)');
  stroke(TRACK_HALF_WIDTH * 2 + 30, '#a34d1c');
  stroke(TRACK_HALF_WIDTH * 2 + 16, '#f8e3c0');
  stroke(TRACK_HALF_WIDTH * 2 + 16, '#dc2626', [52, 52]);
  stroke(TRACK_HALF_WIDTH * 2 + 2, '#fff7e0');
  stroke(TRACK_HALF_WIDTH * 2 - 10, '#31434e');
  // A slightly polished racing line through the middle.
  stroke(96, 'rgba(255, 255, 255, 0.05)');
  stroke(6, 'rgba(255, 244, 214, 0.5)', [36, 44]);
  // Direction chevrons so the racing direction is never in doubt.
  ctx.fillStyle = 'rgba(255, 214, 140, 0.28)';
  for (let i = 30; i < SAMPLE_COUNT; i += 66) {
    const spot = pointAt(i, 0);
    ctx.save();
    ctx.translate(spot.x, spot.y);
    ctx.rotate(spot.angle);
    ctx.beginPath();
    ctx.moveTo(26, 0);
    ctx.lineTo(-14, -30);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-14, 30);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // The circuit name painted on the start straight.
  const nameSpot = pointAt(SAMPLE_COUNT * 0.055, 0);
  ctx.save();
  ctx.translate(nameSpot.x, nameSpot.y);
  ctx.rotate(nameSpot.angle);
  ctx.fillStyle = 'rgba(255, 237, 200, 0.34)';
  ctx.font = '900 44px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LANTERN CANYON', 0, 0);
  ctx.restore();
}

function paintStartLineAndGrid(ctx) {
  const line = pointAt(0, 0);
  ctx.save();
  ctx.translate(line.x, line.y);
  ctx.rotate(line.angle);
  const cols = 8;
  const rows = 3;
  const cellW = 15;
  const cellH = (TRACK_HALF_WIDTH * 2) / cols;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#111827' : '#f9fafb';
      ctx.fillRect(-cellW * rows / 2 + row * cellW, -TRACK_HALF_WIDTH + col * cellH, cellW, cellH);
    }
  }
  ctx.restore();
  // Painted grid boxes behind the line.
  for (let slot = 0; slot < 8; slot++) {
    const spot = gridSlot(slot);
    ctx.save();
    ctx.translate(spot.x, spot.y);
    ctx.rotate(spot.angle);
    ctx.strokeStyle = 'rgba(255, 247, 224, 0.75)';
    ctx.lineWidth = 4;
    ctx.strokeRect(-34, -26, 68, 52);
    ctx.restore();
  }
}

function paintGrandstandAndMarket(ctx, rng) {
  // Grandstand south of the start straight.
  const gx = 780;
  const gy = 1768;
  ctx.fillStyle = 'rgba(90, 45, 15, 0.3)';
  roundedRect(ctx, gx + 10, gy + 14, 560, 128, 14);
  ctx.fill();
  ctx.fillStyle = '#7c2d12';
  roundedRect(ctx, gx, gy, 560, 128, 14);
  ctx.fill();
  const crowd = ['#fbbf24', '#f472b6', '#38bdf8', '#a3e635', '#f8fafc', '#fb7185'];
  for (let row = 0; row < 5; row++) {
    ctx.fillStyle = row % 2 ? '#9a3412' : '#8a2f10';
    ctx.fillRect(gx + 14, gy + 34 + row * 18, 532, 16);
    for (let i = 0; i < 44; i++) {
      ctx.fillStyle = crowd[Math.floor(rng() * crowd.length)];
      ctx.beginPath();
      ctx.arc(gx + 26 + i * 12 + rng() * 5, gy + 42 + row * 18, 4.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = '#fef3c7';
  roundedRect(ctx, gx - 8, gy - 26, 576, 40, 10);
  ctx.fill();
  ctx.fillStyle = '#7c2d12';
  ctx.font = '900 27px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('★ LANTERN CANYON KART CUP ★', gx + 280, gy - 5);
  // Market stalls with striped awnings on the infield.
  const stalls = [
    [1260, 1300, '#dc2626'], [1420, 1280, '#0f766e'], [1580, 1310, '#7c3aed'],
    [1340, 1420, '#d97706'], [1520, 1430, '#db2777'],
  ];
  for (const [x, y, colour] of stalls) {
    ctx.fillStyle = 'rgba(90, 45, 15, 0.28)';
    roundedRect(ctx, x - 52, y - 26, 116, 76, 8);
    ctx.fill();
    ctx.fillStyle = '#8a5a33';
    roundedRect(ctx, x - 56, y - 32, 116, 76, 8);
    ctx.fill();
    for (let stripe = 0; stripe < 6; stripe++) {
      ctx.fillStyle = stripe % 2 ? '#fff7e0' : colour;
      ctx.beginPath();
      ctx.moveTo(x - 62 + stripe * 21, y - 34);
      ctx.lineTo(x - 41 + stripe * 21, y - 34);
      ctx.lineTo(x - 35 + stripe * 21, y + 4);
      ctx.lineTo(x - 56 + stripe * 21, y + 4);
      ctx.closePath();
      ctx.fill();
    }
    for (let crate = 0; crate < 4; crate++) {
      ctx.fillStyle = ['#f59e0b', '#84cc16', '#ef4444', '#facc15'][crate];
      ctx.beginPath();
      ctx.arc(x - 36 + crate * 24, y + 26, 9, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function paintScenery(ctx, scenery) {
  for (const flower of scenery.flowers) {
    ctx.fillStyle = ['#f472b6', '#facc15', '#f8fafc', '#fb923c'][Math.floor(flower.tone * 4)];
    ctx.beginPath();
    ctx.arc(flower.x, flower.y, 3.4 * flower.size, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const shrub of scenery.shrubs) {
    ctx.fillStyle = 'rgba(90, 45, 15, 0.2)';
    ctx.beginPath();
    ctx.ellipse(shrub.x + 6, shrub.y + 5, 20 * shrub.size, 9 * shrub.size, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = shrub.tone > 0.5 ? '#4d7c0f' : '#65a30d';
    for (let blob = 0; blob < 4; blob++) {
      ctx.beginPath();
      ctx.arc(
        shrub.x + Math.cos(blob * 1.7 + shrub.turn) * 9 * shrub.size,
        shrub.y + Math.sin(blob * 1.7 + shrub.turn) * 7 * shrub.size,
        11 * shrub.size, 0, Math.PI * 2,
      );
      ctx.fill();
    }
  }
  for (const rock of scenery.rocks) {
    ctx.save();
    ctx.translate(rock.x, rock.y);
    ctx.rotate(rock.turn);
    ctx.scale(rock.size, rock.size);
    ctx.fillStyle = 'rgba(90, 45, 15, 0.25)';
    ctx.beginPath();
    ctx.ellipse(7, 7, 22, 10, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rock.tone > 0.5 ? '#9c7a5b' : '#85644c';
    ctx.beginPath();
    ctx.moveTo(-20, 8);
    ctx.lineTo(-12, -12);
    ctx.lineTo(4, -18);
    ctx.lineTo(20, -4);
    ctx.lineTo(16, 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 230, 190, 0.35)';
    ctx.beginPath();
    ctx.moveTo(-12, -12);
    ctx.lineTo(4, -18);
    ctx.lineTo(10, -6);
    ctx.lineTo(-4, -2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  for (const cactus of scenery.cacti) {
    ctx.save();
    ctx.translate(cactus.x, cactus.y);
    ctx.rotate(cactus.turn);
    ctx.scale(cactus.size, cactus.size);
    ctx.fillStyle = 'rgba(90, 45, 15, 0.25)';
    ctx.beginPath();
    ctx.ellipse(8, 10, 20, 8, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#15803d';
    ctx.lineCap = 'round';
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.moveTo(0, 14);
    ctx.lineTo(0, -20);
    ctx.stroke();
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(0, -4);
    ctx.lineTo(-15, -4);
    ctx.lineTo(-15, -16);
    ctx.moveTo(0, 3);
    ctx.lineTo(15, 3);
    ctx.lineTo(15, -10);
    ctx.stroke();
    ctx.fillStyle = '#f472b6';
    ctx.beginPath();
    ctx.arc(0, -24, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Lantern posts glowing along both edges of the circuit.
  for (const lantern of scenery.lanterns) {
    const colour = LANTERN_COLOURS[lantern.hue];
    const glow = ctx.createRadialGradient(lantern.x, lantern.y, 2, lantern.x, lantern.y, 42);
    glow.addColorStop(0, colour);
    glow.addColorStop(1, 'rgba(255, 200, 100, 0)');
    ctx.globalAlpha = 0.4;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(lantern.x, lantern.y, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#5b3413';
    ctx.fillRect(lantern.x - 2.5, lantern.y, 5, 20);
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.ellipse(lantern.x, lantern.y - 6, 9, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(90, 45, 15, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(lantern.x - 9, lantern.y - 6);
    ctx.lineTo(lantern.x + 9, lantern.y - 6);
    ctx.stroke();
  }
}

/** Paint the whole static world once; frames then blit the camera view. */
export function buildWorldCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = WORLD.width;
  canvas.height = WORLD.height;
  const ctx = canvas.getContext('2d');
  const rng = makeRng(987654);
  paintSand(ctx, rng);
  paintMesa(ctx, -80, -70, 620, 250, rng);
  paintMesa(ctx, 2260, -90, 640, 260, rng);
  paintMesa(ctx, -120, 1720, 560, 330, rng);
  paintMesa(ctx, 2320, 1700, 600, 350, rng);
  paintMesa(ctx, 1080, -120, 520, 200, rng);
  paintOasis(ctx, rng);
  const palmRng = makeRng(13579);
  for (let i = 0; i < 22; i++) {
    const angle = (i / 22) * Math.PI * 2 + palmRng() * 0.2;
    const x = 1390 + Math.cos(angle) * (462 + palmRng() * 36);
    const y = 945 + Math.sin(angle) * (262 + palmRng() * 26);
    paintPalm(ctx, x, y, 0.85 + palmRng() * 0.5, palmRng() * Math.PI * 2);
  }
  paintShortcut(ctx, rng);
  paintTrack(ctx);
  paintStartLineAndGrid(ctx);
  paintGrandstandAndMarket(ctx, rng);
  paintScenery(ctx, buildScenery());
  return canvas;
}

function drawBoostPad(ctx, pad, time) {
  ctx.save();
  ctx.translate(pad.x, pad.y);
  ctx.rotate(pad.angle);
  const pulse = 0.75 + Math.sin(time * 6 + pad.x * 0.01) * 0.25;
  ctx.fillStyle = 'rgba(14, 116, 144, 0.85)';
  roundedRect(ctx, -34, -30, 68, 60, 12);
  ctx.fill();
  ctx.strokeStyle = '#67e8f9';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = `rgba(165, 243, 252, ${pulse})`;
  for (let i = 0; i < 3; i++) {
    const x = -21 + i * 20;
    ctx.beginPath();
    ctx.moveTo(x + 16, 0);
    ctx.lineTo(x - 6, -20);
    ctx.lineTo(x - 12, 0);
    ctx.lineTo(x - 6, 20);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawCoin(ctx, coin, time) {
  const bob = Math.sin(time * 3.4 + coin.phase) * 3;
  const squash = Math.abs(Math.cos(time * 3 + coin.phase)) * 0.75 + 0.25;
  ctx.save();
  ctx.translate(coin.x, coin.y + bob);
  ctx.fillStyle = 'rgba(90, 45, 15, 0.25)';
  ctx.beginPath();
  ctx.ellipse(0, 14 - bob, 13, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.scale(squash, 1);
  const gold = ctx.createRadialGradient(-4, -5, 2, 0, 0, 16);
  gold.addColorStop(0, '#fef08a');
  gold.addColorStop(0.6, '#facc15');
  gold.addColorStop(1, '#d97706');
  ctx.fillStyle = gold;
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 2;
  for (let ray = 0; ray < 8; ray++) {
    const angle = (ray / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * 6, Math.sin(angle) * 6);
    ctx.lineTo(Math.cos(angle) * 10.5, Math.sin(angle) * 10.5);
    ctx.stroke();
  }
  ctx.fillStyle = '#92400e';
  ctx.beginPath();
  ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawItemBox(ctx, box, time) {
  const bob = Math.sin(time * 2.8 + box.phase) * 5;
  const squash = Math.cos(time * 2.2 + box.phase) * 0.35 + 0.8;
  ctx.save();
  ctx.translate(box.x, box.y + bob);
  const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 46);
  glow.addColorStop(0, 'rgba(251, 191, 36, 0.75)');
  glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(90, 45, 15, 0.3)';
  ctx.beginPath();
  ctx.ellipse(0, 26 - bob, 18, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.scale(squash, 1);
  ctx.rotate(Math.sin(time * 1.8 + box.phase) * 0.14);
  const body = ctx.createLinearGradient(-20, -24, 20, 24);
  body.addColorStop(0, '#fde68a');
  body.addColorStop(0.5, '#f59e0b');
  body.addColorStop(1, '#ea580c');
  ctx.fillStyle = body;
  roundedRect(ctx, -21, -24, 42, 48, 12);
  ctx.fill();
  ctx.strokeStyle = '#7c2d12';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(124, 45, 18, 0.6)';
  ctx.lineWidth = 2;
  for (const y of [-12, 0, 12]) {
    ctx.beginPath();
    ctx.moveTo(-21, y);
    ctx.lineTo(21, y);
    ctx.stroke();
  }
  ctx.fillStyle = '#fff7e0';
  ctx.font = '900 34px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, 2);
  ctx.restore();
}

function drawWheel(ctx, x, y, steer) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(steer * 0.42);
  ctx.fillStyle = '#1f2937';
  roundedRect(ctx, -11, -7, 22, 14, 6);
  ctx.fill();
  ctx.fillStyle = '#e5e7eb';
  ctx.beginPath();
  ctx.arc(0, 0, 4.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** One kart, drawn nose toward +x in its local frame. */
export function drawKart(ctx, kart, time) {
  const { driver } = kart;
  ctx.save();
  ctx.translate(kart.x, kart.y);
  // Ground shadow first, unrotated squash under the body.
  ctx.fillStyle = 'rgba(60, 28, 8, 0.35)';
  ctx.beginPath();
  ctx.ellipse(5, 9, 34, 20, kart.angle, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(kart.angle);

  if (kart.boostTimer > 0) {
    const flame = 30 + Math.sin(time * 42 + kart.slot * 3) * 9 + kart.boostPower * 16;
    for (const side of [-11, 11]) {
      const fire = ctx.createLinearGradient(-30, side, -30 - flame, side);
      fire.addColorStop(0, '#fef08a');
      fire.addColorStop(0.45, '#fb923c');
      fire.addColorStop(1, 'rgba(220, 38, 38, 0)');
      ctx.fillStyle = fire;
      ctx.beginPath();
      ctx.moveTo(-29, side - 6);
      ctx.lineTo(-30 - flame, side);
      ctx.lineTo(-29, side + 6);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawWheel(ctx, 19, -19, kart.steerVisual);
  drawWheel(ctx, 19, 19, kart.steerVisual);
  drawWheel(ctx, -19, -20, 0);
  drawWheel(ctx, -19, 20, 0);

  // Body: tapered nose, wide side pods, painted in the driver colour.
  const bodyGradient = ctx.createLinearGradient(-30, -20, 34, 20);
  bodyGradient.addColorStop(0, driver.trim);
  bodyGradient.addColorStop(0.35, driver.body);
  bodyGradient.addColorStop(1, driver.body);
  ctx.fillStyle = bodyGradient;
  ctx.beginPath();
  ctx.moveTo(36, 0);
  ctx.quadraticCurveTo(34, -13, 16, -16);
  ctx.lineTo(-6, -21);
  ctx.quadraticCurveTo(-30, -22, -31, -12);
  ctx.lineTo(-31, 12);
  ctx.quadraticCurveTo(-30, 22, -6, 21);
  ctx.lineTo(16, 16);
  ctx.quadraticCurveTo(34, 13, 36, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(40, 18, 6, 0.55)';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  // Nose stripe and side pod trim.
  ctx.fillStyle = driver.trim;
  ctx.beginPath();
  ctx.moveTo(36, 0);
  ctx.quadraticCurveTo(30, -7, 14, -8);
  ctx.lineTo(14, 8);
  ctx.quadraticCurveTo(30, 7, 36, 0);
  ctx.fill();
  ctx.fillRect(-24, -21, 30, 6);
  ctx.fillRect(-24, 15, 30, 6);
  // Rear spoiler on two struts.
  ctx.fillStyle = driver.trim;
  ctx.fillRect(-38, -24, 9, 48);
  ctx.fillStyle = 'rgba(255, 247, 224, 0.9)';
  ctx.fillRect(-38, -24, 3, 48);
  ctx.fillStyle = '#374151';
  ctx.fillRect(-31, -14, 6, 5);
  ctx.fillRect(-31, 9, 6, 5);
  // Exhausts.
  ctx.fillStyle = '#9ca3af';
  ctx.beginPath();
  ctx.arc(-32, -11, 4, 0, Math.PI * 2);
  ctx.arc(-32, 11, 4, 0, Math.PI * 2);
  ctx.fill();
  // Seat, driver torso, arms to the wheel, and the helmet.
  ctx.fillStyle = '#292524';
  roundedRect(ctx, -18, -13, 24, 26, 8);
  ctx.fill();
  ctx.fillStyle = driver.trim;
  ctx.beginPath();
  ctx.ellipse(-6, 0, 11, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = driver.trim;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-2, -9);
  ctx.lineTo(9, -7);
  ctx.moveTo(-2, 9);
  ctx.lineTo(9, 7);
  ctx.stroke();
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.ellipse(11, 0, 5, 9, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = driver.helmet;
  ctx.beginPath();
  ctx.arc(-7, 0, 10.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(40, 18, 6, 0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = driver.body;
  ctx.beginPath();
  ctx.arc(-7, 0, 10.5, -0.55, 0.55);
  ctx.lineTo(-7, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1e3a5f';
  ctx.beginPath();
  ctx.ellipse(-1, 0, 4.6, 7.4, 0, 0, Math.PI * 2);
  ctx.fill();
  // Number roundel on the nose.
  ctx.fillStyle = '#fff7e0';
  ctx.beginPath();
  ctx.arc(23, 0, 7.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7c2d12';
  ctx.font = '900 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(kart.slot + 1), 23, 0.5);
  ctx.restore();

  if (kart.shieldTimer > 0) {
    const pulse = 1 + Math.sin(time * 5 + kart.slot) * 0.05;
    ctx.save();
    ctx.translate(kart.x, kart.y);
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.95)';
    ctx.lineWidth = 3.4;
    ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.beginPath();
    ctx.arc(0, 0, 44 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(240, 249, 255, 0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 38 * pulse, -2.4, -1.2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawNameTag(ctx, kart, time) {
  ctx.save();
  ctx.translate(kart.x, kart.y - 46);
  if (kart.isPlayer) {
    const bounce = Math.sin(time * 6) * 4;
    ctx.translate(0, bounce);
    ctx.fillStyle = '#ffb703';
    ctx.strokeStyle = '#7c2d12';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, 16);
    ctx.lineTo(-11, 0);
    ctx.lineTo(11, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.font = '800 14px "Trebuchet MS", sans-serif';
  const label = kart.isPlayer ? 'YOU' : kart.driver.name;
  const width = ctx.measureText(label).width + 16;
  ctx.fillStyle = kart.isPlayer ? 'rgba(124, 45, 18, 0.92)' : 'rgba(41, 24, 12, 0.78)';
  roundedRect(ctx, -width / 2, -26, width, 20, 10);
  ctx.fill();
  ctx.fillStyle = kart.driver.body;
  ctx.beginPath();
  ctx.arc(-width / 2 + 11, -16, 4.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff7e0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 5, -15.5);
  ctx.restore();
}

function drawHazard(ctx, hazard, time) {
  ctx.save();
  ctx.translate(hazard.x, hazard.y);
  if (hazard.kind === 'bomb') {
    ctx.fillStyle = 'rgba(60, 28, 8, 0.35)';
    ctx.beginPath();
    ctx.ellipse(3, 7, 18, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    const armed = hazard.age > 0.45;
    if (armed && Math.sin(time * 10) > 0) {
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 30 + Math.sin(time * 10) * 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    const shell = ctx.createRadialGradient(-5, -6, 3, 0, 0, 19);
    shell.addColorStop(0, '#a16207');
    shell.addColorStop(1, '#57330a');
    ctx.fillStyle = shell;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2b1a05';
    for (const [dx, dy] of [[-6, -4], [5, -6], [0, 5]]) {
      ctx.beginPath();
      ctx.arc(dx, dy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, -17);
    ctx.quadraticCurveTo(7, -26, 13, -24);
    ctx.stroke();
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(14, -24, 3.6 + Math.sin(time * 22) * 1.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 40);
    glow.addColorStop(0, 'rgba(253, 224, 71, 0.95)');
    glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 40, 0, Math.PI * 2);
    ctx.fill();
    const flutter = Math.sin(time * 34) * 0.7;
    ctx.fillStyle = 'rgba(240, 249, 255, 0.85)';
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.rotate(side * (0.7 + flutter * 0.4));
      ctx.beginPath();
      ctx.ellipse(0, side * 13, 7, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#713f12';
    ctx.beginPath();
    ctx.arc(4, -3, 2.2, 0, Math.PI * 2);
    ctx.arc(4, 3, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** The finish gantry, drawn over karts as they pass underneath it. */
function drawGantry(ctx, time) {
  const line = pointAt(0, 0);
  ctx.save();
  ctx.translate(line.x, line.y);
  ctx.rotate(line.angle);
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#5b3413';
    roundedRect(ctx, -11, side * (TRACK_HALF_WIDTH + 26) - 11, 22, 22, 5);
    ctx.fill();
    ctx.fillStyle = LANTERN_COLOURS[side > 0 ? 0 : 1];
    ctx.beginPath();
    ctx.arc(0, side * (TRACK_HALF_WIDTH + 26), 8, 0, Math.PI * 2);
    ctx.fill();
  }
  const sway = Math.sin(time * 1.6) * 2;
  ctx.translate(sway, 0);
  ctx.fillStyle = '#7c2d12';
  roundedRect(ctx, -17, -(TRACK_HALF_WIDTH + 30), 34, (TRACK_HALF_WIDTH + 30) * 2, 10);
  ctx.fill();
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.save();
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = '#fff7e0';
  ctx.font = '900 21px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🏮 LANTERN CANYON CUP 🏮', 0, 1);
  ctx.restore();
  // Bunting triangles under the beam.
  for (let i = 0; i < 9; i++) {
    const y = -TRACK_HALF_WIDTH + 12 + i * ((TRACK_HALF_WIDTH * 2 - 24) / 8);
    ctx.fillStyle = LANTERN_COLOURS[i % 4];
    ctx.beginPath();
    ctx.moveTo(17, y - 10);
    ctx.lineTo(17, y + 10);
    ctx.lineTo(33, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draw the world through the camera: prerendered canyon, skid marks,
 * pickups, hazards, karts sorted by depth, particles and the gantry.
 */
export function drawScene(ctx, worldCanvas, state) {
  const { camera, time } = state;
  ctx.fillStyle = '#e8a75c';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.save();
  ctx.translate(VIEW.width / 2, VIEW.height / 2);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  const viewHalfW = VIEW.width / 2 / camera.zoom + 90;
  const viewHalfH = VIEW.height / 2 / camera.zoom + 90;
  const inView = (x, y) => Math.abs(x - camera.x) < viewHalfW && Math.abs(y - camera.y) < viewHalfH;

  ctx.drawImage(worldCanvas, 0, 0);

  ctx.lineCap = 'round';
  for (const mark of state.skidMarks) {
    ctx.strokeStyle = `rgba(30, 24, 20, ${0.34 * clamp(mark.life / 6, 0, 1)})`;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(mark.x1, mark.y1);
    ctx.lineTo(mark.x2, mark.y2);
    ctx.stroke();
  }

  for (const pad of state.pads) if (inView(pad.x, pad.y)) drawBoostPad(ctx, pad, time);
  for (const coin of state.coins) {
    if (coin.active && inView(coin.x, coin.y)) drawCoin(ctx, coin, time);
  }
  for (const box of state.boxes) {
    if (box.active && inView(box.x, box.y)) drawItemBox(ctx, box, time);
  }
  for (const hazard of state.hazards) {
    if (inView(hazard.x, hazard.y)) drawHazard(ctx, hazard, time);
  }

  const sorted = [...state.karts].sort((a, b) => a.y - b.y);
  for (const kart of sorted) {
    if (inView(kart.x, kart.y)) drawKart(ctx, kart, time);
  }
  state.particles.draw(ctx);
  for (const kart of sorted) {
    const showTag = kart.isPlayer || (state.phase !== 'countdown' && state.phase !== 'title');
    if (showTag && inView(kart.x, kart.y)) drawNameTag(ctx, kart, time);
  }
  drawGantry(ctx, time);
  ctx.restore();

  // Warm vignette and boost speed streaks in screen space.
  const vignette = ctx.createRadialGradient(640, 360, 380, 640, 360, 820);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(59, 24, 6, 0.34)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  if (state.player.boostTimer > 0 && state.phase === 'racing') {
    ctx.strokeStyle = 'rgba(255, 240, 200, 0.4)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2 + time * 2;
      const inner = 430 + (i % 3) * 40;
      ctx.beginPath();
      ctx.moveTo(640 + Math.cos(angle) * inner, 360 + Math.sin(angle) * inner * 0.62);
      ctx.lineTo(640 + Math.cos(angle) * (inner + 90), 360 + Math.sin(angle) * (inner + 90) * 0.62);
      ctx.stroke();
    }
  }
}
