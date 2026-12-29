// Sheet geometry, curling physics parameters, team identities, and match presets for Boreal Sheet.

export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 528;

export const SHEET = Object.freeze({
  frameLeft: 14,
  frameTop: 10,
  frameRight: 1266,
  frameBottom: 518,
  iceLeft: 34,
  iceTop: 28,
  iceRight: 1246,
  iceBottom: 500,
  centerY: 264,
  hackX: 74,
  releaseX: 112,
  nearHogX: 248,
  farHogX: 668,
  teeX: 996,
  backLineX: 1180,
  houseRadius12: 184,
  houseRadius8: 122,
  houseRadius4: 62,
  buttonRadius: 19,
  stoneRadius: 18.5,
  // 184 px corresponds to 6 ft (12-ft diameter house), so 1 ft = 30.67 px
  pixelsPerFoot: 184 / 6,
});

export const PHYSICS = Object.freeze({
  fixedDt: 1 / 60,
  substeps: 6,
  baseFriction: 132,
  lowSpeedBite: 18,
  lowSpeedThreshold: 78,
  stopSpeed: 3.4,
  baseCurlAccel: 13.4,
  curlSpeedScale: 215,
  restitution: 0.91,
  tangentialTransfer: 0.16,
  spinDecay: 0.22,
  sweepFrictionReduction: 0.24,
  sweepCurlReduction: 0.45,
  minAimAngle: -0.27,
  maxAimAngle: 0.27,
  defaultWeight: 0.59,
});

export const WEIGHT_ZONES = Object.freeze([
  { id: 'short', label: 'LIGHT', min: 0, max: 0.24, color: '#6b8299' },
  { id: 'guard', label: 'GUARD', min: 0.24, max: 0.47, color: '#38bdf8' },
  { id: 'draw', label: 'DRAW', min: 0.47, max: 0.72, color: '#34d399' },
  { id: 'takeout', label: 'TAKE-OUT', min: 0.72, max: 1.0, color: '#f97316' },
]);

export const TEAMS = Object.freeze({
  red: {
    id: 'red',
    name: 'Crimson Pine',
    short: 'RED',
    capFill: '#df3342',
    capHighlight: '#ff7380',
    capDark: '#8f1723',
    handleFill: '#f4f8fc',
    handleAccent: '#d92b3a',
    broomPad: '#e63946',
    badgeBg: 'rgba(223, 51, 66, 0.2)',
    badgeBorder: '#f05462',
    glow: 'rgba(230, 57, 70, 0.45)',
  },
  gold: {
    id: 'gold',
    name: 'Boreal Gold',
    short: 'GOLD',
    capFill: '#ebb028',
    capHighlight: '#ffe07d',
    capDark: '#9a6b07',
    handleFill: '#1e293b',
    handleAccent: '#f2b82e',
    broomPad: '#eab308',
    badgeBg: 'rgba(235, 176, 40, 0.2)',
    badgeBorder: '#f4c44e',
    glow: 'rgba(235, 176, 40, 0.45)',
  },
});

export const MATCH_DEFAULTS = Object.freeze({
  stonesPerTeam: 8,
  freeGuardStoneLimit: 5,
  endOptions: [4, 6, 8],
  defaultEnds: 6,
});

export const TURN = Object.freeze({
  inTurn: 1,   // Clockwise spin -> curls toward +Y (downward on horizontal sheet)
  outTurn: -1, // Counter-clockwise spin -> curls toward -Y (upward on horizontal sheet)
});

/** Map normalized weight [0, 1] to stone release speed in px/s. */
export function weightToSpeed(weight) {
  const w = Math.max(0, Math.min(1, weight));
  if (w <= 0.24) {
    return 305 + (w / 0.24) * 90;
  }
  if (w <= 0.47) {
    return 395 + ((w - 0.24) / 0.23) * 53;
  }
  if (w <= 0.72) {
    return 448 + ((w - 0.47) / 0.25) * 90;
  }
  const t = (w - 0.72) / 0.28;
  return 538 + t * 215 + t * t * 48;
}

/** Inverse mapping from speed (px/s) back to normalized weight [0, 1]. */
export function speedToWeight(speed) {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) * 0.5;
    if (weightToSpeed(mid) < speed) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * 0.5;
}

/** Return the zone descriptor for a normalized weight. */
export function getWeightZone(weight) {
  for (const zone of WEIGHT_ZONES) {
    if (weight <= zone.max) return zone;
  }
  return WEIGHT_ZONES[WEIGHT_ZONES.length - 1];
}
