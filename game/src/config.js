// Komodo Nights — pinball configuration.
// One job: every number the game tunes on, in one place.
// Canvas is a fixed 1280x720 logical stage; the table lives in table-local
// coordinates (origin at the table's top-left corner) and is drawn translated.

export const CANVAS_W = 1280;
export const CANVAS_H = 720;

// Table placement on the canvas.
export const TABLE_X = 20;
export const TABLE_Y = 20;
export const TABLE_W = 760;
export const TABLE_H = 680;

// Side panel (scoreboard) placement.
export const PANEL_X = 800;
export const PANEL_Y = 20;
export const PANEL_W = 460;
export const PANEL_H = 680;

// Physics tuning. Units are table pixels and seconds.
export const PHYS = {
  stepHz: 120,            // fixed physics substeps per second
  gravity: 1500,          // px/s^2, pulls the ball down the table
  ballRadius: 11,
  ballRestitution: 0.42,  // wall bounce
  wallFriction: 0.12,     // tangential damping on wall contact
  airDrag: 0.02,          // per-second velocity damping in flight
  maxSpeed: 2200,         // safety clamp so a wild ball never tunnels
  flipperLength: 105,
  flipperRestDeg: 25,     // tip hangs below horizontal at rest
  flipperUpDeg: -32,      // tip swings above horizontal when fired
  flipperSwingSpeed: 26,  // rad/s while snapping up
  flipperReturnSpeed: 10, // rad/s while falling back
  flipperRestitution: 0.25,
  bumperKick: 720,        // radial speed a pop bumper adds
  bumperRestitution: 0.9,
  slingKick: 620,         // slingshot kick speed
  plungerMin: 950,        // launch speed at zero charge
  plungerMax: 1800,       // launch speed at full charge
  plungerChargeTime: 1.1, // seconds to reach full charge
  rampMinSpeed: 620,      // speed needed to ride the ramp cleanly
  nudgeImpulse: 260,      // mouse-click nudge strength
  nudgeCooldown: 1.4,     // seconds between nudges
};

// Scoring (base points; multiplied by the current multiplier).
export const SCORE = {
  bumper: 100,
  slingshot: 50,
  target: 250,
  targetBankBonus: 2500,
  rollover: 150,
  rolloverSetBonus: 1000,
  ramp: 1000,
  spinner: 75,
  skillShot: 500,         // launching straight into a lit rollover
};

// Table geometry, in table-local coordinates.
// Walls are line segments; the top arc is sampled into segments at build time.
export const GEOMETRY = {
  // Outer boundary: a circular arc from the left wall over the crown to the
  // right wall. Centre (380, 376.3), radius 368.3 passes through (16, 320)
  // and (744, 320) with its crown at y = 8, so the whole arc stays inside
  // the table: sweep 188.8deg -> 351.2deg through the top (270deg).
  leftWallX: 16,
  rightWallX: 744,
  arcCenterX: 380,
  arcCenterY: 376.3,
  arcRadius: 368.3,
  arcStartDeg: 188.8,
  arcEndDeg: 351.2,
  arcTopY: 320,           // arc runs from the left wall over the top to the right wall
  // Plunger lane (right side): ball launches up this channel.
  // The divider top sits at y=240, BELOW the arc's height at the lane
  // (the arc passes y~225 at x=716): a launched ball rises, kisses the
  // arc, and curves left over the divider into the playfield. A weak
  // launch never reaches the divider top and falls back to the lane floor.
  // The divider is tall enough that a ball falling down the right side of
  // the playfield bounces off it instead of dropping back into the lane.
  laneDividerX: 688,
  laneDividerTopY: 240,
  laneDividerBottomY: 640,
  laneBallX: 716,
  laneBallRestY: 629,
  // Lane floor: the plunger the ball rests on. A weak launch falls back
  // here instead of draining.
  laneFloor: { x1: 688, y1: 640, x2: 744, y2: 640 },
  // Bottom slopes that feed the inlanes/outlanes. The left slope runs from
  // the left wall to the left outlane divider. The right slope runs from
  // the plunger-lane divider (NOT from the right wall) to the right outlane
  // divider — it must never cross the plunger lane, or a launched ball
  // would bounce off it and fall straight back down.
  leftSlope:  { x1: 16,  y1: 580, x2: 150, y2: 640 },
  rightSlope: { x1: 688, y1: 600, x2: 610, y2: 640 },
  // Outlane dividers: balls left of the left one (or right of the right one)
  // fall straight to the drain.
  leftOutlaneDivider:  { x: 150, y1: 520, y2: 640 },
  rightOutlaneDivider: { x: 610, y1: 520, y2: 640 },
  // Flippers.
  leftFlipperPivot:  { x: 270, y: 630 },
  rightFlipperPivot: { x: 490, y: 630 },
  // Drain: any ball whose centre passes this y is lost.
  drainY: 678,
  // Pop bumpers (circles). The left bumper sits clear of the ramp exit
  // (280,200) — the ball coming off the ramp must not land on a bumper.
  bumpers: [
    { x: 200, y: 240, r: 30 },
    { x: 420, y: 168, r: 30 },
    { x: 560, y: 200, r: 30 },
  ],
  // Drop-target bank (left side). Each lights when hit; all four = bonus.
  targets: [
    { x: 92, y: 258, r: 14 },
    { x: 92, y: 306, r: 14 },
    { x: 92, y: 354, r: 14 },
    { x: 92, y: 402, r: 14 },
  ],
  // Rollover lanes near the top. Passing through lights one.
  rollovers: [
    { x: 280, y: 92, r: 17 },
    { x: 380, y: 80, r: 17 },
    { x: 480, y: 92, r: 17 },
  ],
  // Slingshot triangles (kickers above the flippers).
  slingshots: [
    { x1: 178, y1: 520, x2: 268, y2: 598, x3: 178, y3: 618 }, // left
    { x1: 582, y1: 520, x2: 492, y2: 598, x3: 582, y3: 618 }, // right
  ],
  // Spinner (middle). A hit spins it and scores.
  spinner: { x: 480, y: 392, r: 18 },
  // Ramp: a curved channel on the upper right. Two polylines (inner/outer rail)
  // sampled from an arc; the ball rides the channel and exits at the top-left.
  ramp: {
    centerX: 380, centerY: 330,
    innerR: 148, outerR: 176,
    startDeg: -8, endDeg: -128, // sweep up the right side toward the top-left
    mouthX: 540, mouthY: 307,   // where the ball enters (lower-right end)
    exitX: 280, exitY: 200,     // where the ball comes out (upper-left end)
  },
};

// Palette: Komodo Nights — a volcanic island at dusk.
export const COLORS = {
  skyTop: '#160a2e',
  skyMid: '#4b1d63',
  skyLow: '#8a2f5e',
  horizon: '#ff7a3d',
  lava: '#ff5a1f',
  lavaBright: '#ffb347',
  ember: '#ff8c42',
  gold: '#f5c542',
  goldDim: '#8a6d2b',
  teal: '#2dd4bf',
  tealDim: '#155e56',
  firefly: '#d8f79a',
  playfield: '#1c1030',
  playfieldEdge: '#2c1b4d',
  rail: '#c9a227',
  railGlow: '#ffe9a3',
  flipper: '#f5c542',
  flipperEdge: '#7a5c14',
  ball: '#fff7e0',
  ballTrail: '255, 180, 80',
  text: '#f5efe0',
  textDim: '#b8a88f',
  danger: '#ff4d4d',
};

// Game rules.
export const RULES = {
  ballsPerGame: 3,
  maxMultiplier: 5,
  comboWindow: 2.0,       // seconds between scoring hits to keep a combo alive
  maxParticles: 120,
  trailLength: 12,
};
