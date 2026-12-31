// Sub-stepped curling stone dynamics, velocity-dependent curl, elastic granite collisions,
// hog-line / out-of-bounds enforcement, and trajectory preview simulation.

import { PHYSICS, SHEET, weightToSpeed } from './constants.js';

let nextStoneUid = 1;

/** Create a stone object at rest or released from the hack. */
export function createStone({
  team,
  x = SHEET.releaseX,
  y = SHEET.centerY,
  vx = 0,
  vy = 0,
  turn = 1,
  stoneNumber = 1,
  id = null,
}) {
  const speed = Math.hypot(vx, vy);
  return {
    id: id ?? `stone-${nextStoneUid++}`,
    team,
    stoneNumber,
    x,
    y,
    vx,
    vy,
    turn: turn >= 0 ? 1 : -1,
    angle: Math.atan2(vy, vx || 1),
    omega: speed > 5 ? (turn >= 0 ? 1 : -1) * 3.1 : 0,
    active: true,
    isDelivered: speed > 0,
    clearedFarHog: x - SHEET.stoneRadius >= SHEET.farHogX,
    touchedStone: false,
    outReason: null,
    fadeAlpha: 1,
    pebbleSeed: ((stoneNumber * 97 + (team === 'red' ? 31 : 67)) % 997) / 997,
  };
}

/** Deep-clone an array of stones for safe lookahead or FGZ rollback. */
export function cloneStones(stones) {
  return stones.map((s) => ({ ...s }));
}

/** Launch a stone from the hack using aim angle (radians), normalized weight, and turn (+1/-1). */
export function createDeliveredStone(team, aimAngle, weight, turn, stoneNumber) {
  const speed = weightToSpeed(weight);
  const vx = Math.cos(aimAngle) * speed;
  const vy = Math.sin(aimAngle) * speed;
  return createStone({
    team,
    x: SHEET.releaseX,
    y: SHEET.centerY,
    vx,
    vy,
    turn,
    stoneNumber,
  });
}

/** True when any active stone on the sheet still has measurable velocity. */
export function areStonesMoving(stones) {
  for (const s of stones) {
    if (!s.active) continue;
    if (Math.hypot(s.vx, s.vy) > PHYSICS.stopSpeed) return true;
  }
  return false;
}

/** Check if a stone has crossed out of bounds (sideboards or past back line). */
function checkOutOfBounds(stone) {
  const r = SHEET.stoneRadius;
  if (stone.y - r <= SHEET.iceTop || stone.y + r >= SHEET.iceBottom) {
    return 'sideline';
  }
  if (stone.x - r > SHEET.backLineX) {
    return 'backline';
  }
  if (stone.x - r < SHEET.iceLeft) {
    return 'hackwall';
  }
  return null;
}

/**
 * Advance all active stones by `dt` seconds with sub-stepped integration and elastic collisions.
 * Returns collision and removal events for audio, particles, and rule callouts.
 */
export function stepPhysics(stones, dt, sweepContext = null) {
  const subDt = dt / PHYSICS.substeps;
  const events = {
    collisions: [],
    removals: [],
    maxSpeed: 0,
  };

  for (let step = 0; step < PHYSICS.substeps; step++) {
    // 1. Integrate translation, friction, curl, and handle rotation
    for (const s of stones) {
      if (!s.active) continue;
      const speed = Math.hypot(s.vx, s.vy);
      if (speed <= PHYSICS.stopSpeed) {
        s.vx = 0;
        s.vy = 0;
        s.omega *= Math.max(0, 1 - 10 * subDt);
        if (Math.abs(s.omega) < 0.05) s.omega = 0;
        continue;
      }

      if (speed > events.maxSpeed) events.maxSpeed = speed;

      const isSweptTarget =
        sweepContext !== null &&
        sweepContext.active &&
        sweepContext.stoneId === s.id &&
        s.x >= SHEET.nearHogX - 24 &&
        s.x <= SHEET.backLineX;
      const sweepLevel = isSweptTarget ? sweepContext.intensity : 0;

      // Pebble deceleration with gentle low-speed bite
      const lowSpeedRatio = Math.max(0, 1 - speed / PHYSICS.lowSpeedThreshold);
      const rawDecel = PHYSICS.baseFriction + PHYSICS.lowSpeedBite * lowSpeedRatio;
      const decel = rawDecel * (1 - PHYSICS.sweepFrictionReduction * sweepLevel);

      const ux = s.vx / speed;
      const uy = s.vy / speed;

      // Speed-dependent lateral curl: straighter at high speed, stronger finishing curl as it slows
      const spinMag = Math.min(1.25, Math.abs(s.omega) / 2.6);
      const speedRatio = speed / PHYSICS.curlSpeedScale;
      const curlCurve = 0.34 + 1.2 / (1 + speedRatio * speedRatio);
      const curlAccel =
        PHYSICS.baseCurlAccel *
        spinMag *
        curlCurve *
        (1 - PHYSICS.sweepCurlReduction * sweepLevel) *
        s.turn;

      // Perpendicular vector for clockwise (+1) curl in screen coordinates (+x right, +y down)
      const perpX = -uy;
      const perpY = ux;

      const nextSpeed = Math.max(0, speed - decel * subDt);
      let nx = ux * nextSpeed + perpX * curlAccel * subDt;
      let ny = uy * nextSpeed + perpY * curlAccel * subDt;

      // Keep curl energy-conservative (preserve speed after lateral deflection)
      const deflectedMag = Math.hypot(nx, ny);
      if (deflectedMag > 0.0001 && nextSpeed > 0) {
        const scale = nextSpeed / deflectedMag;
        nx *= scale;
        ny *= scale;
      }

      s.vx = nx;
      s.vy = ny;
      s.x += s.vx * subDt;
      s.y += s.vy * subDt;

      // Handle rotation tracks spin direction and gently decays with travel
      const targetOmega = s.turn * Math.min(3.3, 0.75 + speed / 195);
      s.omega += (targetOmega - s.omega) * Math.min(1, 2.2 * subDt);
      s.omega *= Math.max(0, 1 - PHYSICS.spinDecay * subDt);
      s.angle += s.omega * subDt;

      if (!s.clearedFarHog && s.x - SHEET.stoneRadius >= SHEET.farHogX) {
        s.clearedFarHog = true;
      }
    }

    // 2. Pairwise elastic granite-on-granite collisions
    const minDist = SHEET.stoneRadius * 2;
    for (let i = 0; i < stones.length; i++) {
      const a = stones[i];
      if (!a.active) continue;
      for (let j = i + 1; j < stones.length; j++) {
        const b = stones[j];
        if (!b.active) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy;
        if (distSq >= minDist * minDist || distSq < 1e-8) continue;

        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const ny = dy / dist;

        // Positional correction to prevent granite overlap
        const overlap = minDist - dist;
        a.x -= nx * overlap * 0.5;
        a.y -= ny * overlap * 0.5;
        b.x += nx * overlap * 0.5;
        b.y += ny * overlap * 0.5;

        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const velAlongNormal = rvx * nx + rvy * ny;
        if (velAlongNormal > 0) continue;

        const impulse = -(1 + PHYSICS.restitution) * velAlongNormal * 0.5;
        a.vx -= impulse * nx;
        a.vy -= impulse * ny;
        b.vx += impulse * nx;
        b.vy += impulse * ny;

        // Tangential granite contact transfers subtle gear spin & roll
        const tx = -ny;
        const ty = nx;
        const velAlongTangent = rvx * tx + rvy * ty;
        const tangImpulse = -velAlongTangent * PHYSICS.tangentialTransfer * 0.5;
        a.vx -= tangImpulse * tx;
        a.vy -= tangImpulse * ty;
        b.vx += tangImpulse * tx;
        b.vy += tangImpulse * ty;

        // Transfer modest spin to struck stationary stones
        if (Math.abs(b.omega) < 0.4) {
          b.turn = velAlongTangent >= 0 ? -1 : 1;
          b.omega = b.turn * Math.min(2.2, Math.abs(impulse) * 0.008 + 0.6);
        }
        if (Math.abs(a.omega) < 0.4) {
          a.turn = velAlongTangent >= 0 ? 1 : -1;
          a.omega = a.turn * Math.min(2.2, Math.abs(impulse) * 0.008 + 0.6);
        }

        a.touchedStone = true;
        b.touchedStone = true;

        const impactSpeed = Math.abs(velAlongNormal);
        if (impactSpeed > 18) {
          events.collisions.push({
            x: (a.x + b.x) * 0.5,
            y: (a.y + b.y) * 0.5,
            speed: impactSpeed,
            stoneA: a.id,
            stoneB: b.id,
          });
        }
      }
    }

    // 3. Out-of-bounds checks
    for (const s of stones) {
      if (!s.active) continue;
      const reason = checkOutOfBounds(s);
      if (reason !== null) {
        s.active = false;
        s.outReason = reason;
        events.removals.push({
          stoneId: s.id,
          team: s.team,
          reason,
          x: s.x,
          y: s.y,
        });
      }
    }
  }

  return events;
}

/**
 * Predict the natural trajectory (and optional hard-sweep extended trajectory)
 * for aiming feedback without mutating live game state.
 */
export function simulateShotPreview(existingStones, team, aimAngle, weight, turn, sweepIntensity = 0) {
  const simStones = cloneStones(existingStones.filter((s) => s.active));
  const delivered = createDeliveredStone(team, aimAngle, weight, turn, 0);
  delivered.id = '__preview__';
  simStones.push(delivered);

  const path = [{ x: delivered.x, y: delivered.y }];
  let firstImpact = null;
  const maxSteps = 420; // up to 7 seconds
  const sweepCtx =
    sweepIntensity > 0
      ? { active: true, stoneId: delivered.id, intensity: sweepIntensity }
      : null;

  for (let i = 0; i < maxSteps; i++) {
    const ev = stepPhysics(simStones, PHYSICS.fixedDt, sweepCtx);
    if (firstImpact === null && ev.collisions.length > 0) {
      // Prefer the collision involving the delivered stone; capture post-impulse
      // velocities so the renderer can draw clean separation arrows (no V-kinks).
      const c =
        ev.collisions.find((k) => k.stoneA === delivered.id || k.stoneB === delivered.id) ??
        ev.collisions[0];
      const sa = simStones.find((s) => s.id === c.stoneA);
      const sb = simStones.find((s) => s.id === c.stoneB);
      firstImpact = {
        ...c,
        aVx: sa ? sa.vx : 0,
        aVy: sa ? sa.vy : 0,
        bVx: sb ? sb.vx : 0,
        bVy: sb ? sb.vy : 0,
      };
    }
    if (i % 3 === 0 || !delivered.active) {
      path.push({ x: delivered.x, y: delivered.y });
    }
    if (!delivered.active || Math.hypot(delivered.vx, delivered.vy) <= PHYSICS.stopSpeed) {
      path.push({ x: delivered.x, y: delivered.y });
      break;
    }
  }

  return {
    path,
    finalX: delivered.x,
    finalY: delivered.y,
    inPlay: delivered.active && (delivered.clearedFarHog || delivered.touchedStone),
    firstImpact,
    simStones,
  };
}
