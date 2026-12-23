// Painting Sunset Cove: a top-down island at golden hour. Water, sand,
// asphalt, palms and karts are all drawn on canvas each frame — no image
// files. The camera follows Pip, easing out on the grid and the results
// so the whole field stays in frame where it matters.

import { LAPS, ITEMS, formatTime, ordinal } from './config.js';
import { HALF_WIDTH, SAND_WIDTH } from './track.js';

const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';
const INK = '#fff8ec';
const PANEL = 'rgba(13, 34, 48, 0.78)';
const PANEL_EDGE = 'rgba(255, 248, 236, 0.22)';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Small deterministic hash for sparkles and asphalt speckle.
function hash(n) {
  let x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.w = 1280;
    this.h = 720;
    this.dpr = 1;
    this.cam = { x: 0, y: 0, zoom: 0.6 };
    this.buttons = [];
  }

  resize(w, h, dpr) {
    this.w = w;
    this.h = h;
    this.dpr = Math.min(2, dpr || 1);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
  }

  ui() {
    return Math.max(0.72, Math.min(1.25, Math.min(this.w / 1280, this.h / 720)));
  }

  buttonAt(game, x, y) {
    for (const b of this.buttons) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.id;
    }
    return null;
  }

  cameraTarget(game) {
    const track = game.track;
    const player = game.karts[0];
    if (game.state === 'title') {
      const p = track.pointAt(60);
      return { x: p.x - 390, y: p.y - 55, zoom: Math.min(this.w / 1760, this.h / 990) };
    }
    if (game.state === 'countdown') {
      const p = track.pointAt(-30);
      return { x: p.x - 60, y: p.y - 60, zoom: Math.min(this.w / 2050, this.h / 1150) };
    }
    if (game.state === 'finished') {
      return {
        x: player.x - 365, y: player.y - 40,
        zoom: Math.min(this.w / 1980, this.h / 1120),
      };
    }
    const lead = 0.42;
    return {
      x: player.x + player.vx * lead,
      y: player.y + player.vy * lead,
      zoom: Math.max(0.52, Math.min(0.92, Math.min(this.w, this.h) / 940)),
    };
  }

  snapCamera(game) {
    this.cam = { ...this.cameraTarget(game) };
  }

  draw(game, mouse) {
    const ctx = this.ctx;
    this.buttons = [];
    const target = this.cameraTarget(game);
    if (game.shot) this.cam = target;
    else {
      const k = game.state === 'title' ? 0.045 : 0.085;
      this.cam.x += (target.x - this.cam.x) * k;
      this.cam.y += (target.y - this.cam.y) * k;
      this.cam.zoom += (target.zoom - this.cam.zoom) * 0.05;
    }
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawWater(game);
    ctx.save();
    ctx.translate(this.w / 2, this.h / 2);
    ctx.scale(this.cam.zoom, this.cam.zoom);
    ctx.translate(-this.cam.x, -this.cam.y);
    this.drawIsland(game);
    this.drawTrack(game);
    this.drawCratesAndAnchors(game);
    this.drawSkids(game);
    const sorted = [...game.karts].sort((a, b) => a.y - b.y);
    for (const kart of sorted) this.drawKart(game, kart);
    this.drawParticles(game);
    ctx.restore();
    this.drawSunsetWash(game);
    this.drawHud(game, mouse);
  }

  // ---- scenery -----------------------------------------------------------

  drawWater(game) {
    const ctx = this.ctx;
    const grad = ctx.createLinearGradient(0, 0, this.w * 0.3, this.h);
    grad.addColorStop(0, '#1d6f8e');
    grad.addColorStop(0.55, '#155e7d');
    grad.addColorStop(1, '#0e4763');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.w, this.h);
    // Sunset glitter on the water: a field of twinkling flecks.
    const t = game.time;
    ctx.save();
    ctx.translate(this.w / 2, this.h / 2);
    ctx.scale(this.cam.zoom, this.cam.zoom);
    ctx.translate(-this.cam.x, -this.cam.y);
    const view = {
      x0: this.cam.x - this.w / this.cam.zoom / 2 - 80,
      x1: this.cam.x + this.w / this.cam.zoom / 2 + 80,
      y0: this.cam.y - this.h / this.cam.zoom / 2 - 80,
      y1: this.cam.y + this.h / this.cam.zoom / 2 + 80,
    };
    const step = 130;
    for (let gx = Math.floor(view.x0 / step); gx * step < view.x1; gx++) {
      for (let gy = Math.floor(view.y0 / step); gy * step < view.y1; gy++) {
        const seedN = gx * 374761 + gy * 668265;
        const x = gx * step + hash(seedN) * step;
        const y = gy * step + hash(seedN + 7) * step;
        const tw = 0.5 + 0.5 * Math.sin(t * 1.7 + hash(seedN + 13) * 6.28);
        ctx.globalAlpha = 0.05 + tw * 0.16;
        ctx.fillStyle = hash(seedN + 21) > 0.72 ? '#ffd9a0' : '#bfeaf5';
        const len = 14 + hash(seedN + 3) * 30;
        rr(ctx, x - len / 2, y, len, 3.2, 1.6);
        ctx.fill();
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  centrelinePath(game, lateral = 0) {
    const ctx = this.ctx;
    const samples = game.track.samples;
    ctx.beginPath();
    for (let i = 0; i < samples.length; i += 2) {
      const p = samples[i];
      const x = p.x + p.nx * lateral;
      const y = p.y + p.ny * lateral;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  drawIsland(game) {
    const ctx = this.ctx;
    // Grass interior.
    const grad = ctx.createRadialGradient(-100, -60, 200, -100, -60, 1500);
    grad.addColorStop(0, '#57b06a');
    grad.addColorStop(0.7, '#3d9957');
    grad.addColorStop(1, '#2f7f4a');
    this.centrelinePath(game, 0);
    ctx.fillStyle = grad;
    ctx.fill();
    // Foam lapping the sand, then the sand shoulder itself.
    ctx.lineJoin = 'round';
    for (const [extra, style] of [
      [SAND_WIDTH + 34, 'rgba(255,255,255,0.20)'],
      [SAND_WIDTH + 16, 'rgba(255,255,255,0.35)'],
    ]) {
      this.centrelinePath(game, 0);
      ctx.strokeStyle = style;
      ctx.lineWidth = (HALF_WIDTH + extra) * 2;
      ctx.stroke();
    }
    this.centrelinePath(game, 0);
    ctx.strokeStyle = '#f0d18c';
    ctx.lineWidth = (HALF_WIDTH + SAND_WIDTH) * 2;
    ctx.stroke();
    this.centrelinePath(game, 0);
    ctx.strokeStyle = 'rgba(214, 178, 106, 0.55)';
    ctx.lineWidth = (HALF_WIDTH + SAND_WIDTH - 26) * 2;
    ctx.stroke();
    // Decorations, far shore first.
    const decor = [...game.track.decor].sort((a, b) => a.y - b.y);
    for (const item of decor) this.drawDecor(game, item);
  }

  drawDecor(game, item) {
    const ctx = this.ctx;
    const t = game.time;
    ctx.save();
    ctx.translate(item.x, item.y);
    if (item.kind === 'palm') {
      ctx.fillStyle = 'rgba(30,60,40,0.25)';
      ctx.beginPath();
      ctx.ellipse(10, 12, item.r * 0.95, item.r * 0.5, 0.4, 0, 6.29);
      ctx.fill();
      ctx.strokeStyle = '#8a6642';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 6);
      ctx.quadraticCurveTo(6, -item.r * 0.4, 12, -item.r * 0.72);
      ctx.stroke();
      const sway = Math.sin(t * 1.1 + item.sway) * 0.05;
      for (let i = 0; i < 7; i++) {
        const a = item.rot + (i / 7) * Math.PI * 2 + sway;
        const ex = 12 + Math.cos(a) * item.r;
        const ey = -item.r * 0.72 + Math.sin(a) * item.r * 0.62 + item.r * 0.24;
        ctx.strokeStyle = i % 2 ? '#2e8b57' : '#37a866';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(12, -item.r * 0.72);
        ctx.quadraticCurveTo(
          12 + Math.cos(a) * item.r * 0.6,
          -item.r * 0.72 + Math.sin(a) * item.r * 0.42 - item.r * 0.16,
          ex, ey,
        );
        ctx.stroke();
      }
      ctx.fillStyle = '#6d4c2f';
      for (const [dx, dy] of [[6, -item.r * 0.66], [17, -item.r * 0.6]]) {
        ctx.beginPath();
        ctx.arc(dx, dy, 5, 0, 6.29);
        ctx.fill();
      }
    } else if (item.kind === 'umbrella') {
      const colors = ['#ff5964', '#ffb703', '#2ec4b6', '#f15bb5', '#4361ee'];
      ctx.fillStyle = 'rgba(30,60,40,0.22)';
      ctx.beginPath();
      ctx.ellipse(8, 10, item.r, item.r * 0.55, 0.3, 0, 6.29);
      ctx.fill();
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 ? '#fff8ec' : colors[item.hue % colors.length];
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, item.r, item.rot + (i / 8) * 6.283, item.rot + ((i + 1) / 8) * 6.283);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#8a6642';
      ctx.beginPath();
      ctx.arc(0, 0, 3.4, 0, 6.29);
      ctx.fill();
    } else if (item.kind === 'rock') {
      ctx.fillStyle = 'rgba(30,60,40,0.22)';
      ctx.beginPath();
      ctx.ellipse(6, 8, item.r, item.r * 0.55, 0.2, 0, 6.29);
      ctx.fill();
      ctx.fillStyle = '#8d99ae';
      ctx.beginPath();
      for (let i = 0; i < 7; i++) {
        const a = item.rot + (i / 7) * 6.283;
        const r = item.r * (0.72 + hash(item.x + i * 9) * 0.4);
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r * 0.78;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.beginPath();
      ctx.ellipse(-item.r * 0.25, -item.r * 0.3, item.r * 0.42, item.r * 0.22, -0.5, 0, 6.29);
      ctx.fill();
    } else if (item.kind === 'buoy') {
      const bob = Math.sin(t * 1.8 + item.sway) * 3;
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, bob + 4, item.r * 1.7, item.r * 0.8, 0, 0, 6.29);
      ctx.stroke();
      ctx.fillStyle = '#ff5964';
      ctx.beginPath();
      ctx.arc(0, bob, item.r, 0, 6.29);
      ctx.fill();
      ctx.fillStyle = '#fff8ec';
      ctx.fillRect(-item.r, bob - 3, item.r * 2, 6);
    } else if (item.kind === 'boat') {
      const bob = Math.sin(t * 0.9 + item.sway) * 4;
      ctx.rotate(item.rot + Math.sin(t * 0.5 + item.sway) * 0.03);
      ctx.translate(0, bob);
      ctx.fillStyle = 'rgba(10,40,60,0.3)';
      ctx.beginPath();
      ctx.ellipse(4, 10, item.r * 1.25, item.r * 0.5, 0, 0, 6.29);
      ctx.fill();
      ctx.fillStyle = '#b5651d';
      ctx.beginPath();
      ctx.moveTo(-item.r * 1.25, 0);
      ctx.quadraticCurveTo(0, item.r * 0.62, item.r * 1.25, 0);
      ctx.quadraticCurveTo(0, -item.r * 0.3, -item.r * 1.25, 0);
      ctx.fill();
      ctx.fillStyle = '#fff8ec';
      ctx.beginPath();
      ctx.moveTo(2, -2);
      ctx.lineTo(2, -item.r * 1.5);
      ctx.lineTo(item.r * 0.95, -2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffd9a0';
      ctx.beginPath();
      ctx.moveTo(-3, -2);
      ctx.lineTo(-3, -item.r * 1.15);
      ctx.lineTo(-item.r * 0.7, -2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#6d4c2f';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -item.r * 1.55);
      ctx.stroke();
    } else if (item.kind === 'cottage') {
      const roofs = ['#e07a5f', '#c75146', '#d9a05b', '#9b5de5'];
      ctx.rotate(item.rot);
      ctx.fillStyle = 'rgba(30,60,40,0.28)';
      rr(ctx, -item.r + 8, -item.r * 0.7 + 10, item.r * 2, item.r * 1.4, 8);
      ctx.fill();
      ctx.fillStyle = '#fdf3e3';
      rr(ctx, -item.r, -item.r * 0.7, item.r * 2, item.r * 1.4, 8);
      ctx.fill();
      ctx.fillStyle = roofs[item.hue % roofs.length];
      rr(ctx, -item.r * 0.82, -item.r * 0.55, item.r * 1.64, item.r * 1.1, 7);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      rr(ctx, -item.r * 0.82, -4, item.r * 1.64, 8, 4);
      ctx.fill();
    } else if (item.kind === 'flowers') {
      const colors = ['#f15bb5', '#ffe74c', '#ff8fab', '#c77dff'];
      for (let i = 0; i < 16; i++) {
        const a = hash(item.x * 3 + i * 17) * 6.28;
        const r = hash(item.y + i * 29) * item.r;
        ctx.fillStyle = colors[(item.hue + i) % colors.length];
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r, Math.sin(a) * r * 0.75, 3.6, 0, 6.29);
        ctx.fill();
      }
    } else if (item.kind === 'grass') {
      ctx.strokeStyle = 'rgba(24,92,52,0.55)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (let i = 0; i < 7; i++) {
        const x = (hash(item.x + i * 11) - 0.5) * item.r * 1.6;
        const y = (hash(item.y + i * 13) - 0.5) * item.r;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + 3, y - 9, x + (hash(i + item.x) - 0.5) * 12, y - 15);
        ctx.stroke();
      }
    } else if (item.kind === 'lighthouse') {
      ctx.fillStyle = 'rgba(30,60,40,0.3)';
      ctx.beginPath();
      ctx.ellipse(14, 18, 52, 30, 0.4, 0, 6.29);
      ctx.fill();
      // Rotating beam of evening light.
      const beam = t * 0.55;
      const beamGrad = ctx.createRadialGradient(0, 0, 10, 0, 0, 330);
      beamGrad.addColorStop(0, 'rgba(255, 231, 140, 0.34)');
      beamGrad.addColorStop(1, 'rgba(255, 231, 140, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 330, beam - 0.16, beam + 0.16);
      ctx.closePath();
      ctx.fill();
      for (let ring = 3; ring >= 0; ring--) {
        ctx.fillStyle = ring % 2 ? '#ff5964' : '#fff8ec';
        ctx.beginPath();
        ctx.arc(0, 0, 16 + ring * 9, 0, 6.29);
        ctx.fill();
      }
      ctx.fillStyle = '#22303c';
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, 6.29);
      ctx.fill();
      ctx.fillStyle = '#ffe74c';
      ctx.beginPath();
      ctx.arc(0, 0, 9 + Math.sin(t * 3) * 1.4, 0, 6.29);
      ctx.fill();
    }
    ctx.restore();
  }

  drawTrack(game) {
    const ctx = this.ctx;
    const track = game.track;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    // Kerbs: alternating coral and cream dashes along both edges.
    for (const side of [-1, 1]) {
      for (const [color, offset] of [['#e4572e', 0], ['#fff3e0', 44]]) {
        this.centrelinePath(game, side * (HALF_WIDTH + 6));
        ctx.strokeStyle = color;
        ctx.lineWidth = 15;
        ctx.setLineDash([44, 44]);
        ctx.lineDashOffset = offset;
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);
    // Asphalt.
    this.centrelinePath(game, 0);
    ctx.strokeStyle = '#41495a';
    ctx.lineWidth = HALF_WIDTH * 2;
    ctx.stroke();
    this.centrelinePath(game, 0);
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = HALF_WIDTH * 1.55;
    ctx.stroke();
    // Speckle so the surface does not read as flat plastic.
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    const samples = track.samples;
    for (let i = 0; i < samples.length; i += 3) {
      const p = samples[i];
      const lat = (hash(i * 1.7) - 0.5) * HALF_WIDTH * 1.8;
      ctx.fillRect(p.x + p.nx * lat, p.y + p.ny * lat, 3.4, 3.4);
    }
    // Edge lines and centre dashes.
    for (const side of [-1, 1]) {
      this.centrelinePath(game, side * (HALF_WIDTH - 7));
      ctx.strokeStyle = 'rgba(255,248,236,0.85)';
      ctx.lineWidth = 4.5;
      ctx.stroke();
    }
    this.centrelinePath(game, 0);
    ctx.strokeStyle = 'rgba(255,231,140,0.5)';
    ctx.lineWidth = 5;
    ctx.setLineDash([34, 40]);
    ctx.stroke();
    ctx.setLineDash([]);

    this.drawStartLine(game);
    this.drawGridSlots(game);
    this.drawBunting(game);
  }

  drawStartLine(game) {
    const ctx = this.ctx;
    const p = game.track.pointAt(0, 0);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    const cols = 8;
    const cellW = (HALF_WIDTH * 2) / cols;
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < cols; col++) {
        ctx.fillStyle = (row + col) % 2 ? '#22303c' : '#fff8ec';
        ctx.fillRect(-13 + row * 13, -HALF_WIDTH + col * cellW, 13, cellW);
      }
    }
    ctx.restore();
  }

  drawGridSlots(game) {
    const ctx = this.ctx;
    for (let slot = 0; slot < 8; slot++) {
      const row = Math.floor(slot / 2);
      const col = slot % 2 === 0 ? -38 : 38;
      const p = game.track.pointAt(-64 - row * 74, col);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.strokeStyle = 'rgba(255,248,236,0.55)';
      ctx.lineWidth = 3.5;
      rr(ctx, -30, -24, 60, 48, 7);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Festival bunting strung over the harbour straight.
  drawBunting(game) {
    const ctx = this.ctx;
    const colors = ['#ff5964', '#ffe74c', '#2ec4b6', '#f15bb5', '#ff9f1c'];
    for (const s of [-190, 150]) {
      const a = game.track.pointAt(s, -(HALF_WIDTH + 66));
      const b = game.track.pointAt(s, HALF_WIDTH + 66);
      for (const end of [a, b]) {
        ctx.fillStyle = '#6d4c2f';
        ctx.beginPath();
        ctx.arc(end.x, end.y, 7, 0, 6.29);
        ctx.fill();
      }
      const sag = 34;
      ctx.strokeStyle = 'rgba(34,48,60,0.65)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 + sag, b.x, b.y);
      ctx.stroke();
      for (let i = 1; i < 14; i++) {
        const t = i / 14;
        const x = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * ((a.x + b.x) / 2) + t * t * b.x;
        const y = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * ((a.y + b.y) / 2 + sag) + t * t * b.y;
        const flutter = Math.sin(game.time * 3 + i * 1.3 + s) * 3;
        ctx.fillStyle = colors[i % colors.length];
        ctx.beginPath();
        ctx.moveTo(x - 9, y);
        ctx.lineTo(x + 9, y);
        ctx.lineTo(x + flutter, y + 22);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  drawCratesAndAnchors(game) {
    const ctx = this.ctx;
    for (const crate of game.crates) {
      if (!crate.active) continue;
      const bob = Math.sin(game.time * 2.6 + crate.bob) * 4;
      const pulse = 1 + Math.sin(game.time * 3.4 + crate.bob) * 0.06;
      ctx.save();
      ctx.translate(crate.x, crate.y);
      ctx.fillStyle = 'rgba(20,40,55,0.3)';
      ctx.beginPath();
      ctx.ellipse(0, 16, 21, 9, 0, 0, 6.29);
      ctx.fill();
      const glow = ctx.createRadialGradient(0, bob, 4, 0, bob, 46);
      glow.addColorStop(0, 'rgba(255,231,140,0.55)');
      glow.addColorStop(1, 'rgba(255,231,140,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, bob, 46, 0, 6.29);
      ctx.fill();
      ctx.translate(0, bob);
      ctx.rotate(Math.sin(game.time * 1.8 + crate.bob) * 0.16);
      ctx.scale(pulse, pulse);
      const grad = ctx.createLinearGradient(-19, -19, 19, 19);
      grad.addColorStop(0, '#ff8fab');
      grad.addColorStop(1, '#e75480');
      ctx.fillStyle = grad;
      rr(ctx, -19, -19, 38, 38, 9);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2.5;
      rr(ctx, -19, -19, 38, 38, 9);
      ctx.stroke();
      ctx.fillStyle = '#ffe74c';
      ctx.fillRect(-4.5, -19, 9, 38);
      ctx.fillRect(-19, -4.5, 38, 9);
      // A little star where the ribbon crosses.
      ctx.fillStyle = '#fff8ec';
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
        const r = i % 2 ? 4.6 : 10.5;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    for (const anchor of game.anchors) {
      ctx.save();
      ctx.translate(anchor.x, anchor.y);
      ctx.fillStyle = 'rgba(20,40,55,0.32)';
      ctx.beginPath();
      ctx.ellipse(3, 6, 22, 12, 0.3, 0, 6.29);
      ctx.fill();
      ctx.strokeStyle = '#5b6b7f';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -20);
      ctx.lineTo(0, 16);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-15, -11);
      ctx.lineTo(15, -11);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 2, 17, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      ctx.fillStyle = '#5b6b7f';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 17, 8);
        ctx.lineTo(side * 26, 20);
        ctx.lineTo(side * 9, 20);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = '#8d99ae';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, -25, 6.5, 0, 6.29);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawSkids(game) {
    const ctx = this.ctx;
    for (const skid of game.skids) {
      ctx.save();
      ctx.translate(skid.x, skid.y);
      ctx.rotate(skid.angle);
      ctx.globalAlpha = Math.min(0.34, skid.life * 0.09);
      ctx.fillStyle = '#141a22';
      ctx.fillRect(-7, -17, 14, 6);
      ctx.fillRect(-7, 11, 14, 6);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  drawKart(game, kart) {
    const ctx = this.ctx;
    const speed = Math.hypot(kart.vx, kart.vy);
    ctx.save();
    ctx.translate(kart.x, kart.y);
    // Shadow first, unrotated.
    ctx.fillStyle = 'rgba(16,32,44,0.34)';
    ctx.beginPath();
    ctx.ellipse(5, 9, 30, 19, kart.angle, 0, 6.29);
    ctx.fill();
    ctx.rotate(kart.angle);
    const squash = 1 + Math.min(0.05, speed / 9000);
    ctx.scale(squash, 2 - squash > 1 ? 1 : 1);

    // Wheels (front pair steers).
    const wheel = (x, y, steer) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(steer);
      ctx.fillStyle = '#1c2430';
      rr(ctx, -9, -5.5, 18, 11, 4);
      ctx.fill();
      ctx.fillStyle = '#c9d4e0';
      ctx.beginPath();
      ctx.arc(0, 0, 3.6, 0, 6.29);
      ctx.fill();
      ctx.restore();
    };
    wheel(19, -17, kart.steerVis * 0.42);
    wheel(19, 17, kart.steerVis * 0.42);
    wheel(-18, -18, 0);
    wheel(-18, 18, 0);

    // Rear spoiler.
    ctx.fillStyle = kart.dark;
    rr(ctx, -31, -21, 9, 42, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    rr(ctx, -31, -21, 3.5, 42, 2);
    ctx.fill();
    // Body: tapered nose, wide hips.
    const bodyGrad = ctx.createLinearGradient(-26, -18, 30, 18);
    bodyGrad.addColorStop(0, kart.dark);
    bodyGrad.addColorStop(0.45, kart.body);
    bodyGrad.addColorStop(1, kart.body);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(31, 0);
    ctx.quadraticCurveTo(30, -13, 16, -15);
    ctx.lineTo(-6, -17);
    ctx.quadraticCurveTo(-24, -18, -25, -9);
    ctx.lineTo(-25, 9);
    ctx.quadraticCurveTo(-24, 18, -6, 17);
    ctx.lineTo(16, 15);
    ctx.quadraticCurveTo(30, 13, 31, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,32,44,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Side pods and racing stripe.
    ctx.fillStyle = kart.dark;
    rr(ctx, -12, -19, 22, 6, 3);
    ctx.fill();
    rr(ctx, -12, 13, 22, 6, 3);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,248,236,0.92)';
    ctx.beginPath();
    ctx.moveTo(31, -3.4);
    ctx.lineTo(6, -3.4);
    ctx.lineTo(6, 3.4);
    ctx.lineTo(31, 3.4);
    ctx.quadraticCurveTo(33, 0, 31, -3.4);
    ctx.fill();
    // Number roundel on the nose.
    ctx.fillStyle = '#fff8ec';
    ctx.beginPath();
    ctx.arc(19, 0, 8.6, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = '#22303c';
    ctx.font = `800 11px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(kart.index + 1), 19, 0.5);
    // Seat and driver.
    ctx.fillStyle = '#22303c';
    rr(ctx, -19, -11, 17, 22, 6);
    ctx.fill();
    ctx.fillStyle = kart.dark;
    ctx.beginPath();
    ctx.ellipse(-6, 0, 10, 11.5, 0, 0, 6.29);
    ctx.fill();
    // Arms to the wheel.
    ctx.strokeStyle = kart.dark;
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4, -8);
    ctx.lineTo(7, -6);
    ctx.moveTo(-4, 8);
    ctx.lineTo(7, 6);
    ctx.stroke();
    ctx.strokeStyle = '#22303c';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.arc(9, 0, 6.4, 0, 6.29);
    ctx.stroke();
    // Helmet with visor and stripe.
    const helmGrad = ctx.createRadialGradient(-9, -4, 2, -6, 0, 13);
    helmGrad.addColorStop(0, '#ffffff');
    helmGrad.addColorStop(0.35, kart.helmet);
    helmGrad.addColorStop(1, kart.helmet);
    ctx.fillStyle = helmGrad;
    ctx.beginPath();
    ctx.arc(-6, 0, 11, 0, 6.29);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,32,44,0.3)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = kart.body;
    ctx.beginPath();
    ctx.ellipse(-6, 0, 11, 3.6, 0, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = 'rgba(24,42,58,0.88)';
    ctx.beginPath();
    ctx.ellipse(1.5, 0, 5.2, 7.6, 0, -1.25, 1.25);
    ctx.closePath();
    ctx.fill();
    // Exhausts.
    ctx.fillStyle = '#8d99ae';
    rr(ctx, -30, -8, 7, 5, 2);
    ctx.fill();
    rr(ctx, -30, 3, 7, 5, 2);
    ctx.fill();
    ctx.restore();

    // Bubble shield.
    if (kart.shieldT > 0) {
      ctx.save();
      ctx.translate(kart.x, kart.y);
      const pulse = 40 + Math.sin(game.time * 5 + kart.index) * 2.5;
      const grad = ctx.createRadialGradient(-12, -14, 6, 0, 0, pulse);
      grad.addColorStop(0, 'rgba(255,255,255,0.5)');
      grad.addColorStop(0.55, 'rgba(123,223,242,0.16)');
      grad.addColorStop(1, 'rgba(123,223,242,0.42)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, pulse, 0, 6.29);
      ctx.fill();
      ctx.strokeStyle = 'rgba(190,242,255,0.85)';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
    }
    // Spinning stars.
    if (kart.spinT > 0) {
      ctx.save();
      ctx.translate(kart.x, kart.y - 34);
      ctx.fillStyle = '#ffe74c';
      for (let i = 0; i < 3; i++) {
        const a = game.time * 7 + (i / 3) * Math.PI * 2;
        const x = Math.cos(a) * 17;
        const y = Math.sin(a) * 6;
        ctx.beginPath();
        ctx.arc(x, y, 4.2, 0, 6.29);
        ctx.fill();
      }
      ctx.restore();
    }
    this.drawNameTag(game, kart);
  }

  drawNameTag(game, kart) {
    if (game.state === 'title' && !kart.isPlayer) return;
    const ctx = this.ctx;
    const label = kart.isPlayer ? 'YOU · Pip' : `${kart.position} ${kart.name}`;
    ctx.save();
    ctx.translate(kart.x, kart.y - 44);
    ctx.font = `700 15px ${FONT}`;
    const w = ctx.measureText(label).width + 20;
    ctx.fillStyle = kart.isPlayer ? 'rgba(194,47,61,0.92)' : 'rgba(13,34,48,0.66)';
    rr(ctx, -w / 2, -13, w, 25, 12.5);
    ctx.fill();
    ctx.fillStyle = kart.body;
    ctx.beginPath();
    ctx.arc(-w / 2 + 13, 0, 5.5, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, -w / 2 + 23, 0.5);
    if (kart.isPlayer && game.state !== 'finished') {
      const bounce = Math.sin(game.time * 4.4) * 3.5;
      ctx.fillStyle = '#ffe74c';
      ctx.beginPath();
      ctx.moveTo(-8, 16 + bounce);
      ctx.lineTo(8, 16 + bounce);
      ctx.lineTo(0, 27 + bounce);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  drawParticles(game) {
    const ctx = this.ctx;
    for (const p of game.particles) {
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (p.kind === 'confetti') {
        ctx.rotate(p.rot);
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      } else if (p.kind === 'feather') {
        ctx.rotate(p.rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.42, 0, 0, 6.29);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * (p.kind === 'flame' ? alpha : 1), 0, 6.29);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  drawSunsetWash(game) {
    const ctx = this.ctx;
    const grad = ctx.createLinearGradient(0, 0, this.w, this.h);
    grad.addColorStop(0, 'rgba(255, 154, 92, 0.13)');
    grad.addColorStop(0.5, 'rgba(255, 154, 92, 0)');
    grad.addColorStop(1, 'rgba(64, 32, 92, 0.16)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.w, this.h);
    const vignette = ctx.createRadialGradient(
      this.w / 2, this.h / 2, Math.min(this.w, this.h) * 0.42,
      this.w / 2, this.h / 2, Math.max(this.w, this.h) * 0.78,
    );
    vignette.addColorStop(0, 'rgba(10,20,36,0)');
    vignette.addColorStop(1, 'rgba(10,20,36,0.30)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, this.w, this.h);
  }

  // ---- HUD ---------------------------------------------------------------

  panel(x, y, w, h, r = 16) {
    const ctx = this.ctx;
    ctx.fillStyle = PANEL;
    rr(ctx, x, y, w, h, r);
    ctx.fill();
    ctx.strokeStyle = PANEL_EDGE;
    ctx.lineWidth = 1.5;
    rr(ctx, x, y, w, h, r);
    ctx.stroke();
  }

  text(str, x, y, size, { weight = 700, color = INK, align = 'left', alpha = 1 } = {}) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
    ctx.restore();
  }

  button(id, x, y, w, h, label, mouse, { primary = false, size = 19 } = {}) {
    const ctx = this.ctx;
    const hover = mouse.x >= x && mouse.x <= x + w && mouse.y >= y && mouse.y <= y + h;
    this.buttons.push({ id, x, y, w, h });
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    if (primary) {
      grad.addColorStop(0, hover ? '#ff7a85' : '#ff5964');
      grad.addColorStop(1, hover ? '#e04452' : '#c22f3d');
    } else {
      grad.addColorStop(0, hover ? 'rgba(52,92,116,0.95)' : 'rgba(30,62,82,0.92)');
      grad.addColorStop(1, hover ? 'rgba(36,74,96,0.95)' : 'rgba(20,48,66,0.92)');
    }
    ctx.fillStyle = grad;
    rr(ctx, x, y, w, h, h / 2.6);
    ctx.fill();
    ctx.strokeStyle = primary ? 'rgba(255,255,255,0.55)' : PANEL_EDGE;
    ctx.lineWidth = 1.6;
    rr(ctx, x, y, w, h, h / 2.6);
    ctx.stroke();
    this.text(label, x + w / 2, y + h / 2 + 1, size, { weight: 800, align: 'center' });
    return hover;
  }

  iconButton(id, cx, cy, r, glyph, mouse) {
    const ctx = this.ctx;
    const x = cx - r;
    const y = cy - r;
    const hover = mouse.x >= x && mouse.x <= x + r * 2 && mouse.y >= y && mouse.y <= y + r * 2;
    this.buttons.push({ id, x, y, w: r * 2, h: r * 2 });
    ctx.fillStyle = hover ? 'rgba(52,92,116,0.95)' : PANEL;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, 6.29);
    ctx.fill();
    ctx.strokeStyle = PANEL_EDGE;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    this.text(glyph, cx, cy + 1, r * 0.92, { weight: 800, align: 'center' });
  }

  drawHud(game, mouse) {
    const u = this.ui();
    const player = game.karts[0];
    // Top-right round buttons are always available.
    const by = 34 * u;
    this.iconButton('mute', this.w - 34 * u, by, 21 * u, game.muted ? '✕' : '♪', mouse);
    if (game.state !== 'title') {
      this.iconButton('restart', this.w - 86 * u, by, 21 * u, '↻', mouse);
      this.iconButton('pause', this.w - 138 * u, by, 21 * u, game.state === 'paused' ? '▶' : '❚❚', mouse);
    }

    const resultsUp = game.state === 'finished' && game.time - game.resultsAt > 1.5;
    if (game.state === 'title') {
      this.drawTitle(game, mouse, u);
    } else if (!resultsUp) {
      this.drawRaceHud(game, mouse, u, player);
    }
    if (game.state === 'countdown') this.drawCountdown(game, u);
    if (game.state === 'paused') this.drawPaused(game, mouse, u);
    if (game.state === 'finished' && game.time - game.resultsAt > 1.5) {
      this.drawResults(game, mouse, u);
    }
    if (game.banner && game.time < game.banner.until && game.state !== 'paused') {
      this.drawBanner(game, u);
    }
  }

  drawRaceHud(game, mouse, u, player) {
    const ctx = this.ctx;
    // Lap and clocks, top-left.
    this.panel(18 * u, 16 * u, 218 * u, 96 * u, 16 * u);
    this.text(`LAP ${Math.min(LAPS, player.lap)} / ${LAPS}`, 36 * u, 44 * u, 30 * u, { weight: 900 });
    this.text(`TIME  ${formatTime(game.raceTime)}`, 36 * u, 76 * u, 16.5 * u, { color: '#ffd9a0' });
    this.text(`BEST  ${formatTime(game.playerBestLap)}`, 36 * u, 97 * u, 16.5 * u, { color: '#9fd8e8' });

    // Position, top-centre, with a lap-progress ribbon of dots.
    const cx = this.w / 2;
    this.panel(cx - 118 * u, 14 * u, 236 * u, 92 * u, 16 * u);
    this.text(ordinal(player.position), cx - 8 * u, 48 * u, 46 * u, { weight: 900, align: 'right', color: player.position === 1 ? '#ffe74c' : INK });
    this.text('/ 8', cx + 2 * u, 54 * u, 24 * u, { weight: 800, color: '#cfe6ef' });
    const leader = game.standings[0];
    const gap = leader === player ? 'Leading the cove!' : `${Math.max(0, Math.round((leader.progress - player.progress) / 14))} m behind ${leader.name}`;
    this.text(gap, cx, 84 * u, 14.5 * u, { align: 'center', color: '#cfe6ef' });

    this.drawStandings(game, u);
    this.drawMinimap(game, u);
    this.drawItemSlot(game, mouse, u, player);
    this.drawSpeed(game, u, player);

    if (game.state === 'racing' && game.raceTime < 7) {
      const label = '↑/W drive · ←→ steer · Shift drift · Space item';
      ctx.font = `700 ${15.5 * u}px ${FONT}`;
      const w = ctx.measureText(label).width + 36 * u;
      this.panel(cx - w / 2, this.h - 46 * u, w, 32 * u, 16 * u);
      this.text(label, cx, this.h - 29 * u, 15.5 * u, { align: 'center', color: '#ffe9c9' });
    }
    if (player.offroad === 2 && game.state === 'racing') {
      this.text('Shallows! Get back to the road', cx, this.h - 84 * u, 19 * u, {
        weight: 800, align: 'center', color: '#7bdff2',
      });
    }
  }

  drawStandings(game, u) {
    const w = 178 * u;
    const x = this.w - w - 18 * u;
    const y = 122 * u;
    const rowH = 27 * u;
    this.panel(x, y, w, rowH * 8 + 14 * u, 14 * u);
    game.standings.forEach((kart, i) => {
      const ry = y + 7 * u + i * rowH + rowH / 2;
      if (kart.isPlayer) {
        const ctx = this.ctx;
        ctx.fillStyle = 'rgba(255,89,100,0.28)';
        rr(ctx, x + 5 * u, ry - rowH / 2 + 2, w - 10 * u, rowH - 4, 8 * u);
        ctx.fill();
      }
      this.text(String(i + 1), x + 16 * u, ry, 15 * u, { weight: 900, align: 'center', color: '#ffd9a0' });
      const ctx = this.ctx;
      ctx.fillStyle = kart.body;
      ctx.beginPath();
      ctx.arc(x + 34 * u, ry, 6.5 * u, 0, 6.29);
      ctx.fill();
      this.text(kart.isPlayer ? 'Pip (you)' : kart.name, x + 48 * u, ry, 15.5 * u, { weight: kart.isPlayer ? 900 : 700 });
      const leader = game.standings[0];
      const gapText = i === 0 ? '—' : kart.finished && leader.finished
        ? `+${(kart.finishTime - leader.finishTime).toFixed(1)}`
        : `${Math.round((leader.progress - kart.progress) / 14)}m`;
      this.text(gapText, x + w - 12 * u, ry, 13.5 * u, { align: 'right', color: '#cfe6ef' });
    });
  }

  drawMinimap(game, u) {
    const ctx = this.ctx;
    const w = 208 * u;
    const h = 158 * u;
    const x = 18 * u;
    const y = this.h - h - 18 * u;
    this.panel(x, y, w, h, 16 * u);
    // Fit the circuit (about 2050 x 1500 world units) into the panel.
    const scale = Math.min((w - 26 * u) / 2080, (h - 26 * u) / 1520);
    const ox = x + w / 2;
    const oy = y + h / 2 + 4 * u;
    const toMap = (wx, wy) => [ox + wx * scale, oy + (wy + 30) * scale];
    ctx.beginPath();
    const samples = game.track.samples;
    for (let i = 0; i < samples.length; i += 4) {
      const [mx, my] = toMap(samples[i].x, samples[i].y);
      if (i === 0) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255,248,236,0.9)';
    ctx.lineWidth = 7 * u;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = '#41495a';
    ctx.lineWidth = 4.4 * u;
    ctx.stroke();
    // Finish tick.
    const fp = game.track.pointAt(0, 0);
    const [fx, fy] = toMap(fp.x, fp.y);
    ctx.fillStyle = '#ffe74c';
    ctx.fillRect(fx - 2 * u, fy - 7 * u, 4 * u, 14 * u);
    for (const kart of game.karts) {
      const [mx, my] = toMap(kart.x, kart.y);
      ctx.fillStyle = kart.body;
      ctx.beginPath();
      ctx.arc(mx, my, (kart.isPlayer ? 6.4 : 4.8) * u, 0, 6.29);
      ctx.fill();
      if (kart.isPlayer) {
        ctx.strokeStyle = '#fff8ec';
        ctx.lineWidth = 2 * u;
        ctx.stroke();
      }
    }
    this.text('SUNSET COVE', x + 14 * u, y + 15 * u, 11.5 * u, { weight: 900, color: '#9fd8e8' });
  }

  drawItemIcon(kind, cx, cy, size) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(cx, cy);
    const s = size / 44;
    ctx.scale(s, s);
    if (kind === 'chili') {
      ctx.fillStyle = '#ff5964';
      ctx.beginPath();
      ctx.moveTo(-14, -12);
      ctx.quadraticCurveTo(16, -16, 15, 4);
      ctx.quadraticCurveTo(14, 20, -4, 20);
      ctx.quadraticCurveTo(-16, 20, -14, 4);
      ctx.quadraticCurveTo(-13, -6, -14, -12);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.beginPath();
      ctx.ellipse(-6, -2, 4.5, 10, 0.35, 0, 6.29);
      ctx.fill();
      ctx.strokeStyle = '#2e8b57';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-12, -12);
      ctx.quadraticCurveTo(-8, -22, 2, -23);
      ctx.stroke();
    } else if (kind === 'bubble') {
      const grad = ctx.createRadialGradient(-8, -10, 3, 0, 0, 21);
      grad.addColorStop(0, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.5, 'rgba(123,223,242,0.35)');
      grad.addColorStop(1, 'rgba(123,223,242,0.75)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, 6.29);
      ctx.fill();
      ctx.strokeStyle = '#bdf2ff';
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.ellipse(-8, -10, 6, 3.6, -0.6, 0, 6.29);
      ctx.fill();
    } else if (kind === 'anchor') {
      ctx.strokeStyle = '#c9d4e0';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(0, 15);
      ctx.moveTo(-12, -6);
      ctx.lineTo(12, -6);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 1, 14, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      ctx.fillStyle = '#c9d4e0';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 14, 7);
        ctx.lineTo(side * 21, 17);
        ctx.lineTo(side * 7, 17);
        ctx.closePath();
        ctx.fill();
      }
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, -19, 5.5, 0, 6.29);
      ctx.stroke();
    } else if (kind === 'gust') {
      ctx.strokeStyle = '#ffe74c';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      for (const [yy, len] of [[-11, 26], [0, 34], [11, 24]]) {
        ctx.beginPath();
        ctx.moveTo(-18, yy);
        ctx.quadraticCurveTo(0, yy - 6, len - 16, yy);
        ctx.stroke();
      }
      // A startled gull.
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(8, -14, 10, 6, -0.3, 0, 6.29);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(2, -17);
      ctx.quadraticCurveTo(-8, -27, -16, -24);
      ctx.quadraticCurveTo(-6, -16, 2, -14);
      ctx.fill();
      ctx.fillStyle = '#ff9f1c';
      ctx.beginPath();
      ctx.moveTo(17, -15);
      ctx.lineTo(24, -12.5);
      ctx.lineTo(16.5, -11);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#22303c';
      ctx.beginPath();
      ctx.arc(12, -16, 1.8, 0, 6.29);
      ctx.fill();
    }
    ctx.restore();
  }

  drawItemSlot(game, mouse, u, player) {
    const ctx = this.ctx;
    const size = 92 * u;
    const x = this.w - size - 118 * u;
    const y = this.h - size - 20 * u;
    this.panel(x, y, size, size, 18 * u);
    this.buttons.push({ id: 'item', x, y, w: size, h: size });
    if (player.itemRollT > 0) {
      // The crate roulette: icons flicker before settling.
      const keys = Object.keys(ITEMS);
      const flicker = keys[Math.floor(game.time * 14) % keys.length];
      this.drawItemIcon(flicker, x + size / 2, y + size / 2 - 6 * u, 54 * u);
      this.text('…', x + size / 2, y + size - 15 * u, 16 * u, { align: 'center', color: '#ffd9a0' });
    } else if (player.item) {
      const item = ITEMS[player.item];
      ctx.save();
      ctx.shadowColor = item.color;
      ctx.shadowBlur = 18 * u;
      this.drawItemIcon(player.item, x + size / 2, y + size / 2 - 9 * u, 56 * u);
      ctx.restore();
      this.text(item.name, x + size / 2, y + size - 16 * u, 13.5 * u, { weight: 900, align: 'center' });
    } else {
      ctx.save();
      ctx.globalAlpha = 0.4;
      // Empty crate outline.
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4 * u;
      rr(ctx, x + size / 2 - 19 * u, y + size / 2 - 26 * u, 38 * u, 38 * u, 9 * u);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + size / 2, y + size / 2 - 26 * u);
      ctx.lineTo(x + size / 2, y + size / 2 + 12 * u);
      ctx.moveTo(x + size / 2 - 19 * u, y + size / 2 - 7 * u);
      ctx.lineTo(x + size / 2 + 19 * u, y + size / 2 - 7 * u);
      ctx.stroke();
      ctx.restore();
      this.text('grab a crate', x + size / 2, y + size - 16 * u, 13 * u, { align: 'center', color: '#cfe6ef' });
    }
    this.text('SPACE', x + size / 2, y - 13 * u, 12 * u, { weight: 900, align: 'center', color: '#ffd9a0' });
  }

  drawSpeed(game, u, player) {
    const ctx = this.ctx;
    const cx = this.w - 62 * u;
    const cy = this.h - 66 * u;
    const r = 46 * u;
    ctx.fillStyle = PANEL;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, 6.29);
    ctx.fill();
    ctx.strokeStyle = PANEL_EDGE;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    const speed = Math.hypot(player.vx, player.vy);
    const ratio = Math.min(1, speed / 612);
    ctx.strokeStyle = 'rgba(255,248,236,0.22)';
    ctx.lineWidth = 7 * u;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, r - 9 * u, Math.PI * 0.75, Math.PI * 2.25);
    ctx.stroke();
    ctx.strokeStyle = player.boostT > 0 ? '#ff9f1c' : '#2ec4b6';
    ctx.beginPath();
    ctx.arc(cx, cy, r - 9 * u, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * ratio));
    ctx.stroke();
    this.text(String(Math.round(speed * 0.24)), cx, cy - 4 * u, 27 * u, { weight: 900, align: 'center' });
    this.text('km/h', cx, cy + 17 * u, 12.5 * u, { align: 'center', color: '#cfe6ef' });
    if (player.driftCharge > 0.15) {
      const tier = player.driftCharge > 1.35 ? '#7bdff2' : player.driftCharge > 0.6 ? '#ffe74c' : '#ffb703';
      this.text('DRIFT!', cx, cy - r - 14 * u, 15 * u, { weight: 900, align: 'center', color: tier });
    }
  }

  drawBanner(game, u) {
    const ctx = this.ctx;
    const remain = game.banner.until - game.time;
    const elapsed = game.time - (game.banner.start ?? game.time);
    const pop = Math.min(1, elapsed * 5 + 0.2);
    const alpha = Math.min(1, remain * 2.2);
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.translate(this.w / 2, this.h * 0.3);
    ctx.scale(0.8 + 0.2 * pop, 0.8 + 0.2 * pop);
    ctx.font = `900 ${64 * u}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 10 * u;
    ctx.strokeStyle = 'rgba(13,34,48,0.75)';
    ctx.strokeText(game.banner.text, 0, 0);
    const grad = ctx.createLinearGradient(0, -34 * u, 0, 34 * u);
    grad.addColorStop(0, '#fff3c4');
    grad.addColorStop(1, '#ffb703');
    ctx.fillStyle = grad;
    ctx.fillText(game.banner.text, 0, 0);
    if (game.banner.sub) {
      ctx.font = `700 ${21 * u}px ${FONT}`;
      ctx.lineWidth = 6 * u;
      ctx.strokeText(game.banner.sub, 0, 52 * u);
      ctx.fillStyle = INK;
      ctx.fillText(game.banner.sub, 0, 52 * u);
    }
    ctx.restore();
  }

  drawCountdown(game, u) {
    const ctx = this.ctx;
    const count = Math.ceil(game.countdown - 0.6);
    const cx = this.w / 2;
    const cy = this.h * 0.34;
    // Start lights.
    this.panel(cx - 92 * u, cy - 108 * u, 184 * u, 54 * u, 27 * u);
    for (let i = 0; i < 3; i++) {
      const lit = count <= 3 - i && count > 0;
      ctx.fillStyle = count <= 0 ? '#43aa8b' : lit ? '#ff5964' : 'rgba(255,248,236,0.2)';
      ctx.beginPath();
      ctx.arc(cx + (i - 1) * 56 * u, cy - 81 * u, 19 * u, 0, 6.29);
      ctx.fill();
    }
    if (count > 0) {
      const frac = (game.countdown - 0.6) % 1;
      ctx.save();
      ctx.translate(cx, cy);
      const scale = 1.25 - frac * 0.25;
      ctx.scale(scale, scale);
      ctx.font = `900 ${120 * u}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 14 * u;
      ctx.strokeStyle = 'rgba(13,34,48,0.8)';
      ctx.strokeText(String(count), 0, 0);
      ctx.fillStyle = '#fff8ec';
      ctx.fillText(String(count), 0, 0);
      ctx.restore();
    }
    this.text('Hold ↑ to rev · release on GO', cx, cy + 92 * u, 17 * u, { align: 'center', color: '#ffe9c9' });
  }

  drawTitle(game, mouse, u) {
    const ctx = this.ctx;
    const x = 34 * u;
    const y = 40 * u;
    const w = Math.min(500 * u, this.w * 0.44);
    const h = Math.min(640 * u, this.h - 70 * u);
    this.panel(x, y, w, h, 24 * u);
    // Sunset badge.
    const bx = x + 52 * u;
    const by = y + 56 * u;
    const sun = ctx.createRadialGradient(bx, by, 4, bx, by, 34 * u);
    sun.addColorStop(0, '#ffe74c');
    sun.addColorStop(0.7, '#ff9f1c');
    sun.addColorStop(1, '#ff5964');
    ctx.fillStyle = sun;
    ctx.beginPath();
    ctx.arc(bx, by, 30 * u, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = PANEL;
    for (let i = 0; i < 3; i++) ctx.fillRect(bx - 32 * u, by + (8 + i * 9) * u, 64 * u, 3.4 * u);

    this.text('SUNSET COVE', x + 100 * u, y + 46 * u, 40 * u, { weight: 900 });
    this.text('KART CLUB', x + 100 * u, y + 86 * u, 40 * u, { weight: 900, color: '#ffd166' });
    this.text('Eight karts. Three laps. One very smug seagull.', x + 30 * u, y + 128 * u, 16.5 * u, { color: '#ffe9c9' });
    const blurb = [
      'Race Pip around the harbour island at golden hour:',
      'drift the palm-grove bend, grab a gift crate, and',
      'spend what you find before the lighthouse hairpin.',
    ];
    blurb.forEach((line, i) => {
      this.text(line, x + 30 * u, y + (156 + i * 23) * u, 15.5 * u, { color: '#cfe6ef', weight: 600 });
    });

    this.button('start', x + 30 * u, y + 238 * u, w - 60 * u, 58 * u, '▶  START RACE', mouse, { primary: true, size: 22 * u });

    const controls = [
      ['↑ ↓ ← → / WASD', 'drive & steer'],
      ['Shift', 'drift — release for a boost'],
      ['Space', 'use the item you picked up'],
      ['P · M · R', 'pause · mute · restart'],
    ];
    controls.forEach(([key, what], i) => {
      const ry = y + (330 + i * 30) * u;
      this.text(key, x + 30 * u, ry, 15 * u, { weight: 900, color: '#ffd166' });
      this.text(what, x + 196 * u, ry, 15 * u, { color: '#e8f4f8', weight: 600 });
    });

    // Item legend.
    const ly = y + 462 * u;
    this.text('IN THE GIFT CRATES', x + 30 * u, ly, 12.5 * u, { weight: 900, color: '#9fd8e8' });
    Object.keys(ITEMS).forEach((key, i) => {
      const ix = x + 58 * u + i * ((w - 86 * u) / 3.4);
      this.drawItemIcon(key, ix, ly + 40 * u, 44 * u);
      this.text(ITEMS[key].name.replace(' ', '\n'), ix, ly + 82 * u, 12 * u, { weight: 800, align: 'center' });
    });

    // Roster chips.
    const ry = y + h - 40 * u;
    game.karts.forEach((kart, i) => {
      const cx = x + 44 * u + i * ((w - 70 * u) / 7.4);
      ctx.fillStyle = kart.body;
      ctx.beginPath();
      ctx.arc(cx, ry - 12 * u, 10 * u, 0, 6.29);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,248,236,0.7)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      this.text(kart.isPlayer ? 'You' : kart.name, cx, ry + 8 * u, 11.5 * u, { weight: 800, align: 'center' });
    });

    // Lap counter over the grid, so the cover shows the race furniture.
    const px = this.w - 252 * u;
    this.panel(px, 66 * u, 218 * u, 74 * u, 16 * u);
    this.text('LAP 1 / 3', px + 20 * u, 92 * u, 28 * u, { weight: 900 });
    this.text('8 karts on the grid', px + 20 * u, 120 * u, 15 * u, { color: '#ffd9a0' });
  }

  drawPaused(game, mouse, u) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(10,24,36,0.55)';
    ctx.fillRect(0, 0, this.w, this.h);
    const w = 360 * u;
    const h = 330 * u;
    const x = this.w / 2 - w / 2;
    const y = this.h / 2 - h / 2;
    this.panel(x, y, w, h, 22 * u);
    this.text('PAUSED', this.w / 2, y + 52 * u, 36 * u, { weight: 900, align: 'center' });
    this.text('The tide waits for nobody. Well, briefly.', this.w / 2, y + 88 * u, 14.5 * u, { align: 'center', color: '#cfe6ef' });
    this.button('pause', x + 40 * u, y + 118 * u, w - 80 * u, 52 * u, '▶  RESUME', mouse, { primary: true, size: 19 * u });
    this.button('restart', x + 40 * u, y + 184 * u, w - 80 * u, 52 * u, '↻  RESTART RACE', mouse, { size: 18 * u });
    this.button('title', x + 40 * u, y + 250 * u, w - 80 * u, 52 * u, 'BACK TO THE GRID', mouse, { size: 18 * u });
  }

  drawResults(game, mouse, u) {
    const ctx = this.ctx;
    const w = 470 * u;
    const h = Math.min(620 * u, this.h - 56 * u);
    const x = 40 * u;
    const y = this.h / 2 - h / 2;
    this.panel(x, y, w, h, 24 * u);
    const player = game.karts[0];
    const place = game.finishOrder.indexOf(player) + 1;
    // Trophy.
    const tx = x + 58 * u;
    const ty = y + 58 * u;
    ctx.save();
    ctx.translate(tx, ty);
    ctx.scale(u, u);
    ctx.fillStyle = place === 1 ? '#ffd166' : '#c9d4e0';
    ctx.beginPath();
    ctx.moveTo(-20, -24);
    ctx.lineTo(20, -24);
    ctx.quadraticCurveTo(20, 8, 0, 12);
    ctx.quadraticCurveTo(-20, 8, -20, -24);
    ctx.fill();
    ctx.strokeStyle = place === 1 ? '#ffd166' : '#c9d4e0';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(-23, -14, 9, Math.PI * 0.5, Math.PI * 1.6);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(23, -14, 9, -Math.PI * 0.6, Math.PI * 0.5);
    ctx.stroke();
    ctx.fillRect(-4, 12, 8, 12);
    ctx.fillRect(-15, 24, 30, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(-8, -12, 5, 11, 0.3, 0, 6.29);
    ctx.fill();
    ctx.restore();

    this.text(place === 1 ? 'COVE CHAMPION!' : `YOU FINISHED ${ordinal(place).toUpperCase()}`, x + 104 * u, y + 46 * u, 29 * u, { weight: 900 });
    this.text(
      `Your time ${formatTime(player.finishTime)} · best lap ${formatTime(game.playerBestLap)}`,
      x + 104 * u, y + 76 * u, 15.5 * u, { color: '#ffd9a0' },
    );

    const rowH = 40 * u;
    const tableY = y + 108 * u;
    game.finishOrder.forEach((kart, i) => {
      const ry = tableY + i * rowH;
      if (kart.isPlayer) {
        ctx.fillStyle = 'rgba(255,89,100,0.30)';
        rr(ctx, x + 18 * u, ry, w - 36 * u, rowH - 5 * u, 10 * u);
        ctx.fill();
      } else if (i % 2 === 0) {
        ctx.fillStyle = 'rgba(255,248,236,0.06)';
        rr(ctx, x + 18 * u, ry, w - 36 * u, rowH - 5 * u, 10 * u);
        ctx.fill();
      }
      const mid = ry + rowH / 2 - 2 * u;
      this.text(ordinal(i + 1), x + 62 * u, mid, 17 * u, {
        weight: 900, align: 'right', color: i === 0 ? '#ffe74c' : '#ffd9a0',
      });
      ctx.fillStyle = kart.body;
      ctx.beginPath();
      ctx.arc(x + 84 * u, mid, 9 * u, 0, 6.29);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,248,236,0.6)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      this.text(kart.isPlayer ? 'Pip (you)' : kart.name, x + 104 * u, mid, 17.5 * u, { weight: kart.isPlayer ? 900 : 700 });
      this.text(formatTime(kart.finishTime), x + w - 104 * u, mid, 16.5 * u, { align: 'right', color: '#e8f4f8' });
      const gap = i === 0 ? '—' : `+${(kart.finishTime - game.finishOrder[0].finishTime).toFixed(1)}`;
      this.text(gap, x + w - 30 * u, mid, 14.5 * u, { align: 'right', color: '#9fd8e8' });
    });

    const by = y + h - 72 * u;
    this.button('again', x + 26 * u, by, (w - 68 * u) / 2, 50 * u, '↻  RACE AGAIN', mouse, { primary: true, size: 17.5 * u });
    this.button('title', x + 42 * u + (w - 68 * u) / 2, by, (w - 68 * u) / 2, 50 * u, 'THE GRID', mouse, { size: 17.5 * u });
  }
}
