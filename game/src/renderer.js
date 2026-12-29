// Top-down Alpine rink renderer: procedural pebbled-ice sheet, painted under-ice rings,
// visible polished brush trails with animated dual brooms, speckled granite stones with
// rotating handles, curved trajectory preview, and Button caliper measurement lines.

import { CANVAS_HEIGHT, CANVAS_WIDTH, SHEET, TEAMS } from './constants.js';
import { evaluateHouse } from './rules.js';

/** Deterministic pseudo-random generator for reproducible ice pebble grain and granite speckles. */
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

  /** Pre-render the walnut-copper rink surround, pebbled ice texture, and under-ice markings once. */
  _buildStaticRinkCanvas() {
    const off = document.createElement('canvas');
    off.width = CANVAS_WIDTH;
    off.height = CANVAS_HEIGHT;
    const ctx = off.getContext('2d');

    // 1. Deep alpine arena backdrop
    ctx.fillStyle = '#0d192a';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // 2. Warm walnut sideboard frame with beveled wood sheen
    const { frameLeft, frameTop, frameRight, frameBottom, iceLeft, iceTop, iceRight, iceBottom } = SHEET;
    const frameGrad = ctx.createLinearGradient(0, frameTop, 0, frameBottom);
    frameGrad.addColorStop(0, '#6b4226');
    frameGrad.addColorStop(0.5, '#4b2d19');
    frameGrad.addColorStop(1, '#5e3920');
    ctx.fillStyle = frameGrad;
    this._roundRect(ctx, frameLeft, frameTop, frameRight - frameLeft, frameBottom - frameTop, 14);
    ctx.fill();

    // Brushed copper outer & inner trim rails
    ctx.strokeStyle = '#c89352';
    ctx.lineWidth = 2.2;
    this._roundRect(ctx, frameLeft + 1, frameTop + 1, frameRight - frameLeft - 2, frameBottom - frameTop - 2, 13);
    ctx.stroke();

    // Decorative corner brass corner plates
    const corners = [
      [frameLeft + 4, frameTop + 4],
      [frameRight - 22, frameTop + 4],
      [frameLeft + 4, frameBottom - 22],
      [frameRight - 22, frameBottom - 22],
    ];
    ctx.fillStyle = '#b98344';
    for (const [cx, cy] of corners) {
      this._roundRect(ctx, cx, cy, 18, 18, 4);
      ctx.fill();
      ctx.fillStyle = '#472a16';
      ctx.beginPath();
      ctx.arc(cx + 9, cy + 9, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b98344';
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

    // Soft ambient overhead rink lighting glaze
    const overhead = ctx.createRadialGradient(
      SHEET.teeX - 180,
      SHEET.centerY,
      40,
      SHEET.teeX - 180,
      SHEET.centerY,
      620,
    );
    overhead.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
    overhead.addColorStop(1, 'rgba(15, 38, 66, 0.08)');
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

    // Inner copper/frost rail border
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

    // 3. Persistent polished ice brush trails (clearly visible across the sheet!)
    this._drawBrushTrails(ctx, state.sweep);

    // 4. Aiming trajectory preview & Skip's broom target (during Aim phase)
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

    // 6. Granite Stones (resting + sliding + ready-at-hack preview stone)
    for (const stone of state.stones) {
      if (!stone.active) continue;
      this._drawStone(ctx, stone, stone.id === shotRockId, false);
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
      this._drawStone(ctx, readyStone, false, true);
      this._drawSpinArrowBadge(ctx, readyStone.x, readyStone.y, state.aimTurn);
    }

    // 7. Animated twin curling brooms right ahead of actively swept stone
    if (state.sweep.active && state.deliveredStone && state.deliveredStone.active) {
      this._drawActiveBrooms(ctx, state.deliveredStone, state.sweep);
    }

    // 8. Collision ripples & frost spray sparkles
    this._drawEffects(ctx, state.sweep);

    // 9. Caliper distance tags drawn cleanly above stones so they never get clipped
    if (drawCalipers) {
      this._drawCaliperLabels(ctx, houseEval);
    }

    // 10. Compact in-house floating measurement badge when stones lie in house
    if (houseEval.ranked.length > 0 && state.phase !== 'end_summary') {
      this._drawHouseLeadPillOnIce(ctx, houseEval);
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
        const alpha = (0.14 + 0.28 * t) * ageFade;
        ctx.beginPath();
        ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
        ctx.lineTo(pts[i].x, pts[i].y);
        ctx.strokeStyle = `rgba(38, 178, 232, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 34 * taper;
        ctx.stroke();
      }

      // 2. Smooth bright polished frost-white center glaze
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < count; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.strokeStyle = `rgba(242, 252, 255, ${(0.72 * ageFade).toFixed(3)})`;
      ctx.lineWidth = 18;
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

  /** Render two angled curling brooms vigorously sweeping in V-formation ahead of the stone. */
  _drawActiveBrooms(ctx, stone, sweep) {
    const speed = Math.hypot(stone.vx, stone.vy);
    if (speed < 8) return;

    const ux = stone.vx / speed;
    const uy = stone.vy / speed;
    const perpX = -uy;
    const perpY = ux;
    const osc = Math.sin(sweep.oscPhase);
    const team = TEAMS[stone.team] || TEAMS.red;

    const baseAhead = SHEET.stoneRadius + 16;
    const brushCenterX = stone.x + ux * baseAhead;
    const brushCenterY = stone.y + uy * baseAhead;

    ctx.save();
    // Bright active ice-polish sheen directly beneath the scrubbing broom heads
    const glow = ctx.createRadialGradient(
      brushCenterX,
      brushCenterY,
      2,
      brushCenterX,
      brushCenterY,
      34,
    );
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
    glow.addColorStop(0.5, 'rgba(94, 234, 212, 0.48)');
    glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(brushCenterX, brushCenterY, 34, 0, Math.PI * 2);
    ctx.fill();

    // Two opposing brooms angled forward-outward (45 deg V-formation)
    for (const side of [-1, 1]) {
      const lateralOffset = osc * 8.5 * side + side * 6.5;
      const aheadOffset = baseAhead + (side === 1 ? 8 : -2);
      const padX = stone.x + ux * aheadOffset + perpX * lateralOffset;
      const padY = stone.y + uy * aheadOffset + perpY * lateralOffset;

      const handleEndX = padX + perpX * side * 46 + ux * 28;
      const handleEndY = padY + perpY * side * 46 + uy * 28;

      // Soft ice shadow
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.24)';
      ctx.lineWidth = 5.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(padX + 2, padY + 4);
      ctx.lineTo(handleEndX + 2, handleEndY + 4);
      ctx.stroke();

      // Broom carbon-cedar shaft
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.moveTo(padX, padY);
      ctx.lineTo(handleEndX, handleEndY);
      ctx.stroke();

      ctx.strokeStyle = '#e7b778';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(padX + (handleEndX - padX) * 0.16, padY + (handleEndY - padY) * 0.16);
      ctx.lineTo(padX + (handleEndX - padX) * 0.78, padY + (handleEndY - padY) * 0.78);
      ctx.stroke();

      // Grip cap at sweeper end
      ctx.fillStyle = team.broomPad;
      ctx.beginPath();
      ctx.arc(handleEndX, handleEndY, 3.8, 0, Math.PI * 2);
      ctx.fill();

      // Ergonomic team-colored broom pad
      const angle = Math.atan2(uy, ux);
      ctx.save();
      ctx.translate(padX, padY);
      ctx.rotate(angle);
      ctx.fillStyle = team.broomPad;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6;
      this._roundRect(ctx, -5.5, -13, 11, 26, 4);
      ctx.fill();
      ctx.stroke();

      // Bristle specular stripe
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.fillRect(-2.2, -9, 3.2, 18);
      ctx.restore();
    }

    ctx.restore();
  }

  /** Draw curved natural trajectory arc, hard-sweep extension arc, ghost stone, and Skip's broom. */
  _drawAimPreview(ctx, state) {
    const { preview, sweepPreview, currentTeam, aimAngle, aimTurn } = state;
    const team = TEAMS[currentTeam];

    ctx.save();

    // 1. Secondary cyan hard-sweep extended trajectory (shows how sweeping straightens & extends!)
    if (sweepPreview && sweepPreview.path.length > 2) {
      ctx.beginPath();
      ctx.moveTo(sweepPreview.path[0].x, sweepPreview.path[0].y);
      for (let i = 1; i < sweepPreview.path.length; i++) {
        ctx.lineTo(sweepPreview.path[i].x, sweepPreview.path[i].y);
      }
      ctx.strokeStyle = 'rgba(14, 165, 233, 0.42)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([4, 6]);
      ctx.stroke();

      // Small marker at max-sweep landing point
      if (sweepPreview.inPlay) {
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(sweepPreview.finalX, sweepPreview.finalY, 6.5, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(14, 165, 233, 0.72)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    // 2. Primary natural-curl trajectory curve
    if (preview && preview.path.length > 1) {
      ctx.beginPath();
      ctx.moveTo(preview.path[0].x, preview.path[0].y);
      for (let i = 1; i < preview.path.length; i++) {
        ctx.lineTo(preview.path[i].x, preview.path[i].y);
      }
      ctx.strokeStyle = currentTeam === 'red' ? 'rgba(220, 38, 56, 0.85)' : 'rgba(217, 146, 10, 0.9)';
      ctx.lineWidth = 3.2;
      ctx.setLineDash([9, 6]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Translucent ghost landing stone
      if (preview.inPlay) {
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
      }

      // First impact reticle if the shot is lined up to strike another stone
      if (preview.firstImpact) {
        const imp = preview.firstImpact;
        ctx.beginPath();
        ctx.arc(imp.x, imp.y, 12, 0, Math.PI * 2);
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
    }

    // 3. Straight initial aim ray & Skip's Broom reticle at the house/aim line
    const broomDist = Math.min(890, Math.max(220, (SHEET.teeX - SHEET.releaseX) * 0.96));
    const broomX = Math.min(SHEET.backLineX - 18, SHEET.releaseX + Math.cos(aimAngle) * broomDist);
    const broomY = Math.max(
      SHEET.iceTop + 26,
      Math.min(SHEET.iceBottom - 26, SHEET.centerY + Math.sin(aimAngle) * broomDist),
    );

    ctx.beginPath();
    ctx.moveTo(SHEET.releaseX, SHEET.centerY);
    ctx.lineTo(broomX, broomY);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 6]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Skip's Broom Target Icon
    ctx.save();
    ctx.translate(broomX, broomY);
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(11, 20, 34, 0.72)';
    ctx.fill();
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Crosshair & mini broom head
    ctx.fillStyle = team.capFill;
    this._roundRect(ctx, -6, -3, 12, 6, 2);
    ctx.fill();
    ctx.strokeStyle = '#e7b778';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -3);
    ctx.lineTo(8, -18);
    ctx.stroke();

    // Crisp pill badge for curl direction above Skip's broom (never overlaps ice stencils)
    const curlText = aimTurn > 0 ? 'IN-TURN ↻' : 'OUT-TURN ↺';
    ctx.font = '800 10px "Segoe UI", sans-serif';
    const pillW = ctx.measureText(curlText).width + 14;
    ctx.fillStyle = 'rgba(11, 20, 34, 0.88)';
    this._roundRect(ctx, -pillW * 0.5, 15, pillW, 18, 4);
    ctx.fill();
    ctx.strokeStyle = '#5eead4';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#e0f7ff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(curlText, 0, 24.5);
    ctx.restore();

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

  /** Draw a high-contrast speckled granite curling stone with rotating 3D handle. */
  _drawStone(ctx, stone, isShotRock, isReadyPreview) {
    const r = SHEET.stoneRadius;
    const team = TEAMS[stone.team] || TEAMS.red;

    ctx.save();
    ctx.translate(stone.x, stone.y);

    // Subtle pulsing gold ring around the current Shot Rock (#1 closest to Button)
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

    // Grounded contact shadow on ice
    ctx.beginPath();
    ctx.arc(2.2, 3.2, r + 0.5, 0, Math.PI * 2);
    ctx.fillStyle = isReadyPreview ? 'rgba(15, 23, 42, 0.22)' : 'rgba(15, 23, 42, 0.34)';
    ctx.fill();

    // Outer polished granite body
    const bodyGrad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r);
    bodyGrad.addColorStop(0, '#697586');
    bodyGrad.addColorStop(0.65, '#3b4452');
    bodyGrad.addColorStop(1, '#232a35');
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    // Granite mineral speckles on the rim
    const speckleAngle = (stone.pebbleSeed || 0.3) * Math.PI * 2;
    ctx.fillStyle = 'rgba(226, 232, 240, 0.36)';
    for (let k = 0; k < 8; k++) {
      const a = speckleAngle + k * 0.785 + stone.angle;
      const sr = r * 0.82;
      ctx.fillRect(Math.cos(a) * sr - 0.8, Math.sin(a) * sr - 0.8, 1.8, 1.8);
    }

    // Metallic brushed striking band
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.55)';
    ctx.lineWidth = 2.0;
    ctx.stroke();

    // Vivid team color bevelled cap
    const capGrad = ctx.createRadialGradient(-r * 0.22, -r * 0.24, 1.5, 0, 0, r * 0.68);
    capGrad.addColorStop(0, team.capHighlight);
    capGrad.addColorStop(0.55, team.capFill);
    capGrad.addColorStop(1, team.capDark);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.66, 0, Math.PI * 2);
    ctx.fillStyle = capGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Rotating gooseneck curling handle (shows exact rotation & spin direction!)
    ctx.rotate(stone.angle);

    // Handle base collar
    ctx.beginPath();
    ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();

    // Handle grip bar pointing along stone's local forward axis
    ctx.fillStyle = team.handleFill;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.25;
    this._roundRect(ctx, -3.4, -2.5, 12.6, 5.0, 2.3);
    ctx.fill();
    ctx.stroke();

    // Small tip accent stripe on handle nose
    ctx.fillStyle = team.handleAccent;
    ctx.fillRect(5.2, -1.6, 2.6, 3.2);

    ctx.restore();
  }

  /** Draw radial laser caliper lines from Button to ranked stones (underneath stones). */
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

  /** Subtle floating badge in top-right corner of the ice showing live Shot-Rock count. */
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

  /** Render granite impact shockwave rings and sparkling broom frost spray. */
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

    for (const p of sweep.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle =
        p.kind === 'spark'
          ? `rgba(254, 240, 138, ${a.toFixed(3)})`
          : `rgba(232, 250, 255, ${(a * 0.92).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
