// Deterministic live-engine showcase scenes (?shot=cover|aim|takeout|summary).
// Every scene executes genuine stone deliveries, physics sub-steps, sweeping, and scoring
// through the real game modules so every rendered frame is authentic engine output.

import { PHYSICS, TURN } from './constants.js';
import { createDeliveredStone, simulateShotPreview, stepPhysics } from './physics.js';
import { finalizeEnd, teamForShotIndex } from './rules.js';
import { beginDeliverySweep, spawnCollisionEffect, updateSweeping } from './sweeping.js';

/** Run a scripted stone completely to rest through the real physics & sweeping loop. */
function runShotToRest(state, aimAngle, weight, turn, sweepWindow = null) {
  const team = teamForShotIndex(state.stonesThrownInEnd, state.hammer);
  const stoneNum = state.stonesThrownInEnd + 1;
  const stone = createDeliveredStone(team, aimAngle, weight, turn, stoneNum);
  state.stones.push(stone);
  state.deliveredStone = stone;
  state.currentTeam = team;
  state.remainingStones[team] = Math.max(0, state.remainingStones[team] - 1);
  beginDeliverySweep(state.sweep, stone);

  for (let i = 0; i < 420; i++) {
    const t = i * PHYSICS.fixedDt;
    const sweepNow = Boolean(sweepWindow && t >= sweepWindow[0] && t <= sweepWindow[1]);
    const sweepCtx = updateSweeping(state.sweep, stone, sweepNow, PHYSICS.fixedDt);
    const ev = stepPhysics(state.stones, PHYSICS.fixedDt, sweepCtx);
    for (const c of ev.collisions) spawnCollisionEffect(state.sweep, c);
    if (!stone.active) break;
    let moving = false;
    for (const s of state.stones) {
      if (s.active && Math.hypot(s.vx, s.vy) > PHYSICS.stopSpeed) {
        moving = true;
        break;
      }
    }
    if (!moving) break;
  }

  state.stonesThrownInEnd += 1;
  state.deliveredStone = null;
}

/** Launch a stone and advance it to a specific live mid-slide moment `captureSeconds`. */
function runShotToLiveMoment(state, aimAngle, weight, turn, sweepWindow, captureSeconds) {
  const team = teamForShotIndex(state.stonesThrownInEnd, state.hammer);
  const stoneNum = state.stonesThrownInEnd + 1;
  const stone = createDeliveredStone(team, aimAngle, weight, turn, stoneNum);
  state.stones.push(stone);
  state.deliveredStone = stone;
  state.currentTeam = team;
  state.remainingStones[team] = Math.max(0, state.remainingStones[team] - 1);
  state.aimAngle = aimAngle;
  state.aimWeight = weight;
  state.aimTurn = turn;
  state.phase = 'sliding';
  beginDeliverySweep(state.sweep, stone);

  const steps = Math.round(captureSeconds / PHYSICS.fixedDt);
  for (let i = 0; i < steps; i++) {
    const t = i * PHYSICS.fixedDt;
    const sweepNow = Boolean(sweepWindow && t >= sweepWindow[0] && t <= sweepWindow[1]);
    const sweepCtx = updateSweeping(state.sweep, stone, sweepNow, PHYSICS.fixedDt);
    const ev = stepPhysics(state.stones, PHYSICS.fixedDt, sweepCtx);
    for (const c of ev.collisions) spawnCollisionEffect(state.sweep, c);
  }
}

/** Launch a take-out stone and stop exactly `postImpactSeconds` after its first granite impact. */
function runShotToImpactMoment(state, aimAngle, weight, turn, sweepUntilImpact, postImpactSeconds = 0.08) {
  const team = teamForShotIndex(state.stonesThrownInEnd, state.hammer);
  const stoneNum = state.stonesThrownInEnd + 1;
  const stone = createDeliveredStone(team, aimAngle, weight, turn, stoneNum);
  state.stones.push(stone);
  state.deliveredStone = stone;
  state.currentTeam = team;
  state.remainingStones[team] = Math.max(0, state.remainingStones[team] - 1);
  state.aimAngle = aimAngle;
  state.aimWeight = weight;
  state.aimTurn = turn;
  state.phase = 'sliding';
  beginDeliverySweep(state.sweep, stone);

  let impactCountdown = -1;
  for (let i = 0; i < 300; i++) {
    const t = i * PHYSICS.fixedDt;
    const sweepNow = sweepUntilImpact && impactCountdown < 0 && t >= 0.32;
    const sweepCtx = updateSweeping(state.sweep, stone, sweepNow, PHYSICS.fixedDt);
    const ev = stepPhysics(state.stones, PHYSICS.fixedDt, sweepCtx);
    for (const c of ev.collisions) {
      spawnCollisionEffect(state.sweep, c);
      if (impactCountdown < 0 && c.speed > 120) {
        impactCountdown = Math.max(1, Math.round(postImpactSeconds / PHYSICS.fixedDt));
        // Capture post-collision velocities for separation arrows
        const stoneA = state.stones.find(s => s.id === c.stoneA);
        const stoneB = state.stones.find(s => s.id === c.stoneB);
        if (stoneA && stoneB) {
          const struckIsB = c.stoneA !== stone.id;
          const struck = struckIsB ? stoneB : stoneA;
          const follow = struckIsB ? stoneA : stoneB;
          state.lastImpact = {
            x: c.x,
            y: c.y,
            dirX: struck.vx,
            dirY: struck.vy,
            followX: follow.vx,
            followY: follow.vy,
          };
        }
      }
    }
    if (impactCountdown > 0) {
      impactCountdown -= 1;
      if (impactCountdown === 0) break;
    }
  }
}

/** Seed realistic prior ends on the club scoreboard (End 1 & End 2 completed, now in End 3). */
function seedMidMatchScoreboard(state) {
  state.totalEnds = 6;
  state.currentEnd = 3;
  state.hammer = 'red';
  state.totals = { red: 2, gold: 3 };
  state.endScores = [
    { end: 1, isExtra: false, red: 2, gold: 0, blank: false, hammerBefore: 'red', hammerAfter: 'gold', ranked: [] },
    { end: 2, isExtra: false, red: 0, gold: 3, blank: false, hammerBefore: 'gold', hammerAfter: 'red', ranked: [] },
  ];
}

/** Populate an authentic multi-stone End 3 tactical house (clean guards + 4-ft/8-ft/12-ft rocks). */
function playOpeningEnd3Sequence(state) {
  // Stone 1 (Gold): Center Guard protecting the Button
  runShotToRest(state, -0.056, 0.34, TURN.inTurn);
  // Stone 2 (Red): Upper Corner Guard
  runShotToRest(state, -0.145, 0.37, TURN.inTurn);
  // Stone 3 (Gold): Top 4-foot draw behind guard
  runShotToRest(state, -0.095, 0.565, TURN.inTurn);
  // Stone 4 (Red): Lower 4-foot draw right beside Button
  runShotToRest(state, 0.092, 0.59, TURN.outTurn);
  // Stone 5 (Gold): Back 8-foot backing rock
  runShotToRest(state, -0.01, 0.65, TURN.outTurn);
  // Stone 6 (Red): Upper 8-foot draw
  runShotToRest(state, -0.165, 0.60, TURN.inTurn);
  // Stone 7 (Gold): Lower 12-foot wing stone
  runShotToRest(state, 0.165, 0.605, TURN.outTurn);
  // Stone 8 (Red): High 4-foot biter
  runShotToRest(state, -0.118, 0.585, TURN.inTurn);
}

/**
 * Configure `state` into one of four genuine engine showcase scenes.
 * Returns true if a valid showcase scene was staged (pauses auto-stepping so frame stays exact).
 */
export function applyShowcaseScene(sceneName, state) {
  if (!sceneName) return false;
  const key = sceneName.toLowerCase();
  if (!['cover', 'aim', 'takeout', 'summary'].includes(key)) return false;

  seedMidMatchScoreboard(state);

  if (key === 'cover') {
    playOpeningEnd3Sequence(state);
    // Stone 9 (Gold): Draws into the 4-foot to take Shot Rock!
    runShotToRest(state, -0.072, 0.59, TURN.inTurn);
    // Clear older subtle trails so the hero sweeping curl trail pops cleanly
    state.sweep.trails = [];
    // Stone 10 (Red — Hammer team): Sweeping an expressive curling draw around the guard toward the Button!
    runShotToLiveMoment(state, -0.125, 0.585, TURN.inTurn, [0.35, 3.0], 1.85);
    state.callout = { text: 'SWEEPING HARD — CURLING AROUND GUARD TO THE BUTTON', kind: 'sweep' };
    state.showMeasure = false;
    state.showHouseCam = true;
    state.stonesThrownInEnd += 1;
    return true;
  }

  if (key === 'aim') {
    playOpeningEnd3Sequence(state);
    // Stone 9 (Gold): Sits Shot Rock in the 4-foot; now Red previews an unobstructed In-Turn shot with and without sweeping.
    runShotToRest(state, -0.072, 0.59, TURN.inTurn);
    state.sweep.trails = [];
    state.currentTeam = 'red';
    state.phase = 'aim';
    state.aimAngle = 0.092;
    state.aimWeight = 0.465;
    state.aimTurn = TURN.inTurn;
    state.preview = simulateShotPreview(state.stones, 'red', state.aimAngle, state.aimWeight, state.aimTurn, 0);
    state.sweepPreview = simulateShotPreview(state.stones, 'red', state.aimAngle, state.aimWeight, state.aimTurn, 0.94);
    state.callout = { text: 'CRIMSON PINE TURN · IN-TURN · NO SWEEP VS HARD SWEEP', kind: 'info' };
    state.showMeasure = false;
    return true;
  }

  if (key === 'takeout') {
    playOpeningEnd3Sequence(state);
    // Stone 9 (Gold): Sits Shot Rock near Button
    runShotToRest(state, -0.072, 0.59, TURN.inTurn);
    state.sweep.trails = [];
    // Stone 10 (Red): Crisp sweeping Take-out straight into Gold's Shot Rock inside the 4-foot!
    const target = state.stones
      .filter((s) => s.active && s.team === 'gold' && s.x > 880)
      .sort((a, b) => Math.hypot(a.x - 996, a.y - 264) - Math.hypot(b.x - 996, b.y - 264))[0];
    const directAngle = target
      ? Math.atan2(target.y - 264, target.x - 112) - 0.011
      : -0.025;
    runShotToImpactMoment(state, directAngle, 0.87, TURN.inTurn, true, 0.16);
    state.showMeasure = false;
    state.callout = { text: 'GRANITE TAKE-OUT IMPACT! FLYING STONE & POST-COLLISION SEPARATION', kind: 'info' };
    state.showHouseCam = true;
    state.stonesThrownInEnd += 1;
    return true;
  }

  if (key === 'summary') {
    playOpeningEnd3Sequence(state);
    // Finish end so Crimson Pine lies 2 cleanly right on the Button / 4-foot!
    runShotToRest(state, 0.14, 0.62, TURN.outTurn);
    runShotToRest(state, -0.088, 0.592, TURN.inTurn, [0.7, 1.4]);
    state.sweep.trails = [];
    state.stonesThrownInEnd = 16;
    state.remainingStones = { red: 0, gold: 0 };
    state.lastEndResult = finalizeEnd(state, state.stones);
    state.phase = 'end_summary';
    state.showMeasure = true;
    state.callout = null;
    return true;
  }

  return false;
}
