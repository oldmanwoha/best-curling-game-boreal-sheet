// Live sweeping kinematics, brush stamina, persistent polished ice brush trails,
// animated twin curling brooms, and frost-spray particles.

import { SHEET } from './constants.js';

/** Create a fresh sweeping state for an end or match. */
export function createSweepState() {
  return {
    active: false,
    intensity: 0,      // 0..1 effective sweeping strength
    stamina: 100,      // 0..100 sweeper energy per delivery
    oscPhase: 0,       // broom side-to-side stroke oscillation
    strokeRate: 17.5,  // rad/s rapid sweeping rhythm
    activeStoneId: null,
    activeTeam: 'red',
    currentTrail: null,
    trails: [],        // persistent polished ice brush ribbons across the end
    particles: [],     // sparkling frost spray kicked up by the brooms
    ripples: [],       // granite collision shockwaves
  };
}

/** Reset stamina and start tracking a newly delivered stone; fade older brush trails slightly. */
export function beginDeliverySweep(sweepState, stone) {
  sweepState.active = false;
  sweepState.intensity = 0;
  sweepState.stamina = 100;
  sweepState.activeStoneId = stone.id;
  sweepState.activeTeam = stone.team;
  sweepState.currentTrail = null;

  // Gently age previous trails from earlier shots in the same end so the ice feels lived-in
  for (const trail of sweepState.trails) {
    trail.age += 1;
  }
  if (sweepState.trails.length > 14) {
    sweepState.trails.splice(0, sweepState.trails.length - 14);
  }
}

/** Clear all trails and transient effects at the start of a new end. */
export function clearEndSweepEffects(sweepState) {
  sweepState.active = false;
  sweepState.intensity = 0;
  sweepState.stamina = 100;
  sweepState.activeStoneId = null;
  sweepState.currentTrail = null;
  sweepState.trails = [];
  sweepState.particles = [];
  sweepState.ripples = [];
}

/** Spawn a granite-on-granite collision shockwave ring and frost chip burst. */
export function spawnCollisionEffect(sweepState, collision) {
  const power = Math.min(1.5, collision.speed / 260);
  sweepState.ripples.push({
    x: collision.x,
    y: collision.y,
    radius: 10,
    maxRadius: 34 + power * 34,
    alpha: 0.92,
    speed: 145 + power * 95,
  });

  const count = Math.round(7 + power * 10);
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count + (i % 3) * 0.21;
    const spd = 45 + (i % 5) * 28 * power;
    sweepState.particles.push({
      x: collision.x,
      y: collision.y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      life: 0.28 + (i % 4) * 0.08,
      maxLife: 0.56,
      size: 1.8 + (i % 3) * 0.9,
      kind: 'spark',
    });
  }
}

/**
 * Pure sweep-availability evaluation shared by the physics loop and the HUD.
 * Reasons are stable contract strings for UI regression tests:
 * 'ok' | 'no-stone' | 'stopped' | 'out-of-zone' | 'low-stamina'.
 * Boundaries are identical to the original inline gate (speed > 12,
 * x in [nearHogX-28, backLineX-8], stamina > 1.5).
 */
export function evaluateSweepAvailability(stone, sweepState) {
  const stamina = sweepState ? sweepState.stamina : 0;
  if (!stone || !stone.active) return { canSweep: false, reason: 'no-stone', stamina };
  if (Math.hypot(stone.vx, stone.vy) <= 12) return { canSweep: false, reason: 'stopped', stamina };
  if (stone.x < SHEET.nearHogX - 28 || stone.x > SHEET.backLineX - 8) {
    return { canSweep: false, reason: 'out-of-zone', stamina };
  }
  if (stamina <= 1.5) return { canSweep: false, reason: 'low-stamina', stamina };
  return { canSweep: true, reason: 'ok', stamina };
}

/**
 * Update broom oscillation, stamina, trail ribbon points, and frost spray particles.
 * Returns the sweepContext consumed by `stepPhysics`.
 */
export function updateSweeping(sweepState, stone, wantsSweep, dt) {
  const canSweep = evaluateSweepAvailability(stone, sweepState).canSweep;

  const isSweeping = Boolean(wantsSweep && canSweep);
  sweepState.active = isSweeping;

  if (isSweeping) {
    // Stamina drains over ~2.8 seconds of continuous full-power sweeping
    sweepState.stamina = Math.max(0, sweepState.stamina - 32 * dt);
    const staminaScale = 0.45 + 0.55 * Math.min(1, sweepState.stamina / 35);
    sweepState.intensity = Math.min(1, sweepState.intensity + 8.5 * dt) * staminaScale;
    sweepState.oscPhase += sweepState.strokeRate * dt;

    const speed = Math.hypot(stone.vx, stone.vy);
    const ux = stone.vx / speed;
    const uy = stone.vy / speed;
    // Broom contact zone sits just ahead of the stone's running band
    const brushX = stone.x + ux * (SHEET.stoneRadius + 15);
    const brushY = stone.y + uy * (SHEET.stoneRadius + 15);

    if (sweepState.currentTrail === null) {
      sweepState.currentTrail = {
        team: stone.team,
        age: 0,
        points: [],
      };
      sweepState.trails.push(sweepState.currentTrail);
    }

    const pts = sweepState.currentTrail.points;
    const last = pts[pts.length - 1];
    // Break the trail cleanly if a sudden collision sharply deflected the stone
    if (last && (last.ux * ux + last.uy * uy < 0.72)) {
      sweepState.currentTrail = {
        team: stone.team,
        age: 0,
        points: [],
      };
      sweepState.trails.push(sweepState.currentTrail);
    }
    const curPts = sweepState.currentTrail.points;
    const prev = curPts[curPts.length - 1];
    if (!prev || Math.hypot(brushX - prev.x, brushY - prev.y) >= 4.5) {
      curPts.push({
        x: brushX,
        y: brushY,
        ux,
        uy,
        intensity: sweepState.intensity,
        phase: sweepState.oscPhase,
      });
    }

    // Emit crisp frost-spray ice sparkles perpendicular to stone velocity
    const perpX = -uy;
    const perpY = ux;
    const osc = Math.sin(sweepState.oscPhase);
    for (let k = 0; k < 2; k++) {
      const side = k === 0 ? 1 : -1;
      const offset = osc * 11 + side * 6;
      sweepState.particles.push({
        x: brushX + perpX * offset,
        y: brushY + perpY * offset,
        vx: -ux * (18 + k * 14) + perpX * (side * 26 + osc * 22),
        vy: -uy * (18 + k * 14) + perpY * (side * 26 + osc * 22),
        life: 0.32 + k * 0.12,
        maxLife: 0.46,
        size: 1.5 + k * 1.0,
        kind: 'frost',
      });
    }
  } else {
    sweepState.intensity = Math.max(0, sweepState.intensity - 6.5 * dt);
    sweepState.stamina = Math.min(100, sweepState.stamina + 14 * dt);
    if (sweepState.intensity < 0.05) {
      sweepState.currentTrail = null;
    }
  }

  // Update transient frost particles
  for (let i = sweepState.particles.length - 1; i >= 0; i--) {
    const p = sweepState.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.max(0, 1 - 3.6 * dt);
    p.vy *= Math.max(0, 1 - 3.6 * dt);
    p.life -= dt;
    if (p.life <= 0) {
      sweepState.particles.splice(i, 1);
    }
  }

  // Update granite collision ripples
  for (let i = sweepState.ripples.length - 1; i >= 0; i--) {
    const r = sweepState.ripples[i];
    r.radius += r.speed * dt;
    r.alpha = Math.max(0, 1 - r.radius / r.maxRadius) * 0.85;
    if (r.radius >= r.maxRadius) {
      sweepState.ripples.splice(i, 1);
    }
  }

  return {
    active: sweepState.active,
    stoneId: sweepState.activeStoneId,
    intensity: sweepState.intensity,
  };
}
