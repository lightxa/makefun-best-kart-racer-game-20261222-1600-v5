// Lantern Canyon Kart Cup: race orchestration. Owns the state machine
// (title, countdown, racing, finished, paused), lap and position logic,
// camera, particle spawning, sound cues and the staged screenshot scenes.

import {
  CENTRELINE, SAMPLE_COUNT, SHORTCUT, TOTAL_LAPS,
  buildBoostPads, buildCoins, buildItemBoxes, makeRng, pointAt,
} from './track.js';
import {
  DRIVERS, aiControl, clamp, collideKarts, createKart,
  forwardSpeed, grantBoost, kartSpeed, updateKart,
} from './karts.js';
import {
  ITEMS, applyBoostPads, collectCoins, collectItemBoxes, updateHazards, useItem,
} from './items.js';
import { Particles, buildWorldCanvas, drawScene } from './render.js';
import {
  ITEM_SLOT, RESULTS_BUTTON, TITLE_BUTTON,
  drawHud, drawPaused, drawResults, drawTitle, ordinal, pointInRect,
} from './hud.js';
import { Input } from './input.js';
import { KartAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(window.location.search);
const rng = makeRng(Number(params.get('seed')) || 20261223);
const input = new Input(canvas);
const audio = new KartAudio();
const worldCanvas = buildWorldCanvas();

const state = {
  phase: 'title',
  paused: false,
  time: 0,
  raceTime: 0,
  countdown: 0,
  lastCount: 4,
  throttlePressedAt: -10,
  karts: [],
  player: null,
  standings: [],
  boxes: buildItemBoxes(),
  coins: buildCoins(),
  pads: buildBoostPads(),
  hazards: [],
  particles: new Particles(),
  skidMarks: [],
  camera: { x: 620, y: 1500, zoom: 1 },
  shake: 0,
  banner: null,
  toast: null,
  wrongWay: false,
  muted: false,
  pointer: input.pointer,
  resultsAt: Infinity,
  confettiAt: 0,
};

function banner(text, sub, seconds = 1.6) {
  state.banner = { text, sub, since: state.time, until: state.time + seconds };
}

function toast(text, seconds = 2) {
  state.toast = { text, until: state.time + seconds };
}

/** Fresh grid, fresh pickups, player starting fifth for the comeback. */
function resetRace() {
  const order = [7, 2, 5, 1, 0, 3, 6, 4];
  state.karts = order.map((driverIndex, slot) => {
    const kart = createKart(DRIVERS[driverIndex], slot, driverIndex === 0);
    kart.slipstreamTimer = 0;
    kart.prevLap = 1;
    kart.takeShortcut = rng() < kart.driver.shortcut;
    return kart;
  });
  state.player = state.karts.find((kart) => kart.isPlayer);
  state.boxes = buildItemBoxes();
  state.coins = buildCoins();
  state.hazards = [];
  state.particles = new Particles();
  state.skidMarks = [];
  state.raceTime = 0;
  state.banner = null;
  state.toast = null;
  state.resultsAt = Infinity;
  updateStandings();
  const grid = pointAt(-12, 0);
  state.camera.x = grid.x + 90;
  state.camera.y = grid.y - 10;
  state.camera.zoom = 1.06;
}

function startCountdown() {
  resetRace();
  state.phase = 'countdown';
  state.paused = false;
  state.countdown = 3.6;
  state.lastCount = 4;
  state.throttlePressedAt = -10;
}

function updateStandings() {
  state.standings = [...state.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  state.standings.forEach((kart, i) => {
    kart.position = i + 1;
  });
}

function exhaustParticles(kart, dt) {
  const backX = kart.x - Math.cos(kart.angle) * 34;
  const backY = kart.y - Math.sin(kart.angle) * 34;
  if (kart.boostTimer > 0 && Math.random() < dt * 90) {
    state.particles.spawn({
      x: backX, y: backY,
      vx: -kart.vx * 0.25 + (Math.random() - 0.5) * 60,
      vy: -kart.vy * 0.25 + (Math.random() - 0.5) * 60,
      life: 0.34, size: 7 + Math.random() * 6,
      colour: ['#fde68a', '#fb923c', '#ef4444'][Math.floor(Math.random() * 3)],
      drag: 2,
    });
  }
  if (kart.drifting) {
    const tier = kart.driftCharge >= 1.45 ? '#fb923c' : kart.driftCharge >= 0.65 ? '#38bdf8' : '#e7e5e4';
    for (const side of [-16, 16]) {
      const wx = kart.x - Math.cos(kart.angle) * 19 - Math.sin(kart.angle) * side;
      const wy = kart.y - Math.sin(kart.angle) * 19 + Math.cos(kart.angle) * side;
      if (Math.random() < dt * 120) {
        state.particles.spawn({
          x: wx, y: wy,
          vx: -kart.vx * 0.3 + (Math.random() - 0.5) * 130,
          vy: -kart.vy * 0.3 + (Math.random() - 0.5) * 130,
          life: 0.4, size: 3.4 + Math.random() * 3,
          colour: tier, drag: 2.4,
        });
      }
      if (Math.random() < dt * 55) {
        state.skidMarks.push({
          x1: wx - kart.vx * dt, y1: wy - kart.vy * dt,
          x2: wx, y2: wy, life: 6,
        });
      }
    }
  }
  if ((kart.surface === 'sand' || kart.surface === 'dirt') && kartSpeed(kart) > 130
    && Math.random() < dt * 70) {
    state.particles.spawn({
      x: backX, y: backY,
      vx: -kart.vx * 0.35 + (Math.random() - 0.5) * 90,
      vy: -kart.vy * 0.35 + (Math.random() - 0.5) * 90 - 26,
      life: 0.65, size: 6 + Math.random() * 8,
      colour: kart.surface === 'dirt' ? 'rgba(201, 138, 69, 0.8)' : 'rgba(232, 192, 122, 0.85)',
      drag: 1.6,
    });
  }
  if (state.skidMarks.length > 700) {
    state.skidMarks.splice(0, state.skidMarks.length - 700);
  }
}

function handleKartEvents(kart, events) {
  for (const event of events) {
    if (event === 'driftBoost' || event === 'driftBoostStrong') {
      if (kart.isPlayer) {
        audio.boost(event === 'driftBoostStrong');
        toast(event === 'driftBoostStrong' ? 'Super mini turbo!' : 'Mini turbo!', 1.1);
      }
      state.particles.burst(kart.x, kart.y, 14, ['#fde68a', '#fb923c', '#38bdf8'], 190, 0.45, 4.5);
    } else if (event === 'scrape' && kart.isPlayer) {
      audio.scrape();
      state.shake = Math.max(state.shake, 5);
      state.particles.burst(kart.x, kart.y, 8, ['#fde68a', '#d6d3d1'], 160, 0.35, 3.4);
    }
  }
}

function handleItemEvents(events) {
  for (const event of events) {
    if (event.type === 'itemPickup') {
      state.particles.burst(event.x, event.y, 16, ['#fde68a', '#f59e0b', '#fff7e0'], 170, 0.55, 4.6);
      if (event.kart.isPlayer) {
        audio.itemPickup();
        toast(`${ITEMS[event.item].name}!  SPACE to use`, 2.2);
      }
    } else if (event.type === 'coin') {
      state.particles.burst(event.x, event.y, 8, ['#fde68a', '#facc15'], 120, 0.4, 3.6);
      if (event.kart.isPlayer) audio.coin();
    } else if (event.type === 'boostPad') {
      if (event.kart.isPlayer) {
        audio.boost(false);
        toast('Boost pad!', 0.9);
      }
    } else if (event.type === 'itemHit') {
      state.particles.burst(event.x, event.y, 26, ['#fde68a', '#fb7185', '#f8fafc'], 260, 0.65, 5);
      if (event.kart.isPlayer) {
        audio.hit();
        state.shake = Math.max(state.shake, 10);
        toast(`Spun out by ${event.by.driver.name}!`, 2);
      } else if (event.by?.isPlayer) {
        toast(`You spun ${event.kart.driver.name}!`, 2);
        audio.hit();
      }
    } else if (event.type === 'shieldPop') {
      state.particles.burst(event.x, event.y, 22, ['#7dd3fc', '#e0f2fe'], 230, 0.55, 4.4);
      if (event.kart.isPlayer) {
        audio.shieldPop();
        toast('Shield saved you!', 1.8);
      }
    } else if (event.type === 'bombBlast') {
      state.particles.burst(event.x, event.y, 30, ['#fde68a', '#fb923c', '#78350f'], 300, 0.7, 5.4);
    }
  }
}

function useHeldItem(kart) {
  const result = useItem(kart, state.karts, state.hazards);
  if (!result) return;
  if (kart.isPlayer) {
    if (result.type === 'chili') {
      audio.boost(true);
      toast('Turbo Chili!', 1.2);
    } else if (result.type === 'shieldUp') {
      audio.shieldPop();
      toast('Bubble Shield up!', 1.4);
    } else if (result.type === 'bombDrop') {
      toast('Coconut Bomb dropped!', 1.4);
    } else if (result.type === 'fireflyLaunch') {
      audio.firefly();
      toast(result.target ? `Firefly hunting ${result.target.driver.name}!` : 'Firefly away!', 1.6);
    }
  }
}

function aiWantsItem(kart) {
  if (!kart.item || kart.itemAge < kart.driver.itemDelay) return false;
  if (kart.item === 'shield' || kart.item === 'chili') return true;
  if (kart.item === 'firefly') {
    return state.karts.some((other) => other !== kart && other.progress > kart.progress);
  }
  if (kart.item === 'bomb') {
    return state.karts.some((other) => other !== kart
      && kart.progress - other.progress > 2 && kart.progress - other.progress < 30);
  }
  return false;
}

function applySlipstream(dt) {
  for (const kart of state.karts) {
    let drafting = false;
    if (kartSpeed(kart) > 240 && kart.boostTimer <= 0) {
      for (const other of state.karts) {
        if (other === kart) continue;
        const dx = other.x - kart.x;
        const dy = other.y - kart.y;
        const ahead = dx * Math.cos(kart.angle) + dy * Math.sin(kart.angle);
        const sideways = Math.abs(-dx * Math.sin(kart.angle) + dy * Math.cos(kart.angle));
        if (ahead > 44 && ahead < 118 && sideways < 30) {
          drafting = true;
          break;
        }
      }
    }
    kart.slipstreamTimer = drafting ? kart.slipstreamTimer + dt : 0;
    if (kart.slipstreamTimer > 0.85) {
      kart.slipstreamTimer = 0;
      grantBoost(kart, 0.9, 0.75);
      if (kart.isPlayer) {
        audio.boost(false);
        toast('Slipstream boost!', 1.2);
      }
      state.particles.burst(kart.x, kart.y, 12, ['#e0f2fe', '#bae6fd'], 150, 0.4, 4);
    }
  }
}

function checkLapAndFinish(kart) {
  if (kart.lap > kart.prevLap) {
    const lapTime = state.raceTime - kart.lapStartTime;
    if (kart.lapStartTime > 0 && (kart.bestLap === 0 || lapTime < kart.bestLap)) {
      kart.bestLap = lapTime;
    }
    kart.lapStartTime = state.raceTime;
    kart.prevLap = kart.lap;
    kart.takeShortcut = rng() < kart.driver.shortcut;
    kart.shortcutStage = 0;
    if (kart.isPlayer && state.phase === 'racing') {
      if (kart.lap === TOTAL_LAPS) {
        banner('FINAL LAP!', 'Bring it home', 1.8);
        audio.lap(true);
      } else {
        banner(`LAP ${kart.lap}`, '', 1.3);
        audio.lap(false);
      }
    }
  }
  if (!kart.finished && kart.progress >= TOTAL_LAPS * SAMPLE_COUNT) {
    kart.finished = true;
    kart.finishTime = state.raceTime;
    const lapTime = state.raceTime - kart.lapStartTime;
    if (kart.bestLap === 0 || lapTime < kart.bestLap) kart.bestLap = lapTime;
    updateStandings();
    if (kart.isPlayer) {
      state.phase = 'finished';
      state.resultsAt = state.time + 2.4;
      banner('FINISH!', `${ordinal(kart.position)} place`, 2.3);
      audio.fanfare(kart.position === 1);
      state.confettiAt = state.time;
    } else if (state.phase === 'racing') {
      toast(`${kart.driver.name} finished ${ordinal(kart.position)}`, 1.8);
    }
  }
}

function updateRacing(dt) {
  state.raceTime += dt;
  const player = state.player;
  const presses = state.presses;

  if (presses.item || (presses.clicked && pointInRect(presses.clickX, presses.clickY, ITEM_SLOT))) {
    useHeldItem(player);
  }

  const subSteps = 2;
  const step = dt / subSteps;
  for (let s = 0; s < subSteps; s++) {
    for (const kart of state.karts) {
      let control;
      if (kart.isPlayer && !kart.finished) {
        control = input.drivingControl(kart.angle);
      } else {
        control = aiControl(kart, { playerProgress: player.progress, time: state.time });
        if (aiWantsItem(kart)) useHeldItem(kart);
      }
      if (kart.finished) control.throttle = Math.min(control.throttle, 0.55);
      const events = updateKart(kart, control, step, state.raceTime);
      handleKartEvents(kart, events);
    }
    const bumps = collideKarts(state.karts);
    for (const bump of bumps) {
      state.particles.burst(bump.x, bump.y, 7, ['#fde68a', '#d6d3d1'], 140, 0.32, 3.2);
      if (bump.a.isPlayer || bump.b.isPlayer) {
        audio.bump();
        state.shake = Math.max(state.shake, 4);
      }
    }
  }

  applySlipstream(dt);
  handleItemEvents(collectItemBoxes(state.karts, state.boxes, state.raceTime, rng));
  handleItemEvents(collectCoins(state.karts, state.coins));
  handleItemEvents(applyBoostPads(state.karts, state.pads));
  handleItemEvents(updateHazards(state.hazards, state.karts, dt));
  for (const hazard of state.hazards) {
    if (hazard.kind === 'firefly' && Math.random() < dt * 70) {
      state.particles.spawn({
        x: hazard.x, y: hazard.y,
        vx: -hazard.vx * 0.12, vy: -hazard.vy * 0.12,
        life: 0.42, size: 4.4, colour: '#fde68a', drag: 1.5,
      });
    }
  }
  for (const kart of state.karts) {
    exhaustParticles(kart, dt);
    checkLapAndFinish(kart);
  }
  updateStandings();

  const tangent = CENTRELINE[player.sampleIndex];
  const alongTrack = player.vx * tangent.tx + player.vy * tangent.ty;
  state.wrongWay = alongTrack < -70 && kartSpeed(player) > 130 && !player.finished;
}

function updateCountdown(dt) {
  state.countdown -= dt;
  const count = Math.ceil(state.countdown - 0.6);
  if (count !== state.lastCount && count >= 1 && count <= 3) {
    state.lastCount = count;
    banner(String(count), count === 3 ? 'On your marks' : count === 2 ? 'Get set' : 'Ready', 0.85);
    audio.countdownBeep(false);
  }
  const control = input.drivingControl(state.player.angle);
  if (control.throttle > 0 && state.throttleWasOff) {
    state.throttlePressedAt = state.time;
  }
  state.throttleWasOff = control.throttle <= 0;
  if (control.throttle > 0 && Math.random() < dt * 40) {
    exhaustParticles({ ...state.player, boostTimer: 0.4 }, dt);
  }
  if (state.countdown <= 0.6) {
    state.phase = 'racing';
    state.raceTime = 0;
    for (const kart of state.karts) kart.lapStartTime = 0;
    banner('GO!', '', 1.1);
    audio.countdownBeep(true);
    // A launch boost for pressing the throttle right on the lights.
    const launchWindow = state.time - state.throttlePressedAt;
    if (control.throttle > 0 && launchWindow < 0.42) {
      grantBoost(state.player, 1.15, 0.9);
      toast('Perfect launch!', 1.5);
      audio.boost(false);
    } else if (control.throttle > 0) {
      state.player.vx *= 0.4;
      toast('Wheelspin! Time the throttle on GO', 1.8);
    }
    for (const kart of state.karts) {
      if (!kart.isPlayer && rng() < 0.3) grantBoost(kart, 0.7, 0.7);
    }
  }
}

function updateCamera(dt) {
  const player = state.player;
  let targetX;
  let targetY;
  let targetZoom;
  if (state.phase === 'title') {
    const pan = pointAt(Math.sin(state.time * 0.11) * 26 - 6, 0);
    targetX = pan.x + 120;
    targetY = pan.y - 30;
    targetZoom = 1.02;
  } else if (state.phase === 'countdown') {
    const grid = pointAt(-12, 0);
    targetX = grid.x + 120;
    targetY = grid.y - 8;
    targetZoom = 1.05;
  } else {
    targetX = player.x + player.vx * 0.34;
    targetY = player.y + player.vy * 0.34;
    targetZoom = player.boostTimer > 0 ? 0.92 : 1.0;
  }
  const ease = 1 - Math.exp(-dt * (state.phase === 'racing' || state.phase === 'finished' ? 5.2 : 2.2));
  state.camera.x += (targetX - state.camera.x) * ease;
  state.camera.y += (targetY - state.camera.y) * ease;
  state.camera.zoom += (targetZoom - state.camera.zoom) * (1 - Math.exp(-dt * 2.6));
  state.shake = Math.max(0, state.shake - dt * 26);
}

function confettiRain(dt) {
  if (state.phase !== 'finished' || state.player.position > 3) return;
  if (state.time - state.confettiAt < 3.2 && Math.random() < dt * 26) {
    const colours = ['#fbbf24', '#f472b6', '#38bdf8', '#a3e635', '#f8fafc'];
    state.particles.spawn({
      x: state.player.x + (Math.random() - 0.5) * 620,
      y: state.player.y - 320 + Math.random() * 60,
      vx: (Math.random() - 0.5) * 70,
      vy: 60 + Math.random() * 90,
      life: 2.4, size: 9 + Math.random() * 7,
      colour: colours[Math.floor(Math.random() * colours.length)],
      gravity: 130, drag: 0.7, shape: 'rect',
      turn: Math.random() * Math.PI, spin: (Math.random() - 0.5) * 12,
    });
  }
}

function handlePresses() {
  const presses = state.presses;
  if (presses.mute) {
    state.muted = audio.toggleMute();
    toast(state.muted ? 'Sound off' : 'Sound on', 1.1);
  }
  if (state.phase === 'title') {
    if (presses.confirm || (presses.clicked && pointInRect(presses.clickX, presses.clickY, TITLE_BUTTON))) {
      audio.unlock();
      startCountdown();
    }
    return;
  }
  if (presses.pause && (state.phase === 'racing' || state.phase === 'countdown')) {
    state.paused = !state.paused;
  }
  if (presses.restart) {
    audio.unlock();
    startCountdown();
    return;
  }
  if (state.phase === 'finished' && state.time >= state.resultsAt) {
    if (presses.confirm || (presses.clicked && pointInRect(presses.clickX, presses.clickY, RESULTS_BUTTON))) {
      audio.unlock();
      startCountdown();
    }
  }
}

function update(dt) {
  state.presses = input.takePresses();
  handlePresses();
  if (state.paused) return;
  state.time += dt;
  if (state.phase === 'countdown') updateCountdown(dt);
  else if (state.phase === 'racing' || state.phase === 'finished') updateRacing(dt);
  state.particles.update(dt);
  for (let i = state.skidMarks.length - 1; i >= 0; i--) {
    state.skidMarks[i].life -= dt;
    if (state.skidMarks[i].life <= 0) state.skidMarks.splice(i, 1);
  }
  confettiRain(dt);
  updateCamera(dt);
  const speedRatio = clamp(Math.abs(forwardSpeed(state.player)) / 560, 0, 1);
  audio.updateEngine(
    speedRatio,
    state.player.boostTimer > 0,
    state.phase === 'racing' || state.phase === 'countdown',
  );
}

function render() {
  ctx.save();
  if (state.shake > 0) {
    ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
  }
  drawScene(ctx, worldCanvas, state);
  ctx.restore();
  if (state.phase === 'title') {
    drawTitle(ctx, state);
  } else {
    drawHud(ctx, state);
    if (state.phase === 'finished' && state.time >= state.resultsAt) {
      drawResults(ctx, state);
    }
    if (state.paused) drawPaused(ctx);
  }
}

// ---------------------------------------------------------- screenshot staging
// Deterministic scenes for the entry screenshots, rendered by the same
// drawing code as live play: grid launch, a drift past the item lanterns,
// the dirt shortcut under boost, and crossing the line first.

function placeKart(kart, indexFloat, lane, progress, speed) {
  const spot = pointAt(indexFloat, lane);
  kart.x = spot.x;
  kart.y = spot.y;
  kart.angle = spot.angle;
  kart.vx = spot.tx * speed;
  kart.vy = spot.ty * speed;
  kart.sampleIndex = Math.round(((indexFloat % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT);
  kart.progress = progress;
  kart.lap = clamp(1 + Math.floor(Math.max(0, progress) / SAMPLE_COUNT), 1, TOTAL_LAPS);
  kart.prevLap = kart.lap;
  kart.steerVisual = 0;
}

function seedSkidArc(kart, bend) {
  for (let i = 0; i < 26; i++) {
    const back = i * 13;
    const x = kart.x - Math.cos(kart.angle) * back - Math.sin(kart.angle) * bend * i * 0.55;
    const y = kart.y - Math.sin(kart.angle) * back + Math.cos(kart.angle) * bend * i * 0.55;
    state.skidMarks.push({ x1: x, y1: y, x2: x + 9, y2: y + 3, life: 6 });
  }
}

function stageShot(name) {
  resetRace();
  state.time = 12;
  const bySlot = [...state.karts].sort((a, b) => a.slot - b.slot);
  if (name === 'grid') {
    state.phase = 'countdown';
    banner('GO!', '3 laps · 8 karts', 30);
    state.banner.since = state.time - 0.3;
    for (const kart of state.karts) {
      kart.vx = Math.cos(kart.angle) * 150;
      kart.vy = Math.sin(kart.angle) * 150;
    }
    grantBoost(state.player, 1.2, 0.9);
    state.player.item = 'chili';
    state.player.itemAge = 2;
    state.camera = { x: 610, y: 1505, zoom: 1.03 };
    for (const kart of state.karts) exhaustParticles(kart, 0.5);
  } else if (name === 'race') {
    state.phase = 'racing';
    state.raceTime = 36.8;
    const base = SAMPLE_COUNT * 0.2;
    const progressBase = SAMPLE_COUNT + base;
    placeKart(bySlot[0], base + 26, -24, progressBase + 26, 390);
    placeKart(bySlot[1], base + 13, 30, progressBase + 13, 375);
    placeKart(state.player, base, -6, progressBase, 405);
    placeKart(bySlot[3], base - 15, 36, progressBase - 15, 368);
    placeKart(bySlot[5], base - 29, -38, progressBase - 29, 360);
    placeKart(bySlot[6], base - 44, 12, progressBase - 44, 352);
    placeKart(bySlot[7], base - 58, -18, progressBase - 58, 348);
    placeKart(bySlot[2], base + 40, 44, progressBase + 40, 398);
    state.player.drifting = true;
    state.player.driftCharge = 1.7;
    state.player.steerVisual = 0.85;
    state.player.angle += 0.34;
    state.player.item = 'firefly';
    state.player.itemAge = 2;
    state.player.coins = 6;
    bySlot[3].shieldTimer = 8;
    seedSkidArc(state.player, 1);
    for (let i = 0; i < 40; i++) exhaustParticles(state.player, 0.4);
    toast('Item lanterns ahead!', 30);
    state.camera = { x: state.player.x + 90, y: state.player.y - 70, zoom: 1.0 };
  } else if (name === 'shortcut') {
    state.phase = 'racing';
    state.raceTime = 48.2;
    const t = 0.4;
    const px = SHORTCUT.a.x + (SHORTCUT.b.x - SHORTCUT.a.x) * t;
    const py = SHORTCUT.a.y + (SHORTCUT.b.y - SHORTCUT.a.y) * t;
    const cutAngle = Math.atan2(SHORTCUT.b.y - SHORTCUT.a.y, SHORTCUT.b.x - SHORTCUT.a.x);
    const progressBase = SAMPLE_COUNT + SAMPLE_COUNT * 0.9;
    placeKart(bySlot[0], SAMPLE_COUNT * 0.965, -20, SAMPLE_COUNT + SAMPLE_COUNT * 0.965, 392);
    state.player.x = px;
    state.player.y = py;
    state.player.angle = cutAngle;
    state.player.vx = Math.cos(cutAngle) * 520;
    state.player.vy = Math.sin(cutAngle) * 520;
    state.player.progress = progressBase;
    state.player.lap = 2;
    state.player.surface = 'dirt';
    grantBoost(state.player, 1.8, 1);
    state.player.item = 'bomb';
    state.player.itemAge = 2;
    state.player.coins = 8;
    placeKart(bySlot[2], SAMPLE_COUNT * 0.86, 28, SAMPLE_COUNT + SAMPLE_COUNT * 0.86, 366);
    placeKart(bySlot[5], SAMPLE_COUNT * 0.83, -34, SAMPLE_COUNT + SAMPLE_COUNT * 0.83, 358);
    placeKart(bySlot[1], SAMPLE_COUNT * 0.8, 10, SAMPLE_COUNT + SAMPLE_COUNT * 0.8, 350);
    placeKart(bySlot[3], SAMPLE_COUNT * 0.77, -12, SAMPLE_COUNT + SAMPLE_COUNT * 0.77, 344);
    placeKart(bySlot[6], SAMPLE_COUNT * 0.74, 38, SAMPLE_COUNT + SAMPLE_COUNT * 0.74, 338);
    placeKart(bySlot[7], SAMPLE_COUNT * 0.71, -40, SAMPLE_COUNT + SAMPLE_COUNT * 0.71, 332);
    state.hazards.push({
      kind: 'firefly', owner: state.player,
      x: px + Math.cos(cutAngle) * 150, y: py + Math.sin(cutAngle) * 150,
      vx: Math.cos(cutAngle) * 640, vy: Math.sin(cutAngle) * 640,
      age: 1, life: 6, target: bySlot[0],
    });
    state.hazards.push({
      kind: 'bomb', owner: bySlot[2],
      x: px - Math.cos(cutAngle) * 190, y: py - Math.sin(cutAngle) * 190,
      vx: 0, vy: 0, age: 2, life: 18, target: null,
    });
    for (let i = 0; i < 46; i++) exhaustParticles(state.player, 0.4);
    toast('Turbo Chili down the shortcut!', 30);
    state.camera = { x: px + 50, y: py - 40, zoom: 0.98 };
  } else if (name === 'finish') {
    state.phase = 'racing';
    state.raceTime = 72.6;
    const finishProgress = TOTAL_LAPS * SAMPLE_COUNT;
    placeKart(state.player, 17, -10, finishProgress + 17, 470);
    grantBoost(state.player, 1.4, 1);
    state.player.item = 'shield';
    state.player.itemAge = 2;
    state.player.coins = 10;
    state.player.bestLap = 23.4;
    placeKart(bySlot[0], -9, 34, finishProgress - 9, 430);
    placeKart(bySlot[2], -20, -36, finishProgress - 20, 422);
    placeKart(bySlot[5], -33, 18, finishProgress - 33, 414);
    placeKart(bySlot[1], -47, -16, finishProgress - 47, 406);
    placeKart(bySlot[3], -62, 40, finishProgress - 62, 398);
    placeKart(bySlot[6], -78, -30, finishProgress - 78, 390);
    placeKart(bySlot[7], -95, 8, finishProgress - 95, 384);
    banner('FINISH!', '1st place', 30);
    state.banner.since = state.time - 0.35;
    const colours = ['#fbbf24', '#f472b6', '#38bdf8', '#a3e635', '#f8fafc'];
    for (let i = 0; i < 130; i++) {
      state.particles.spawn({
        x: state.player.x + (rng() - 0.5) * 760,
        y: state.player.y - 300 + rng() * 380,
        vx: (rng() - 0.5) * 80,
        vy: 40 + rng() * 110,
        life: 2.6, size: 8 + rng() * 8,
        colour: colours[i % colours.length],
        gravity: 120, drag: 0.7, shape: 'rect',
        turn: rng() * Math.PI, spin: (rng() - 0.5) * 10,
      });
    }
    for (let i = 0; i < 30; i++) exhaustParticles(state.player, 0.4);
    state.camera = { x: 780, y: 1495, zoom: 1.0 };
  }
  updateStandings();
  if (name === 'finish') {
    // The staged crossing reads as first place even before the results.
    state.player.position = 1;
    state.standings = [state.player, ...state.standings.filter((kart) => kart !== state.player)];
    state.standings.forEach((kart, i) => { kart.position = i + 1; });
  }
}

window.addEventListener('pointerdown', () => audio.unlock(), { once: true });
window.addEventListener('keydown', () => audio.unlock(), { once: true });

resetRace();
const shot = params.get('shot');
if (shot) stageShot(shot);
window.__lanternKart = state;

let lastTimestamp = performance.now();
function frame(timestamp) {
  const dt = clamp((timestamp - lastTimestamp) / 1000, 0, 0.05);
  lastTimestamp = timestamp;
  if (shot) {
    // Screenshot scenes hold their pose; only ambient animation advances.
    state.time += dt;
    state.particles.update(dt * 0.35);
  } else {
    update(dt);
  }
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

