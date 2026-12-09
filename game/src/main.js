// Komodo Nights — main loop and game states.
// One job: own the frame loop, the state machine and the deterministic
// screenshot states. Physics runs on a fixed 120 Hz timestep decoupled from
// rendering, so the ball never stutters even if a frame runs long.
//
// States: title -> serve (plunger) -> play -> drain -> serve ... -> gameover.
// Screenshot states come from ?shot=start|play|bumper|end (with &seed=N).

import { CANVAS_W, CANVAS_H, TABLE_X, TABLE_Y, PHYS, GEOMETRY, RULES } from './config.js';
import { buildTable, createScoreState, resetMultiplier, tickCombo } from './table.js';
import {
  createBall, createFlippers, createPlunger,
  stepPhysics, updateFlippers, launchBall, serveBall, nudgeBall,
} from './physics.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, createPools, spawnBurst, spawnPopup, createFireflies } from './render.js';

const STEP = 1 / PHYS.stepHz;
const MAX_FRAME_DT = 0.1; // clamp: a long frame never spirals the physics

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function parseQuery() {
  const q = {};
  const s = window.location.search.slice(1);
  for (const pair of s.split('&')) {
    if (!pair) continue;
    const [k, v] = pair.split('=');
    q[decodeURIComponent(k)] = decodeURIComponent(v || '');
  }
  return q;
}

export function startGame(canvas) {
  const query = parseQuery();
  const shot = query.shot || null;
  const seed = parseInt(query.seed || '1', 10) || 1;

  const world = {
    table: buildTable(),
    ball: createBall(),
    flippers: createFlippers(),
    plunger: createPlunger(),
    score: createScoreState(),
    input: createInput(canvas),
    audio: createAudio(),
    renderer: createRenderer(canvas),
    pools: createPools(),
    fireflies: createFireflies(22),
    state: 'title',
    stateTimer: 0,
    time: 0,
    accumulator: 0,
    lastTs: 0,
    nudgeAt: -10,
    muted: false,
    paused: false,
    shot,
    seed,
  };

  // Deterministic screenshot setups. Each shot freezes the game in a
  // readable, complete moment; physics keeps running so trails and
  // particles stay alive, but the setup is the same every load.
  function setupShot() {
    const rng = mulberry32(seed * 7919 + 13);
    const s = world.score;
    if (shot === 'start') {
      world.state = 'title';
      s.score = 0;
    } else if (shot === 'play') {
      world.state = 'play';
      s.score = 12450;
      s.highScore = 24800;
      s.multiplier = 2;
      s.combo = 4;
      s.ballsLeft = 2;
      s.ballsPlayed = 1;
      world.ball.inLane = false;
      world.ball.launched = true;
      world.ball.x = 430;
      world.ball.y = 300;
      world.ball.vx = -260;
      world.ball.vy = 420;
      // Seed a short trail behind the ball so the frozen shot reads as motion.
      for (let i = 0; i < 10; i++) {
        world.ball.trail.push(430 + 260 * 0.016 * i, 300 - 420 * 0.016 * i);
      }
      world.table.targets[0].lit = true;
      world.table.targets[2].lit = true;
      world.table.rollovers[1].lit = true;
      world.table.bumpers[1].flash = 0.8;
      spawnBurst(world.pools, 420, 168, 0, 14, 260);
      spawnPopup(world.pools, 420, 140, '+200');
    } else if (shot === 'bumper') {
      world.state = 'play';
      s.score = 23100;
      s.highScore = 24800;
      s.multiplier = 3;
      s.combo = 7;
      s.ballsLeft = 2;
      s.ballsPlayed = 1;
      world.ball.inLane = false;
      world.ball.launched = true;
      // Ball pressed against the middle bumper, mid-kick, with a burst.
      world.ball.x = 420;
      world.ball.y = 168 + 30 + PHYS.ballRadius + 1;
      world.ball.vx = 120;
      world.ball.vy = 620;
      // Seed a short trail behind the ball so the frozen shot reads as motion.
      for (let i = 0; i < 10; i++) {
        world.ball.trail.push(420 - 120 * 0.016 * i, 209 - 620 * 0.016 * i);
      }
      world.table.bumpers[1].flash = 1;
      world.table.targets[0].lit = true;
      world.table.targets[1].lit = true;
      world.table.rollovers[0].lit = true;
      world.table.rollovers[1].lit = true;
      spawnBurst(world.pools, 420, 168, 0, 22, 340);
      spawnBurst(world.pools, 420, 168, 2, 10, 220);
      spawnPopup(world.pools, 420, 120, '+300');
      spawnPopup(world.pools, 300, 240, 'x3');
    } else if (shot === 'end') {
      world.state = 'gameover';
      s.score = 48750;
      s.highScore = 48750;
      s.multiplier = 1;
      s.combo = 0;
      s.ballsLeft = 0;
      s.ballsPlayed = 3;
      world.ball.x = 380;
      world.ball.y = 640;
      world.ball.vx = 0;
      world.ball.vy = 0;
      world.ball.inLane = false;
    }
    void rng;
  }

  if (shot) {
    setupShot();
    // Screenshot states are staged moments: freeze the simulation so the
    // ball, lights and popups are exactly where the setup put them, every
    // load. The page still renders (and fireflies still drift) — only the
    // ball and the state machine are held still.
    world.frozen = true;
  } else {
    world.frozen = false;
  }

  // Debug hook for headless play-tests: read-only state plus a few safe
  // setters the test harness uses to drive the game. Not a cheat: it only
  // exposes what the player can already do with keys.
  window.__pinball = {
    get state() { return world.state; },
    get score() { return world.score.score; },
    get ballsLeft() { return world.score.ballsLeft; },
    get multiplier() { return world.score.multiplier; },
    get ball() { return { x: world.ball.x, y: world.ball.y, vx: world.ball.vx, vy: world.ball.vy, inLane: world.ball.inLane }; },
    get flipperLeft() { return world.flippers.left.angle; },
    get flipperRight() { return world.flippers.right.angle; },
    get time() { return world.time; },
    setBall(x, y, vx, vy) {
      world.ball.inLane = false;
      world.ball.launched = true;
      world.ball.x = x; world.ball.y = y;
      world.ball.vx = vx; world.ball.vy = vy;
    },
    pressSpace() { world.input.spacePressed = true; world.input.space = true; },
    releaseSpace() { world.input.spaceReleased = true; world.input.space = false; },
    setFlipper(side, on) {
      if (side === 'left') world.flippers.left.active = on;
      else world.flippers.right.active = on;
      world.input[side === 'left' ? 'leftFlipper' : 'rightFlipper'] = on;
    },
    start() { if (world.state === 'title') world.state = 'serve'; },
    restart() { resetGame(); },
  };

  function resetGame() {
    world.table = buildTable();
    world.ball = createBall();
    world.flippers = createFlippers();
    world.plunger = createPlunger();
    world.score = createScoreState();
    world.pools = createPools();
    world.state = 'serve';
    world.stateTimer = 0;
    serveBall(world.ball, world.plunger);
  }

  function onDrain() {
    world.audio.drain();
    resetMultiplier(world.score);
    world.score.ballsLeft -= 1;
    world.score.ballsPlayed += 1;
    spawnBurst(world.pools, world.ball.x, world.ball.y, 1, 10, 200);
    if (world.score.ballsLeft > 0) {
      world.state = 'drain';
      world.stateTimer = 1.4;
    } else {
      world.state = 'gameover';
      world.stateTimer = 0;
      world.audio.gameOver();
    }
  }

  function handleEvents(events) {
    if (events.bumper) {
      world.audio.bumper();
      spawnBurst(world.pools, events.bumper.x, events.bumper.y, 0, 12, 300);
    }
    if (events.sling) {
      world.audio.sling();
      spawnBurst(world.pools, events.sling.x, events.sling.y, 2, 8, 240);
    }
    if (events.target) {
      world.audio.target();
      spawnBurst(world.pools, events.target.x, events.target.y, 0, 8, 220);
    }
    if (events.rollover) world.audio.rollover();
    if (events.ramp) {
      world.audio.ramp();
      spawnBurst(world.pools, events.ramp.x, events.ramp.y, 0, 16, 320);
    }
    if (events.spinner) world.audio.spinner();
    if (events.bankComplete || events.lanesComplete) world.audio.bank();
    for (const p of events.popups) spawnPopup(world.pools, p.x, p.y, p.text);
    if (events.ballReturned && world.state === 'play') {
      // The ball fell back down the lane: let the player launch again.
      world.plunger.charge = 0;
      world.plunger.charging = false;
      world.state = 'serve';
    }
    if (events.drained) onDrain();
  }

  function updateParticles(dt) {
    for (const p of world.pools.particles) {
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) { p.alive = false; continue; }
      p.vy += 500 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (const p of world.pools.popups) {
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) p.alive = false;
    }
  }

  function frame(ts) {
    requestAnimationFrame(frame);
    if (!world.lastTs) world.lastTs = ts;
    let dt = (ts - world.lastTs) / 1000;
    world.lastTs = ts;
    if (dt > MAX_FRAME_DT) dt = MAX_FRAME_DT;
    if (dt <= 0) return;
    world.time += dt;

    const input = world.input;

    // Global keys.
    if (input.mutePressed) world.muted = world.audio.toggleMute();
    if (input.pausePressed && (world.state === 'play' || world.state === 'serve')) {
      world.paused = !world.paused;
    }
    if (input.restartPressed) resetGame();
    if (input.anyKey) world.audio.unlock();

    // Nudge on mouse click: push the ball away from the click point.
    // Ball and click are both converted to canvas coordinates first.
    if (input.nudge && world.state === 'play' && world.time - world.nudgeAt > PHYS.nudgeCooldown) {
      const nx = (TABLE_X + world.ball.x - input.nudge.x) / 200;
      const ny = (TABLE_Y + world.ball.y - input.nudge.y) / 200;
      if (nudgeBall(world.ball, Math.max(-1, Math.min(1, nx)), Math.max(-1, Math.min(1, ny)))) {
        world.nudgeAt = world.time;
      }
    }

    if (!world.paused && !world.frozen) {
      // State machine.
      if (world.state === 'title') {
        if (input.anyKey) world.state = 'serve';
      } else if (world.state === 'serve') {
        world.flippers.left.active = input.leftFlipper;
        world.flippers.right.active = input.rightFlipper;
        // Flippers animate here too (no physics step runs in serve), and
        // the plunger charges while Space is held — the charge must build
        // in this state, not only while the ball is in play.
        updateFlippers(world.flippers, dt);
        if (input.space) {
          world.plunger.charging = true;
        }
        if (world.plunger.charging) {
          world.plunger.charge = Math.min(1, world.plunger.charge + dt / PHYS.plungerChargeTime);
        }
        if (input.spaceReleased && world.plunger.charging) {
          launchBall(world.ball, world.plunger);
          world.audio.launch();
          world.state = 'play';
        }
      } else if (world.state === 'play') {
        world.flippers.left.active = input.leftFlipper;
        world.flippers.right.active = input.rightFlipper;
        // Fixed-timestep physics.
        world.accumulator += dt;
        let guard = 0;
        while (world.accumulator >= STEP && guard < 40) {
          const events = { popups: [] };
          stepPhysics(world, STEP, events);
          handleEvents(events);
          tickCombo(world.score, STEP);
          world.accumulator -= STEP;
          guard += 1;
          if (world.state !== 'play') break; // drained mid-frame
        }
        if (world.accumulator > STEP * 40) world.accumulator = 0;
      } else if (world.state === 'drain') {
        world.stateTimer -= dt;
        if (world.stateTimer <= 0) {
          serveBall(world.ball, world.plunger);
          world.state = 'serve';
        }
      } else if (world.state === 'gameover') {
        if (input.restartPressed) resetGame();
      }
      updateParticles(dt);
    }

    world.renderer.render(world);
    input.clearEdges();
  }

  requestAnimationFrame(frame);
  return world;
}

// Boot.
const canvas = document.getElementById('game');
canvas.width = CANVAS_W;
canvas.height = CANVAS_H;
startGame(canvas);
