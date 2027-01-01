// Dependency-free regression suite for Boreal Sheet (run: node test/regression.mjs).
// Proves: physics anchors & determinism are unchanged by the P0 UX pass, and the
// new sweep-availability / mute-preference / dual-track / module contracts hold.

import assert from 'node:assert/strict';

import { getWeightZone, PHYSICS, SHEET, TURN } from '../game/src/constants.js';
import {
  createDeliveredStone,
  simulateShotPreview,
  stepPhysics,
} from '../game/src/physics.js';
import {
  beginDeliverySweep,
  createSweepState,
  evaluateSweepAvailability,
  updateSweeping,
} from '../game/src/sweeping.js';
import {
  MUTE_STORAGE_KEY,
  loadMutedPreference,
  saveMutedPreference,
} from '../game/src/audio.js';

let passed = 0;
let failed = 0;

function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL  ${name}\n      ${err.message}`);
  }
}

/** Run one delivered stone to rest through the real sweeping + physics loop. */
function runShotToRest(weight, wantsSweep) {
  const stone = createDeliveredStone('red', -0.068, weight, TURN.inTurn, 1);
  const stones = [stone];
  const sweep = createSweepState();
  beginDeliverySweep(sweep, stone);

  let restSteps = 0;
  for (let i = 0; i < 900; i++) {
    const ctx = updateSweeping(sweep, stone, wantsSweep, PHYSICS.fixedDt);
    stepPhysics(stones, PHYSICS.fixedDt, ctx);
    if (!stone.active) break;
    const speed = Math.hypot(stone.vx, stone.vy);
    if (speed <= PHYSICS.stopSpeed) {
      restSteps += 1;
      if (restSteps >= 20) break;
    } else {
      restSteps = 0;
    }
  }
  return { stone, sweep };
}

// 1. Physics anchors from the read-only review (angle −0.068 rad, empty sheet)
check('anchor: 50% weight no-sweep stops near x≈907', () => {
  const { stone } = runShotToRest(0.5, false);
  assert.equal(stone.active, true, 'stone must stay in play');
  assert.ok(Math.abs(stone.x - 907) <= 6, `expected x≈907±6, got ${stone.x.toFixed(2)}`);
});

check('anchor: 50% weight hard-sweep stops near x≈1083', () => {
  const { stone } = runShotToRest(0.5, true);
  assert.equal(stone.active, true, 'stone must stay in play');
  assert.ok(Math.abs(stone.x - 1083) <= 6, `expected x≈1083±6, got ${stone.x.toFixed(2)}`);
});

// 2. Determinism: identical inputs + constants → identical endpoints
check('determinism: two identical runs produce identical endpoints', () => {
  const a = runShotToRest(0.59, true);
  const b = runShotToRest(0.59, true);
  assert.equal(a.stone.x, b.stone.x);
  assert.equal(a.stone.y, b.stone.y);
  assert.equal(a.stone.vx, b.stone.vx);
  assert.equal(a.stone.vy, b.stone.vy);
});

// 3. Sweep-availability contract (drives the HUD dual-track status labels)
check('contract: evaluateSweepAvailability reasons', () => {
  const mk = (over) => ({
    id: 't',
    team: 'red',
    active: true,
    x: 400,
    y: SHEET.centerY,
    vx: 300,
    vy: 0,
    ...over,
  });
  const sweep = { stamina: 100 };

  assert.deepEqual(evaluateSweepAvailability(mk({}), sweep), {
    canSweep: true,
    reason: 'ok',
    stamina: 100,
  });
  assert.equal(evaluateSweepAvailability(null, sweep).reason, 'no-stone');
  assert.equal(evaluateSweepAvailability(mk({ active: false }), sweep).reason, 'no-stone');
  assert.equal(evaluateSweepAvailability(mk({ vx: 0, vy: 0 }), sweep).reason, 'stopped');
  assert.equal(evaluateSweepAvailability(mk({ vx: 12, vy: 0 }), sweep).reason, 'stopped');
  assert.equal(
    evaluateSweepAvailability(mk({ x: SHEET.nearHogX - 29 }), sweep).reason,
    'out-of-zone',
  );
  assert.equal(
    evaluateSweepAvailability(mk({ x: SHEET.backLineX - 7 }), sweep).reason,
    'out-of-zone',
  );
  assert.equal(evaluateSweepAvailability(mk({}), { stamina: 1.5 }).reason, 'low-stamina');
  assert.equal(evaluateSweepAvailability(mk({}), { stamina: 0 }).reason, 'low-stamina');

  // Boundary equality with the legacy inline gate: x exactly at zone edges is sweepable
  assert.equal(
    evaluateSweepAvailability(mk({ x: SHEET.nearHogX - 28 }), sweep).reason,
    'ok',
  );
  assert.equal(
    evaluateSweepAvailability(mk({ x: SHEET.backLineX - 8 }), sweep).reason,
    'ok',
  );
});

// 4. Dual-track preview contract: both tracks exist; sweeping carries further
check('contract: dual-track preview (no-sweep vs hard-sweep)', () => {
  const unswept = simulateShotPreview([], 'red', -0.068, 0.59, TURN.inTurn, 0);
  const swept = simulateShotPreview([], 'red', -0.068, 0.59, TURN.inTurn, 0.92);
  assert.ok(unswept.path.length > 2, 'unswept path sampled');
  assert.ok(swept.path.length > 2, 'swept path sampled');
  assert.equal(unswept.firstImpact, null, 'empty sheet: no impact');
  assert.equal(swept.firstImpact, null, 'empty sheet: no impact');
  assert.ok(
    swept.finalX >= unswept.finalX - 0.5,
    `swept track must carry at least as far (${swept.finalX.toFixed(1)} vs ${unswept.finalX.toFixed(1)})`,
  );
});

// 5. Weight-zone text labels (the HUD chip never relies on colour alone)
check('contract: getWeightZone labels at boundaries', () => {
  assert.equal(getWeightZone(0.1).label, 'LIGHT');
  assert.equal(getWeightZone(0.24).label, 'LIGHT');
  assert.equal(getWeightZone(0.25).label, 'GUARD');
  assert.equal(getWeightZone(0.47).label, 'GUARD');
  assert.equal(getWeightZone(0.48).label, 'DRAW');
  assert.equal(getWeightZone(0.72).label, 'DRAW');
  assert.equal(getWeightZone(0.73).label, 'TAKE-OUT');
  assert.equal(getWeightZone(1).label, 'TAKE-OUT');
});

// 6. Mute preference local memory (stubbed localStorage, Node-safe)
check('contract: mute preference roundtrip', () => {
  const store = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
  });
  assert.equal(loadMutedPreference(), false, 'default unmuted');
  saveMutedPreference(true);
  assert.equal(store.get(MUTE_STORAGE_KEY), '1');
  assert.equal(loadMutedPreference(), true);
  saveMutedPreference(false);
  assert.equal(loadMutedPreference(), false);
  delete globalThis.localStorage;
});

// 7. Module contract: DOM-adjacent modules import headlessly and expose the new
//    presentation-layer API surface (main.js excluded: it touches window at top level).
{
  try {
    const hud = await import('../game/src/hud.js');
    const input = await import('../game/src/input.js');
    const renderer = await import('../game/src/renderer.js');
    const audio = await import('../game/src/audio.js');

    assert.equal(typeof hud.HudController.prototype.isModalOpen, 'function');
    assert.equal(typeof hud.HudController.prototype.dismissIntro, 'function');
    assert.equal(typeof hud.HudController.prototype.toggleScoreDetail, 'function');
    assert.equal(typeof input.InputController.prototype.isSweepHeld, 'function');
    assert.equal(typeof renderer.SheetRenderer.prototype._impactVisualAlpha, 'function');
    assert.equal(typeof renderer.SheetRenderer.prototype._drawTrackLegend, 'function');
    assert.equal(typeof renderer.SheetRenderer.prototype._drawImpactGhosts, 'function');
    assert.equal(typeof audio.SoundEngine.prototype._playBristleTick, 'function');
    passed += 1;
    console.log('PASS  contract: modules import headlessly with new API surface');
  } catch (err) {
    failed += 1;
    console.error(`FAIL  contract: modules import headlessly with new API surface\n      ${err.message}`);
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;