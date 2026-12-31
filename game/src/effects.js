// Visual effects module: top-down twin sweepers with beanies & jerseys oscillating real
// brooms ahead of the stone, layered Scottish-granite stones with red/gold strike bands,
// rotating handles, bevel highlights, contact shadows, ice crystal spray, and a
// HOUSE CAM picture-in-picture close-up of the scoring house.

import { CANVAS_HEIGHT, CANVAS_WIDTH, SHEET, TEAMS } from './constants.js';

/** Deterministic pseudo-random generator for stable per-stone granite speckles. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Cache of per-stone granite texture tiles (grain + mineral speckles), 64px, keyed by seed. */
const graniteTiles = new Map();

function graniteTile(seedKey, baseLight) {
  const key = `${seedKey}|${baseLight ? 1 : 0}`;
  let tile = graniteTiles.get(key);
  if (tile) return tile;
  tile = document.createElement('canvas');
  tile.width = 64;
  tile.height = 64;
  const tctx = tile.getContext('2d');
  const rand = mulberry32(Math.round(seedKey * 1e6) + (baseLight ? 7 : 0));
  // Fine granite grain noise (light & dark mineral flecks)
  for (let i = 0; i < 520; i++) {
    const x = rand() * 64;
    const y = rand() * 64;
    const s = 0.6 + rand() * 1.3;
    const bright = rand() > 0.5;
    tctx.fillStyle = bright
      ? `rgba(232, 236, 242, ${(0.16 + rand() * 0.3).toFixed(2)})`
      : `rgba(20, 24, 32, ${(0.18 + rand() * 0.3).toFixed(2)})`;
    tctx.fillRect(x, y, s, s);
  }
  // A few brighter quartz crystal clusters
  for (let i = 0; i < 26; i++) {
    const x = rand() * 64;
    const y = rand() * 64;
    tctx.fillStyle = `rgba(255, 255, 255, ${(0.3 + rand() * 0.34).toFixed(2)})`;
    tctx.beginPath();
    tctx.arc(x, y, 0.7 + rand() * 1.1, 0, Math.PI * 2);
    tctx.fill();
  }
  graniteTiles.set(key, tile);
  return tile;
}

/**
 * Draw one multi-layered Scottish granite curling stone:
 * contact shadow -> granite body with grain texture -> metallic/red-gold strike bands
 * -> team cap -> bevel highlight -> rotating handle.
 */
export function drawGraniteStone(ctx, stone, { isShotRock = false, isReady = false } = {}) {
  const r = SHEET.stoneRadius;
  const team = TEAMS[stone.team] || TEAMS.red;
  const seed = stone.pebbleSeed ?? 0.35;

  ctx.save();
  ctx.translate(stone.x, stone.y);

  // Shot-rock halo ring
  if (isShotRock) {
    ctx.beginPath();
    ctx.arc(0, 0, r + 5.5, 0, Math.PI * 2);
    ctx.strokeStyle = stone.team === 'red' ? '#ef4444' : '#f59e0b';
    ctx.lineWidth = 2.8;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r + 8.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  // Soft grounded contact shadow (offset down-right, warm dark)
  ctx.beginPath();
  ctx.arc(2.6, 3.4, r + 1.6, 0, Math.PI * 2);
  ctx.fillStyle = isReady ? 'rgba(15, 23, 42, 0.24)' : 'rgba(13, 22, 38, 0.4)';
  ctx.filter = 'blur(0px)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(1.6, 2.2, r + 0.6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(13, 22, 38, 0.28)';
  ctx.fill();

  // 1. Polished granite outer body with diagonal bevel light
  const bodyGrad = ctx.createRadialGradient(-r * 0.42, -r * 0.42, 1.5, 0, 0, r * 1.06);
  bodyGrad.addColorStop(0, '#7c8899');
  bodyGrad.addColorStop(0.34, '#5a6472');
  bodyGrad.addColorStop(0.72, '#39414e');
  bodyGrad.addColorStop(1, '#20262f');
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // 2. Granite speckle texture clipped to the body, slowly rotating with the handle
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r - 0.4, 0, Math.PI * 2);
  ctx.clip();
  ctx.rotate(stone.angle * 0.35);
  ctx.globalAlpha = 0.85;
  ctx.drawImage(graniteTile(seed * 977, false), -r - 14, -r - 14, r * 2 + 28, r * 2 + 28);
  ctx.globalAlpha = 1;
  ctx.restore();

  // 3. Chamfer ring (angled bevel between granite rim and running band)
  ctx.beginPath();
  ctx.arc(0, 0, r - 1.2, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(12, 17, 26, 0.55)';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // 4. Metallic brushed strike band + team accent ring (red / gold)
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(214, 222, 232, 0.6)';
  ctx.lineWidth = 2.1;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.77, 0, Math.PI * 2);
  ctx.strokeStyle =
    stone.team === 'red' ? 'rgba(196, 48, 62, 0.8)' : 'rgba(196, 143, 30, 0.8)';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // 5. Team-colour cap with bevelled edge
  const capGrad = ctx.createRadialGradient(-r * 0.2, -r * 0.24, 1, 0, 0, r * 0.66);
  capGrad.addColorStop(0, team.capHighlight);
  capGrad.addColorStop(0.58, team.capFill);
  capGrad.addColorStop(1, team.capDark);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
  ctx.fillStyle = capGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 6. Bevel top-left highlight arc (overhead club lighting)
  ctx.beginPath();
  ctx.arc(0, 0, r - 1.1, Math.PI * 0.95, Math.PI * 1.75);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.lineWidth = 1.7;
  ctx.stroke();

  // 7. Rotating gooseneck handle (shows live spin & rotation)
  ctx.save();
  ctx.rotate(stone.angle);
  // Handle shadow on the cap
  ctx.beginPath();
  ctx.arc(1.4, 1.6, 4.6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8, 12, 20, 0.4)';
  ctx.fill();
  // Base collar
  ctx.beginPath();
  ctx.arc(0, 0, 4.4, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  // Grip bar with subtle 3D top highlight
  const gripGrad = ctx.createLinearGradient(0, -2.6, 0, 2.6);
  gripGrad.addColorStop(0, team.handleFill);
  gripGrad.addColorStop(1, team.handleAccent === '#d92b3a' ? '#b8bec7' : '#3a4a61');
  ctx.fillStyle = gripGrad;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.25;
  roundRect(ctx, -3.6, -2.6, 13.2, 5.2, 2.4);
  ctx.fill();
  ctx.stroke();
  // Nose accent stripe
  ctx.fillStyle = team.handleAccent;
  ctx.fillRect(5.6, -1.7, 2.8, 3.4);
  // Grip ribs
  ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.fillRect(0.4, -1.8, 1, 3.6);
  ctx.fillRect(2.4, -1.8, 1, 3.6);
  ctx.restore();

  ctx.restore();
}

/**
 * Draw two clearly recognizable top-down sweepers (team jerseys, knit beanies with pom,
 * shoulders, two arms each gripping a broom shaft, broom head oscillating left-right in
 * front of the stone) plus their soft ice shadows.
 */
export function drawSweeperDuo(ctx, stone, sweep) {
  const speed = Math.hypot(stone.vx, stone.vy);
  if (speed < 8 || !sweep || !sweep.active) return;

  const ux = stone.vx / speed;
  const uy = stone.vy / speed;
  const perpX = -uy;
  const perpY = ux;
  const team = TEAMS[stone.team] || TEAMS.red;
  const osc = Math.sin(sweep.oscPhase);
  const osc2 = Math.sin(sweep.oscPhase + 0.9);

  const heading = Math.atan2(uy, ux);

  // Broom contact centres straddling the running line just ahead of the stone
  const brooms = [];
  for (const side of [-1, 1]) {
    const lateral = side * 9 + osc * 7.5 * side;
    const ahead = SHEET.stoneRadius + 17 + (side === 1 ? 5 : -3);
    brooms.push({
      padX: stone.x + ux * ahead + perpX * lateral,
      padY: stone.y + uy * ahead + perpY * lateral,
      side,
    });
  }

  ctx.save();

  // Soft bright polished sheen under both broom heads (melted pebble gleam)
  for (const b of brooms) {
    const glow = ctx.createRadialGradient(b.padX, b.padY, 1, b.padX, b.padY, 26);
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.75)');
    glow.addColorStop(0.55, 'rgba(186, 230, 253, 0.3)');
    glow.addColorStop(1, 'rgba(186, 230, 253, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(b.padX, b.padY, 26, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const b of brooms) {
    const side = b.side;
    // Body centre: well behind the broom head (clear of the stone), offset laterally
    const bodyBack = 64;
    const bodyX = b.padX - ux * bodyBack + perpX * side * 4;
    const bodyY = b.padY - uy * bodyBack + perpY * side * 4;

    // Sweeper soft ice shadow
    ctx.save();
    ctx.translate(bodyX + 2.4, bodyY + 3.2);
    ctx.rotate(heading);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 15.5, 10.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(bodyX, bodyY);
    ctx.rotate(heading);

    // Legs/knees hint (dark trousers under the jersey, crouched posture)
    ctx.fillStyle = '#1f2a3a';
    roundRect(ctx, -14, -6.4, 12, 12.8, 5);
    ctx.fill();

    // Jersey torso (team colour with lighter shoulder yoke)
    const jersey = ctx.createLinearGradient(0, -9, 0, 9);
    jersey.addColorStop(0, team.capHighlight);
    jersey.addColorStop(0.45, team.capFill);
    jersey.addColorStop(1, team.capDark);
    ctx.fillStyle = jersey;
    roundRect(ctx, -10.5, -8.6, 19, 17.2, 7.5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(10, 16, 28, 0.55)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Shoulder seam line across the jersey
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-4.5, -8.2);
    ctx.quadraticCurveTo(-6.5, 0, -4.5, 8.2);
    ctx.stroke();

    // Jersey number hint (two small stripes)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.fillRect(-8.4, -2.6, 1.7, 5.2);
    ctx.fillRect(-6, -2.6, 1.7, 5.2);

    // Knit beanie head (team colour, darker brim ring, white pom)
    ctx.beginPath();
    ctx.arc(2.2, 0, 6.3, 0, Math.PI * 2);
    ctx.fillStyle = team.capDark;
    ctx.fill();
    const beanie = ctx.createRadialGradient(1.2, -1.6, 0.8, 2.2, 0, 6.1);
    beanie.addColorStop(0, team.capHighlight);
    beanie.addColorStop(0.7, team.capFill);
    beanie.addColorStop(1, team.capDark);
    ctx.beginPath();
    ctx.arc(2.2, 0, 5.4, 0, Math.PI * 2);
    ctx.fillStyle = beanie;
    ctx.fill();
    // Beanie brim stitch
    ctx.beginPath();
    ctx.arc(2.2, 0, 5.4, Math.PI * 0.6, Math.PI * 1.4);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    // Pom-pom
    ctx.beginPath();
    ctx.arc(2.2, 0, 2.1, 0, Math.PI * 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();

    ctx.restore();

    // Arms: two curved strokes from the shoulders back to the broom-shaft grip points
    // (shaft runs backward from the pad toward the sweeper's hands)
    const gripNear = {
      x: b.padX - ux * 14 + perpX * side * -3,
      y: b.padY - uy * 14 + perpY * side * -3,
    };
    const gripFar = {
      x: b.padX - ux * 30 + perpX * side * 3,
      y: b.padY - uy * 30 + perpY * side * 3,
    };
    const sh1 = {
      x: bodyX + perpX * side * -7 + ux * 6,
      y: bodyY + perpY * side * -7 + uy * 6,
    };
    const sh2 = {
      x: bodyX + perpX * side * 7 + ux * 6,
      y: bodyY + perpY * side * 7 + uy * 6,
    };

    ctx.lineCap = 'round';
    for (const [sh, gp] of [[sh1, gripNear], [sh2, gripFar]]) {
      // Sleeve (team colour)
      ctx.strokeStyle = team.capFill;
      ctx.lineWidth = 4.4;
      ctx.beginPath();
      ctx.moveTo(sh.x, sh.y);
      ctx.quadraticCurveTo((sh.x + gp.x) * 0.5 + ux * 4, (sh.y + gp.y) * 0.5 + uy * 4, gp.x, gp.y);
      ctx.stroke();
    }

    // Broom shaft (cedar, dark tip toward the sweeper's hands behind the pad)
    const shaftEndX = b.padX - ux * 44 + perpX * side * 7;
    const shaftEndY = b.padY - uy * 44 + perpY * side * 7;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(b.padX - ux * 2 + 2, b.padY - uy * 2 + 3);
    ctx.lineTo(shaftEndX + 2, shaftEndY + 3);
    ctx.stroke();
    ctx.strokeStyle = '#8a5a2b';
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(b.padX - ux * 2, b.padY - uy * 2);
    ctx.lineTo(shaftEndX, shaftEndY);
    ctx.stroke();
    ctx.strokeStyle = '#c89352';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(b.padX - ux * 2 - (b.padX - ux * 2 - shaftEndX) * 0.18, b.padY - uy * 2 - (b.padY - uy * 2 - shaftEndY) * 0.18);
    ctx.lineTo(b.padX - ux * 2 - (b.padX - ux * 2 - shaftEndX) * 0.82, b.padY - uy * 2 - (b.padY - uy * 2 - shaftEndY) * 0.82);
    ctx.stroke();

    // Gloved hands gripping the shaft (drawn over it)
    ctx.fillStyle = '#0f172a';
    for (const gp of [gripNear, gripFar]) {
      ctx.beginPath();
      ctx.arc(gp.x, gp.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Broom head: ergonomic pad + bristles, counter-oscillating against the ice
    ctx.save();
    ctx.translate(b.padX, b.padY);
    ctx.rotate(heading + osc2 * 0.14 * side);
    // Bristle fan (bright hair strokes leading the pad)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 1.1;
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath();
      ctx.moveTo(-6.5, k * 4.6);
      ctx.lineTo(-11.5 - Math.abs(k) * 0.8, k * 5.6);
      ctx.stroke();
    }
    // Pad body
    ctx.fillStyle = team.broomPad;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    roundRect(ctx, -6, -12.5, 12, 25, 4.5);
    ctx.fill();
    ctx.stroke();
    // Pad specular stripe
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.fillRect(-2.4, -8.6, 3.4, 17.2);
    ctx.restore();
  }

  ctx.restore();
}

/** Draw crisp ice-crystal spray particles (diamond shards with sparkle glints). */
export function drawIceSpray(ctx, sweep) {
  ctx.save();
  for (const p of sweep.particles) {
    const a = Math.max(0, p.life / p.maxLife);
    if (p.kind === 'spark') {
      ctx.fillStyle = `rgba(254, 240, 138, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Ice crystal shard: tiny rotating diamond
      const rot = (p.x + p.y) * 0.11;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(rot);
      ctx.fillStyle =
        p.kind === 'impact'
          ? `rgba(226, 244, 255, ${(a * 0.95).toFixed(3)})`
          : `rgba(232, 250, 255, ${(a * 0.9).toFixed(3)})`;
      const s = p.size * (p.kind === 'impact' ? 1.5 : 1.1);
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.lineTo(s * 0.62, 0);
      ctx.lineTo(0, s);
      ctx.lineTo(-s * 0.62, 0);
      ctx.closePath();
      ctx.fill();
      // Glint
      if (p.size > 2) {
        ctx.fillStyle = `rgba(255, 255, 255, ${(a * 0.9).toFixed(3)})`;
        ctx.fillRect(-0.5, -0.5, 1, 1);
      }
      ctx.restore();
    }
  }
  ctx.restore();
}

/**
 * HOUSE CAM: rounded picture-in-picture window with a 2x close-up of the scoring house,
 * placed in the empty left half of the sheet. Transparent frame, never covers stones
 * near the button or the sweepers (caller guarantees the state).
 */
export function drawHouseCam(ctx, state, houseEval) {
  const W = 232;
  const H = 168;
  const x = 46;
  const y = CANVAS_HEIGHT - H - 22;
  const zoom = 2.05;

  ctx.save();

  // Outer frame: rounded translucent panel with copper border
  ctx.shadowColor = 'rgba(4, 10, 20, 0.55)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 4;
  roundRect(ctx, x - 5, y - 5, W + 10, H + 10, 14);
  ctx.fillStyle = 'rgba(9, 17, 30, 0.82)';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(200, 147, 82, 0.85)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Clip the close-up viewport
  ctx.save();
  roundRect(ctx, x, y, W, H, 9);
  ctx.clip();

  // Background ice tone (matches the sheet's mid tone so edges blend)
  ctx.fillStyle = '#e9f3fb';
  ctx.fillRect(x, y, W, H);

  // Draw magnified house content centred on the Button
  ctx.translate(x + W * 0.5, y + H * 0.52);
  ctx.scale(zoom, zoom);
  ctx.translate(-SHEET.teeX, -SHEET.centerY);

  // 12/8/4-ft rings + button
  ctx.beginPath();
  ctx.arc(SHEET.teeX, SHEET.centerY, SHEET.houseRadius12, 0, Math.PI * 2);
  ctx.fillStyle = '#1f62ad';
  ctx.fill();
  ctx.strokeStyle = 'rgba(13, 45, 88, 0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(SHEET.teeX, SHEET.centerY, SHEET.houseRadius8, 0, Math.PI * 2);
  ctx.fillStyle = '#eef6fc';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(SHEET.teeX, SHEET.centerY, SHEET.houseRadius4, 0, Math.PI * 2);
  ctx.fillStyle = '#cc3240';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(SHEET.teeX, SHEET.centerY, SHEET.buttonRadius, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = 'rgba(26, 54, 92, 0.4)';
  ctx.stroke();

  // Tee + centre lines inside the house
  ctx.strokeStyle = 'rgba(26, 62, 108, 0.4)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(SHEET.teeX - SHEET.houseRadius12 - 8, SHEET.centerY);
  ctx.lineTo(SHEET.teeX + SHEET.houseRadius12 + 8, SHEET.centerY);
  ctx.stroke();

  // Stones (active, in view) with shot-rock ring
  const shotRockId = houseEval.ranked.length > 0 ? houseEval.ranked[0].id : null;
  for (const stone of state.stones) {
    if (!stone.active) continue;
    if (Math.abs(stone.x - SHEET.teeX) > SHEET.houseRadius12 + 40) continue;
    if (Math.abs(stone.y - SHEET.centerY) > SHEET.houseRadius12 + 40) continue;
    drawGraniteStone(ctx, stone, { isShotRock: stone.id === shotRockId });
  }

  ctx.restore(); // un-zoom

  // LIVE tag + title bar
  ctx.fillStyle = 'rgba(9, 17, 30, 0.9)';
  roundRect(ctx, x + 6, y + 5, 88, 17, 5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(231, 183, 120, 0.7)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#ff5f6d';
  ctx.beginPath();
  ctx.arc(x + 15, y + 13.5, 3.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '800 9.5px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffe3b8';
  ctx.fillText('HOUSE CAM · LIVE', x + 22, y + 14.5);

  // Shot-rock readout chip bottom-left of the PiP
  if (houseEval.ranked.length > 0 && houseEval.leader) {
    const leadTeam = TEAMS[houseEval.leader];
    const label = `${leadTeam.short} #1 · ${houseEval.ranked[0].distFeet.toFixed(2)} ft`;
    ctx.font = '800 10px "Cascadia Mono", Consolas, monospace';
    const tw = ctx.measureText(label).width + 14;
    ctx.fillStyle = 'rgba(9, 17, 30, 0.9)';
    roundRect(ctx, x + 6, y + H - 22, tw, 16, 4);
    ctx.fill();
    ctx.strokeStyle = leadTeam.badgeBorder;
    ctx.stroke();
    ctx.fillStyle = houseEval.leader === 'red' ? '#ffd6da' : '#fff0b8';
    ctx.fillText(label, x + 13, y + H - 13.5);
  }

  ctx.restore();
}

/**
 * Draw post-collision separation arrows at a granite impact: the struck stone's direction
 * and the delivered stone's follow direction, drawn cleanly (no black text boxes).
 */
export function drawImpactSeparation(ctx, impact) {
  if (!impact) return;
  const { x, y, dirX, dirY, followX, followY } = impact;
  ctx.save();

  const drawArrow = (dx, dy, len, color, width) => {
    const mag = Math.hypot(dx, dy);
    if (mag < 1e-4) return;
    const nx = dx / mag;
    const ny = dy / mag;
    const ex = x + nx * len;
    const ey = y + ny * len;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + nx * (SHEET.stoneRadius * 0.4), y + ny * (SHEET.stoneRadius * 0.4));
    ctx.lineTo(ex, ey);
    ctx.stroke();
    // Arrowhead
    const a = Math.atan2(ny, nx);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(ex + Math.cos(a) * 6.5, ey + Math.sin(a) * 6.5);
    ctx.lineTo(ex + Math.cos(a + 2.5) * 5.2, ey + Math.sin(a + 2.5) * 5.2);
    ctx.lineTo(ex + Math.cos(a - 2.5) * 5.2, ey + Math.sin(a - 2.5) * 5.2);
    ctx.closePath();
    ctx.fill();
  };

  // Struck stone departure (bright cyan) & follow stone (soft white)
  drawArrow(dirX, dirY, 62, 'rgba(125, 211, 252, 0.95)', 3.2);
  drawArrow(followX, followY, 40, 'rgba(248, 250, 252, 0.85)', 2.4);

  // Clean contact ring (compass-style, no fill boxes)
  ctx.beginPath();
  ctx.arc(x, y, SHEET.stoneRadius * 0.72, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.95)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.restore();
}