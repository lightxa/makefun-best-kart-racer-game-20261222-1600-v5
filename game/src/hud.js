// Heads-up display and overlays: lap and position, leaderboard, minimap,
// item slot, speedometer, countdown and finish banners, title and results.

import { CENTRELINE, SAMPLE_COUNT, SHORTCUT, TOTAL_LAPS, WORLD } from './track.js';
import { ITEMS } from './items.js';
import { VIEW, roundedRect } from './render.js';
import { clamp, kartSpeed } from './karts.js';

export const ITEM_SLOT = { x: 26, y: VIEW.height - 138, width: 112, height: 112 };
export const TITLE_BUTTON = { x: VIEW.width / 2 - 150, y: 512, width: 300, height: 64 };
export const RESULTS_BUTTON = { x: VIEW.width / 2 - 150, y: 596, width: 300, height: 58 };

const PANEL = 'rgba(43, 22, 12, 0.82)';
const CREAM = '#fff3d6';
const SAFFRON = '#ffb703';

export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00.0';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${minutes}:${rest.toFixed(1).padStart(4, '0')}`;
}

function panel(ctx, x, y, width, height, radius = 16) {
  ctx.fillStyle = PANEL;
  roundedRect(ctx, x, y, width, height, radius);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 205, 130, 0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function ordinal(position) {
  return ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'][position - 1] ?? `${position}th`;
}

export { ordinal };

function drawLapAndPosition(ctx, state) {
  const { player } = state;
  panel(ctx, 22, 20, 238, 104);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = SAFFRON;
  ctx.font = '900 15px "Trebuchet MS", sans-serif';
  ctx.fillText('POSITION', 40, 48);
  ctx.fillStyle = CREAM;
  ctx.font = '900 52px "Trebuchet MS", sans-serif';
  ctx.fillText(ordinal(player.position), 38, 102);
  ctx.fillStyle = 'rgba(255, 243, 214, 0.75)';
  ctx.font = '800 17px "Trebuchet MS", sans-serif';
  ctx.fillText(`/ ${state.karts.length}`, 150, 102);
  panel(ctx, 272, 20, 196, 104);
  ctx.fillStyle = SAFFRON;
  ctx.font = '900 15px "Trebuchet MS", sans-serif';
  ctx.fillText('LAP', 292, 48);
  ctx.fillStyle = CREAM;
  ctx.font = '900 52px "Trebuchet MS", sans-serif';
  ctx.fillText(`${player.lap}`, 290, 102);
  ctx.fillStyle = 'rgba(255, 243, 214, 0.75)';
  ctx.font = '800 24px "Trebuchet MS", sans-serif';
  ctx.fillText(`/ ${TOTAL_LAPS}`, 332, 102);
  if (player.lap === TOTAL_LAPS && state.phase === 'racing') {
    ctx.fillStyle = '#fda4af';
    ctx.font = '900 16px "Trebuchet MS", sans-serif';
    ctx.fillText('FINAL LAP!', 368, 48);
  }
}

function drawLeaderboard(ctx, state) {
  const x = 22;
  const y = 138;
  const width = 238;
  const rowHeight = 27;
  panel(ctx, x, y, width, rowHeight * state.standings.length + 18);
  ctx.textBaseline = 'middle';
  state.standings.forEach((kart, i) => {
    const rowY = y + 22 + i * rowHeight;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255, 183, 3, 0.22)';
      roundedRect(ctx, x + 8, rowY - 12, width - 16, 24, 8);
      ctx.fill();
    }
    ctx.fillStyle = CREAM;
    ctx.font = '900 16px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(String(i + 1), x + 18, rowY);
    ctx.fillStyle = kart.driver.body;
    ctx.beginPath();
    ctx.arc(x + 46, rowY, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 243, 214, 0.7)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = kart.isPlayer ? SAFFRON : CREAM;
    ctx.font = '800 16px "Trebuchet MS", sans-serif';
    ctx.fillText(kart.isPlayer ? 'YOU' : kart.driver.name, x + 62, rowY);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255, 243, 214, 0.72)';
    ctx.font = '700 14px "Trebuchet MS", sans-serif';
    if (kart.finished) {
      ctx.fillText(formatTime(kart.finishTime), x + width - 16, rowY);
    } else if (i === 0) {
      ctx.fillText('LEADER', x + width - 16, rowY);
    } else {
      const gapSeconds = (state.standings[0].progress - kart.progress) / 36;
      ctx.fillText(`+${gapSeconds.toFixed(1)}s`, x + width - 16, rowY);
    }
  });
  ctx.textAlign = 'left';
}

function drawMinimap(ctx, state) {
  const width = 252;
  const height = 182;
  const x = VIEW.width - width - 22;
  const y = 20;
  panel(ctx, x, y, width, height);
  ctx.fillStyle = SAFFRON;
  ctx.font = '900 14px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('LANTERN CANYON', x + 16, y + 26);
  const mapX = x + 14;
  const mapY = y + 34;
  const mapW = width - 28;
  const mapH = height - 48;
  const project = (wx, wy) => ({
    x: mapX + (wx / WORLD.width) * mapW,
    y: mapY + (wy / WORLD.height) * mapH,
  });
  // Shortcut first, as a dotted dirt line.
  const cutA = project(SHORTCUT.a.x, SHORTCUT.a.y);
  const cutB = project(SHORTCUT.b.x, SHORTCUT.b.y);
  ctx.strokeStyle = 'rgba(217, 160, 91, 0.9)';
  ctx.lineWidth = 4;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(cutA.x, cutA.y);
  ctx.lineTo(cutB.x, cutB.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = '#f8e3c0';
  ctx.lineWidth = 9;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < SAMPLE_COUNT; i += 6) {
    const spot = project(CENTRELINE[i].x, CENTRELINE[i].y);
    if (i === 0) ctx.moveTo(spot.x, spot.y);
    else ctx.lineTo(spot.x, spot.y);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = '#31434e';
  ctx.lineWidth = 5;
  ctx.stroke();
  // Finish line tick.
  const line = project(CENTRELINE[0].x, CENTRELINE[0].y);
  ctx.fillStyle = '#f9fafb';
  ctx.fillRect(line.x - 3, line.y - 8, 6, 16);
  for (const kart of state.karts) {
    const spot = project(kart.x, kart.y);
    ctx.fillStyle = kart.driver.body;
    ctx.beginPath();
    ctx.arc(spot.x, spot.y, kart.isPlayer ? 7 : 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = kart.isPlayer ? SAFFRON : 'rgba(43, 22, 12, 0.8)';
    ctx.lineWidth = kart.isPlayer ? 3 : 1.6;
    ctx.stroke();
  }
}

function drawItemIcon(ctx, item, cx, cy, size) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(size / 40, size / 40);
  if (item === 'chili') {
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(-16, -12);
    ctx.quadraticCurveTo(18, -18, 14, 8);
    ctx.quadraticCurveTo(11, 24, -8, 18);
    ctx.quadraticCurveTo(8, 8, -2, -4);
    ctx.quadraticCurveTo(-10, -12, -16, -12);
    ctx.fill();
    ctx.strokeStyle = '#16a34a';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-14, -13);
    ctx.quadraticCurveTo(-20, -24, -9, -26);
    ctx.stroke();
  } else if (item === 'bomb') {
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.arc(0, 4, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2b1a05';
    for (const [dx, dy] of [[-7, -2], [6, -4], [0, 10]]) {
      ctx.beginPath();
      ctx.arc(dx, dy, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.quadraticCurveTo(9, -26, 17, -22);
    ctx.stroke();
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(18, -22, 4.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (item === 'shield') {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(240, 249, 255, 0.95)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 15, -2.5, -1.1);
    ctx.stroke();
  } else if (item === 'firefly') {
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 30);
    glow.addColorStop(0, 'rgba(253, 224, 71, 0.95)');
    glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(240, 249, 255, 0.9)';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(-4, side * 15, 8, 14, side * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#713f12';
    ctx.beginPath();
    ctx.arc(5, -4, 2.6, 0, Math.PI * 2);
    ctx.arc(5, 4, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawItemSlot(ctx, state) {
  const { x, y, width, height } = ITEM_SLOT;
  const item = state.player.item;
  panel(ctx, x, y, width, height, 18);
  ctx.textAlign = 'center';
  ctx.fillStyle = SAFFRON;
  ctx.font = '900 13px "Trebuchet MS", sans-serif';
  ctx.fillText('ITEM', x + width / 2, y + 22);
  if (item) {
    const pop = 1 + Math.max(0, 0.35 - state.player.itemAge) * 0.7;
    drawItemIcon(ctx, item, x + width / 2, y + 58, 54 * pop);
    ctx.fillStyle = CREAM;
    ctx.font = '900 16px "Trebuchet MS", sans-serif';
    ctx.fillText(ITEMS[item].short, x + width / 2, y + height - 12);
  } else {
    ctx.strokeStyle = 'rgba(255, 243, 214, 0.35)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([7, 7]);
    roundedRect(ctx, x + 16, y + 32, width - 32, 52, 12);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255, 243, 214, 0.6)';
    ctx.font = '800 14px "Trebuchet MS", sans-serif';
    ctx.fillText('grab a ?', x + width / 2, y + height - 12);
  }
  if (state.player.shieldTimer > 0) {
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '900 14px "Trebuchet MS", sans-serif';
    ctx.fillText('SHIELD UP', x + width / 2, y - 10);
  }
  ctx.textAlign = 'left';
}

function drawSpeedAndCoins(ctx, state) {
  const width = 252;
  const x = VIEW.width - width - 22;
  const y = VIEW.height - 138;
  panel(ctx, x, y, width, 112);
  ctx.textAlign = 'left';
  ctx.fillStyle = SAFFRON;
  ctx.font = '900 13px "Trebuchet MS", sans-serif';
  ctx.fillText('SPEED', x + 18, y + 26);
  ctx.fillText('TIME', x + 140, y + 26);
  ctx.fillStyle = CREAM;
  ctx.font = '900 40px "Trebuchet MS", sans-serif';
  const kmh = Math.round(kartSpeed(state.player) * 0.34);
  ctx.fillText(String(kmh), x + 16, y + 70);
  ctx.font = '800 16px "Trebuchet MS", sans-serif';
  ctx.fillStyle = 'rgba(255, 243, 214, 0.75)';
  ctx.fillText('km/h', x + 82, y + 70);
  ctx.fillStyle = CREAM;
  ctx.font = '900 30px "Trebuchet MS", sans-serif';
  ctx.fillText(formatTime(state.raceTime), x + 138, y + 68);
  // Sun coin pips.
  ctx.fillStyle = SAFFRON;
  ctx.font = '900 13px "Trebuchet MS", sans-serif';
  ctx.fillText('SUN COINS', x + 18, y + 96);
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i < state.player.coins ? '#facc15' : 'rgba(255, 243, 214, 0.22)';
    ctx.beginPath();
    ctx.arc(x + 108 + i * 14, y + 92, 5.4, 0, Math.PI * 2);
    ctx.fill();
  }
  if (state.muted) {
    ctx.fillStyle = '#fda4af';
    ctx.font = '900 13px "Trebuchet MS", sans-serif';
    ctx.fillText('MUTED (M)', x + 18, y - 10);
  }
}

function drawBanner(ctx, state) {
  const banner = state.banner;
  if (!banner || state.time > banner.until) return;
  const remaining = banner.until - state.time;
  const age = state.time - banner.since;
  const pop = age < 0.22 ? 0.6 + (age / 0.22) * 0.45 : 1.05 - Math.min(0.05, (age - 0.22) * 0.1);
  const alpha = clamp(remaining / 0.35, 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(VIEW.width / 2, 202);
  ctx.scale(pop, pop);
  ctx.textAlign = 'center';
  ctx.font = '900 92px "Trebuchet MS", sans-serif';
  ctx.lineWidth = 14;
  ctx.strokeStyle = 'rgba(67, 26, 8, 0.92)';
  ctx.strokeText(banner.text, 0, 0);
  const fill = ctx.createLinearGradient(0, -70, 0, 16);
  fill.addColorStop(0, '#fef08a');
  fill.addColorStop(1, '#f59e0b');
  ctx.fillStyle = fill;
  ctx.fillText(banner.text, 0, 0);
  if (banner.sub) {
    ctx.font = '900 30px "Trebuchet MS", sans-serif';
    ctx.lineWidth = 8;
    ctx.strokeText(banner.sub, 0, 52);
    ctx.fillStyle = CREAM;
    ctx.fillText(banner.sub, 0, 52);
  }
  ctx.restore();
}

function drawToast(ctx, state) {
  if (!state.toast || state.time > state.toast.until) return;
  const alpha = clamp((state.toast.until - state.time) / 0.4, 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = '900 26px "Trebuchet MS", sans-serif';
  const width = ctx.measureText(state.toast.text).width + 44;
  panel(ctx, VIEW.width / 2 - width / 2, VIEW.height - 96, width, 46, 23);
  ctx.fillStyle = CREAM;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(state.toast.text, VIEW.width / 2, VIEW.height - 72);
  ctx.restore();
}

/** The full in-race HUD. */
export function drawHud(ctx, state) {
  drawLapAndPosition(ctx, state);
  drawLeaderboard(ctx, state);
  drawMinimap(ctx, state);
  drawItemSlot(ctx, state);
  drawSpeedAndCoins(ctx, state);
  drawBanner(ctx, state);
  drawToast(ctx, state);
  if (state.wrongWay && state.phase === 'racing') {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '900 40px "Trebuchet MS", sans-serif';
    ctx.lineWidth = 9;
    ctx.strokeStyle = 'rgba(67, 26, 8, 0.9)';
    const blink = Math.sin(state.time * 8) > -0.3;
    if (blink) {
      ctx.strokeText('⚠ WRONG WAY ⚠', VIEW.width / 2, 330);
      ctx.fillStyle = '#fda4af';
      ctx.fillText('⚠ WRONG WAY ⚠', VIEW.width / 2, 330);
    }
    ctx.restore();
  }
  if (state.phase === 'countdown') {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255, 243, 214, 0.92)';
    ctx.font = '800 21px "Trebuchet MS", sans-serif';
    ctx.fillText('WASD / arrows drive · SHIFT drift · SPACE item · hold mouse to steer', VIEW.width / 2, VIEW.height - 34);
    ctx.restore();
  }
}

function drawButton(ctx, button, label, hovered) {
  const gradient = ctx.createLinearGradient(button.x, button.y, button.x, button.y + button.height);
  gradient.addColorStop(0, hovered ? '#fcd34d' : '#ffb703');
  gradient.addColorStop(1, hovered ? '#f59e0b' : '#d97706');
  ctx.fillStyle = 'rgba(67, 26, 8, 0.45)';
  roundedRect(ctx, button.x, button.y + 6, button.width, button.height, 18);
  ctx.fill();
  ctx.fillStyle = gradient;
  roundedRect(ctx, button.x, button.y, button.width, button.height, 18);
  ctx.fill();
  ctx.strokeStyle = '#7c2d12';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#431a08';
  ctx.font = '900 30px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, button.x + button.width / 2, button.y + button.height / 2 + 1);
  ctx.textBaseline = 'alphabetic';
}

export function pointInRect(x, y, rect) {
  return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
}

/** Title overlay over the start grid. */
export function drawTitle(ctx, state) {
  ctx.fillStyle = 'rgba(43, 18, 6, 0.42)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const width = 760;
  const x = VIEW.width / 2 - width / 2;
  panel(ctx, x, 58, width, 612, 26);
  ctx.textAlign = 'center';
  ctx.fillStyle = SAFFRON;
  ctx.font = '900 22px "Trebuchet MS", sans-serif';
  ctx.fillText('🏮  EIGHT KARTS · THREE LAPS · ONE CANYON  🏮', VIEW.width / 2, 112);
  ctx.font = '900 76px "Trebuchet MS", sans-serif';
  ctx.lineWidth = 12;
  ctx.strokeStyle = 'rgba(67, 26, 8, 0.95)';
  ctx.strokeText('LANTERN CANYON', VIEW.width / 2, 192);
  const fill = ctx.createLinearGradient(0, 130, 0, 200);
  fill.addColorStop(0, '#fef08a');
  fill.addColorStop(1, '#f59e0b');
  ctx.fillStyle = fill;
  ctx.fillText('LANTERN CANYON', VIEW.width / 2, 192);
  ctx.fillStyle = CREAM;
  ctx.font = '900 44px "Trebuchet MS", sans-serif';
  ctx.fillText('KART CUP', VIEW.width / 2, 246);
  ctx.font = '700 21px "Trebuchet MS", sans-serif';
  ctx.fillStyle = 'rgba(255, 243, 214, 0.92)';
  const lines = [
    'Drift the hairpin, charge a mini turbo, grab a glowing item lantern,',
    'and dare the dirt shortcut past the oasis. First across the line wins.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, VIEW.width / 2, 292 + i * 30));
  // Item legend with real icons.
  const legend = [
    ['chili', 'Turbo Chili'], ['bomb', 'Coconut Bomb'],
    ['shield', 'Bubble Shield'], ['firefly', 'Homing Firefly'],
  ];
  legend.forEach(([item, label], i) => {
    const cx = VIEW.width / 2 - 258 + i * 172;
    drawItemIcon(ctx, item, cx, 392, 58);
    ctx.fillStyle = CREAM;
    ctx.font = '800 16px "Trebuchet MS", sans-serif';
    ctx.fillText(label, cx, 440);
  });
  ctx.fillStyle = 'rgba(255, 243, 214, 0.85)';
  ctx.font = '800 19px "Trebuchet MS", sans-serif';
  ctx.fillText('WASD / arrows drive · SHIFT drift · SPACE or click slot: item', VIEW.width / 2, 478);
  drawButton(ctx, TITLE_BUTTON, '🏁 START RACE', pointInRect(state.pointer.x, state.pointer.y, TITLE_BUTTON));
  ctx.fillStyle = 'rgba(255, 243, 214, 0.7)';
  ctx.font = '700 16px "Trebuchet MS", sans-serif';
  ctx.fillText('or press ENTER · P pause · R restart · M mute', VIEW.width / 2, 612);
  ctx.textAlign = 'left';
}

/** Results overlay once the player crosses the line. */
export function drawResults(ctx, state) {
  ctx.fillStyle = 'rgba(43, 18, 6, 0.38)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const width = 620;
  const x = VIEW.width / 2 - width / 2;
  panel(ctx, x, 44, width, 632, 26);
  ctx.textAlign = 'center';
  const place = state.player.position;
  ctx.fillStyle = SAFFRON;
  ctx.font = '900 58px "Trebuchet MS", sans-serif';
  ctx.fillText(place === 1 ? '🏆 YOU WIN!' : `FINISHED ${ordinal(place)}`, VIEW.width / 2, 116);
  ctx.fillStyle = CREAM;
  ctx.font = '800 21px "Trebuchet MS", sans-serif';
  ctx.fillText(
    `Your time ${formatTime(state.player.finishTime)} · best lap ${formatTime(state.player.bestLap)} · ${state.player.coins} sun coins`,
    VIEW.width / 2, 152,
  );
  ctx.textBaseline = 'middle';
  state.standings.forEach((kart, i) => {
    const rowY = 196 + i * 47;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255, 183, 3, 0.25)';
      roundedRect(ctx, x + 34, rowY - 21, width - 68, 42, 12);
      ctx.fill();
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = i === 0 ? SAFFRON : CREAM;
    ctx.font = '900 25px "Trebuchet MS", sans-serif';
    ctx.fillText(`${i + 1}.`, x + 58, rowY);
    ctx.fillStyle = kart.driver.body;
    ctx.beginPath();
    ctx.arc(x + 122, rowY, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 243, 214, 0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = kart.isPlayer ? SAFFRON : CREAM;
    ctx.font = '900 25px "Trebuchet MS", sans-serif';
    ctx.fillText(kart.isPlayer ? 'YOU' : kart.driver.name, x + 150, rowY);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255, 243, 214, 0.85)';
    ctx.font = '800 21px "Trebuchet MS", sans-serif';
    ctx.fillText(
      kart.finished ? formatTime(kart.finishTime) : `lap ${kart.lap}`,
      x + width - 58, rowY,
    );
  });
  ctx.textBaseline = 'alphabetic';
  drawButton(ctx, RESULTS_BUTTON, '↻ RACE AGAIN', pointInRect(state.pointer.x, state.pointer.y, RESULTS_BUTTON));
  ctx.textAlign = 'left';
}

export function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(43, 18, 6, 0.55)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = CREAM;
  ctx.font = '900 72px "Trebuchet MS", sans-serif';
  ctx.fillText('PAUSED', VIEW.width / 2, 350);
  ctx.font = '800 24px "Trebuchet MS", sans-serif';
  ctx.fillText('P or ESC to resume · R to restart', VIEW.width / 2, 402);
  ctx.textAlign = 'left';
}
