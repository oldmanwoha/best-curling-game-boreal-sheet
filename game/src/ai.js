// Tactical Skip AI: evaluates board state by end phase, Hammer, and Free Guard Zone,
// runs physics forward simulations across candidate shots, and actively sweeps mid-slide.

import { MATCH_DEFAULTS, PHYSICS, SHEET, TURN } from './constants.js';
import { cloneStones, createDeliveredStone, simulateShotPreview, stepPhysics } from './physics.js';
import { evaluateHouse, isStoneInFreeGuardZone, isStoneInHouse } from './rules.js';

/** Score a resulting stone configuration from `aiTeam`'s strategic perspective. */
function evaluateBoard(stones, aiTeam, hasHammer, shotIndex) {
  const oppTeam = aiTeam === 'red' ? 'gold' : 'red';
  const house = evaluateHouse(stones);

  let score = 0;
  if (house.leader === aiTeam) {
    score += 110 + house.points * 95;
  } else if (house.leader === oppTeam) {
    score -= 105 + house.points * 98;
  }

  // Reward stones close to the Button, especially well-protected ones
  for (const entry of house.ranked) {
    const closeness = Math.max(0, 1 - entry.distPx / (SHEET.houseRadius12 + 20));
    if (entry.team === aiTeam) {
      score += 36 * closeness * closeness;
      // Bonus for top-4-foot control
      if (entry.stone.x <= SHEET.teeX + 18 && entry.distPx <= SHEET.houseRadius4 + 12) {
        score += 24;
      }
    } else {
      score -= 34 * closeness * closeness;
    }
  }

  // Early-end guard strategy: without hammer prefer center guard; with hammer prefer corner guard
  if (shotIndex < 6) {
    for (const s of stones) {
      if (!s.active || s.team !== aiTeam) continue;
      if (isStoneInFreeGuardZone(s)) {
        const yOff = Math.abs(s.y - SHEET.centerY);
        if (!hasHammer) {
          // Center guard rewards guarding the button lane
          score += yOff < 44 ? 46 : 16;
        } else {
          // Corner guard opens scoring wings
          score += yOff > 48 && yOff < 120 ? 36 : 14;
        }
      }
    }
  }

  // Late-end hammer bonus for keeping center clean or lying shot
  if (hasHammer && shotIndex >= 12 && house.leader === aiTeam && house.points >= 2) {
    score += 45;
  }

  return score;
}

/** Check if a simulated outcome violated the 5-rock Free Guard Zone rule. */
function violatesFreeGuardZone(beforeStones, afterStones, aiTeam, shotIndex) {
  if (shotIndex >= MATCH_DEFAULTS.freeGuardStoneLimit) return false;
  const oppTeam = aiTeam === 'red' ? 'gold' : 'red';
  for (const s of beforeStones) {
    if (!s.active || s.team !== oppTeam || !isStoneInFreeGuardZone(s)) continue;
    const found = afterStones.find((a) => a.id === s.id);
    if (!found || !found.active) return true;
  }
  return false;
}

/** Run a fast deterministic rollout for one candidate AI shot. */
function simulateCandidate(stones, aiTeam, aimAngle, weight, turn) {
  const sim = cloneStones(stones.filter((s) => s.active));
  const rock = createDeliveredStone(aiTeam, aimAngle, weight, turn, 99);
  rock.id = '__ai_cand__';
  sim.push(rock);

  let hitOpponent = false;
  for (let i = 0; i < 360; i++) {
    const ev = stepPhysics(sim, PHYSICS.fixedDt, null);
    if (ev.collisions.length > 0) {
      for (const c of ev.collisions) {
        const otherId = c.stoneA === rock.id ? c.stoneB : c.stoneA;
        const other = sim.find((s) => s.id === otherId);
        if (other && other.team !== aiTeam) hitOpponent = true;
      }
    }
    let moving = false;
    for (const s of sim) {
      if (s.active && Math.hypot(s.vx, s.vy) > PHYSICS.stopSpeed) {
        moving = true;
        break;
      }
    }
    if (!moving) break;
  }

  // Enforce hog line in simulation
  if (rock.active && !rock.clearedFarHog && !rock.touchedStone) {
    rock.active = false;
  }

  return { sim, rock, hitOpponent };
}

/**
 * Choose a smart tactical shot (angle, weight, turn, and human-like callout label)
 * for the AI Skip based on current sheet state.
 */
export function chooseAiShot(stones, aiTeam, hammerTeam, shotIndex) {
  const oppTeam = aiTeam === 'red' ? 'gold' : 'red';
  const hasHammer = hammerTeam === aiTeam;
  const activeStones = stones.filter((s) => s.active);
  const house = evaluateHouse(activeStones);

  const candidates = [];

  // 1. Center & corner guards (useful early in the end)
  if (shotIndex < 6) {
    const guardOffsets = hasHammer ? [-0.11, 0.11, -0.07, 0.07] : [-0.045, 0.045, 0.0];
    for (const ang of guardOffsets) {
      for (const turn of [TURN.inTurn, TURN.outTurn]) {
        candidates.push({
          angle: ang - turn * 0.045,
          weight: 0.34,
          turn,
          label: hasHammer ? 'CORNER GUARD' : 'CENTER GUARD',
        });
      }
    }
  }

  // 2. Draws to the Button and 4-foot wings (both turns to curl around guards)
  const drawTargetsY = [0, -34, 34, -68, 68];
  const drawWeights = [0.55, 0.59, 0.63];
  for (const ty of drawTargetsY) {
    const baseAngle = Math.atan2(ty, SHEET.teeX - SHEET.releaseX);
    for (const w of drawWeights) {
      for (const turn of [TURN.inTurn, TURN.outTurn]) {
        // Pre-compensate for expected curl
        const curlComp = -turn * 0.072;
        candidates.push({
          angle: Math.max(PHYSICS.minAimAngle, Math.min(PHYSICS.maxAimAngle, baseAngle + curlComp)),
          weight: w,
          turn,
          label: Math.abs(ty) < 20 ? 'DRAW TO BUTTON' : 'DRAW TO HOUSE',
        });
      }
    }
  }

  // 3. Targeted Take-outs & Hit-and-Rolls on opponent stones in the house
  const oppInHouse = activeStones
    .filter((s) => s.team === oppTeam && isStoneInHouse(s))
    .sort(
      (a, b) =>
        Math.hypot(a.x - SHEET.teeX, a.y - SHEET.centerY) -
        Math.hypot(b.x - SHEET.teeX, b.y - SHEET.centerY),
    )
    .slice(0, 3);

  for (const target of oppInHouse) {
    const directAngle = Math.atan2(target.y - SHEET.centerY, target.x - SHEET.releaseX);
    for (const weight of [0.78, 0.87]) {
      for (const turn of [TURN.inTurn, TURN.outTurn]) {
        const comp = -turn * (weight > 0.82 ? 0.015 : 0.025);
        for (const offset of [-0.01, 0, 0.01]) {
          const ang = directAngle + comp + offset;
          if (ang < PHYSICS.minAimAngle || ang > PHYSICS.maxAimAngle) continue;
          candidates.push({
            angle: ang,
            weight,
            turn,
            label: weight > 0.82 ? 'TAKE-OUT' : 'HIT & ROLL',
          });
        }
      }
    }
  }

  let best = {
    angle: -0.07,
    weight: 0.59,
    turn: TURN.inTurn,
    label: 'DRAW TO BUTTON',
    score: -Infinity,
    targetX: SHEET.teeX,
    targetY: SHEET.centerY,
  };

  for (const cand of candidates) {
    const { sim, rock } = simulateCandidate(activeStones, aiTeam, cand.angle, cand.weight, cand.turn);
    if (violatesFreeGuardZone(activeStones, sim, aiTeam, shotIndex)) continue;

    let score = evaluateBoard(sim, aiTeam, hasHammer, shotIndex);
    // Slight preference for landing in play on draws
    if (cand.weight < 0.72 && !rock.active) score -= 90;
    // Slight tactical preference for take-out when opponent lies 2+
    if (house.leader === oppTeam && house.points >= 2 && cand.weight >= 0.76) {
      score += 18;
    }

    if (score > best.score) {
      best = {
        ...cand,
        score,
        targetX: rock.active ? rock.x : SHEET.teeX,
        targetY: rock.active ? rock.y : SHEET.centerY,
      };
    }
  }

  // Tiny realistic human-like execution variance so AI isn't robotic
  const jitterAngle = (Math.random() - 0.5) * 0.008;
  const jitterWeight = (Math.random() - 0.5) * 0.016;
  return {
    angle: Math.max(PHYSICS.minAimAngle, Math.min(PHYSICS.maxAimAngle, best.angle + jitterAngle)),
    weight: Math.max(0.24, Math.min(0.95, best.weight + jitterWeight)),
    turn: best.turn,
    label: best.label,
    intendedX: best.targetX,
    intendedY: best.targetY,
  };
}

/**
 * Decide in real time whether the AI's sweepers should sweep the sliding stone
 * (e.g. if the stone is running light of its intended draw target).
 */
export function shouldAiSweep(stone, stones, aiPlan) {
  if (!stone || !stone.active || !aiPlan) return false;
  if (stone.x < SHEET.nearHogX + 20 || stone.x > SHEET.teeX + 35) return false;
  if (aiPlan.weight >= 0.75) return false; // take-outs rarely need full-weight carry

  const speed = Math.hypot(stone.vx, stone.vy);
  if (speed < 45) return false;

  // Quick kinematic stopping distance estimate
  const estStopX = stone.x + (stone.vx * speed) / (2 * PHYSICS.baseFriction);
  const desiredX = Math.min(SHEET.teeX + 12, Math.max(SHEET.farHogX + 55, aiPlan.intendedX));
  // Sweep when projected to come up short by > 24 px
  return estStopX < desiredX - 24;
}

/** Helper to check where an AI shot will travel for smooth aim animation. */
export function previewAiPlan(stones, aiTeam, aiPlan) {
  return simulateShotPreview(stones, aiTeam, aiPlan.angle, aiPlan.weight, aiPlan.turn, 0);
}
