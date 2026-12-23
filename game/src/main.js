// Sunset Cove Kart Club — race logic.
//
// Eight karts, three laps around a sunset island. You drive Pip (red);
// seven rivals drive themselves along the racing line, jostle for room,
// grab gift crates and use what they find. Drift with Shift to charge a
// mini-boost, press Space to spend an item, and cross the harbour finish
// line first.
//
// States: title (the grid, waiting) -> countdown -> racing -> finished,
// with pause over the top. ?shot=cover|race|final|results&seed=N freezes
// a deterministic scene for screenshots; ?autopilot=1 lets the AI drive
// Pip too (used by the automated playtest).

import { LAPS, RACERS, ITEMS, ITEM_KEYS, PHYSICS, formatTime } from './config.js';
import { buildTrack, HALF_WIDTH, SAND_WIDTH } from './track.js';
import { makeRng, range } from './random.js';
import { SoundBank } from './audio.js';
import { Renderer } from './render.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7) || 7;
const shotName = params.get('shot');
const autopilot = params.get('autopilot') === '1';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const renderer = new Renderer(canvas);
const sound = new SoundBank();
const track = buildTrack(seed);
const rng = makeRng(seed * 104729 + 5);

const keys = new Set();
let mouse = { x: -1, y: -1, down: false };

const game = {
  state: 'title', // title | countdown | racing | paused | finished
  time: 0, // wall-clock animation time
  raceTime: 0,
  countdown: 0,
  lastCount: 4,
  karts: [],
  crates: [],
  anchors: [],
  particles: [],
  skids: [],
  banner: null, // { text, sub, until }
  message: '',
  finishOrder: [],
  playerBestLap: null,
  playerLapStart: 0,
  resultsAt: 0,
  shot: shotName,
  seed,
  autopilot,
  track,
  muted: false,
  hoverButton: null,
};

function makeKart(def, index) {
  return {
    ...def,
    index,
    isPlayer: index === 0,
    x: 0, y: 0, angle: 0, vx: 0, vy: 0,
    idx: 0, s: 0, lateral: 0, progress: 0, lap: 1,
    position: index + 1,
    item: null, itemRollT: 0,
    boostT: 0, shieldT: 0, spinT: 0, spinDir: 1,
    drifting: false, driftCharge: 0, driftDir: 0,
    offroad: 0, // 0 asphalt, 1 sand, 2 shallows
    finished: false, finishTime: null,
    offset: 0, offsetTarget: 0, offsetT: 0,
    aiItemT: range(rng, 2, 6),
    wobble: range(rng, 0, Math.PI * 2),
    steerVis: 0,
    lapTimes: [],
    lastLapAt: 0,
  };
}

// Grid: two columns behind the finish line, Pip in third slot so there is
// somebody to chase from the first corner.
function placeOnGrid() {
  const order = [2, 3, 0, 4, 1, 5, 6, 7]; // grid slot -> racer index
  game.karts = RACERS.map((def, i) => makeKart(def, i));
  order.forEach((racerIdx, slot) => {
    const kart = game.karts[racerIdx];
    const row = Math.floor(slot / 2);
    const col = slot % 2 === 0 ? -38 : 38;
    const s = -64 - row * 74;
    const p = track.pointAt(s, col);
    kart.x = p.x; kart.y = p.y; kart.angle = p.angle;
    kart.s = s; kart.progress = s; kart.idx = p.idx; kart.lateral = col;
    kart.offset = col * 0.7; kart.offsetTarget = col * 0.7;
  });
  game.crates = [];
  for (const rowS of track.itemRows) {
    for (const lateral of [-46, 0, 46]) {
      const p = track.pointAt(rowS, lateral);
      game.crates.push({ x: p.x, y: p.y, s: rowS, lateral, active: true, respawnT: 0, bob: rng() * 6.28 });
    }
  }
  game.anchors = [];
  game.particles = [];
  game.skids = [];
  game.finishOrder = [];
  game.raceTime = 0;
  game.playerBestLap = null;
  game.playerLapStart = 0;
  updatePositions();
}

function announce(text) {
  statusEl.textContent = text;
  game.message = text;
}

function showBanner(text, sub = '', seconds = 2.2) {
  game.banner = { text, sub, start: game.time, until: game.time + seconds };
}

function startCountdown() {
  placeOnGrid();
  game.state = 'countdown';
  game.countdown = 3.6;
  game.lastCount = 4;
  sound.wake();
  sound.startEngine();
  announce('On the grid at Sunset Cove. Three laps. Get ready.');
}

function toTitle() {
  placeOnGrid();
  game.state = 'title';
  sound.stopEngine();
  announce('Sunset Cove Kart Club. Press Enter or click Start Race.');
}

// ---- items ---------------------------------------------------------------

function rollItem(kart) {
  // The further back you are, the kinder the crate.
  const back = (kart.position - 1) / 7; // 0 leading, 1 last
  const weights = {
    chili: 0.22 + back * 0.34,
    bubble: 0.3 - back * 0.08,
    anchor: 0.3 - back * 0.16,
    gust: 0.18 + back * 0.1,
  };
  let r = rng();
  for (const key of ITEM_KEYS) {
    r -= weights[key];
    if (r <= 0) return key;
  }
  return 'chili';
}

function useItem(kart) {
  if (!kart.item || kart.spinT > 0 || kart.finished) return;
  const item = kart.item;
  kart.item = null;
  if (item === 'chili') {
    kart.boostT = Math.max(kart.boostT, 2.1);
    burst(kart.x, kart.y, '#ff5964', 16, 130);
    if (kart.isPlayer) { sound.boost(); announce('Chili Boost!'); }
  } else if (item === 'bubble') {
    kart.shieldT = 9;
    if (kart.isPlayer) { sound.shieldUp(); announce('Bubble Shield up.'); }
  } else if (item === 'anchor') {
    const bx = kart.x - Math.cos(kart.angle) * 44;
    const by = kart.y - Math.sin(kart.angle) * 44;
    game.anchors.push({ x: bx, y: by, owner: kart.index, life: 22, armT: 0.6 });
    if (kart.isPlayer) { sound.drop(); announce('Anchor dropped behind you.'); }
  } else if (item === 'gust') {
    let target = null;
    let bestGap = 560;
    for (const other of game.karts) {
      if (other === kart || other.finished) continue;
      const gap = other.progress - kart.progress;
      if (gap > 0 && gap < bestGap) { bestGap = gap; target = other; }
    }
    if (target) {
      hitKart(target, kart);
      featherBurst(target.x, target.y);
      if (kart.isPlayer) { sound.gust(); announce(`Seagull Gust whirls ${target.name}!`); }
    } else if (kart.isPlayer) {
      announce('The gulls found nobody ahead.');
    }
  }
}

function hitKart(kart, source) {
  if (kart.shieldT > 0) {
    kart.shieldT = 0;
    burst(kart.x, kart.y, '#7bdff2', 18, 150);
    if (kart.isPlayer) announce('Your bubble popped and saved you!');
    return;
  }
  kart.spinT = 1.25;
  kart.spinDir = rng() < 0.5 ? -1 : 1;
  kart.boostT = 0;
  kart.driftCharge = 0;
  if (kart.isPlayer) { sound.spin(); announce('You spun out!'); }
  else if (source && source.isPlayer) announce(`${kart.name} spun out!`);
}

// ---- particles -----------------------------------------------------------

function burst(x, y, color, count, speed) {
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2;
    const v = range(rng, speed * 0.3, speed);
    game.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: range(rng, 0.35, 0.8), maxLife: 0.8, size: range(rng, 2.5, 5.5),
      color, kind: 'dot', rot: 0, vr: 0,
    });
  }
}

function featherBurst(x, y) {
  for (let i = 0; i < 14; i++) {
    const a = rng() * Math.PI * 2;
    game.particles.push({
      x, y, vx: Math.cos(a) * range(rng, 40, 130), vy: Math.sin(a) * range(rng, 40, 130) - 40,
      life: range(rng, 0.7, 1.3), maxLife: 1.3, size: range(rng, 4, 7),
      color: '#ffffff', kind: 'feather', rot: rng() * 6.28, vr: range(rng, -6, 6),
    });
  }
}

function confetti(x, y, count = 90) {
  const colors = ['#ff5964', '#ffe74c', '#2ec4b6', '#9b5de5', '#ff9f1c', '#7bdff2'];
  for (let i = 0; i < count; i++) {
    game.particles.push({
      x: x + range(rng, -160, 160), y: y + range(rng, -60, 60),
      vx: range(rng, -90, 90), vy: range(rng, -260, -60),
      life: range(rng, 1.6, 3), maxLife: 3, size: range(rng, 4, 8),
      color: colors[i % colors.length], kind: 'confetti',
      rot: rng() * 6.28, vr: range(rng, -9, 9),
    });
  }
}

// ---- driving -------------------------------------------------------------

function playerInput() {
  const up = keys.has('ArrowUp') || keys.has('KeyW');
  const down = keys.has('ArrowDown') || keys.has('KeyS');
  const left = keys.has('ArrowLeft') || keys.has('KeyA');
  const right = keys.has('ArrowRight') || keys.has('KeyD');
  return {
    throttle: up ? 1 : 0,
    brake: down ? 1 : 0,
    steer: (left ? -1 : 0) + (right ? 1 : 0),
    drift: keys.has('ShiftLeft') || keys.has('ShiftRight'),
  };
}

function aiInput(kart, dt) {
  // Wander the racing line, and swing wide to pass whoever is just ahead.
  kart.offsetT -= dt;
  if (kart.offsetT <= 0) {
    kart.offsetT = range(rng, 2.5, 6);
    kart.offsetTarget = range(rng, -46, 46);
  }
  let wantOffset = kart.offsetTarget;
  for (const other of game.karts) {
    if (other === kart) continue;
    const gap = other.progress - kart.progress;
    if (gap > 0 && gap < 95 && Math.abs(other.lateral - kart.lateral) < 44) {
      wantOffset = other.lateral > 0 ? -52 : 52;
    }
  }
  for (const anchor of game.anchors) {
    const dx = anchor.x - kart.x;
    const dy = anchor.y - kart.y;
    const ahead = dx * Math.cos(kart.angle) + dy * Math.sin(kart.angle);
    const side = -dx * Math.sin(kart.angle) + dy * Math.cos(kart.angle);
    if (ahead > 0 && ahead < 150 && Math.abs(side) < 40) wantOffset = side > 0 ? -56 : 56;
  }
  kart.offset += (wantOffset - kart.offset) * Math.min(1, dt * 1.6);

  const speed = Math.hypot(kart.vx, kart.vy);
  const look = 105 + speed * 0.42;
  const target = track.pointAt(kart.s + look, kart.offset);
  let diff = Math.atan2(target.y - kart.y, target.x - kart.x) - kart.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));

  // Slow for the sharpest bend coming up; skill and a gentle rubber band
  // (never enough to feel rigged) set each rival's pace.
  const bend = track.bendAhead(kart.s, 300);
  let pace = kart.skill * (1 - Math.min(0.42, bend * 1.15));
  if (!kart.isPlayer) {
    const player = game.karts[0];
    const gap = player.progress - kart.progress;
    pace *= 1 + Math.max(-0.035, Math.min(0.05, gap / 9000));
  }
  const targetSpeed = PHYSICS.maxSpeed * pace * (kart.boostT > 0 ? 1.3 : 1);
  const fwd = kart.vx * Math.cos(kart.angle) + kart.vy * Math.sin(kart.angle);
  return {
    throttle: fwd < targetSpeed ? 1 : 0,
    brake: fwd > targetSpeed + 46 ? 1 : 0,
    steer,
    drift: Math.abs(diff) > 0.62 && speed > 300,
  };
}

function driveKart(kart, input, dt) {
  const cos = Math.cos(kart.angle);
  const sin = Math.sin(kart.angle);
  let fwd = kart.vx * cos + kart.vy * sin;
  let lat = -kart.vx * sin + kart.vy * cos;

  const near = track.nearest(kart.x, kart.y, kart.idx);
  kart.idx = near.idx;
  kart.lateral = near.lateral;
  const dist = Math.abs(near.lateral);
  kart.offroad = dist <= HALF_WIDTH ? 0 : dist <= HALF_WIDTH + SAND_WIDTH ? 1 : 2;

  // Steering only bites while rolling; drifting turns harder and slides.
  const wasDrifting = kart.drifting;
  kart.drifting = input.drift && Math.abs(input.steer) > 0.15 && fwd > 190 && kart.spinT <= 0;
  if (kart.drifting) {
    if (!wasDrifting) kart.driftDir = Math.sign(input.steer);
    kart.driftCharge += dt;
    if (kart.isPlayer && Math.random() < 0.7) {
      const tier = kart.driftCharge > 1.35 ? '#7bdff2' : kart.driftCharge > 0.6 ? '#ffe74c' : '#ffb703';
      game.particles.push({
        x: kart.x - cos * 18 + range(rng, -8, 8), y: kart.y - sin * 18 + range(rng, -8, 8),
        vx: -kart.vx * 0.15 + range(rng, -30, 30), vy: -kart.vy * 0.15 + range(rng, -30, 30),
        life: 0.32, maxLife: 0.32, size: range(rng, 2, 4.5), color: tier, kind: 'dot', rot: 0, vr: 0,
      });
    }
  } else if (wasDrifting) {
    if (kart.driftCharge > 1.35) kart.boostT = Math.max(kart.boostT, 1.15);
    else if (kart.driftCharge > 0.6) kart.boostT = Math.max(kart.boostT, 0.65);
    if (kart.isPlayer && kart.driftCharge > 0.6) sound.boost();
    kart.driftCharge = 0;
  }

  if (kart.spinT > 0) {
    kart.spinT -= dt;
    kart.angle += kart.spinDir * 9.5 * dt * Math.min(1, kart.spinT + 0.25);
    fwd *= Math.exp(-2.6 * dt);
    lat *= Math.exp(-2.6 * dt);
  } else {
    const turn = kart.drifting ? PHYSICS.driftTurnRate : PHYSICS.turnRate;
    const bite = Math.max(-1, Math.min(1, fwd / 210));
    kart.angle += input.steer * turn * bite * dt * (kart.drifting ? 1 : 1);
    kart.steerVis += (input.steer - kart.steerVis) * Math.min(1, dt * 10);

    let maxSpeed = kart.boostT > 0 ? PHYSICS.boostSpeed : PHYSICS.maxSpeed;
    if (kart.offroad === 1) maxSpeed = Math.min(maxSpeed, 252);
    if (kart.offroad === 2) maxSpeed = Math.min(maxSpeed, 138);

    if (input.throttle) {
      const falloff = Math.max(0, 1 - fwd / maxSpeed);
      fwd += PHYSICS.accel * (0.25 + 0.75 * falloff) * dt * (kart.boostT > 0 ? 1.35 : 1);
    }
    if (input.brake) {
      if (fwd > 12) fwd -= PHYSICS.brake * dt;
      else fwd = Math.max(-PHYSICS.reverseSpeed, fwd - PHYSICS.accel * 0.55 * dt);
    }
    if (kart.boostT > 0 && fwd < PHYSICS.boostSpeed) fwd += 330 * dt;
  }

  // Rolling drag and grip: kill sideways slide fast, unless drifting.
  fwd *= Math.exp(-(kart.offroad === 2 ? 1.5 : kart.offroad === 1 ? 0.62 : 0.16) * dt);
  const grip = kart.drifting ? PHYSICS.driftGrip : PHYSICS.grip;
  lat *= Math.exp(-grip * dt);

  const ncos = Math.cos(kart.angle);
  const nsin = Math.sin(kart.angle);
  kart.vx = ncos * fwd - nsin * lat;
  kart.vy = nsin * fwd + ncos * lat;
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;

  if (kart.boostT > 0) {
    kart.boostT -= dt;
    if (Math.random() < 0.85) {
      game.particles.push({
        x: kart.x - ncos * 26, y: kart.y - nsin * 26,
        vx: -ncos * range(rng, 60, 150) + range(rng, -24, 24),
        vy: -nsin * range(rng, 60, 150) + range(rng, -24, 24),
        life: range(rng, 0.22, 0.45), maxLife: 0.45, size: range(rng, 4, 9),
        color: rng() < 0.5 ? '#ff9f1c' : '#ffe74c', kind: 'flame', rot: 0, vr: 0,
      });
    }
  }
  if (kart.shieldT > 0) kart.shieldT -= dt;
  if (kart.offroad === 2 && Math.abs(fwd) > 60 && Math.random() < 0.4) {
    game.particles.push({
      x: kart.x + range(rng, -14, 14), y: kart.y + range(rng, -14, 14),
      vx: range(rng, -40, 40), vy: range(rng, -40, 40),
      life: 0.5, maxLife: 0.5, size: range(rng, 3, 6), color: '#caf0f8', kind: 'dot', rot: 0, vr: 0,
    });
    if (kart.isPlayer && Math.random() < 0.1) sound.splash();
  }
  if ((kart.drifting || Math.abs(lat) > 150) && Math.abs(fwd) > 120) {
    game.skids.push({ x: kart.x - ncos * 12, y: kart.y - nsin * 12, angle: kart.angle, life: 5 });
    if (game.skids.length > 900) game.skids.splice(0, game.skids.length - 900);
  }

  // Progress: unwrap arc length so laps accumulate past the line.
  const after = track.nearest(kart.x, kart.y, kart.idx);
  kart.idx = after.idx;
  let ds = after.s - kart.s;
  if (ds > track.length / 2) ds -= track.length;
  if (ds < -track.length / 2) ds += track.length;
  kart.s = after.s;
  kart.progress += ds;
  const newLap = Math.floor(kart.progress / track.length) + 1;
  if (newLap > kart.lap && !kart.finished) {
    kart.lap = newLap;
    onLapCrossed(kart);
  }
}

function onLapCrossed(kart) {
  if (kart.lap > LAPS) {
    kart.finished = true;
    kart.finishTime = game.raceTime;
    game.finishOrder.push(kart);
    if (kart.isPlayer) onPlayerFinished();
    return;
  }
  if (kart.isPlayer) {
    const lapTime = game.raceTime - game.playerLapStart;
    if (game.playerLapStart > 0) {
      kart.lapTimes.push(lapTime);
      if (!game.playerBestLap || lapTime < game.playerBestLap) game.playerBestLap = lapTime;
    }
    game.playerLapStart = game.raceTime;
    if (kart.lap === LAPS) {
      showBanner('FINAL LAP!', 'One more time around the cove');
      sound.lap(true);
      announce('Final lap!');
    } else {
      showBanner(`LAP ${kart.lap} / ${LAPS}`, lapTime > 0 && game.raceTime > 5 ? `Last lap ${formatTime(lapTime)}` : '');
      sound.lap(false);
      announce(`Lap ${kart.lap} of ${LAPS}.`);
    }
  }
}

function onPlayerFinished() {
  const player = game.karts[0];
  // Project the rivals' finish times from their remaining distance so the
  // results table is complete the moment you cross.
  for (const kart of game.karts) {
    if (kart.finished) continue;
    const remaining = LAPS * track.length - kart.progress;
    const pace = Math.max(240, Math.hypot(kart.vx, kart.vy));
    kart.finishTime = game.raceTime + remaining / pace;
    kart.finished = true;
    game.finishOrder.push(kart);
  }
  game.finishOrder.sort((a, b) => a.finishTime - b.finishTime);
  game.state = 'finished';
  game.resultsAt = game.time;
  const place = game.finishOrder.indexOf(player) + 1;
  player.position = place;
  confetti(player.x, player.y, 130);
  sound.fanfare();
  showBanner(place === 1 ? 'YOU WIN!' : `FINISHED ${['', '1st', '2nd', '3rd'][place] || place + 'th'}`, `Time ${formatTime(player.finishTime)}`, 3.4);
  announce(`Finished ${place} of 8 in ${formatTime(player.finishTime)}.`);
}

function updatePositions() {
  const sorted = [...game.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  sorted.forEach((kart, i) => { kart.position = i + 1; });
  game.standings = sorted;
}

function collideKarts() {
  for (let i = 0; i < game.karts.length; i++) {
    for (let j = i + 1; j < game.karts.length; j++) {
      const a = game.karts[i];
      const b = game.karts[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      const min = PHYSICS.kartRadius * 2;
      if (d2 > min * min || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const push = (min - d) / 2;
      const nx = dx / d;
      const ny = dy / d;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        const impulse = -rel * 0.62;
        a.vx -= nx * impulse; a.vy -= ny * impulse;
        b.vx += nx * impulse; b.vy += ny * impulse;
        if ((a.isPlayer || b.isPlayer) && rel < -70) sound.bump();
      }
    }
  }
}

function updatePickups(dt) {
  for (const crate of game.crates) {
    if (!crate.active) {
      crate.respawnT -= dt;
      if (crate.respawnT <= 0) crate.active = true;
      continue;
    }
    for (const kart of game.karts) {
      if (kart.item || kart.itemRollT > 0 || kart.finished) continue;
      const dx = kart.x - crate.x;
      const dy = kart.y - crate.y;
      if (dx * dx + dy * dy < 40 * 40) {
        crate.active = false;
        crate.respawnT = 6;
        kart.itemRollT = 0.85;
        kart.pendingItem = rollItem(kart);
        burst(crate.x, crate.y, '#ffe74c', 12, 110);
        if (kart.isPlayer) { sound.pickup(); sound.itemRoll(); }
        break;
      }
    }
  }
  for (const kart of game.karts) {
    if (kart.itemRollT > 0) {
      kart.itemRollT -= dt;
      if (kart.itemRollT <= 0) {
        kart.item = kart.pendingItem;
        if (kart.isPlayer) announce(`You got the ${ITEMS[kart.item].name}. Press Space to use it.`);
      }
    }
    if (!kart.isPlayer && kart.item && game.state === 'racing') {
      kart.aiItemT -= dt;
      if (kart.aiItemT <= 0) {
        kart.aiItemT = range(rng, 2.5, 6.5);
        useItem(kart);
      }
    }
  }
  for (let i = game.anchors.length - 1; i >= 0; i--) {
    const anchor = game.anchors[i];
    anchor.life -= dt;
    if (anchor.armT > 0) anchor.armT -= dt;
    if (anchor.life <= 0) { game.anchors.splice(i, 1); continue; }
    if (anchor.armT > 0) continue;
    for (const kart of game.karts) {
      if (kart.index === anchor.owner || kart.finished) continue;
      const dx = kart.x - anchor.x;
      const dy = kart.y - anchor.y;
      if (dx * dx + dy * dy < 34 * 34) {
        game.anchors.splice(i, 1);
        hitKart(kart, game.karts[anchor.owner]);
        burst(anchor.x, anchor.y, '#8d99ae', 14, 120);
        break;
      }
    }
  }
}

function stepRace(dt) {
  game.raceTime += dt;
  for (const kart of game.karts) {
    const input = kart.isPlayer && !autopilot && game.state === 'racing'
      ? playerInput()
      : aiInput(kart, dt);
    driveKart(kart, input, dt);
  }
  collideKarts();
  updatePickups(dt);
  updatePositions();
}

function stepParticles(dt) {
  for (let i = game.particles.length - 1; i >= 0; i--) {
    const p = game.particles[i];
    p.life -= dt;
    if (p.life <= 0) { game.particles.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === 'confetti') {
      p.vy += 190 * dt;
      p.vx *= Math.exp(-1.4 * dt);
      p.rot += p.vr * dt;
    } else if (p.kind === 'feather') {
      p.vy += 130 * dt;
      p.vx *= Math.exp(-2 * dt);
      p.rot += p.vr * dt;
    } else {
      p.vx *= Math.exp(-2.4 * dt);
      p.vy *= Math.exp(-2.4 * dt);
    }
  }
  for (let i = game.skids.length - 1; i >= 0; i--) {
    game.skids[i].life -= dt;
    if (game.skids[i].life <= 0) game.skids.splice(i, 1);
  }
}

// ---- shot scenes ---------------------------------------------------------
// Deterministic frozen scenes for screenshots: karts placed by arc length,
// HUD filled in, particles pre-scattered. Physics does not run.

function placeKart(kart, s, lateral, speed) {
  const p = track.pointAt(s, lateral);
  kart.x = p.x; kart.y = p.y; kart.angle = p.angle;
  kart.vx = Math.cos(p.angle) * speed;
  kart.vy = Math.sin(p.angle) * speed;
  kart.idx = p.idx; kart.lateral = lateral;
  kart.s = ((s % track.length) + track.length) % track.length;
  kart.progress = s;
  kart.lap = Math.min(LAPS, Math.floor(Math.max(0, s) / track.length) + 1);
}

function setupShot(name) {
  placeOnGrid();
  game.time = 12.4;
  const L = track.length;
  if (name === 'cover') {
    game.state = 'title';
    game.karts[0].item = null;
  } else if (name === 'race') {
    game.state = 'racing';
    game.raceTime = 26.4;
    game.playerLapStart = 17.9;
    game.playerBestLap = 17.9;
    // Lap 2, diving into the palm-grove bend just past a crate row,
    // chili boost lit, rivals ahead and behind.
    const base = L + L * 0.468;
    placeKart(game.karts[3], base + 275, -30, 430); // Cleo ahead
    placeKart(game.karts[1], base + 140, 34, 415); // Marina ahead
    placeKart(game.karts[0], base, -8, 520); // Pip boosting
    game.karts[0].boostT = 1.6;
    game.karts[0].item = 'bubble';
    placeKart(game.karts[2], base - 175, 28, 405);
    placeKart(game.karts[5], base - 315, -36, 398);
    placeKart(game.karts[4], base - 470, 12, 390);
    placeKart(game.karts[7], base - 640, -20, 380);
    placeKart(game.karts[6], base - 820, 30, 372);
    game.karts[1].shieldT = 5;
    // An anchor waiting on the racing line behind.
    const ap = track.pointAt(base - 395, -6);
    game.anchors.push({ x: ap.x, y: ap.y, owner: 2, life: 18, armT: 0 });
    for (let i = 0; i < 26; i++) {
      const p = game.karts[0];
      game.particles.push({
        x: p.x - Math.cos(p.angle) * range(rng, 26, 120) + range(rng, -16, 16),
        y: p.y - Math.sin(p.angle) * range(rng, 26, 120) + range(rng, -16, 16),
        vx: 0, vy: 0, life: 0.4, maxLife: 0.45, size: range(rng, 4, 10),
        color: i % 2 ? '#ff9f1c' : '#ffe74c', kind: 'flame', rot: 0, vr: 0,
      });
    }
    updatePositions();
  } else if (name === 'final') {
    game.state = 'racing';
    game.raceTime = 50.4;
    game.playerLapStart = 34.5;
    game.playerBestLap = 16.6;
    // Final lap, Pip leading Marina into the harbour straight with the
    // chequered line in sight and a chili boost burning.
    const base = 3 * L - 175;
    placeKart(game.karts[0], base, -14, 545);
    game.karts[0].boostT = 1.4;
    game.karts[0].lap = 3;
    placeKart(game.karts[1], base - 150, 30, 440);
    placeKart(game.karts[3], base - 265, -34, 432);
    placeKart(game.karts[2], base - 420, 18, 418);
    placeKart(game.karts[5], base - 560, -26, 405);
    placeKart(game.karts[4], base - 720, 36, 396);
    placeKart(game.karts[7], base - 900, -12, 388);
    placeKart(game.karts[6], base - 1080, 24, 380);
    for (const kart of game.karts) kart.lap = 3;
    game.banner = { text: 'FINAL LAP!', sub: 'Bring it home, Pip', start: game.time - 0.6, until: game.time + 99 };
    for (let i = 0; i < 22; i++) {
      const p = game.karts[0];
      game.particles.push({
        x: p.x - Math.cos(p.angle) * range(rng, 26, 105) + range(rng, -14, 14),
        y: p.y - Math.sin(p.angle) * range(rng, 26, 105) + range(rng, -14, 14),
        vx: 0, vy: 0, life: 0.4, maxLife: 0.45, size: range(rng, 4, 10),
        color: i % 2 ? '#ff9f1c' : '#ffe74c', kind: 'flame', rot: 0, vr: 0,
      });
    }
    updatePositions();
  } else if (name === 'results') {
    game.state = 'finished';
    game.raceTime = 51.7;
    game.resultsAt = game.time - 2;
    game.playerBestLap = 16.9;
    const times = [51.7, 53.2, 54.9, 57.4, 59.8, 62.1, 64.6, 67.3];
    const order = [0, 1, 3, 2, 5, 4, 7, 6];
    order.forEach((racerIdx, place) => {
      const kart = game.karts[racerIdx];
      kart.finished = true;
      kart.finishTime = times[place];
      kart.lap = 3;
      placeKart(kart, 3 * L + 130 - place * 58, place % 2 ? 34 : -34, 120);
      kart.progress = 3 * L + 130 - place * 58;
    });
    game.finishOrder = order.map((i) => game.karts[i]);
    game.karts[0].lapTimes = [17.9, 16.9, 16.9];
    confetti(game.karts[0].x, game.karts[0].y, 110);
    for (const p of game.particles) { p.life = range(rng, 1.2, 2.6); p.y += range(rng, -130, 30); }
    updatePositions();
  }
  renderer.snapCamera(game);
}

// ---- input ---------------------------------------------------------------

const BUTTON_ACTIONS = {
  start: () => { sound.wake(); sound.click(); startCountdown(); },
  restart: () => { sound.wake(); sound.click(); startCountdown(); },
  again: () => { sound.wake(); sound.click(); startCountdown(); },
  title: () => { sound.click(); toTitle(); },
  pause: () => togglePause(),
  mute: () => toggleMute(),
  item: () => { sound.wake(); useItem(game.karts[0]); },
};

function togglePause() {
  if (game.state === 'racing' || game.state === 'countdown') {
    game.pausedFrom = game.state;
    game.state = 'paused';
    announce('Paused.');
  } else if (game.state === 'paused') {
    game.state = game.pausedFrom || 'racing';
    announce('Racing again.');
  }
}

function toggleMute() {
  game.muted = !game.muted;
  sound.wake();
  sound.setMuted(game.muted);
  announce(game.muted ? 'Sound off.' : 'Sound on.');
}

window.addEventListener('keydown', (event) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
  if (event.repeat) return;
  keys.add(event.code);
  sound.wake();
  if (event.code === 'Space' && game.state === 'racing') useItem(game.karts[0]);
  if (event.code === 'Enter') {
    if (game.state === 'title' || game.state === 'finished') startCountdown();
  }
  if (event.code === 'KeyR' && game.state !== 'title') startCountdown();
  if (event.code === 'KeyP' || event.code === 'Escape') togglePause();
  if (event.code === 'KeyM') toggleMute();
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());

canvas.addEventListener('pointermove', (event) => {
  mouse.x = event.clientX;
  mouse.y = event.clientY;
});
canvas.addEventListener('pointerdown', (event) => {
  mouse.x = event.clientX;
  mouse.y = event.clientY;
  mouse.down = true;
  sound.wake();
  const button = renderer.buttonAt(game, mouse.x, mouse.y);
  if (button && BUTTON_ACTIONS[button]) BUTTON_ACTIONS[button]();
});
window.addEventListener('pointerup', () => { mouse.down = false; });

// ---- main loop -----------------------------------------------------------

let lastNow = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - lastNow) / 1000);
  lastNow = now;
  if (shotName) {
    renderer.draw(game, mouse);
    return;
  }
  game.time += dt;
  if (game.state === 'countdown') {
    game.countdown -= dt;
    const count = Math.ceil(game.countdown - 0.6);
    if (count !== game.lastCount && count >= 0) {
      game.lastCount = count;
      sound.countBeep(count === 0);
      if (count === 0) {
        game.state = 'racing';
        game.playerLapStart = 0;
        showBanner('GO!', '', 0.9);
        announce('Go! Three laps around Sunset Cove.');
      }
    }
    // Engines rev on the grid; karts stay put until GO.
    const rev = keys.has('ArrowUp') || keys.has('KeyW') ? 0.55 : 0.18;
    sound.updateEngine(rev, false, true);
  } else if (game.state === 'racing' || game.state === 'finished') {
    const steps = 2;
    for (let i = 0; i < steps; i++) stepRace(dt / steps);
    stepParticles(dt);
    const player = game.karts[0];
    const speed = Math.hypot(player.vx, player.vy);
    sound.startEngine();
    sound.updateEngine(Math.min(1, speed / PHYSICS.boostSpeed), player.boostT > 0, true);
    if (game.state === 'finished' && game.time - game.resultsAt > 14) sound.stopEngine();
  } else if (game.state === 'title') {
    stepParticles(dt);
  }
  renderer.draw(game, mouse);
}

function resize() {
  renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
}
window.addEventListener('resize', resize);
resize();

if (shotName) setupShot(shotName);
else toTitle();
requestAnimationFrame(frame);

// A small handle for the automated playtest (and curious consoles).
window.__game = {
  game,
  track,
  start: startCountdown,
  toTitle,
  useItem: () => useItem(game.karts[0]),
  press: (code, down = true) => { if (down) keys.add(code); else keys.delete(code); },
  // Fast-forward the simulation without rendering (playtest only).
  simulate(seconds) {
    const step = 1 / 60;
    for (let t = 0; t < seconds; t += step) {
      game.time += step;
      if (game.state === 'countdown') {
        game.countdown -= step;
        if (game.countdown <= 0.6) { game.state = 'racing'; game.playerLapStart = 0; }
      } else if (game.state === 'racing' || game.state === 'finished') {
        stepRace(step);
        stepParticles(step);
      }
    }
    updatePositions();
    return this.snapshot();
  },
  snapshot() {
    const player = game.karts[0];
    return {
      state: game.state,
      raceTime: game.raceTime,
      player: {
        x: player.x, y: player.y, lap: player.lap, position: player.position,
        progress: player.progress, item: player.item, speed: Math.hypot(player.vx, player.vy),
        finished: player.finished, finishTime: player.finishTime,
      },
      standings: game.standings.map((k) => `${k.position}:${k.name}:lap${k.lap}`),
      cratesActive: game.crates.filter((c) => c.active).length,
    };
  },
};
