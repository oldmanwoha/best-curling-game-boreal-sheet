// Unified desktop keyboard + mouse input controller for aiming, weight selection,
// turn switching, stone delivery, and live ice sweeping.

import { CANVAS_HEIGHT, CANVAS_WIDTH, PHYSICS, SHEET } from './constants.js';

export class InputController {
  constructor(canvas, hud, callbacks) {
    this.canvas = canvas;
    this.hud = hud;
    this.cb = callbacks;
    this.keysDown = new Set();
    this.pointerSweeping = false;
    this.draggingWeight = false;
    this._bindEvents();
  }

  /** True while the player is holding Space, dragging/holding on the ice, or pressing Sweep. */
  isSweepHeld() {
    return this.keysDown.has('Space') || this.pointerSweeping;
  }

  /** Continuous keyboard aim/weight adjustments during Aim phase. */
  stepKeyboardAim(dt) {
    const angleRate = 0.24;
    const weightRate = 0.42;
    let dAngle = 0;
    let dWeight = 0;

    if (this.keysDown.has('ArrowLeft') || this.keysDown.has('KeyA')) dAngle -= angleRate * dt;
    if (this.keysDown.has('ArrowRight') || this.keysDown.has('KeyD')) dAngle += angleRate * dt;
    if (this.keysDown.has('ArrowUp') || this.keysDown.has('KeyW')) dWeight += weightRate * dt;
    if (this.keysDown.has('ArrowDown') || this.keysDown.has('KeyS')) dWeight -= weightRate * dt;

    if (dAngle !== 0) this.cb.adjustAim(dAngle);
    if (dWeight !== 0) this.cb.adjustWeight(dWeight);
  }

  _canvasPoint(event) {
    const rect = this.canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / CANVAS_WIDTH, rect.height / CANVAS_HEIGHT);
    const drawW = CANVAS_WIDTH * scale;
    const drawH = CANVAS_HEIGHT * scale;
    const offsetX = (rect.width - drawW) * 0.5;
    const offsetY = (rect.height - drawH) * 0.5;
    return {
      x: (event.clientX - rect.left - offsetX) / scale,
      y: (event.clientY - rect.top - offsetY) / scale,
    };
  }

  _updateWeightFromPointer(event) {
    const rect = this.hud.el.weightBar.getBoundingClientRect();
    const norm = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    this.cb.setWeight(norm);
  }

  _bindEvents() {
    // Pointer aiming & sweeping on the ice canvas
    this.canvas.addEventListener('pointermove', (e) => {
      if (this.cb.getPhase() === 'aim') {
        const pt = this._canvasPoint(e);
        if (pt.x > SHEET.releaseX + 25) {
          const angle = Math.atan2(pt.y - SHEET.centerY, pt.x - SHEET.releaseX);
          this.cb.setAim(Math.max(PHYSICS.minAimAngle, Math.min(PHYSICS.maxAimAngle, angle)));
        }
      }
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      this.cb.unlockAudio();
      if (e.button === 2) {
        this.cb.toggleTurn();
        return;
      }
      if (e.button !== 0) return;

      const phase = this.cb.getPhase();
      if (phase === 'aim') {
        // P0-1: clicking the ice ONLY sets the aim line + preview — delivery is an
        // explicit action (Deliver button / Space / Enter). Physics untouched.
        const pt = this._canvasPoint(e);
        if (pt.x > SHEET.releaseX + 25) {
          const angle = Math.atan2(pt.y - SHEET.centerY, pt.x - SHEET.releaseX);
          this.cb.setAim(Math.max(PHYSICS.minAimAngle, Math.min(PHYSICS.maxAimAngle, angle)));
        }
      } else if (phase === 'sliding') {
        this.pointerSweeping = true;
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.cb.getPhase() !== 'aim') return;
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.025 : -0.025;
        this.cb.adjustWeight(delta);
      },
      { passive: false },
    );

    window.addEventListener('pointerup', () => {
      this.pointerSweeping = false;
      this.draggingWeight = false;
    });

    // Weight bar dragging
    this.hud.el.weightBar.addEventListener('pointerdown', (e) => {
      this.cb.unlockAudio();
      this.draggingWeight = true;
      this._updateWeightFromPointer(e);
    });

    window.addEventListener('pointermove', (e) => {
      if (this.draggingWeight) {
        this._updateWeightFromPointer(e);
      }
    });

    // Weight quick presets
    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.unlockAudio();
        const w = Number(btn.getAttribute('data-weight'));
        if (Number.isFinite(w)) this.cb.setWeight(w);
      });
    });

    // Turn buttons
    this.hud.el.btnInTurn.addEventListener('click', () => {
      this.cb.unlockAudio();
      this.cb.setTurn(1);
    });
    this.hud.el.btnOutTurn.addEventListener('click', () => {
      this.cb.unlockAudio();
      this.cb.setTurn(-1);
    });

    // Primary Deliver / Sweep button
    this.hud.el.btnPrimary.addEventListener('pointerdown', () => {
      this.cb.unlockAudio();
      if (this.cb.getPhase() === 'aim') {
        this.cb.deliver();
      } else if (this.cb.getPhase() === 'sliding') {
        this.pointerSweeping = true;
      }
    });

    // Header & modal buttons
    this.hud.el.btnMode.addEventListener('click', () => this.cb.toggleMode());
    this.hud.el.btnEnds.addEventListener('click', () => this.cb.cycleEnds());
    this.hud.el.btnMeasure.addEventListener('click', () => this.cb.toggleMeasure());
    this.hud.el.btnNew.addEventListener('click', () => this.cb.newMatch());
    this.hud.el.btnMute.addEventListener('click', () => this.cb.toggleMute());
    this.hud.el.btnHelp.addEventListener('click', () => this.hud.toggleHelp(true));
    this.hud.el.btnCloseHelp.addEventListener('click', () => this.hud.toggleHelp(false));
    this.hud.el.btnNextEnd.addEventListener('click', () => this.cb.advanceAfterSummary());
    this.hud.el.btnIntroSkip.addEventListener('click', () => this.hud.dismissIntro());
    this.hud.el.btnScoreDetail.addEventListener('click', () => this.hud.toggleScoreDetail());

    // Keyboard controls
    window.addEventListener('keydown', (e) => {
      // P0-4: while Help/Summary dialog owns the keyboard, skip ALL background
      // interception (no arrow/Space preventDefault, no deliver/advance) so the
      // focused button activates natively; Escape still closes the help dialog.
      const modalOpen =
        typeof this.hud.isModalOpen === 'function' && this.hud.isModalOpen();
      if (modalOpen && e.code !== 'Escape') return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      this.cb.unlockAudio();
      const firstPress = !this.keysDown.has(e.code);
      this.keysDown.add(e.code);

      if (!firstPress) return;

      if (e.code === 'KeyQ') this.cb.setTurn(-1);
      else if (e.code === 'KeyE') this.cb.setTurn(1);
      else if (e.code === 'KeyM') this.cb.toggleMute();
      else if (e.code === 'KeyC') this.cb.toggleMeasure();
      else if (e.code === 'Escape') {
        if (this.hud.el.introTip && !this.hud.el.introTip.classList.contains('hidden')) {
          this.hud.dismissIntro();
        } else {
          this.hud.toggleHelp(false);
        }
      }
      else if (e.code === 'Space' || e.code === 'Enter') {
        const phase = this.cb.getPhase();
        if (phase === 'aim') {
          this.cb.deliver();
        } else if (phase === 'end_summary' || phase === 'match_over') {
          this.cb.advanceAfterSummary();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
    });
  }
}
