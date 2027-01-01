// Boreal Sheet main coordinator: game state machine, fixed-timestep loop,
// AI orchestration, rule resolution, audio updates, HUD sync, and canvas rendering.

import { chooseAiShot, shouldAiSweep } from './ai.js';
import { loadMutedPreference, SoundEngine } from './audio.js';
import { MATCH_DEFAULTS, PHYSICS, TURN } from './constants.js';
import { HudController } from './hud.js';
import { InputController } from './input.js';
import {
  areStonesMoving,
  cloneStones,
  createDeliveredStone,
  simulateShotPreview,
  stepPhysics,
} from './physics.js';
import { SheetRenderer } from './renderer.js';
import { evaluateHouse, finalizeEnd, resolveShotRules, teamForShotIndex } from './rules.js';
import { applyShowcaseScene } from './showcase.js';
import {
  beginDeliverySweep,
  clearEndSweepEffects,
  createSweepState,
  spawnCollisionEffect,
  updateSweeping,
} from './sweeping.js';

class BorealSheetGame {
  constructor() {
    this.canvas = document.getElementById('sheet-canvas');
    this.renderer = new SheetRenderer(this.canvas);
    this.hud = new HudController();
    this.audio = new SoundEngine();
    // P0-5: restore the locally-remembered mute preference before the first sync
    this.audio.setMuted(loadMutedPreference());

    this.state = this._createFreshMatchState('ai', MATCH_DEFAULTS.defaultEnds);
    this.frozenShowcase = false;
    this.accumulator = 0;
    this.lastTime = 0;
    this.aiTimer = 0;
    this.aiPlan = null;
    this.calloutTimer = 0;
    this.snapshotBeforeShot = null;
    this.previewDirty = true;

    this.input = new InputController(this.canvas, this.hud, {
      getPhase: () => this.state.phase,
      unlockAudio: () => this.audio.unlock(),
      setAim: (angle) => this._setAimAngle(angle),
      adjustAim: (delta) => this._setAimAngle(this.state.aimAngle + delta),
      setWeight: (weight) => this._setAimWeight(weight),
      adjustWeight: (delta) => this._setAimWeight(this.state.aimWeight + delta),
      setTurn: (turn) => this._setAimTurn(turn),
      toggleTurn: () => this._setAimTurn(this.state.aimTurn > 0 ? TURN.outTurn : TURN.inTurn),
      deliver: () => this.deliverPlayerStone(),
      toggleMode: () => this.toggleMode(),
      cycleEnds: () => this.cycleTotalEnds(),
      toggleMeasure: () => this.toggleMeasure(),
      newMatch: () => this.startNewMatch(this.state.mode, this.state.totalEnds),
      toggleMute: () => this.toggleMute(),
      advanceAfterSummary: () => this.advanceAfterSummary(),
    });

    const params = new URLSearchParams(window.location.search);
    const shotParam = params.get('shot');
    if (shotParam && applyShowcaseScene(shotParam, this.state)) {
      this.frozenShowcase = true;
      this.hud.sync(this.state);
      this.renderer.render(this.state);
    } else {
      this._prepareNextTurn();
      this._startLoop();
    }
  }

  _createFreshMatchState(mode, totalEnds) {
    return {
      mode,
      totalEnds,
      currentEnd: 1,
      hammer: 'red', // Player (Crimson Pine) opens End 1 with Hammer
      totals: { red: 0, gold: 0 },
      endScores: [],
      stones: [],
      stonesThrownInEnd: 0,
      remainingStones: {
        red: MATCH_DEFAULTS.stonesPerTeam,
        gold: MATCH_DEFAULTS.stonesPerTeam,
      },
      currentTeam: 'gold',
      deliveredStone: null,
      phase: 'aim', // aim | sliding | end_summary | match_over
      isAiThinking: false,
      aimAngle: -0.068,
      aimWeight: PHYSICS.defaultWeight,
      aimTurn: TURN.inTurn,
      preview: null,
      sweepPreview: null,
      sweep: createSweepState(),
      showMeasure: false,
      showHouseCam: false,
      lastImpact: null,
      muted: this.audio ? this.audio.muted : false,
      callout: null,
      lastEndResult: null,
    };
  }

  startNewMatch(mode, totalEnds) {
    this.frozenShowcase = false;
    this.state = this._createFreshMatchState(mode, totalEnds);
    this.aiPlan = null;
    this.aiTimer = 0;
    this._prepareNextTurn();
    if (!this.lastTime) this._startLoop();
  }

  toggleMode() {
    const nextMode = this.state.mode === 'ai' ? '2p' : 'ai';
    this.startNewMatch(nextMode, this.state.totalEnds);
  }

  cycleTotalEnds() {
    const opts = MATCH_DEFAULTS.endOptions;
    const idx = opts.indexOf(this.state.totalEnds);
    const next = opts[(idx + 1) % opts.length];
    this.startNewMatch(this.state.mode, next);
  }

  toggleMeasure() {
    this.state.showMeasure = !this.state.showMeasure;
    this.hud.sync(this.state);
    if (this.frozenShowcase) this.renderer.render(this.state);
  }

  toggleMute() {
    this.audio.unlock();
    this.state.muted = this.audio.toggleMute();
    this.hud.sync(this.state);
  }

  _setCallout(text, kind = 'info', duration = 2.6) {
    this.state.callout = { text, kind };
    this.calloutTimer = duration;
  }

  _setAimAngle(angle) {
    if (this.state.phase !== 'aim' || this.state.isAiThinking) return;
    this.state.aimAngle = Math.max(PHYSICS.minAimAngle, Math.min(PHYSICS.maxAimAngle, angle));
    this.previewDirty = true;
  }

  _setAimWeight(weight) {
    if (this.state.phase !== 'aim' || this.state.isAiThinking) return;
    this.state.aimWeight = Math.max(0.08, Math.min(1, weight));
    this.previewDirty = true;
  }

  _setAimTurn(turn) {
    if (this.state.phase !== 'aim' || this.state.isAiThinking) return;
    this.state.aimTurn = turn >= 0 ? TURN.inTurn : TURN.outTurn;
    this.previewDirty = true;
  }

  _refreshPreview() {
    if (!this.previewDirty || this.state.phase !== 'aim' || this.state.isAiThinking) return;
    this.state.preview = simulateShotPreview(
      this.state.stones,
      this.state.currentTeam,
      this.state.aimAngle,
      this.state.aimWeight,
      this.state.aimTurn,
      0,
    );
    this.state.sweepPreview = simulateShotPreview(
      this.state.stones,
      this.state.currentTeam,
      this.state.aimAngle,
      this.state.aimWeight,
      this.state.aimTurn,
      0.92,
    );
    this.previewDirty = false;
  }

  _prepareNextTurn() {
    const s = this.state;
    s.currentTeam = teamForShotIndex(s.stonesThrownInEnd, s.hammer);
    s.phase = 'aim';
    s.deliveredStone = null;
    this.aiPlan = null;

    if (s.mode === 'ai' && s.currentTeam === 'gold') {
      s.isAiThinking = true;
      this.aiTimer = 0.72;
      this._setCallout('BOREAL GOLD SKIP READING THE SHEET...', 'info', 1.4);
    } else {
      s.isAiThinking = false;
      this.previewDirty = true;
      this._refreshPreview();
      if (s.stonesThrownInEnd === 0) {
        const who = s.currentTeam === 'red' ? 'CRIMSON PINE' : 'BOREAL GOLD';
        this._setCallout(`END ${s.currentEnd} · ${who} OPENS DELIVERY`, 'info', 2.4);
      }
    }
    this.hud.sync(s);
  }

  deliverPlayerStone() {
    if (this.state.phase !== 'aim' || this.state.isAiThinking) return;
    this._launchStone(this.state.aimAngle, this.state.aimWeight, this.state.aimTurn);
  }

  _launchStone(aimAngle, weight, turn) {
    const s = this.state;
    this.snapshotBeforeShot = cloneStones(s.stones);
    s.lastImpact = null;
    const stoneNum = s.stonesThrownInEnd + 1;
    const stone = createDeliveredStone(s.currentTeam, aimAngle, weight, turn, stoneNum);

    s.stones.push(stone);
    s.deliveredStone = stone;
    s.remainingStones[s.currentTeam] = Math.max(0, s.remainingStones[s.currentTeam] - 1);
    s.phase = 'sliding';
    s.isAiThinking = false;
    // Presentation-only delivery flash: drives the AIM LOCKED → RELEASE → RELEASED chip
    s.deliverFlash = { timer: 0.45, weight, turn };
    beginDeliverySweep(s.sweep, stone);
    this.hud.dismissIntro();
    this.audio.playRelease();
    this.hud.sync(s);
  }

  _onShotFinished() {
    const s = this.state;
    const deliveredId = s.deliveredStone ? s.deliveredStone.id : null;
    const ruleResult = resolveShotRules({
      stones: s.stones,
      snapshotBeforeShot: this.snapshotBeforeShot,
      deliveredStoneId: deliveredId,
      throwingTeam: s.currentTeam,
      stonesThrownBeforeShot: s.stonesThrownInEnd,
    });

    s.stones = ruleResult.stones;
    s.stonesThrownInEnd += 1;
    s.deliveredStone = null;
    this.audio.updateMotion(0, 0, 0);

    if (ruleResult.notices.length > 0) {
      this._setCallout(ruleResult.notices[0].text, 'alert', 3.0);
    } else {
      const house = evaluateHouse(s.stones);
      if (house.leader) {
        const leadName = house.leader === 'red' ? 'RED' : 'GOLD';
        this._setCallout(
          `${leadName} LIE ${house.points} · ${house.ranked[0].distFeet.toFixed(2)} ft TO BUTTON`,
          'info',
          2.2,
        );
      }
    }

    // End complete after all 16 stones have been thrown
    if (s.stonesThrownInEnd >= MATCH_DEFAULTS.stonesPerTeam * 2) {
      const summary = finalizeEnd(s, s.stones);
      s.lastEndResult = summary;
      s.phase = summary.matchOver ? 'match_over' : 'end_summary';
      this.audio.playScoreChime(Math.max(summary.endRecord.red, summary.endRecord.gold));
      this.hud.sync(s);
      return;
    }

    this._prepareNextTurn();
  }

  advanceAfterSummary() {
    const s = this.state;
    if (s.phase === 'match_over') {
      this.startNewMatch(s.mode, s.totalEnds);
      return;
    }
    if (s.phase !== 'end_summary') return;

    s.currentEnd += 1;
    s.stones = [];
    s.stonesThrownInEnd = 0;
    s.remainingStones = {
      red: MATCH_DEFAULTS.stonesPerTeam,
      gold: MATCH_DEFAULTS.stonesPerTeam,
    };
    s.lastEndResult = null;
    clearEndSweepEffects(s.sweep);
    this._prepareNextTurn();
  }

  _stepFixed(dt) {
    const s = this.state;

    if (this.calloutTimer > 0) {
      this.calloutTimer -= dt;
      if (this.calloutTimer <= 0) {
        s.callout = null;
      }
    }

    // Presentation-layer timers (never touch physics or the shot-end condition)
    if (s.deliverFlash && s.deliverFlash.timer > 0) {
      s.deliverFlash.timer -= dt;
    }
    if (s.impactFx) {
      s.impactFx.timer -= dt;
      if (s.impactFx.timer <= 0) s.impactFx = null;
    }

    if (s.phase === 'aim') {
      if (s.isAiThinking) {
        this.aiTimer -= dt;
        if (this.aiTimer <= 0) {
          this.aiPlan = chooseAiShot(s.stones, 'gold', s.hammer, s.stonesThrownInEnd);
          s.aimAngle = this.aiPlan.angle;
          s.aimWeight = this.aiPlan.weight;
          s.aimTurn = this.aiPlan.turn;
          this._setCallout(`BOREAL GOLD CALLS: ${this.aiPlan.label}`, 'info', 2.2);
          this._launchStone(this.aiPlan.angle, this.aiPlan.weight, this.aiPlan.turn);
        }
      } else {
        this.input.stepKeyboardAim(dt);
        this._refreshPreview();
      }
      return;
    }

    if (s.phase === 'sliding') {
      const isHumanTurn = s.mode === '2p' || s.currentTeam === 'red';
      const wantsSweep = isHumanTurn
        ? this.input.isSweepHeld()
        : shouldAiSweep(s.deliveredStone, s.stones, this.aiPlan);

      const sweepCtx = updateSweeping(s.sweep, s.deliveredStone, wantsSweep, dt);
      const events = stepPhysics(s.stones, dt, sweepCtx);

      for (const col of events.collisions) {
        spawnCollisionEffect(s.sweep, col);
        this.audio.playGraniteClack(col.speed);
        // P0-3 tiered impact feedback — presentation only. Vectors come from the
        // REAL post-collision velocities; physics, velocity vectors and the
        // sweep.ripples shot-end condition are never modified here.
        if (col.speed >= 140) {
          const stoneA = s.stones.find((st) => st.id === col.stoneA);
          const stoneB = s.stones.find((st) => st.id === col.stoneB);
          if (stoneA && stoneB) {
            const aMag = stoneA.vx * stoneA.vx + stoneA.vy * stoneA.vy;
            const bMag = stoneB.vx * stoneB.vx + stoneB.vy * stoneB.vy;
            const struck = aMag >= bMag ? stoneA : stoneB;
            const follow = struck === stoneA ? stoneB : stoneA;
            s.lastImpact = {
              x: col.x,
              y: col.y,
              dirX: struck.vx,
              dirY: struck.vy,
              followX: follow.vx,
              followY: follow.vy,
            };
            s.impactFx = {
              timer: 0.9,
              duration: 0.9,
              struckId: struck.id,
              strength: Math.min(1, col.speed / 360),
            };
          }
        }
        if (col.speed > 260) {
          this._setCallout('GRANITE TAKE-OUT!', 'info', 1.6);
        }
      }

      if (s.sweep.active && !s.callout) {
        this._setCallout('SWEEPING HARD — HOLDING LINE & CARRY!', 'sweep', 0.5);
      }

      this.audio.updateMotion(events.maxSpeed, s.sweep.intensity, s.sweep.oscPhase);

      if (!areStonesMoving(s.stones) && s.sweep.ripples.length === 0) {
        this._onShotFinished();
      }
    }
  }

  _startLoop() {
    const tick = (now) => {
      if (!this.lastTime) this.lastTime = now;
      const frameDt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;

      if (!this.frozenShowcase) {
        this.accumulator += frameDt;
        while (this.accumulator >= PHYSICS.fixedDt) {
          this._stepFixed(PHYSICS.fixedDt);
          this.accumulator -= PHYSICS.fixedDt;
        }
        this.hud.sync(this.state);
        this.renderer.render(this.state);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new BorealSheetGame();
});
