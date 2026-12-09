// Komodo Nights — table layout and scoring rules.
// One job: turn the geometry in config.js into the walls, features and
// scoring state the physics and renderer use. No drawing here, no input here.

import { GEOMETRY, SCORE, RULES } from './config.js';

const DEG = Math.PI / 180;

// Sample an arc into short line segments so the ball collides with it
// exactly like any other wall.
function arcSegments(cx, cy, r, degA, degB, stepDeg) {
  const segs = [];
  const dir = degB > degA ? 1 : -1;
  let prev = null;
  for (let d = degA; ; d += dir * stepDeg) {
    if ((dir > 0 && d > degB) || (dir < 0 && d < degB)) d = degB;
    const x = cx + r * Math.cos(d * DEG);
    const y = cy + r * Math.sin(d * DEG);
    if (prev) segs.push({ x1: prev.x, y1: prev.y, x2: x, y2: y });
    prev = { x, y };
    if (d === degB) break;
  }
  return segs;
}

export function buildTable() {
  const g = GEOMETRY;
  const walls = [];

  // Top arc: from the left wall, over the crown, to the right wall.
  const arc = arcSegments(
    g.arcCenterX, g.arcCenterY, g.arcRadius,
    g.arcStartDeg, g.arcEndDeg, 6,
  );
  walls.push(...arc);

  // Side walls below the arc. The left wall ends where the left slope
  // starts (580); the right wall runs all the way to the lane floor (640)
  // so the plunger lane is fully enclosed on its right side.
  walls.push({ x1: g.leftWallX, y1: 320, x2: g.leftWallX, y2: 580 });
  walls.push({ x1: g.rightWallX, y1: 320, x2: g.rightWallX, y2: 640 });
  // Bottom slopes feeding the inlanes.
  walls.push(g.leftSlope, g.rightSlope);
  // Plunger-lane divider and floor.
  walls.push({
    x1: g.laneDividerX, y1: g.laneDividerTopY,
    x2: g.laneDividerX, y2: g.laneDividerBottomY,
  });
  walls.push(g.laneFloor);
  // Outlane dividers.
  walls.push({
    x1: g.leftOutlaneDivider.x, y1: g.leftOutlaneDivider.y1,
    x2: g.leftOutlaneDivider.x, y2: g.leftOutlaneDivider.y2,
  });
  walls.push({
    x1: g.rightOutlaneDivider.x, y1: g.rightOutlaneDivider.y1,
    x2: g.rightOutlaneDivider.x, y2: g.rightOutlaneDivider.y2,
  });

  // Ramp rails: two polylines sampled from the ramp arc.
  const ramp = g.ramp;
  const inner = arcSegments(ramp.centerX, ramp.centerY, ramp.innerR, ramp.startDeg, ramp.endDeg, 8);
  const outer = arcSegments(ramp.centerX, ramp.centerY, ramp.outerR, ramp.startDeg, ramp.endDeg, 8);
  walls.push(...inner, ...outer);

  return {
    walls,
    bumpers: g.bumpers.map((b) => ({ ...b, flash: 0 })),
    targets: g.targets.map((t) => ({ ...t, lit: false, flash: 0 })),
    rollovers: g.rollovers.map((r) => ({ ...r, lit: false, flash: 0 })),
    slingshots: g.slingshots.map((s) => ({ ...s, flash: 0 })),
    spinner: { ...g.spinner, spin: 0, flash: 0 },
    ramp: { ...ramp, lit: false, flash: 0, cooldown: 0 },
  };
}

// Scoring state: score, multiplier, combo, balls, targets progress.
export function createScoreState() {
  return {
    score: 0,
    highScore: 0,
    multiplier: 1,
    combo: 0,
    comboTimer: 0,
    ballsLeft: RULES.ballsPerGame,
    ballsPlayed: 0,
  };
}

// Add base points, scaled by the multiplier; returns the points actually
// awarded (for popups). Keeps the combo alive.
export function award(state, base, comboOk = true) {
  const pts = base * state.multiplier;
  state.score += pts;
  if (state.score > state.highScore) state.highScore = state.score;
  if (comboOk) {
    state.combo += 1;
    state.comboTimer = RULES.comboWindow;
  }
  return pts;
}

export function tickCombo(state, dt) {
  if (state.comboTimer > 0) {
    state.comboTimer -= dt;
    if (state.comboTimer <= 0) state.combo = 0;
  }
}

export function bumpMultiplier(state) {
  if (state.multiplier < RULES.maxMultiplier) state.multiplier += 1;
  return state.multiplier;
}

export function resetMultiplier(state) {
  state.multiplier = 1;
  state.combo = 0;
  state.comboTimer = 0;
}

export function allTargetsLit(table) {
  return table.targets.every((t) => t.lit);
}

export function allRolloversLit(table) {
  return table.rollovers.every((r) => r.lit);
}

export function resetTargets(table) {
  for (const t of table.targets) t.lit = false;
}

export function resetRollovers(table) {
  for (const r of table.rollovers) r.lit = false;
}

// Points for each feature, exported for the physics module.
export const POINTS = SCORE;
