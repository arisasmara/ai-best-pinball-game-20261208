// Komodo Nights — pinball physics.
// One job: move the ball and resolve every collision, with a fixed timestep.
// No drawing, no input, no sound here — this module only moves numbers and
// reports events (hits, scores, drain) back to main.js through callbacks.

import { PHYS, GEOMETRY, RULES } from './config.js';
import {
  award, bumpMultiplier, resetMultiplier,
  allTargetsLit, allRolloversLit, resetTargets, resetRollovers, POINTS,
} from './table.js';

const DEG = Math.PI / 180;

// ---- small vector helpers (module-level scratch, no per-frame allocation) --
const _v = { x: 0, y: 0 };

export function createBall() {
  return {
    x: GEOMETRY.laneBallX, y: GEOMETRY.laneBallRestY,
    vx: 0, vy: 0, r: PHYS.ballRadius,
    inLane: true,     // ball is still in the plunger lane
    launched: false,  // has left the lane into the playfield
    trail: [],        // ring of recent positions for the trail renderer
  };
}

export function createFlippers() {
  // The right flipper is the mirror of the left: its stored angle is
  // π − θ so that cos/sin give the down-LEFT rest direction and the
  // up-LEFT swing, matching the tip math and the render code.
  return {
    left:  { pivot: GEOMETRY.leftFlipperPivot,  angle: PHYS.flipperRestDeg * DEG, active: false, angVel: 0 },
    right: { pivot: GEOMETRY.rightFlipperPivot, angle: Math.PI - PHYS.flipperRestDeg * DEG, active: false, angVel: 0 },
  };
}

export function createPlunger() {
  return { charge: 0, charging: false };
}

// Flipper tip position for a flipper at its current angle.
function flipperTip(f, out) {
  out.x = f.pivot.x + PHYS.flipperLength * Math.cos(f.angle);
  out.y = f.pivot.y + PHYS.flipperLength * Math.sin(f.angle);
  return out;
}

// Closest point on segment (x1,y1)-(x2,y2) to point (px,py); writes into out.
function closestOnSegment(px, py, x1, y1, x2, y2, out) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((px - x1) * dx + (py - y1) * dy) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  out.x = x1 + t * dx;
  out.y = y1 + t * dy;
  out.t = t;
  return out;
}

const _c = { x: 0, y: 0, t: 0 };

// Collide the ball with one wall segment. Returns true on contact.
function collideSegment(ball, s, restitution) {
  closestOnSegment(ball.x, ball.y, s.x1, s.y1, s.x2, s.y2, _c);
  let dx = ball.x - _c.x, dy = ball.y - _c.y;
  let d2 = dx * dx + dy * dy;
  const r = ball.r;
  if (d2 >= r * r || d2 === 0) return false;
  const d = Math.sqrt(d2);
  const nx = dx / d, ny = dy / d;
  // Push out of the wall.
  ball.x = _c.x + nx * r;
  ball.y = _c.y + ny * r;
  // Reflect the normal component; damp the tangential one.
  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    ball.vx -= (1 + restitution) * vn * nx;
    ball.vy -= (1 + restitution) * vn * ny;
    const tx = -ny, ty = nx;
    const vt = ball.vx * tx + ball.vy * ty;
    ball.vx -= PHYS.wallFriction * vt * tx;
    ball.vy -= PHYS.wallFriction * vt * ty;
  }
  return true;
}

// Collide the ball with a circle (bumper). kick > 0 adds a radial boost.
function collideCircle(ball, cx, cy, cr, restitution, kick) {
  let dx = ball.x - cx, dy = ball.y - cy;
  let d2 = dx * dx + dy * dy;
  const minD = cr + ball.r;
  if (d2 >= minD * minD || d2 === 0) return false;
  const d = Math.sqrt(d2);
  const nx = dx / d, ny = dy / d;
  ball.x = cx + nx * minD;
  ball.y = cy + ny * minD;
  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    ball.vx -= (1 + restitution) * vn * nx;
    ball.vy -= (1 + restitution) * vn * ny;
  }
  if (kick > 0) {
    ball.vx += nx * kick;
    ball.vy += ny * kick;
  }
  return true;
}

// Point-in-triangle test for slingshots.
function pointInTriangle(px, py, s) {
  const d = (s.x2 - s.x1) * (s.y3 - s.y1) - (s.y2 - s.y1) * (s.x3 - s.x1);
  if (d === 0) return false;
  const a = ((px - s.x1) * (s.y3 - s.y1) - (py - s.y1) * (s.x3 - s.x1)) / d;
  const b = ((s.x2 - s.x1) * (py - s.y1) - (s.y2 - s.y1) * (px - s.x1)) / d;
  const c = 1 - a - b;
  return a >= 0 && b >= 0 && c >= 0;
}

// Advance the flipper angles toward their targets. Exported so the frame
// loop can animate the flippers in states where the ball is not simulated
// (e.g. serve), keeping the controls responsive everywhere. stepPhysics
// calls this too, before the flipper collision pass.
export function updateFlippers(flippers, dt) {
  for (const side of ['left', 'right']) {
    const f = flippers[side];
    // θ is the left-flipper-equivalent angle (flipperUpDeg is already
    // negative, -32°, so the up target is -0.56 rad); the right flipper
    // mirrors it through π so its tip points down-left at rest and
    // up-left when up.
    const theta = (f.active ? PHYS.flipperUpDeg : PHYS.flipperRestDeg) * DEG;
    const target = side === 'left' ? theta : Math.PI - theta;
    const speed = f.active ? PHYS.flipperSwingSpeed : PHYS.flipperReturnSpeed;
    const diff = target - f.angle;
    const maxStep = speed * dt;
    if (Math.abs(diff) <= maxStep) {
      f.angle = target;
      f.angVel = 0;
    } else {
      f.angle += Math.sign(diff) * maxStep;
      f.angVel = Math.sign(diff) * speed;
    }
  }
}

// One fixed physics step. events is a plain object the caller reads and
// clears; fields: bumper, sling, target, rollover, ramp, spinner, drained,
// skillShot. Popups are appended to events.popups as {x, y, text}.
export function stepPhysics(world, dt, events) {
  const { ball, flippers, plunger, table, score } = world;
  const g = GEOMETRY;

  // --- flippers: swing toward their target angle -------------------------
  updateFlippers(flippers, dt);

  // --- plunger: charge while held, launch on release ---------------------
  if (ball.inLane) {
    if (plunger.charging) {
      plunger.charge = Math.min(1, plunger.charge + dt / PHYS.plungerChargeTime);
    }
    // Ball rests in the lane; keep it centred.
    ball.x = g.laneBallX;
    ball.vx = 0;
    ball.vy = 0;
    return;
  }

  // --- integrate ----------------------------------------------------------
  ball.vy += PHYS.gravity * dt;
  const drag = 1 - PHYS.airDrag * dt;
  ball.vx *= drag;
  ball.vy *= drag;
  const sp2 = ball.vx * ball.vx + ball.vy * ball.vy;
  if (sp2 > PHYS.maxSpeed * PHYS.maxSpeed) {
    const s = PHYS.maxSpeed / Math.sqrt(sp2);
    ball.vx *= s;
    ball.vy *= s;
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  // Trail: record the position (capped ring, reused array).
  ball.trail.push(ball.x, ball.y);
  if (ball.trail.length > RULES.trailLength * 2) ball.trail.splice(0, 2);

  // --- lane constraint: while the ball is still high in the lane it cannot
  // cross the divider; once it rises above the divider top it may curve out.
  if (!ball.launched && ball.x > g.laneDividerX - ball.r && ball.y > g.laneDividerTopY) {
    ball.x = Math.min(Math.max(ball.x, g.laneDividerX + ball.r + 2), g.rightWallX - ball.r);
  }
  if (ball.y < g.laneDividerTopY - 40) ball.launched = true;

  // --- walls ---------------------------------------------------------------
  for (let i = 0; i < table.walls.length; i++) {
    collideSegment(ball, table.walls[i], PHYS.ballRestitution);
  }

  // --- flippers: the ball rides the flipper surface; an active flipper
  // imparts its angular velocity as a kick.
  for (const side of ['left', 'right']) {
    const f = flippers[side];
    const tip = flipperTip(f, _v);
    const seg = { x1: f.pivot.x, y1: f.pivot.y, x2: tip.x, y2: tip.y };
    closestOnSegment(ball.x, ball.y, seg.x1, seg.y1, seg.x2, seg.y2, _c);
    const dx = ball.x - _c.x, dy = ball.y - _c.y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= ball.r * ball.r || d2 === 0) continue;
    const d = Math.sqrt(d2);
    const nx = dx / d, ny = dy / d;
    ball.x = _c.x + nx * ball.r;
    ball.y = _c.y + ny * ball.r;
    // Surface velocity at the contact point from the flipper's rotation.
    const rx = _c.x - f.pivot.x, ry = _c.y - f.pivot.y;
    const svx = -f.angVel * ry, svy = f.angVel * rx;
    const rvx = ball.vx - svx, rvy = ball.vy - svy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      const e = PHYS.flipperRestitution;
      ball.vx -= (1 + e) * vn * nx;
      ball.vy -= (1 + e) * vn * ny;
      // The flipper's own motion adds energy: keep the surface velocity.
      ball.vx += svx * 0.55;
      ball.vy += svy * 0.55;
    }
  }

  // --- pop bumpers ----------------------------------------------------------
  for (const b of table.bumpers) {
    if (collideCircle(ball, b.x, b.y, b.r, PHYS.bumperRestitution, PHYS.bumperKick)) {
      if (b.flash <= 0) {
        b.flash = 1;
        const pts = award(score, POINTS.bumper);
        events.bumper = { x: b.x, y: b.y };
        events.popups.push({ x: b.x, y: b.y - b.r - 10, text: `+${pts}` });
        events.scoreChanged = true;
      }
    }
    if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 4);
  }

  // --- slingshots -----------------------------------------------------------
  for (const s of table.slingshots) {
    if (s.flash > 0) s.flash = Math.max(0, s.flash - dt * 4);
    if (pointInTriangle(ball.x, ball.y, s)) {
      // Kick away from the triangle's centre.
      const cx = (s.x1 + s.x2 + s.x3) / 3, cy = (s.y1 + s.y2 + s.y3) / 3;
      let dx = ball.x - cx, dy = ball.y - cy;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      ball.vx += (dx / d) * PHYS.slingKick;
      ball.vy += (dy / d) * PHYS.slingKick - 120;
      ball.x += (dx / d) * (ball.r + 2);
      ball.y += (dy / d) * (ball.r + 2);
      if (s.flash <= 0) {
        s.flash = 1;
        const pts = award(score, POINTS.slingshot);
        events.sling = { x: cx, y: cy };
        events.popups.push({ x: cx, y: cy - 10, text: `+${pts}` });
        events.scoreChanged = true;
      }
    }
  }

  // --- drop targets ---------------------------------------------------------
  for (const t of table.targets) {
    if (t.flash > 0) t.flash = Math.max(0, t.flash - dt * 4);
    if (!t.lit) {
      const dx = ball.x - t.x, dy = ball.y - t.y;
      if (dx * dx + dy * dy < (t.r + ball.r) * (t.r + ball.r)) {
        t.lit = true;
        t.flash = 1;
        const pts = award(score, POINTS.target);
        events.target = { x: t.x, y: t.y };
        events.popups.push({ x: t.x, y: t.y - 18, text: `+${pts}` });
        events.scoreChanged = true;
        // Bounce the ball off the target face.
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        ball.vx = (dx / d) * 320;
        ball.vy = (dy / d) * 320 - 60;
        if (allTargetsLit(table)) {
          const bonus = award(score, POINTS.targetBankBonus, false);
          bumpMultiplier(score);
          events.popups.push({ x: 380, y: 300, text: `BANK +${bonus}  x${score.multiplier}` });
          events.bankComplete = true;
          resetTargets(table);
        }
      }
    }
  }

  // --- rollover lanes -------------------------------------------------------
  for (const r of table.rollovers) {
    if (r.flash > 0) r.flash = Math.max(0, r.flash - dt * 4);
    if (!r.lit) {
      const dx = ball.x - r.x, dy = ball.y - r.y;
      if (dx * dx + dy * dy < (r.r + ball.r) * (r.r + ball.r)) {
        r.lit = true;
        r.flash = 1;
        const pts = award(score, POINTS.rollover);
        events.rollover = { x: r.x, y: r.y };
        events.popups.push({ x: r.x, y: r.y + 24, text: `+${pts}` });
        events.scoreChanged = true;
        // Skill shot: the ball is still rising on its very first launch and
        // threads a rollover on the way up.
        if (ball.vy < 0 && score.ballsPlayed === 0 && !events.skillShot) {
          const bonus = award(score, POINTS.skillShot, false);
          events.popups.push({ x: 380, y: 240, text: `SKILL SHOT +${bonus}` });
          events.skillShot = true;
        }
        if (allRolloversLit(table)) {
          const bonus = award(score, POINTS.rolloverSetBonus, false);
          bumpMultiplier(score);
          events.popups.push({ x: 380, y: 260, text: `LANES +${bonus}  x${score.multiplier}` });
          events.lanesComplete = true;
          resetRollovers(table);
        }
      }
    }
  }

  // --- spinner --------------------------------------------------------------
  {
    const s = table.spinner;
    if (s.flash > 0) s.flash = Math.max(0, s.flash - dt * 4);
    const dx = ball.x - s.x, dy = ball.y - s.y;
    if (dx * dx + dy * dy < (s.r + ball.r) * (s.r + ball.r)) {
      s.spin = 14;
      if (s.flash <= 0) {
        s.flash = 1;
        const pts = award(score, POINTS.spinner);
        events.spinner = { x: s.x, y: s.y };
        events.popups.push({ x: s.x, y: s.y - 24, text: `+${pts}` });
        events.scoreChanged = true;
      }
      // Let the ball through with a small sideways shove.
      ball.vx += (dx >= 0 ? 1 : -1) * 60;
    }
    if (s.spin > 0) s.spin = Math.max(0, s.spin - dt * 6);
  }

  // --- ramp: score when the ball reaches the ramp exit at speed ------------
  {
    const ramp = table.ramp;
    if (ramp.cooldown > 0) ramp.cooldown -= dt;
    const dx = ball.x - ramp.exitX, dy = ball.y - ramp.exitY;
    const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
    if (ramp.cooldown <= 0 && dx * dx + dy * dy < 40 * 40 && speed > PHYS.rampMinSpeed * 0.5) {
      ramp.cooldown = 1.5;
      ramp.flash = 1;
      const pts = award(score, POINTS.ramp);
      events.ramp = { x: ramp.exitX, y: ramp.exitY };
      events.popups.push({ x: ramp.exitX, y: ramp.exitY - 16, text: `RAMP +${pts}` });
      events.scoreChanged = true;
    }
    if (ramp.flash > 0) ramp.flash = Math.max(0, ramp.flash - dt * 3);
  }

  // --- drain ----------------------------------------------------------------
  if (ball.y - ball.r > GEOMETRY.drainY) {
    events.drained = true;
  }

  // --- ball fell back into the plunger lane: re-engage the plunger --------
  // A weak launch (or a ball that rolls back down the lane) lands on the
  // lane floor instead of draining. When it settles there, snap it to the
  // rest position and hand it back to the serve state. The speed check is
  // what keeps this from firing at the moment of launch (the ball leaves
  // the plunger fast); no launched flag is needed.
  if (!events.drained && !ball.inLane
      && ball.x > GEOMETRY.laneDividerX + ball.r
      && ball.y > GEOMETRY.laneBallRestY - 10
      && Math.abs(ball.vx) < 80 && Math.abs(ball.vy) < 80) {
    ball.x = GEOMETRY.laneBallX;
    ball.y = GEOMETRY.laneBallRestY;
    ball.vx = 0;
    ball.vy = 0;
    ball.inLane = true;
    ball.launched = false;
    ball.trail.length = 0;
    events.ballReturned = true;
  }

  // --- keep the ball inside the table horizontally (safety net) -------------
  if (ball.x < GEOMETRY.leftWallX - 40) ball.x = GEOMETRY.leftWallX - 40;
  if (ball.x > GEOMETRY.rightWallX + 40) ball.x = GEOMETRY.rightWallX + 40;
}

// Launch the ball from the plunger lane with the current charge.
export function launchBall(ball, plunger) {
  const power = plunger.charge;
  ball.inLane = false;
  ball.launched = false;
  ball.vx = 0;
  ball.vy = -(PHYS.plungerMin + (PHYS.plungerMax - PHYS.plungerMin) * power);
  ball.x = GEOMETRY.laneBallX;
  plunger.charge = 0;
  plunger.charging = false;
}

// Put the ball back in the lane for the next serve.
export function serveBall(ball, plunger) {
  ball.x = GEOMETRY.laneBallX;
  ball.y = GEOMETRY.laneBallRestY;
  ball.vx = 0;
  ball.vy = 0;
  ball.inLane = true;
  ball.launched = false;
  ball.trail.length = 0;
  plunger.charge = 0;
  plunger.charging = false;
}

// Nudge: a small impulse to the ball (mouse click), with a cooldown the
// caller enforces. Returns false when the ball is in the lane.
export function nudgeBall(ball, nx, ny) {
  if (ball.inLane) return false;
  ball.vx += nx * PHYS.nudgeImpulse;
  ball.vy += ny * PHYS.nudgeImpulse;
  return true;
}
