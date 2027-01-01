// Top-down Alpine rink renderer: procedural pebbled-ice sheet with cedar boards & brass
// corner plates, layered Scottish-granite stones, top-down twin sweepers with oscillating
// brooms, dual physics-simulated trajectory curves (unswept curl vs hard-sweep line) with
// clean impact separation arrows, Skip tactic board, granite impact flash with flying-stone
// motion ghosts, and the HOUSE CAM picture-in-picture close-up of the scoring house.

import { CANVAS_HEIGHT, CANVAS_WIDTH, SHEET, TEAMS } from './constants.js';
import {
  drawGraniteStone,
  drawHouseCam,
  drawIceSpray,
  drawImpactSeparation,
  drawSweeperDuo,
} from './effects.js';
import { evaluateHouse } from './rules.js';

/** Deterministic pseudo-random generator for reproducible ice pebble grain. */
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

/** Truncate a preview path right before it reaches an impact point (kills post-hit kinks).
 *  The cut window must exceed the path sample spacing (samples land every 3 physics
 *  steps), and the impact point itself is appended so the curve ends at the contact. */
function pathUpToImpact(path, impact) {
  if (!impact) return path;
  const cut = SHEET.stoneRadius * 1.45;
  for (let i = 1; i < path.length; i++) {
    const dx = path[i].x - impact.x;
    const dy = path[i].y - impact.y;
    if (dx * dx + dy * dy <= cut * cut) {
      const out = path.slice(0, i);
      out.push({ x: impact.x, y: impact.y });
      return out;
    }
  }
  const out = path.slice();
  out.push({ x: impact.x, y: impact.y });
  return out;
}

function pathArcLength(path) {
  let L = 0;
  for (let i = 1; i < path.length; i++) {
    L += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
  }
  return L;
}

/** Cut a path at an absolute arc length (interpolated end point), keeping both preview
 *  curves comparable at the same simulated moment when only one of them collides. */
function truncateAtArcLength(path, arcLen) {
  let L = 0;
  const out = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const seg = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    if (L + seg >= arcLen) {
      const t = seg > 0 ? (arcLen - L) / seg : 0;
      out.push({
        x: path[i - 1].x + (path[i].x - path[i - 1].x) * t,
        y: path[i - 1].y + (path[i].y - path[i - 1].y) * t,
      });
      return out;
    }
    L += seg;
    out.push(path[i]);
  }
  return path;
}

export class SheetRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.baseLayer = this._buildStaticRinkCanvas();
    this._syncResolution();
  }

  _syncResolution() {
    const targetW = Math.round(CANVAS_WIDTH * this.dpr);
    const targetH = Math.round(CANVAS_HEIGHT * this.dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
  }

  /** Pre-render the cedar-copper rink surround, pebbled ice texture, and under-ice markings once. */
  _buildStaticRinkCanvas() {
    const off = document.createElement('canvas');
    off.width = CANVAS_WIDTH;
    off.height = CANVAS_HEIGHT;
    const ctx = off.getContext('2d');

    // 1. Deep alpine arena backdrop
    ctx.fillStyle = '#0d192a';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // 2. Warm cedar sideboard frame with beveled wood sheen
    const { frameLeft, frameTop, frameRight, frameBottom, iceLeft, iceTop, iceRight, iceBottom } = SHEET;
    const frameGrad = ctx.createLinearGradient(0, frameTop, 0, frameBottom);
    frameGrad.addColorStop(0, '#7a4c2c');
    frameGrad.addColorStop(0.5, '#55331c');
    frameGrad.addColorStop(1, '#6b4226');
    ctx.fillStyle = frameGrad;
    this._roundRect(ctx, frameLeft, frameTop, frameRight - frameLeft, frameBottom - frameTop, 14);
    ctx.fill();

    // Fine cedar grain lines along the boards
    ctx.save();
    this._roundRect(ctx, frameLeft, frameTop, frameRight - frameLeft, frameBottom - frameTop, 14);
    ctx.clip();
    const grainRand = mulberry32(8675309);
    ctx.strokeStyle = 'rgba(30, 16, 6, 0.28)';
    for (let i = 0; i < 90; i++) {
      const gy = frameTop + grainRand() * (frameBottom - frameTop);
      const gx = frameLeft + grainRand() * (frameRight - frameLeft - 120);
      const len = 40 + grainRand() * 150;
      ctx.lineWidth = 0.7 + grainRand() * 0.9;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.bezierCurveTo(gx + len * 0.3, gy + grainRand() * 3 - 1.5, gx + len * 0.7, gy + grainRand() * 3 - 1.5, gx + len, gy);
      ctx.stroke();
    }
    ctx.restore();

    // Brushed brass outer trim rail
    ctx.strokeStyle = '#c89352';
    ctx.lineWidth = 2.2;
    this._roundRect(ctx, frameLeft + 1, frameTop + 1, frameRight - frameLeft - 2, frameBottom - frameTop - 2, 13);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 226, 170, 0.4)';
    ctx.lineWidth = 0.9;
    this._roundRect(ctx, frameLeft + 3, frameTop + 3, frameRight - frameLeft - 6, frameBottom - frameTop - 6, 12);
    ctx.stroke();

    // Decorative brass corner plates with rivets
    const corners = [
      [frameLeft + 4, frameTop + 4],
      [frameRight - 22, frameTop + 4],
      [frameLeft + 4, frameBottom - 22],
      [frameRight - 22, frameBottom - 22],
    ];
    for (const [cx, cy] of corners) {
      const brass = ctx.createLinearGradient(cx, cy, cx + 18, cy + 18);
      brass.addColorStop(0, '#e0ac63');
      brass.addColorStop(0.5, '#b98344');
      brass.addColorStop(1, '#8a5f2e');
      ctx.fillStyle = brass;
      this._roundRect(ctx, cx, cy, 18, 18, 4);
      ctx.fill();
      ctx.fillStyle = '#472a16';
      for (const [rx, ry] of [[4, 4], [14, 4], [4, 14], [14, 14]]) {
        ctx.beginPath();
        ctx.arc(cx + rx, cy + ry, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 3. Recessed ice sheet surface
    ctx.save();
    this._roundRect(ctx, iceLeft, iceTop, iceRight - iceLeft, iceBottom - iceTop, 6);
    ctx.clip();

    const iceGrad = ctx.createLinearGradient(iceLeft, iceTop, iceLeft, iceBottom);
    iceGrad.addColorStop(0, '#d7e9f6');
    iceGrad.addColorStop(0.14, '#eaf4fc');
    iceGrad.addColorStop(0.5, '#f2f8fd');
    iceGrad.addColorStop(0.86, '#e7f2fa');
    iceGrad.addColorStop(1, '#d3e6f4');
    ctx.fillStyle = iceGrad;
    ctx.fillRect(iceLeft, iceTop, iceRight - iceLeft, iceBottom - iceTop);

    // Subtle longitudinal Zamboni / scraper sheen bands
    for (let i = 0; i < 6; i++) {
      const bandY = iceTop + i * ((iceBottom - iceTop) / 6);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.22)' : 'rgba(142, 186, 222, 0.07)';
      ctx.fillRect(iceLeft, bandY, iceRight - iceLeft, (iceBottom - iceTop) / 6);
    }

    // 4. Under-ice Boreal Sheet alpine watermark crest (mid-sheet)
    this._drawCenterIceCrest(ctx, (SHEET.nearHogX + SHEET.farHogX) * 0.5, SHEET.centerY);

    // 5. Painted House Rings (12-ft Cobalt Blue, 8-ft Frost White, 4-ft Crimson Red, Button)
    this._drawHouseMarkings(ctx);

    // 6. Sheet lines: Center Line, Hog Lines, Tee Line, Back Line, Free Guard Zone tint
    this._drawSheetLines(ctx);

    // 7. Procedural Pebbled Ice Frost Grain over the painted markings (seals paint under ice!)
    const rand = mulberry32(20261228);
    for (let i = 0; i < 6200; i++) {
      const px = iceLeft + rand() * (iceRight - iceLeft);
      const py = iceTop + rand() * (iceBottom - iceTop);
      const r = 0.55 + rand() * 1.15;
      ctx.fillStyle =
        rand() > 0.48
          ? `rgba(255, 255, 255, ${(0.18 + rand() * 0.24).toFixed(2)})`
          : `rgba(116, 162, 204, ${(0.07 + rand() * 0.1).toFixed(2)})`;
      ctx.fillRect(px, py, r, r);
    }

    // Pebble specular glints: sparse bright dots that catch the overhead club lighting
    const glintRand = mulberry32(424242);
    for (let i = 0; i < 260; i++) {
      const px = iceLeft + glintRand() * (iceRight - iceLeft);
      const py = iceTop + glintRand() * (iceBottom - iceTop);
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.25 + glintRand() * 0.4).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(px, py, 0.7 + glintRand() * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft ambient overhead rink lighting glaze (warm club lamps over the house end)
    const overhead = ctx.createRadialGradient(
      SHEET.teeX - 180,
      SHEET.centerY,
      40,
      SHEET.teeX - 180,
      SHEET.centerY,
      620,
    );
    overhead.addColorStop(0, 'rgba(255, 250, 238, 0.16)');
    overhead.addColorStop(0.6, 'rgba(255, 255, 255, 0.05)');
    overhead.addColorStop(1, 'rgba(15, 38, 66, 0.09)');
    ctx.fillStyle = overhead;
    ctx.fillRect(iceLeft, iceTop, iceRight - iceLeft, iceBottom - iceTop);

    // 8. Left Hack (recessed rubber foot blocks)
    this._drawHack(ctx);

    // Inner bevel shadow from wooden bumpers onto the ice
    ctx.strokeStyle = 'rgba(15, 34, 58, 0.34)';
    ctx.lineWidth = 6;
    this._roundRect(ctx, iceLeft, iceTop, iceRight - iceLeft, iceBottom - iceTop, 6);
    ctx.stroke();

    ctx.restore();

    // Inner brass/frost rail border
    ctx.strokeStyle = 'rgba(231, 183, 120, 0.65)';
    ctx.lineWidth = 1.5;
    this._roundRect(ctx, iceLeft, iceTop, iceRight - iceLeft, iceBottom - iceTop, 6);
    ctx.stroke();

    return off;
  }

  _drawCenterIceCrest(ctx, cx, cy) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = 'rgba(30, 95, 168, 0.14)';
    ctx.fillStyle = 'rgba(30, 95, 168, 0.10)';
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.arc(0, 0, 74, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.stroke();

    // Minimalist Alpine Mountain Peak & Pine Silhouette inside crest
    ctx.beginPath();
    ctx.moveTo(-36, 18);
    ctx.lineTo(-10, -24);
    ctx.lineTo(6, 0);
    ctx.lineTo(18, -16);
    ctx.lineTo(38, 18);
    ctx.closePath();
    ctx.fill();

    ctx.font = '800 12px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(28, 78, 138, 0.22)';
    ctx.fillText('BOREAL SHEET', 0, 34);
    ctx.font = '700 9px "Segoe UI", sans-serif';
    ctx.fillText('ALPINE CURLING CLUB', 0, -35);
    ctx.restore();
  }

  _drawHouseMarkings(ctx) {
    const cx = SHEET.teeX;
    const cy = SHEET.centerY;

    // 12-ft ring: Boreal Cobalt Blue
    ctx.beginPath();
    ctx.arc(cx, cy, SHEET.houseRadius12, 0, Math.PI * 2);
    ctx.fillStyle = '#1f62ad';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(13, 45, 88, 0.45)';
    ctx.stroke();

    // 8-ft ring: Crisp Glacier White
    ctx.beginPath();
    ctx.arc(cx, cy, SHEET.houseRadius8, 0, Math.PI * 2);
    ctx.fillStyle = '#eef6fc';
    ctx.fill();

    // 4-ft ring: Alpine Crimson Red
    ctx.beginPath();
    ctx.arc(cx, cy, SHEET.houseRadius4, 0, Math.PI * 2);
    ctx.fillStyle = '#cc3240';
    ctx.fill();

    // Button: Pure White Center + Pin
    ctx.beginPath();
    ctx.arc(cx, cy, SHEET.buttonRadius, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = 'rgba(26, 54, 92, 0.38)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  _drawSheetLines(ctx) {
    const { iceLeft, iceTop, iceRight, iceBottom, centerY, nearHogX, farHogX, teeX, backLineX } = SHEET;

    // Subtle Free Guard Zone tint between Far Hog and front of 12-ft house
    const fgzGrad = ctx.createLinearGradient(farHogX, 0, teeX - SHEET.houseRadius12, 0);
    fgzGrad.addColorStop(0, 'rgba(56, 189, 248, 0.09)');
    fgzGrad.addColorStop(1, 'rgba(56, 189, 248, 0.02)');
    ctx.fillStyle = fgzGrad;
    ctx.fillRect(farHogX, iceTop, teeX - SHEET.houseRadius12 - farHogX, iceBottom - iceTop);

    // Center line (full sheet)
    ctx.beginPath();
    ctx.moveTo(SHEET.hackX, centerY);
    ctx.lineTo(backLineX + 24, centerY);
    ctx.strokeStyle = 'rgba(26, 62, 108, 0.38)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Tee line (vertical through Button)
    ctx.beginPath();
    ctx.moveTo(teeX, iceTop);
    ctx.lineTo(teeX, iceBottom);
    ctx.strokeStyle = 'rgba(26, 62, 108, 0.42)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Center pin dot
    ctx.beginPath();
    ctx.arc(teeX, centerY, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#1b477d';
    ctx.fill();

    // Back line (tangent to rear of 12-ft ring)
    ctx.beginPath();
    ctx.moveTo(backLineX, iceTop);
    ctx.lineTo(backLineX, iceBottom);
    ctx.strokeStyle = 'rgba(30, 58, 95, 0.56)';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Near & Far Hog Lines (distinctive thick curling hog stripes)
    for (const hogX of [nearHogX, farHogX]) {
      ctx.fillStyle = 'rgba(184, 38, 52, 0.78)';
      ctx.fillRect(hogX - 4, iceTop, 8, iceBottom - iceTop);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.fillRect(hogX - 1, iceTop, 2, iceBottom - iceTop);
    }

    // Crisp under-ice zone stencils (positioned cleanly clear of hog/tee stripes)
    ctx.save();
    ctx.font = '800 10px "Segoe UI", sans-serif';
    ctx.fillStyle = 'rgba(24, 58, 102, 0.66)';
    ctx.textAlign = 'center';
    ctx.fillText('HACK', SHEET.hackX, iceTop + 17);
    ctx.textAlign = 'right';
    ctx.fillText('NEAR HOG', nearHogX - 10, iceTop + 17);
    ctx.fillText('FAR HOG', farHogX - 10, iceTop + 17);
    ctx.textAlign = 'center';
    ctx.fillText('FREE GUARD ZONE', (farHogX + (teeX - SHEET.houseRadius12)) * 0.5, iceTop + 17);
    ctx.textAlign = 'left';
    ctx.fillText('TEE', teeX + 8, iceTop + 17);
    ctx.fillText('BACK', backLineX + 8, iceTop + 17);

    // Subtle distance ring labels on bottom of house
    ctx.textAlign = 'center';
    ctx.font = '700 9.5px "Segoe UI", sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.fillText('12 FT', teeX, centerY + SHEET.houseRadius12 - 12);
    ctx.fillStyle = 'rgba(24, 65, 114, 0.72)';
    ctx.fillText('8 FT', teeX, centerY + SHEET.houseRadius8 - 11);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.84)';
    ctx.fillText('4 FT', teeX, centerY + SHEET.houseRadius4 - 10);
    ctx.restore();
  }

  _drawHack(ctx) {
    const x = SHEET.hackX;
    const cy = SHEET.centerY;

    // Hack line
    ctx.beginPath();
    ctx.moveTo(x - 14, cy - 36);
    ctx.lineTo(x - 14, cy + 36);
    ctx.strokeStyle = 'rgba(26, 62, 108, 0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Twin rubber footholds
    for (const dy of [-18, 10]) {
      ctx.fillStyle = '#1e293b';
      this._roundRect(ctx, x - 12, cy + dy, 16, 8, 2);
      ctx.fill();
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /** Render one complete frame of the curling sheet and all active overlays. */
  render(state) {
    this._syncResolution();
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1. Static pebbled ice & rink surround
    ctx.drawImage(this.baseLayer, 0, 0);

    // 2. Highlight Free Guard Zone border gently when 5-rock rule is active
    if (state.stonesThrownInEnd < 5 && state.phase !== 'end_summary') {
      ctx.save();
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.34)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.strokeRect(
        SHEET.farHogX + 5,
        SHEET.iceTop + 5,
        SHEET.teeX - SHEET.houseRadius12 - SHEET.farHogX - 10,
        SHEET.iceBottom - SHEET.iceTop - 10,
      );
      ctx.restore();
    }

    // 3. Persistent polished ice brush trails
    this._drawBrushTrails(ctx, state.sweep);

    // 4. Dual physics trajectory preview (unswept curl vs hard-sweep) during Aim phase
    if (state.phase === 'aim' && state.preview && !state.isAiThinking) {
      this._drawAimPreview(ctx, state);
    }

    // 5. Evaluate house for Shot-Rock ring and optional Caliper measurements
    const houseEval = evaluateHouse(state.stones);
    const shotRockId = houseEval.ranked.length > 0 ? houseEval.ranked[0].id : null;
    const drawCalipers = (state.showMeasure || state.phase === 'end_summary') && houseEval.ranked.length > 0;

    if (drawCalipers) {
      this._drawCaliperLines(ctx, houseEval);
    }

    // 6. Granite Stones (resting + sliding + motion ghosts for fast flying rocks)
    for (const stone of state.stones) {
      if (!stone.active) continue;
      this._drawMotionGhosts(ctx, stone);
      drawGraniteStone(ctx, stone, { isShotRock: stone.id === shotRockId });
    }

    if (state.phase === 'aim' && !state.isAiThinking) {
      const readyStone = {
        team: state.currentTeam,
        x: SHEET.releaseX,
        y: SHEET.centerY,
        angle: state.aimAngle,
        turn: state.aimTurn,
        vx: 0,
        vy: 0,
        pebbleSeed: 0.42,
      };
      drawGraniteStone(ctx, readyStone, { isReady: true });
      this._drawSpinArrowBadge(ctx, readyStone.x, readyStone.y, state.aimTurn);
    }

    // 7. Top-down twin sweepers with oscillating brooms ahead of the actively swept stone
    if (state.sweep.active && state.deliveredStone && state.deliveredStone.active) {
      drawSweeperDuo(ctx, state.deliveredStone, state.sweep);
    }

    // 8. Granite impact flash, shockwave rings & ice crystal spray
    const impactAlpha = this._impactVisualAlpha(state);
    this._drawImpactFlash(ctx, state, impactAlpha);
    this._drawEffects(ctx, state.sweep);

    // 8b. Short directional after-image on the heavily struck stone (live heavy hits)
    this._drawImpactGhosts(ctx, state);

    // 9. Clean post-collision separation arrows (heavy live hits & takeout showcase)
    if (state.lastImpact && impactAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = impactAlpha;
      drawImpactSeparation(ctx, state.lastImpact);
      ctx.restore();
    }

    // 10. Caliper distance tags drawn cleanly above stones so they never get clipped
    if (drawCalipers) {
      this._drawCaliperLabels(ctx, houseEval);
    }

    // 11. Compact in-house floating measurement badge when stones lie in house
    if (houseEval.ranked.length > 0 && state.phase !== 'end_summary') {
      this._drawHouseLeadPillOnIce(ctx, houseEval);
    }

    // 12. HOUSE CAM picture-in-picture close-up (cover & takeout showcase states)
    if (state.showHouseCam) {
      drawHouseCam(ctx, state, houseEval);
    }

    ctx.restore();
  }

  /** Draw organic tapered polished-ice brush trails with oscillating sweep-arc sheen. */
  _drawBrushTrails(ctx, sweep) {
    if (!sweep.trails || sweep.trails.length === 0) return;

    for (const trail of sweep.trails) {
      const pts = trail.points;
      if (pts.length < 3) continue;

      const ageFade = Math.max(0.16, 1 - trail.age * 0.34);
      const count = pts.length;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // 1. Soft feathered outer glacier-blue ice polish wake (tapers gently along length)
      for (let i = 1; i < count; i++) {
        const t = i / (count - 1);
        const taper = 0.45 + 0.55 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.5);
        const alpha = (0.1 + 0.2 * t) * ageFade;
        ctx.beginPath();
        ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
        ctx.lineTo(pts[i].x, pts[i].y);
        ctx.strokeStyle = `rgba(38, 178, 232, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 30 * taper;
        ctx.stroke();
      }

      // 2. Smooth bright polished frost-white center glaze
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < count; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.strokeStyle = `rgba(242, 252, 255, ${(0.45 * ageFade).toFixed(3)})`;
      ctx.lineWidth = 14;
      ctx.stroke();

      // 3. Organic sinusoidal broom-scrubbing wave etched inside the polished ribbon
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const p = pts[i];
        const px = -p.uy;
        const py = p.ux;
        const sway = Math.sin(p.phase * 1.15) * 9.5;
        const wx = p.x + px * sway;
        const wy = p.y + py * sway;
        if (i === 0) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      }
      ctx.strokeStyle = `rgba(14, 165, 233, ${(0.34 * ageFade).toFixed(3)})`;
      ctx.lineWidth = 3.2;
      ctx.stroke();

      // Counter-phase secondary broom bristle wave (creates subtle realistic woven ice gleam)
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const p = pts[i];
        const px = -p.uy;
        const py = p.ux;
        const sway = -Math.sin(p.phase * 1.15 + 0.6) * 8.5;
        const wx = p.x + px * sway;
        const wy = p.y + py * sway;
        if (i === 0) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      }
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.88 * ageFade).toFixed(3)})`;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      // 4. Fine micro-glint specular edge highlights along the freshly melted pebble track
      for (let i = 2; i < count; i += 3) {
        const p = pts[i];
        const t = i / (count - 1);
        const px = -p.uy;
        const py = p.ux;
        const side = i % 6 === 2 ? 1 : -1;
        ctx.fillStyle = `rgba(255, 255, 255, ${(0.72 * t * ageFade).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x + px * side * 12, p.y + py * side * 12, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  /** Fading motion ghosts trailing fast-flying granite (take-out showcase dynamism). */
  _drawMotionGhosts(ctx, stone) {
    const speed = Math.hypot(stone.vx, stone.vy);
    if (speed < 90) return;
    const r = SHEET.stoneRadius;
    const team = TEAMS[stone.team] || TEAMS.red;
    ctx.save();
    for (let k = 3; k >= 1; k--) {
      const gx = stone.x - stone.vx * k * 0.032;
      const gy = stone.y - stone.vy * k * 0.032;
      const alpha = 0.2 * (4 - k) * Math.min(1, speed / 380);
      ctx.beginPath();
      ctx.arc(gx, gy, r * (1 - k * 0.06), 0, Math.PI * 2);
      ctx.fillStyle = team.capFill;
      ctx.globalAlpha = alpha;
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Presentation-only fade factor (0..1) for heavy-impact visuals.
   * The live game drives it from state.impactFx.timer; the frozen ?shot= showcase
   * carries no impactFx and keeps its persistent separation arrows at full alpha.
   */
  _impactVisualAlpha(state) {
    if (!state.lastImpact) return 0;
    if (state.impactFx === undefined) return 1;
    if (state.impactFx === null) return 0;
    return Math.max(0, Math.min(1, state.impactFx.timer / state.impactFx.duration));
  }

  /** Bright granite-impact flash halo + expanding local shock ring at a heavy collision. */
  _drawImpactFlash(ctx, state, alpha = 1) {
    const imp = state.lastImpact;
    if (!imp || alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    const radius = 46 + (1 - alpha) * 10;
    const flash = ctx.createRadialGradient(imp.x, imp.y, 2, imp.x, imp.y, radius);
    flash.addColorStop(0, 'rgba(255, 251, 235, 0.9)');
    flash.addColorStop(0.35, 'rgba(253, 224, 71, 0.4)');
    flash.addColorStop(0.7, 'rgba(251, 146, 60, 0.16)');
    flash.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = flash;
    ctx.beginPath();
    ctx.arc(imp.x, imp.y, radius, 0, Math.PI * 2);
    ctx.fill();

    // Local shockwave ring expanding on the same presentation timer
    if (alpha < 1) {
      const ringR = 14 + (1 - alpha) * 64;
      ctx.beginPath();
      ctx.arc(imp.x, imp.y, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(186, 230, 253, ${(alpha * 0.55).toFixed(3)})`;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Fading directional after-image streak behind a heavily struck stone (presentation only). */
  _drawImpactGhosts(ctx, state) {
    const fx = state.impactFx;
    if (!fx || fx.timer <= 0) return;
    const stone = state.stones.find((s) => s.id === fx.struckId && s.active);
    if (!stone) return;
    const speed = Math.hypot(stone.vx, stone.vy);
    if (speed < 20) return;
    const ux = stone.vx / speed;
    const uy = stone.vy / speed;
    const alpha = Math.max(0, Math.min(1, fx.timer / fx.duration));
    const len = Math.min(74, 18 + speed * 0.11) * (0.5 + 0.5 * (fx.strength || 0.5));
    ctx.save();
    ctx.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      const back0 = SHEET.stoneRadius * 0.9 + (k * len) / 3;
      const back1 = back0 + len / 3;
      ctx.beginPath();
      ctx.moveTo(stone.x - ux * back0, stone.y - uy * back0);
      ctx.lineTo(stone.x - ux * back1, stone.y - uy * back1);
      ctx.strokeStyle =
        k % 2 === 0
          ? `rgba(186, 230, 253, ${(0.55 * alpha * (1 - k * 0.28)).toFixed(3)})`
          : `rgba(248, 250, 252, ${(0.4 * alpha * (1 - k * 0.28)).toFixed(3)})`;
      ctx.lineWidth = 5.5 - k * 1.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Dual physics-accurate trajectory preview:
   *  - dashed team-color curve: unswept natural curl line (real forward simulation)
   *  - bright ice-blue curve: hard-sweep line (straighter & longer, real simulation)
   * Both are truncated at first impact; a clean contact ring + post-collision
   * separation arrows replace any V-shaped kink, plus a Skip tactic board.
   */
  _drawAimPreview(ctx, state) {
    const { preview, sweepPreview, currentTeam, aimAngle, aimTurn, aimWeight } = state;
    const team = TEAMS[currentTeam];

    ctx.save();

    // 1. Hard-sweep extended line (bright ice-blue, solid) — drawn first, under the dashed line
    if (sweepPreview && sweepPreview.path.length > 2) {
      let swPath = pathUpToImpact(sweepPreview.path, sweepPreview.firstImpact);
      let sweepMirrorsContact = !!sweepPreview.firstImpact;
      if (!sweepPreview.firstImpact && preview && preview.firstImpact) {
        // The swept line itself misses the stone: mirror the unswept contact moment by
        // cutting it at the same arc length so it stays comparable instead of streaking
        // past the contact ring into the house.
        swPath = truncateAtArcLength(swPath, pathArcLength(pathUpToImpact(preview.path, preview.firstImpact)));
        sweepMirrorsContact = true;
      }
      ctx.beginPath();
      ctx.moveTo(swPath[0].x, swPath[0].y);
      for (let i = 1; i < swPath.length; i++) {
        ctx.lineTo(swPath[i].x, swPath[i].y);
      }
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.strokeStyle = 'rgba(186, 230, 253, 1)';
      ctx.lineWidth = 3;
      ctx.stroke();

      if (sweepPreview.inPlay && !sweepPreview.firstImpact && !sweepMirrorsContact) {
        // Filled endpoint dot = hard-sweep assumption track (legend contract)
        ctx.beginPath();
        ctx.arc(sweepPreview.finalX, sweepPreview.finalY, 4.6, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(186, 230, 253, 0.95)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(sweepPreview.finalX, sweepPreview.finalY, 7.5, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      if (sweepPreview.firstImpact) {
        this._drawPreviewImpact(ctx, sweepPreview);
      }
    }

    // 2. Unswept natural curl curve (dashed team color) — primary prediction
    if (preview && preview.path.length > 1) {
      const natPath = pathUpToImpact(preview.path, preview.firstImpact);
      ctx.beginPath();
      ctx.moveTo(natPath[0].x, natPath[0].y);
      for (let i = 1; i < natPath.length; i++) {
        ctx.lineTo(natPath[i].x, natPath[i].y);
      }
      ctx.strokeStyle = currentTeam === 'red' ? 'rgba(220, 38, 56, 0.9)' : 'rgba(217, 146, 10, 0.95)';
      ctx.lineWidth = 3.2;
      ctx.setLineDash([9, 6]);
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.setLineDash([]);

      // Translucent ghost landing stone (only when the shot lies clean to rest in play)
      if (preview.inPlay && !preview.firstImpact) {
        ctx.beginPath();
        ctx.arc(preview.finalX, preview.finalY, SHEET.stoneRadius, 0, Math.PI * 2);
        ctx.fillStyle =
          currentTeam === 'red' ? 'rgba(224, 53, 69, 0.18)' : 'rgba(240, 180, 41, 0.22)';
        ctx.fill();
        ctx.strokeStyle = team.capFill;
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Hollow endpoint marker reinforces the "no-sweep" legend contract
        ctx.beginPath();
        ctx.arc(preview.finalX, preview.finalY, 3.6, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(11, 20, 34, 0.55)';
        ctx.fill();
        ctx.strokeStyle = team.capFill;
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }

      // First impact: clean contact ring + post-collision separation arrows
      if (preview.firstImpact) {
        this._drawPreviewImpact(ctx, preview);
      }
    }

    // 3. Skip tactic board (top ice margin, clear of hog/tee stencils)
    const tactic = this._skipTactic(state);
    if (tactic) {
      this._drawSkipTacticBoard(ctx, tactic, team);
    }

    // 4. Dual-track legend (empty top-left ice margin: clear of stones, hog stripes, house)
    this._drawTrackLegend(ctx, team);

    ctx.restore();
  }

  /**
   * Compact legend decoding the two preview tracks (P0-2):
   * dashed team line + hollow endpoint = natural NO-SWEEP curl;
   * solid ice-blue line + filled endpoint = HARD SWEEP assumption (straighter &
   * longer — an assumption, not a guarantee). Placed in the empty top-left ice
   * margin so it never covers stones, hog lines, or the house.
   */
  _drawTrackLegend(ctx, team) {
    const x = SHEET.iceLeft + 8;
    const y = SHEET.iceTop + 24;
    const w = 180;
    const h = 40;
    ctx.save();
    ctx.fillStyle = 'rgba(11, 20, 34, 0.72)';
    this._roundRect(ctx, x, y, w, h, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = '700 8.5px "Cascadia Mono", Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    // Row 1 — no-sweep track: dashed sample + hollow endpoint
    const r1 = y + 12;
    ctx.beginPath();
    ctx.moveTo(x + 8, r1);
    ctx.lineTo(x + 34, r1);
    ctx.strokeStyle =
      team.id === 'red' ? 'rgba(220, 38, 56, 0.95)' : 'rgba(217, 146, 10, 0.95)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([5, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(x + 39, r1, 2.8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(11, 20, 34, 0.9)';
    ctx.fill();
    ctx.strokeStyle = team.capFill;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('NO SWEEP', x + 47, r1 + 0.5);

    // Row 2 — hard-sweep assumption track: solid sample + filled endpoint
    const r2 = y + 28;
    ctx.beginPath();
    ctx.moveTo(x + 8, r2);
    ctx.lineTo(x + 34, r2);
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.95)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + 39, r2, 2.8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(186, 230, 253, 0.95)';
    ctx.fill();
    ctx.fillStyle = '#bae6fd';
    ctx.fillText('HARD SWEEP (ASSUMPTION)', x + 47, r2 + 0.5);

    ctx.restore();
  }

  /** Clean circular contact marker + two separation direction arrows from impact velocities. */
  _drawPreviewImpact(ctx, preview) {
    const imp = preview.firstImpact;
    ctx.save();

    // Contact ring
    ctx.beginPath();
    ctx.arc(imp.x, imp.y, SHEET.stoneRadius * 0.78, 0, Math.PI * 2);
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(imp.x, imp.y, SHEET.stoneRadius * 0.4, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    const drawArrow = (dx, dy, len, color, width) => {
      const mag = Math.hypot(dx, dy);
      if (mag < 20) return;
      const nx = dx / mag;
      const ny = dy / mag;
      const ex = imp.x + nx * len;
      const ey = imp.y + ny * len;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(imp.x + nx * (SHEET.stoneRadius * 0.5), imp.y + ny * (SHEET.stoneRadius * 0.5));
      ctx.lineTo(ex, ey);
      ctx.stroke();
      const a = Math.atan2(ny, nx);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(ex + Math.cos(a) * 7, ey + Math.sin(a) * 7);
      ctx.lineTo(ex + Math.cos(a + 2.5) * 5.5, ey + Math.sin(a + 2.5) * 5.5);
      ctx.lineTo(ex + Math.cos(a - 2.5) * 5.5, ey + Math.sin(a - 2.5) * 5.5);
      ctx.closePath();
      ctx.fill();
    };

    // Struck stone departure direction (orange) & delivered stone follow direction (white)
    const struckIsB = imp.stoneA !== '__preview__';
    const struckVx = struckIsB ? imp.bVx : imp.aVx;
    const struckVy = struckIsB ? imp.bVy : imp.aVy;
    const followVx = struckIsB ? imp.aVx : imp.bVx;
    const followVy = struckIsB ? imp.aVy : imp.bVy;
    drawArrow(struckVx, struckVy, 46, 'rgba(249, 115, 22, 0.95)', 2.4);
    drawArrow(followVx, followVy, 30, 'rgba(248, 250, 252, 0.75)', 1.9);

    ctx.restore();
  }

  /** Skip's tactic call derived from the simulated shot outcome & blocking guards. */
  _skipTactic(state) {
    const p = state.preview;
    if (!p) return null;
    const w = state.aimWeight;

    if (p.firstImpact) {
      if (w >= 0.72) return 'DOUBLE TAKE-OUT';
      if (w >= 0.47) return 'HIT-AND-ROLL TAKEOUT';
      return 'RUNBACK TOUCH';
    }
    if (!p.inPlay) {
      return w < 0.4 ? 'HOGGED — ADD WEIGHT' : 'OUT OF PLAY — CHECK LINE';
    }

    // Does an enemy guard block the direct corridor to the Button?
    const blocked = state.stones.some((s) => {
      if (!s.active || s.team === state.currentTeam) return false;
      if (s.x < SHEET.farHogX - 10 || s.x > SHEET.teeX) return false;
      const t = (s.x - SHEET.releaseX) / (SHEET.teeX - SHEET.releaseX);
      const lineY = SHEET.centerY + t * (SHEET.centerY + Math.tan(state.aimAngle) * (SHEET.teeX - SHEET.releaseX) - SHEET.centerY);
      return Math.abs(s.y - lineY) < SHEET.stoneRadius * 3.2;
    });

    if (blocked) return 'COME-AROUND DRAW';
    if (p.finalX >= SHEET.teeX - SHEET.houseRadius4) return 'BUTTON DRAW';
    if (p.finalX >= SHEET.farHogX) return 'DRAW TO HOUSE';
    return 'FRONT GUARD';
  }

  /** Compact skip-call board rendered on the ice near the ready stone. */
  _drawSkipTacticBoard(ctx, tactic, team) {
    ctx.save();
    ctx.font = '800 10.5px "Cascadia Mono", Consolas, monospace';
    const label = `SKIP CALL · ${tactic}`;
    const w = ctx.measureText(label).width + 20;
    const x = SHEET.releaseX + 54;
    const y = SHEET.iceBottom - 34;

    ctx.shadowColor = 'rgba(4, 10, 20, 0.4)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = 'rgba(11, 20, 34, 0.9)';
    this._roundRect(ctx, x, y, w, 22, 5);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(200, 147, 82, 0.9)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Skip broom accent at the left edge
    ctx.fillStyle = team.capFill;
    this._roundRect(ctx, x + 4, y + 6, 4, 10, 1.5);
    ctx.fill();

    ctx.fillStyle = '#ffe3b8';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 13, y + 12);
    ctx.restore();
  }

  /** Draw a curved spin-direction indicator right beside the stone at the hack. */
  _drawSpinArrowBadge(ctx, x, y, turn) {
    ctx.save();
    ctx.translate(x, y);
    const r = SHEET.stoneRadius + 9;
    ctx.strokeStyle = turn > 0 ? '#0284c7' : '#0d9488';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    if (turn > 0) {
      // Clockwise arc on top-right
      ctx.arc(0, 0, r, -Math.PI * 0.65, Math.PI * 0.15, false);
    } else {
      // Counter-clockwise arc on bottom-right
      ctx.arc(0, 0, r, Math.PI * 0.65, -Math.PI * 0.15, true);
    }
    ctx.stroke();

    // Arrowhead at end of arc
    const endA = turn > 0 ? Math.PI * 0.15 : -Math.PI * 0.15;
    const ax = Math.cos(endA) * r;
    const ay = Math.sin(endA) * r;
    const dir = endA + (turn > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
    ctx.fillStyle = turn > 0 ? '#0284c7' : '#0d9488';
    ctx.beginPath();
    ctx.moveTo(ax + Math.cos(dir) * 5, ay + Math.sin(dir) * 5);
    ctx.lineTo(ax + Math.cos(dir + 2.4) * 5, ay + Math.sin(dir + 2.4) * 5);
    ctx.lineTo(ax + Math.cos(dir - 2.4) * 5, ay + Math.sin(dir - 2.4) * 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /** Draw radial caliper lines from Button to ranked stones (underneath stones). */
  _drawCaliperLines(ctx, houseEval) {
    const cx = SHEET.teeX;
    const cy = SHEET.centerY;
    const shown = houseEval.ranked.slice(0, 4);

    ctx.save();
    for (let i = 0; i < shown.length; i++) {
      const item = shown[i];
      const s = item.stone;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(s.x, s.y);
      ctx.strokeStyle = item.scoring ? 'rgba(250, 204, 21, 0.94)' : 'rgba(15, 23, 42, 0.52)';
      ctx.lineWidth = item.scoring ? 2.4 : 1.5;
      ctx.setLineDash([5, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  /** Draw non-overlapping caliper distance pills cleanly offset from each ranked stone. */
  _drawCaliperLabels(ctx, houseEval) {
    const cx = SHEET.teeX;
    const cy = SHEET.centerY;
    const shown = houseEval.ranked.slice(0, 4);

    ctx.save();
    for (let i = 0; i < shown.length; i++) {
      const item = shown[i];
      const s = item.stone;
      const ang = Math.atan2(s.y - cy, s.x - cx);
      const label = `#${i + 1} ${item.distFeet.toFixed(2)}ft`;
      ctx.font = '800 10px "Cascadia Mono", Consolas, monospace';
      const w = ctx.measureText(label).width + 12;

      // Place pill clear of the stone body along the outward radial direction
      const offset = SHEET.stoneRadius + 24;
      const lx = Math.max(
        SHEET.farHogX + 46,
        Math.min(SHEET.iceRight - w * 0.5 - 8, s.x + Math.cos(ang) * (offset + w * 0.28)),
      );
      const ly = Math.max(
        SHEET.iceTop + 26,
        Math.min(SHEET.iceBottom - 16, s.y + Math.sin(ang) * offset),
      );

      // Subtle leader tick from stone edge to pill
      ctx.beginPath();
      ctx.moveTo(s.x + Math.cos(ang) * (SHEET.stoneRadius + 2), s.y + Math.sin(ang) * (SHEET.stoneRadius + 2));
      ctx.lineTo(lx, ly);
      ctx.strokeStyle = item.scoring ? 'rgba(250, 204, 21, 0.78)' : 'rgba(148, 163, 184, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = item.scoring ? 'rgba(11, 20, 34, 0.94)' : 'rgba(20, 32, 48, 0.88)';
      this._roundRect(ctx, lx - w * 0.5, ly - 9, w, 18, 4);
      ctx.fill();
      ctx.strokeStyle = item.scoring ? '#facc15' : '#94a3b8';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      ctx.fillStyle = item.scoring ? '#fef08a' : '#e2e8f0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, lx, ly + 0.5);
    }
    ctx.restore();
  }

  /** Subtle floating badge in bottom-right corner of the ice showing live Shot-Rock. */
  _drawHouseLeadPillOnIce(ctx, houseEval) {
    const team = TEAMS[houseEval.leader];
    const best = houseEval.ranked[0];
    const text = `${team.short} LIE ${houseEval.points} · ${best.distFeet.toFixed(2)} ft`;

    ctx.save();
    ctx.font = '800 11px "Cascadia Mono", Consolas, monospace';
    const padX = 12;
    const width = ctx.measureText(text).width + padX * 2;
    const x = SHEET.iceRight - width - 12;
    const y = SHEET.iceBottom - 32;

    ctx.fillStyle = 'rgba(11, 20, 34, 0.86)';
    this._roundRect(ctx, x, y, width, 24, 6);
    ctx.fill();
    ctx.strokeStyle = team.badgeBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = team.id === 'red' ? '#ffd6da' : '#fff0b8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + width * 0.5, y + 12.5);
    ctx.restore();
  }

  /** Render granite shockwave rings and crisp ice-crystal spray particles. */
  _drawEffects(ctx, sweep) {
    ctx.save();
    for (const r of sweep.ripples) {
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 255, 255, ${r.alpha.toFixed(3)})`;
      ctx.lineWidth = 3.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius * 0.72, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(251, 146, 60, ${(r.alpha * 0.85).toFixed(3)})`;
      ctx.lineWidth = 2.0;
      ctx.stroke();
    }
    ctx.restore();

    drawIceSpray(ctx, sweep);
  }
}