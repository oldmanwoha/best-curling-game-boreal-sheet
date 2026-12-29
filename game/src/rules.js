// Official curling rules: house scoring, distance-to-button measurement, Free Guard Zone
// (5-rock rule), Hog Line violation checks, Hammer transfer, blank ends, and extra ends.

import { MATCH_DEFAULTS, SHEET } from './constants.js';
import { cloneStones } from './physics.js';

/** Euclidean distance in pixels from stone center to the Button center. */
export function distanceToButtonPx(stone) {
  return Math.hypot(stone.x - SHEET.teeX, stone.y - SHEET.centerY);
}

/** Distance in feet from stone center to the Button (0.00 ft at dead center). */
export function distanceToButtonFeet(stone) {
  return distanceToButtonPx(stone) / SHEET.pixelsPerFoot;
}

/** True if any part of the stone bites or lies inside the 12-ft House ring. */
export function isStoneInHouse(stone) {
  if (!stone.active) return false;
  return distanceToButtonPx(stone) <= SHEET.houseRadius12 + SHEET.stoneRadius;
}

/** True if the stone rests in the Free Guard Zone (between Far Hog and Tee Line, outside House). */
export function isStoneInFreeGuardZone(stone) {
  if (!stone.active) return false;
  if (stone.x - SHEET.stoneRadius < SHEET.farHogX) return false;
  if (stone.x >= SHEET.teeX) return false;
  return !isStoneInHouse(stone);
}

/**
 * Evaluate all active stones biting the house, sorted closest-to-Button first.
 * Returns shot-rock leader, point count, and ranked measurements for HUD / calipers.
 */
export function evaluateHouse(stones) {
  const inHouse = stones
    .filter((s) => isStoneInHouse(s))
    .map((s) => {
      const distPx = distanceToButtonPx(s);
      return {
        stone: s,
        id: s.id,
        team: s.team,
        distPx,
        distFeet: distPx / SHEET.pixelsPerFoot,
        scoring: false,
      };
    })
    .sort((a, b) => a.distPx - b.distPx);

  if (inHouse.length === 0) {
    return {
      leader: null,
      points: 0,
      ranked: [],
    };
  }

  const leader = inHouse[0].team;
  let points = 0;
  for (const entry of inHouse) {
    if (entry.team === leader) {
      entry.scoring = true;
      points += 1;
    } else {
      break;
    }
  }

  return {
    leader,
    points,
    ranked: inHouse,
  };
}

/**
 * Resolve post-shot rules once all stones come to rest:
 * 1) Far Hog Line violation (delivered stone failed to clear Far Hog without striking another stone)
 * 2) Free Guard Zone 5-rock rule (cannot knock an opponent's FGZ guard out of play on stones 1..5)
 */
export function resolveShotRules({
  stones,
  snapshotBeforeShot,
  deliveredStoneId,
  throwingTeam,
  stonesThrownBeforeShot,
}) {
  const notices = [];
  let working = stones;

  // Check Free Guard Zone violation on the first 5 rocks of an end
  if (stonesThrownBeforeShot < MATCH_DEFAULTS.freeGuardStoneLimit && snapshotBeforeShot) {
    const opponent = throwingTeam === 'red' ? 'gold' : 'red';
    const protectedIds = new Set(
      snapshotBeforeShot
        .filter((s) => s.active && s.team === opponent && isStoneInFreeGuardZone(s))
        .map((s) => s.id),
    );

    let fgzViolated = false;
    for (const pid of protectedIds) {
      const after = working.find((s) => s.id === pid);
      if (!after || !after.active) {
        fgzViolated = true;
        break;
      }
    }

    if (fgzViolated) {
      // Restore all pre-shot stones and remove the offending delivered stone
      working = cloneStones(snapshotBeforeShot);
      notices.push({
        type: 'fgz',
        text: 'FREE GUARD ZONE VIOLATION — GUARD RESTORED',
      });
      return { stones: working, notices, fgzViolated: true, hogViolated: false };
    }
  }

  // Check Far Hog Line rule on the delivered stone
  const delivered = working.find((s) => s.id === deliveredStoneId);
  if (delivered && delivered.active && !delivered.clearedFarHog && !delivered.touchedStone) {
    delivered.active = false;
    delivered.outReason = 'hog';
    notices.push({
      type: 'hog',
      text: 'HOG LINE VIOLATION — STONE REMOVED',
    });
    return { stones: working, notices, fgzViolated: false, hogViolated: true };
  }

  return { stones: working, notices, fgzViolated: false, hogViolated: false };
}

/** Return the team that throws first in an end (the team WITHOUT Hammer). */
export function firstThrowerForHammer(hammerTeam) {
  return hammerTeam === 'red' ? 'gold' : 'red';
}

/** Determine which team throws stone index `shotIndex` (0..15) given who holds Hammer. */
export function teamForShotIndex(shotIndex, hammerTeam) {
  const first = firstThrowerForHammer(hammerTeam);
  return shotIndex % 2 === 0 ? first : hammerTeam;
}

/**
 * Finalize an end: award points, determine Hammer transfer (blank end retains Hammer),
 * and check whether regulation ends are finished or an Extra End is required.
 */
export function finalizeEnd(matchState, stones) {
  const evaluation = evaluateHouse(stones);
  const redPoints = evaluation.leader === 'red' ? evaluation.points : 0;
  const goldPoints = evaluation.leader === 'gold' ? evaluation.points : 0;

  const endRecord = {
    end: matchState.currentEnd,
    isExtra: matchState.currentEnd > matchState.totalEnds,
    red: redPoints,
    gold: goldPoints,
    blank: evaluation.points === 0,
    hammerBefore: matchState.hammer,
    ranked: evaluation.ranked,
  };

  matchState.endScores.push(endRecord);
  matchState.totals.red += redPoints;
  matchState.totals.gold += goldPoints;

  // Hammer transfer: scoring team gives up Hammer; blank end keeps Hammer
  let nextHammer = matchState.hammer;
  let hammerReason = 'retained';
  if (redPoints > 0) {
    nextHammer = 'gold';
    hammerReason = 'transferred';
  } else if (goldPoints > 0) {
    nextHammer = 'red';
    hammerReason = 'transferred';
  }
  endRecord.hammerAfter = nextHammer;
  endRecord.hammerReason = hammerReason;
  matchState.hammer = nextHammer;

  // Check if match ends or goes to Extra End
  const reachedRegulation = matchState.currentEnd >= matchState.totalEnds;
  const isTied = matchState.totals.red === matchState.totals.gold;
  const matchOver = reachedRegulation && !isTied;
  const winner = matchOver
    ? matchState.totals.red > matchState.totals.gold
      ? 'red'
      : 'gold'
    : null;

  return {
    endRecord,
    matchOver,
    needsExtraEnd: reachedRegulation && isTied,
    winner,
  };
}
