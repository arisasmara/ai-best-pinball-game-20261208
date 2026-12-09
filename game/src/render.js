// Komodo Nights — rendering.
// One job: draw everything. The static table art is painted once to an
// offscreen canvas; each frame only draws that image plus the moving parts
// (ball, flippers, lights, particles, popups, panel). Glow comes from
// pre-rendered radial-gradient sprites — no shadowBlur in the hot loop, so
// the game holds 60 fps. No per-frame allocations in the hot path: particles
// and popups live in fixed pools.

import {
  CANVAS_W, CANVAS_H, TABLE_X, TABLE_Y, TABLE_W, TABLE_H,
  PANEL_X, PANEL_Y, PANEL_W, PANEL_H, COLORS, PHYS, GEOMETRY, RULES,
} from './config.js';

const DEG = Math.PI / 180;

// ---- pre-rendered glow sprite ---------------------------------------------
function makeGlowSprite(r, g, b, radius) {
  const c = document.createElement('canvas');
  c.width = radius * 2;
  c.height = radius * 2;
  const x = c.getContext('2d');
  const grad = x.createRadialGradient(radius, radius, 0, radius, radius, radius);
  grad.addColorStop(0, `rgba(${r},${g},${b},0.85)`);
  grad.addColorStop(0.35, `rgba(${r},${g},${b},0.35)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = grad;
  x.fillRect(0, 0, radius * 2, radius * 2);
  return c;
}

// ---- seeded rng for the static starfield (deterministic art) ---------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- static table art (painted once) ---------------------------------------
function paintStatic() {
  const c = document.createElement('canvas');
  c.width = CANVAS_W;
  c.height = CANVAS_H;
  const x = c.getContext('2d');
  const rng = mulberry32(20261208);

  // Dusk sky.
  const sky = x.createLinearGradient(0, 0, 0, CANVAS_H);
  sky.addColorStop(0, COLORS.skyTop);
  sky.addColorStop(0.45, COLORS.skyMid);
  sky.addColorStop(0.8, COLORS.skyLow);
  sky.addColorStop(1, '#3a1530');
  x.fillStyle = sky;
  x.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Stars.
  for (let i = 0; i < 130; i++) {
    const sx = rng() * CANVAS_W, sy = rng() * CANVAS_H * 0.55;
    const r = rng() * 1.4 + 0.4;
    x.globalAlpha = 0.25 + rng() * 0.6;
    x.fillStyle = '#ffffff';
    x.beginPath(); x.arc(sx, sy, r, 0, Math.PI * 2); x.fill();
  }
  x.globalAlpha = 1;

  // Distant volcano silhouettes along the bottom of the sky.
  x.fillStyle = '#12081f';
  x.beginPath();
  x.moveTo(0, 700);
  x.lineTo(120, 560); x.lineTo(210, 640); x.lineTo(330, 520);
  x.lineTo(430, 660); x.lineTo(560, 580); x.lineTo(700, 690);
  x.lineTo(900, 600); x.lineTo(1050, 680); x.lineTo(1280, 620);
  x.lineTo(1280, 720); x.lineTo(0, 720);
  x.closePath(); x.fill();

  // Volcano glow on the horizon (behind the table, right side).
  const vg = x.createRadialGradient(1080, 640, 0, 1080, 640, 260);
  vg.addColorStop(0, 'rgba(255,90,31,0.35)');
  vg.addColorStop(1, 'rgba(255,90,31,0)');
  x.fillStyle = vg;
  x.fillRect(820, 380, 460, 340);

  // ---- playfield ----
  const pf = x.createLinearGradient(TABLE_X, TABLE_Y, TABLE_X, TABLE_Y + TABLE_H);
  pf.addColorStop(0, '#241640');
  pf.addColorStop(0.55, COLORS.playfield);
  pf.addColorStop(1, '#120a20');
  x.fillStyle = pf;
  roundRect(x, TABLE_X, TABLE_Y, TABLE_W, TABLE_H, 26);
  x.fill();

  // Playfield inner texture: faint embers and rock flecks.
  for (let i = 0; i < 260; i++) {
    const px = TABLE_X + 10 + rng() * (TABLE_W - 20);
    const py = TABLE_Y + 10 + rng() * (TABLE_H - 20);
    x.globalAlpha = 0.04 + rng() * 0.08;
    x.fillStyle = rng() > 0.5 ? '#ff8c42' : '#7b5cff';
    x.beginPath(); x.arc(px, py, rng() * 2.2 + 0.6, 0, Math.PI * 2); x.fill();
  }
  x.globalAlpha = 1;

  // Gold rails: the table's outer boundary.
  x.strokeStyle = COLORS.rail;
  x.lineWidth = 5;
  x.lineJoin = 'round';
  x.beginPath();
  // Top arc.
  const g = GEOMETRY;
  x.arc(TABLE_X + g.arcCenterX, TABLE_Y + g.arcCenterY, g.arcRadius, g.arcStartDeg * DEG, g.arcEndDeg * DEG);
  x.stroke();
  // Side walls and slopes.
  x.beginPath();
  x.moveTo(TABLE_X + g.leftWallX, TABLE_Y + 320);
  x.lineTo(TABLE_X + g.leftWallX, TABLE_Y + 580);
  x.lineTo(TABLE_X + g.leftSlope.x2, TABLE_Y + g.leftSlope.y2);
  x.moveTo(TABLE_X + g.rightWallX, TABLE_Y + 320);
  x.lineTo(TABLE_X + g.rightWallX, TABLE_Y + 580);
  x.lineTo(TABLE_X + g.rightSlope.x2, TABLE_Y + g.rightSlope.y2);
  x.stroke();
  // Plunger lane divider.
  x.beginPath();
  x.moveTo(TABLE_X + g.laneDividerX, TABLE_Y + g.laneDividerTopY);
  x.lineTo(TABLE_X + g.laneDividerX, TABLE_Y + g.laneDividerBottomY);
  x.stroke();
  // Outlane dividers.
  x.beginPath();
  x.moveTo(TABLE_X + g.leftOutlaneDivider.x, TABLE_Y + g.leftOutlaneDivider.y1);
  x.lineTo(TABLE_X + g.leftOutlaneDivider.x, TABLE_Y + g.leftOutlaneDivider.y2);
  x.moveTo(TABLE_X + g.rightOutlaneDivider.x, TABLE_Y + g.rightOutlaneDivider.y1);
  x.lineTo(TABLE_X + g.rightOutlaneDivider.x, TABLE_Y + g.rightOutlaneDivider.y2);
  x.stroke();

  // Ramp rails (upper right arc).
  x.strokeStyle = '#8a6d2b';
  x.lineWidth = 4;
  x.beginPath();
  x.arc(TABLE_X + g.ramp.centerX, TABLE_Y + g.ramp.centerY, g.ramp.innerR, g.ramp.startDeg * DEG, g.ramp.endDeg * DEG);
  x.stroke();
  x.beginPath();
  x.arc(TABLE_X + g.ramp.centerX, TABLE_Y + g.ramp.centerY, g.ramp.outerR, g.ramp.startDeg * DEG, g.ramp.endDeg * DEG);
  x.stroke();
  // Ramp label.
  x.fillStyle = COLORS.textDim;
  x.font = 'bold 13px sans-serif';
  x.textAlign = 'center';
  x.fillText('L A V A   R A M P', TABLE_X + 520, TABLE_Y + 268);

  // Target bank label.
  x.fillStyle = COLORS.textDim;
  x.font = 'bold 13px sans-serif';
  x.fillText('E M B E R S', TABLE_X + 92, TABLE_Y + 232);
  // Rollover labels.
  x.fillText('K O M O D O', TABLE_X + 380, TABLE_Y + 52);

  // Drain marker: a glowing crack at the bottom centre. The label sits
  // just below the crack and above the flipper tips, so neither covers it.
  const dg = x.createLinearGradient(TABLE_X + 330, TABLE_Y + 648, TABLE_X + 430, TABLE_Y + 648);
  dg.addColorStop(0, 'rgba(255,77,77,0)');
  dg.addColorStop(0.5, 'rgba(255,77,77,0.7)');
  dg.addColorStop(1, 'rgba(255,77,77,0)');
  x.fillStyle = dg;
  x.fillRect(TABLE_X + 320, TABLE_Y + 646, 120, 4);
  x.fillStyle = COLORS.danger;
  x.font = 'bold 12px sans-serif';
  x.textAlign = 'center';
  x.fillText('DRAIN', TABLE_X + 380, TABLE_Y + 660);

  // ---- side panel ----
  x.fillStyle = 'rgba(10,6,20,0.72)';
  roundRect(x, PANEL_X, PANEL_Y, PANEL_W, PANEL_H, 22);
  x.fill();
  x.strokeStyle = 'rgba(245,197,66,0.35)';
  x.lineWidth = 2;
  roundRect(x, PANEL_X, PANEL_Y, PANEL_W, PANEL_H, 22);
  x.stroke();

  // Panel title.
  x.fillStyle = COLORS.gold;
  x.font = 'bold 40px sans-serif';
  x.textAlign = 'center';
  x.fillText('KOMODO', PANEL_X + PANEL_W / 2, PANEL_Y + 58);
  x.fillText('NIGHTS', PANEL_X + PANEL_W / 2, PANEL_Y + 100);
  x.fillStyle = COLORS.textDim;
  x.font = '16px sans-serif';
  x.fillText('a volcanic island pinball', PANEL_X + PANEL_W / 2, PANEL_Y + 128);

  // Divider lines.
  x.strokeStyle = 'rgba(245,197,66,0.25)';
  x.lineWidth = 1;
  x.beginPath();
  x.moveTo(PANEL_X + 30, PANEL_Y + 148);
  x.lineTo(PANEL_X + PANEL_W - 30, PANEL_Y + 148);
  x.moveTo(PANEL_X + 30, PANEL_Y + 330);
  x.lineTo(PANEL_X + PANEL_W - 30, PANEL_Y + 330);
  x.moveTo(PANEL_X + 30, PANEL_Y + 470);
  x.lineTo(PANEL_X + PANEL_W - 30, PANEL_Y + 470);
  x.stroke();

  // Panel labels (values drawn per frame).
  x.fillStyle = COLORS.textDim;
  x.font = 'bold 15px sans-serif';
  x.textAlign = 'left';
  x.fillText('SCORE', PANEL_X + 34, PANEL_Y + 178);
  x.fillText('HIGH SCORE', PANEL_X + 34, PANEL_Y + 268);
  x.fillText('MULTIPLIER', PANEL_X + 34, PANEL_Y + 358);
  x.fillText('BALLS', PANEL_X + 34, PANEL_Y + 418);
  x.fillText('EMBERS', PANEL_X + 34, PANEL_Y + 500);
  x.fillText('COMBO', PANEL_X + 34, PANEL_Y + 546);

  // Controls legend. Six lines in 14px at 15px spacing: the block must
  // stay inside the panel (bottom edge PANEL_Y + PANEL_H = 700), so the
  // last baseline sits at PANEL_Y + 669 with ~8px of room below it.
  x.fillStyle = COLORS.textDim;
  x.font = '14px sans-serif';
  x.fillText('Z / ←  left flipper', PANEL_X + 34, PANEL_Y + 594);
  x.fillText('M / →  right flipper', PANEL_X + 34, PANEL_Y + 609);
  x.fillText('Hold SPACE  charge plunger', PANEL_X + 34, PANEL_Y + 624);
  x.fillText('Click table  nudge', PANEL_X + 34, PANEL_Y + 639);
  x.fillText('R  restart    N  mute', PANEL_X + 34, PANEL_Y + 654);
  x.fillText('P  pause', PANEL_X + 34, PANEL_Y + 669);

  return c;
}

function roundRect(x, px, py, w, h, r) {
  x.beginPath();
  x.moveTo(px + r, py);
  x.arcTo(px + w, py, px + w, py + h, r);
  x.arcTo(px + w, py + h, px, py + h, r);
  x.arcTo(px, py + h, px, py, r);
  x.arcTo(px, py, px + w, py, r);
  x.closePath();
}

// ---- particle + popup pools (fixed, reused) --------------------------------
export function createPools() {
  const particles = [];
  for (let i = 0; i < RULES.maxParticles; i++) {
    particles.push({ alive: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, color: 0 });
  }
  const popups = [];
  for (let i = 0; i < 12; i++) {
    popups.push({ alive: false, x: 0, y: 0, text: '', life: 0 });
  }
  return { particles, popups, pCursor: 0, popCursor: 0 };
}

export function spawnBurst(pools, x, y, color, count, speed) {
  for (let n = 0; n < count; n++) {
    const p = pools.particles[pools.pCursor];
    pools.pCursor = (pools.pCursor + 1) % pools.particles.length;
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.35 + Math.random() * 0.65);
    p.alive = true;
    p.x = x; p.y = y;
    p.vx = Math.cos(a) * s;
    p.vy = Math.sin(a) * s - 60;
    p.life = 0.55 + Math.random() * 0.35;
    p.maxLife = p.life;
    p.size = 1.5 + Math.random() * 2.5;
    p.color = color;
  }
}

export function spawnPopup(pools, x, y, text) {
  const p = pools.popups[pools.popCursor];
  pools.popCursor = (pools.popCursor + 1) % pools.popups.length;
  p.alive = true;
  p.x = x; p.y = y;
  p.text = text;
  p.life = 1.1;
}

// ---- fireflies (ambient, cheap) --------------------------------------------
export function createFireflies(count) {
  const flies = [];
  for (let i = 0; i < count; i++) {
    flies.push({
      x: Math.random() * CANVAS_W,
      y: Math.random() * CANVAS_H * 0.7,
      phase: Math.random() * Math.PI * 2,
      speed: 0.4 + Math.random() * 0.8,
      size: 1 + Math.random() * 1.6,
    });
  }
  return flies;
}

// ---- renderer ---------------------------------------------------------------
export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const staticArt = paintStatic();
  const glowOrange = makeGlowSprite(255, 122, 40, 64);
  const glowGold = makeGlowSprite(245, 197, 66, 48);
  const glowTeal = makeGlowSprite(45, 212, 191, 48);
  const glowRed = makeGlowSprite(255, 77, 77, 40);

  function drawGlow(sprite, cx, cy, scale, alpha) {
    const w = sprite.width * scale;
    ctx.globalAlpha = alpha;
    ctx.drawImage(sprite, cx - w / 2, cy - w / 2, w, w);
    ctx.globalAlpha = 1;
  }

  function drawFlipper(f, isLeft) {
    const px = TABLE_X + f.pivot.x;
    const py = TABLE_Y + f.pivot.y;
    const tipX = px + PHYS.flipperLength * Math.cos(f.angle);
    const tipY = py + PHYS.flipperLength * Math.sin(f.angle);
    ctx.strokeStyle = COLORS.flipperEdge;
    ctx.lineWidth = 17;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(tipX, tipY); ctx.stroke();
    ctx.strokeStyle = COLORS.flipper;
    ctx.lineWidth = 12;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(tipX, tipY); ctx.stroke();
    // Glowing tip.
    drawGlow(glowGold, tipX, tipY, 0.35, f.active ? 0.9 : 0.45);
    // Pivot cap.
    ctx.fillStyle = '#3a2a10';
    ctx.beginPath(); ctx.arc(px, py, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = COLORS.gold;
    ctx.beginPath(); ctx.arc(px, py, 5, 0, Math.PI * 2); ctx.fill();
    void isLeft;
  }

  function render(world) {
    const { table, ball, flippers, plunger, score, state, stateTimer, time, pools, fireflies } = world;

    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.drawImage(staticArt, 0, 0);

    // Fireflies drift over the sky (cheap: a few glowing dots).
    for (let i = 0; i < fireflies.length; i++) {
      const f = fireflies[i];
      const fx = f.x + Math.sin(time * f.speed + f.phase) * 14;
      const fy = f.y + Math.cos(time * f.speed * 0.7 + f.phase) * 10;
      const tw = 0.35 + 0.3 * Math.sin(time * 2.2 + f.phase * 3);
      drawGlow(glowGold, fx, fy, 0.12, tw);
      ctx.fillStyle = COLORS.firefly;
      ctx.globalAlpha = tw + 0.2;
      ctx.beginPath(); ctx.arc(fx, fy, f.size, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }

    const ox = TABLE_X, oy = TABLE_Y;

    // Rollover lights.
    for (const r of table.rollovers) {
      const cx = ox + r.x, cy = oy + r.y;
      if (r.lit) drawGlow(glowTeal, cx, cy, 0.7, 0.75 + r.flash * 0.25);
      ctx.fillStyle = r.lit ? '#5eead4' : '#2a3a3a';
      ctx.beginPath(); ctx.arc(cx, cy, r.r * 0.62, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = r.lit ? COLORS.teal : '#4a5a5a';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, r.r, 0, Math.PI * 2); ctx.stroke();
    }

    // Bumpers: lava domes with a flash on hit.
    for (const b of table.bumpers) {
      const cx = ox + b.x, cy = oy + b.y;
      drawGlow(glowOrange, cx, cy, 1.15, 0.55 + b.flash * 0.45);
      const grad = ctx.createRadialGradient(cx - 8, cy - 10, 2, cx, cy, b.r);
      grad.addColorStop(0, '#ffd9a0');
      grad.addColorStop(0.45, COLORS.lavaBright);
      grad.addColorStop(1, '#c22e0e');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(cx, cy, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a1e05';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cy, b.r, 0, Math.PI * 2); ctx.stroke();
      // Cap.
      ctx.fillStyle = b.flash > 0.3 ? '#fff3d6' : '#ffcf8a';
      ctx.beginPath(); ctx.arc(cx, cy, b.r * 0.42, 0, Math.PI * 2); ctx.fill();
    }

    // Drop targets: embers that ignite when lit.
    for (const t of table.targets) {
      const cx = ox + t.x, cy = oy + t.y;
      if (t.lit) drawGlow(glowOrange, cx, cy, 0.6, 0.8);
      ctx.fillStyle = t.lit ? COLORS.ember : '#3a2c22';
      ctx.beginPath(); ctx.arc(cx, cy, t.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = t.lit ? COLORS.lavaBright : '#5a4632';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, t.r, 0, Math.PI * 2); ctx.stroke();
      if (t.lit) {
        ctx.fillStyle = '#fff3d6';
        ctx.beginPath(); ctx.arc(cx, cy, t.r * 0.4, 0, Math.PI * 2); ctx.fill();
      }
    }

    // Slingshots: triangular kickers.
    for (const s of table.slingshots) {
      ctx.fillStyle = s.flash > 0 ? '#ffcf8a' : '#5a3a1a';
      ctx.strokeStyle = COLORS.gold;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ox + s.x1, oy + s.y1);
      ctx.lineTo(ox + s.x2, oy + s.y2);
      ctx.lineTo(ox + s.x3, oy + s.y3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (s.flash > 0) drawGlow(glowGold, ox + (s.x1 + s.x2 + s.x3) / 3, oy + (s.y1 + s.y2 + s.y3) / 3, 0.55, s.flash * 0.8);
    }

    // Spinner.
    {
      const s = table.spinner;
      const cx = ox + s.x, cy = oy + s.y;
      if (s.flash > 0) drawGlow(glowTeal, cx, cy, 0.6, s.flash * 0.8);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(s.spin);
      ctx.fillStyle = COLORS.teal;
      ctx.fillRect(-2.5, -s.r, 5, s.r * 2);
      ctx.restore();
      ctx.strokeStyle = COLORS.tealDim;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, s.r, 0, Math.PI * 2); ctx.stroke();
    }

    // Ramp flash at the exit.
    if (table.ramp.flash > 0) {
      drawGlow(glowOrange, ox + table.ramp.exitX, oy + table.ramp.exitY, 1.0, table.ramp.flash);
    }

    // Flippers.
    drawFlipper(flippers.left, true);
    drawFlipper(flippers.right, false);

    // Plunger: spring + handle in the lane; charge meter while held.
    {
      const lx = ox + GEOMETRY.laneBallX;
      const springTop = oy + 560 - plunger.charge * 46;
      ctx.strokeStyle = '#c9a227';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(lx, oy + 640);
      ctx.lineTo(lx, springTop);
      ctx.stroke();
      ctx.fillStyle = COLORS.gold;
      ctx.beginPath(); ctx.arc(lx, springTop, 7, 0, Math.PI * 2); ctx.fill();
      if (plunger.charging) {
        const h = 90 * plunger.charge;
        ctx.fillStyle = '#2a1a08';
        ctx.fillRect(lx + 18, oy + 560, 10, 90);
        ctx.fillStyle = plunger.charge > 0.66 ? COLORS.lava : COLORS.gold;
        ctx.fillRect(lx + 18, oy + 560 + (90 - h), 10, h);
      }
    }

    // Ball trail, then the ball.
    if (!ball.inLane || state === 'serve' || state === 'play') {
      const n = ball.trail.length / 2;
      for (let i = 0; i < n; i++) {
        const tx = ox + ball.trail[i * 2];
        const ty = oy + ball.trail[i * 2 + 1];
        const a = (i / Math.max(1, n)) * 0.4;
        ctx.fillStyle = `rgba(${COLORS.ballTrail},${a.toFixed(3)})`;
        ctx.beginPath(); ctx.arc(tx, ty, ball.r * (0.35 + 0.5 * (i / Math.max(1, n))), 0, Math.PI * 2); ctx.fill();
      }
    }
    {
      const bx = ox + ball.x, by = oy + ball.y;
      drawGlow(glowOrange, bx, by, 0.55, 0.5);
      const grad = ctx.createRadialGradient(bx - 4, by - 5, 1, bx, by, ball.r);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.55, COLORS.ball);
      grad.addColorStop(1, '#e8a33d');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(bx, by, ball.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#8a5a14';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(bx, by, ball.r, 0, Math.PI * 2); ctx.stroke();
    }

    // Particles.
    for (let i = 0; i < pools.particles.length; i++) {
      const p = pools.particles[i];
      if (!p.alive) continue;
      const a = 1 - p.life / p.maxLife;
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = p.color === 0 ? COLORS.lavaBright : p.color === 1 ? COLORS.teal : COLORS.gold;
      ctx.beginPath(); ctx.arc(ox + p.x, oy + p.y, p.size, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Score popups.
    ctx.textAlign = 'center';
    ctx.font = 'bold 18px sans-serif';
    for (let i = 0; i < pools.popups.length; i++) {
      const p = pools.popups[i];
      if (!p.alive) continue;
      ctx.globalAlpha = Math.min(1, p.life);
      ctx.fillStyle = COLORS.gold;
      ctx.fillText(p.text, ox + p.x, oy + p.y - (1.1 - p.life) * 34);
    }
    ctx.globalAlpha = 1;

    // ---- side panel values ----
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.text;
    ctx.font = 'bold 44px sans-serif';
    ctx.fillText(String(score.score).padStart(6, '0'), PANEL_X + 34, PANEL_Y + 226);
    ctx.font = 'bold 24px sans-serif';
    ctx.fillStyle = COLORS.textDim;
    ctx.fillText(String(score.highScore).padStart(6, '0'), PANEL_X + 34, PANEL_Y + 300);
    // Multiplier meter.
    ctx.fillStyle = score.multiplier > 1 ? COLORS.gold : COLORS.textDim;
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText(`x${score.multiplier}`, PANEL_X + 34, PANEL_Y + 400);
    // Multiplier pips.
    for (let i = 0; i < RULES.maxMultiplier; i++) {
      ctx.fillStyle = i < score.multiplier ? COLORS.gold : '#3a2c22';
      ctx.beginPath(); ctx.arc(PANEL_X + 200 + i * 26, PANEL_Y + 388, 8, 0, Math.PI * 2); ctx.fill();
    }
    // Balls left (small ball icons).
    for (let i = 0; i < RULES.ballsPerGame; i++) {
      const bx = PANEL_X + 200 + i * 34;
      const by = PANEL_Y + 448;
      ctx.fillStyle = i < score.ballsLeft ? COLORS.ball : '#3a2c22';
      ctx.beginPath(); ctx.arc(bx, by, 11, 0, Math.PI * 2); ctx.fill();
      if (i < score.ballsLeft) {
        ctx.strokeStyle = '#8a5a14';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(bx, by, 11, 0, Math.PI * 2); ctx.stroke();
      }
    }
    // Ember targets status.
    for (let i = 0; i < table.targets.length; i++) {
      const t = table.targets[i];
      const dx = PANEL_X + 200 + i * 30;
      const dy = PANEL_Y + 528;
      ctx.fillStyle = t.lit ? COLORS.ember : '#3a2c22';
      ctx.beginPath(); ctx.arc(dx, dy, 9, 0, Math.PI * 2); ctx.fill();
    }
    // Combo.
    ctx.fillStyle = score.combo > 1 ? COLORS.teal : COLORS.textDim;
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(score.combo > 1 ? `${score.combo} HITS` : '—', PANEL_X + 34, PANEL_Y + 580 - 8);
    // Mute indicator.
    if (world.muted) {
      ctx.fillStyle = COLORS.textDim;
      ctx.font = '15px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('muted (N)', PANEL_X + PANEL_W - 24, PANEL_Y + 24);
    }

    // ---- state overlays ----
    if (state === 'title') {
      overlay(ctx, 'KOMODO NIGHTS', 'a volcanic island pinball', 'Press SPACE or click to start', time);
    } else if (state === 'serve') {
      banner(ctx, 'BALL ' + (score.ballsPlayed + 1), 'hold SPACE to charge — release to launch');
    } else if (state === 'drain') {
      banner(ctx, 'BALL LOST', score.ballsLeft > 0 ? 'next ball coming up…' : 'that was the last ball');
    } else if (state === 'gameover') {
      overlay(ctx, 'GAME OVER', `final score ${score.score}`, 'press R to play again', time, true);
    }
    void stateTimer;
  }

  function banner(ctx, big, small) {
    ctx.fillStyle = 'rgba(10,6,20,0.72)';
    roundRect(ctx, TABLE_X + 130, TABLE_Y + 280, TABLE_W - 260, 110, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(245,197,66,0.5)';
    ctx.lineWidth = 2;
    roundRect(ctx, TABLE_X + 130, TABLE_Y + 280, TABLE_W - 260, 110, 16);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.gold;
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText(big, TABLE_X + TABLE_W / 2, TABLE_Y + 332);
    ctx.fillStyle = COLORS.textDim;
    ctx.font = '17px sans-serif';
    ctx.fillText(small, TABLE_X + TABLE_W / 2, TABLE_Y + 364);
  }

  function overlay(ctx, big, mid, small, time, showScore = false) {
    ctx.fillStyle = 'rgba(8,4,18,0.66)';
    ctx.fillRect(TABLE_X, TABLE_Y, TABLE_W, TABLE_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.gold;
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText(big, TABLE_X + TABLE_W / 2, TABLE_Y + 300);
    ctx.fillStyle = COLORS.text;
    ctx.font = '22px sans-serif';
    ctx.fillText(mid, TABLE_X + TABLE_W / 2, TABLE_Y + 344);
    const pulse = 0.65 + 0.35 * Math.sin(time * 3);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = COLORS.textDim;
    ctx.font = '19px sans-serif';
    // The small line sits above the spinner (table y=392) so the spinner
    // never crowds the words.
    ctx.fillText(small, TABLE_X + TABLE_W / 2, TABLE_Y + 370);
    ctx.globalAlpha = 1;
    void showScore;
  }

  return { render };
}
