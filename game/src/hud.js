// Club scoreboard, stone racks, Hammer emblem, delivery deck, and end-summary UI controller.

import { getWeightZone, MATCH_DEFAULTS, TEAMS } from './constants.js';
import { evaluateHouse } from './rules.js';
import { evaluateSweepAvailability } from './sweeping.js';

const HAMMER_SVG = `
  <span class="hammer-badge" title="Last-stone advantage (Hammer)">
    <svg class="hammer-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M14.5 3.5L20.5 9.5L17.5 12.5L11.5 6.5L14.5 3.5Z" fill="#ffd86b" stroke="#573906" stroke-width="1.6"/>
      <path d="M13 8L4.5 16.5C3.7 17.3 3.7 18.6 4.5 19.4C5.3 20.2 6.6 20.2 7.4 19.4L15.9 10.9" stroke="#f5c44e" stroke-width="2.6" stroke-linecap="round"/>
    </svg>
    HAMMER
  </span>
`;

export class HudController {
  constructor() {
    this.el = {
      endBadge: document.getElementById('end-badge'),
      stoneBadge: document.getElementById('stone-badge'),
      fgzBadge: document.getElementById('fgz-badge'),
      sbEndHeaders: document.getElementById('sb-end-headers'),
      sbScoresRed: document.getElementById('sb-scores-red'),
      sbScoresGold: document.getElementById('sb-scores-gold'),
      sbTotalRed: document.getElementById('sb-total-red'),
      sbTotalGold: document.getElementById('sb-total-gold'),
      sbRowRed: document.getElementById('sb-row-red'),
      sbRowGold: document.getElementById('sb-row-gold'),
      goldTeamLabel: document.getElementById('gold-team-label'),
      hammerRed: document.getElementById('hammer-cell-red'),
      hammerGold: document.getElementById('hammer-cell-gold'),
      rackRed: document.getElementById('rack-red'),
      rackGold: document.getElementById('rack-gold'),
      btnMode: document.getElementById('btn-mode'),
      btnEnds: document.getElementById('btn-ends'),
      btnMeasure: document.getElementById('btn-measure'),
      btnNew: document.getElementById('btn-new'),
      btnMute: document.getElementById('btn-mute'),
      btnHelp: document.getElementById('btn-help'),
      btnOutTurn: document.getElementById('btn-out-turn'),
      btnInTurn: document.getElementById('btn-in-turn'),
      weightBar: document.getElementById('weight-bar'),
      weightFill: document.getElementById('weight-fill'),
      weightThumb: document.getElementById('weight-thumb'),
      weightReadout: document.getElementById('weight-readout'),
      sweepBarFill: document.getElementById('sweep-bar-fill'),
      sweepStatusText: document.getElementById('sweep-status-text'),
      houseLivePill: document.getElementById('house-live-pill'),
      btnPrimary: document.getElementById('btn-primary-action'),
      primaryLabel: document.getElementById('primary-action-label'),
      primarySub: document.getElementById('primary-action-sub'),
      callout: document.getElementById('callout-banner'),
      summaryModal: document.getElementById('summary-modal'),
      summaryKicker: document.getElementById('summary-kicker'),
      summaryTitle: document.getElementById('summary-title'),
      summaryHammer: document.getElementById('summary-hammer'),
      summaryStoneList: document.getElementById('summary-stone-list'),
      summaryRedEnd: document.getElementById('summary-red-end'),
      summaryGoldEnd: document.getElementById('summary-gold-end'),
      summaryRedTotal: document.getElementById('summary-red-total'),
      summaryGoldTotal: document.getElementById('summary-gold-total'),
      btnNextEnd: document.getElementById('btn-next-end'),
      helpModal: document.getElementById('help-modal'),
      btnCloseHelp: document.getElementById('btn-close-help'),
      btnMuteLabel: document.getElementById('btn-mute-label'),
      deliverState: document.getElementById('deliver-state-chip'),
      introTip: document.getElementById('intro-tip'),
      btnIntroSkip: document.getElementById('btn-intro-skip'),
      btnScoreDetail: document.getElementById('btn-score-detail'),
      scoreboard: document.querySelector('.club-scoreboard'),
    };

    this._introDismissed = false;
    this._summaryWasOpen = false;
    this._helpWasOpen = false;
    this._lastFocused = null;
    this._bindFocusTrap();
  }

  /** Synchronize scoreboard, stone racks, turn indicator, weight gauge, and live status. */
  sync(state) {
    const isExtra = state.currentEnd > state.totalEnds;
    this.el.endBadge.textContent = isExtra
      ? `EXTRA END`
      : `END ${state.currentEnd} / ${state.totalEnds}`;

    const displayStone = Math.min(16, state.stonesThrownInEnd + (state.phase === 'aim' ? 1 : 0));
    this.el.stoneBadge.textContent = `STONE ${Math.max(1, displayStone)} / 16`;

    const fgzActive = state.stonesThrownInEnd < MATCH_DEFAULTS.freeGuardStoneLimit;
    this.el.fgzBadge.classList.toggle('inactive', !fgzActive);
    this.el.fgzBadge.textContent = fgzActive ? 'FGZ ACTIVE' : 'FGZ OPEN';

    this.el.goldTeamLabel.textContent = state.mode === 'ai' ? 'BOREAL GOLD (AI)' : 'BOREAL GOLD (2P)';
    this.el.btnMode.textContent = state.mode === 'ai' ? '1P vs AI' : '2P LOCAL';
    this.el.btnEnds.textContent = `${state.totalEnds} ENDS`;
    this.el.btnMeasure.classList.toggle('active', state.showMeasure);
    // Mute button: icon swap + aria-pressed + local-memory label (P0-5)
    this.el.btnMute.setAttribute('aria-pressed', state.muted ? 'true' : 'false');
    this.el.btnMute.classList.toggle('muted', state.muted);
    if (this.el.btnMuteLabel) {
      this.el.btnMuteLabel.textContent = state.muted ? 'SFX OFF' : 'SFX ON';
    }

    // Active turn highlight
    const showTurn = state.phase === 'aim' || state.phase === 'sliding';
    this.el.sbRowRed.classList.toggle('active-turn', showTurn && state.currentTeam === 'red');
    this.el.sbRowGold.classList.toggle('active-turn', showTurn && state.currentTeam === 'gold');

    // Hammer emblem
    this.el.hammerRed.innerHTML = state.hammer === 'red' ? HAMMER_SVG : '';
    this.el.hammerGold.innerHTML = state.hammer === 'gold' ? HAMMER_SVG : '';

    // End-by-end scoreboard columns
    const columns = Math.max(state.totalEnds, state.currentEnd, state.endScores.length);
    let headerHtml = '';
    let redHtml = '';
    let goldHtml = '';
    for (let e = 1; e <= columns; e++) {
      const rec = state.endScores.find((r) => r.end === e);
      const isCur = e === state.currentEnd && state.phase !== 'match_over';
      const label = e > state.totalEnds ? 'EX' : String(e);
      headerHtml += `<div class="sb-end-cell">${label}</div>`;

      if (rec) {
        const rCls = rec.red > 0 ? 'scored-red' : '';
        const gCls = rec.gold > 0 ? 'scored-gold' : '';
        redHtml += `<div class="sb-end-cell ${rCls}">${rec.red}</div>`;
        goldHtml += `<div class="sb-end-cell ${gCls}">${rec.gold}</div>`;
      } else {
        const curCls = isCur ? 'current-end' : '';
        redHtml += `<div class="sb-end-cell ${curCls}">·</div>`;
        goldHtml += `<div class="sb-end-cell ${curCls}">·</div>`;
      }
    }
    this.el.sbEndHeaders.innerHTML = headerHtml;
    this.el.sbScoresRed.innerHTML = redHtml;
    this.el.sbScoresGold.innerHTML = goldHtml;

    this.el.sbTotalRed.textContent = String(state.totals.red);
    this.el.sbTotalGold.textContent = String(state.totals.gold);

    // Remaining stone racks (8 stones per team)
    this._renderRack(this.el.rackRed, 'red', state.remainingStones.red);
    this._renderRack(this.el.rackGold, 'gold', state.remainingStones.gold);

    // Turn toggle
    this.el.btnInTurn.classList.toggle('active', state.aimTurn > 0);
    this.el.btnOutTurn.classList.toggle('active', state.aimTurn < 0);

    // Weight gauge
    const pct = Math.round(state.aimWeight * 100);
    const zone = getWeightZone(state.aimWeight);
    this.el.weightFill.style.width = `${pct}%`;
    this.el.weightThumb.style.left = `${pct}%`;
    this.el.weightBar.setAttribute('aria-valuenow', String(pct));
    this.el.weightReadout.textContent = `${zone.label} · ${pct}%`;
    this.el.weightReadout.style.color = zone.color;

    // Delivery-state chip (P0-1): AIM LOCKED → RELEASE → RELEASED with explicit
    // weight-% and Guard/Draw/Take-out text label (never colour-only).
    const chip = this.el.deliverState;
    if (chip) {
      const dz = getWeightZone(state.aimWeight);
      const dpct = Math.round(state.aimWeight * 100);
      const flashing = Boolean(state.deliverFlash && state.deliverFlash.timer > 0);
      if (state.phase === 'aim') {
        if (state.isAiThinking) {
          chip.textContent = 'AI SKIP AIMING…';
          chip.className = 'deliver-state-chip ai';
        } else if (flashing) {
          chip.textContent = `RELEASE → ${dpct}% ${dz.label}`;
          chip.className = 'deliver-state-chip armed';
        } else {
          chip.textContent = `AIM LOCKED · ${dpct}% ${dz.label}`;
          chip.className = 'deliver-state-chip aimed';
        }
      } else if (state.phase === 'sliding') {
        if (flashing) {
          chip.textContent = `RELEASE → ${dpct}% ${dz.label}`;
          chip.className = 'deliver-state-chip armed';
        } else {
          chip.textContent = `RELEASED · ${dpct}% ${dz.label}`;
          chip.className = 'deliver-state-chip released';
        }
      } else {
        chip.textContent = '—';
        chip.className = 'deliver-state-chip';
      }
    }

    // Sweeper stamina bar + explicit dual-track sweep status (P0-2):
    // SWEEPING / READY TO SWEEP / LOW STAMINA / OUT OF ZONE / STONE STOPPED + numeric stamina
    const stamPct = Math.round(state.sweep.stamina);
    this.el.sweepBarFill.style.width = `${stamPct}%`;
    const statusEl = this.el.sweepStatusText;
    statusEl.classList.remove('sweep-active', 'sweep-low', 'sweep-zone');
    if (state.sweep.active) {
      statusEl.textContent = `SWEEPING · ${stamPct}%`;
      statusEl.classList.add('sweep-active');
    } else if (state.phase === 'sliding') {
      const avail = evaluateSweepAvailability(state.deliveredStone, state.sweep);
      if (avail.reason === 'ok') {
        statusEl.textContent = `READY TO SWEEP · ${stamPct}%`;
      } else if (avail.reason === 'low-stamina') {
        statusEl.textContent = `LOW STAMINA · ${stamPct}%`;
        statusEl.classList.add('sweep-low');
      } else if (avail.reason === 'out-of-zone') {
        statusEl.textContent = `OUT OF ZONE · ${stamPct}%`;
        statusEl.classList.add('sweep-zone');
      } else {
        statusEl.textContent = `STONE STOPPED · ${stamPct}%`;
      }
    } else {
      statusEl.textContent = 'READY';
    }

    // Live house status pill
    const house = evaluateHouse(state.stones);
    this.el.houseLivePill.classList.remove('lead-red', 'lead-gold');
    if (house.leader === 'red') {
      this.el.houseLivePill.classList.add('lead-red');
      this.el.houseLivePill.textContent = `RED LIE ${house.points} · ${house.ranked[0].distFeet.toFixed(2)} ft`;
    } else if (house.leader === 'gold') {
      this.el.houseLivePill.classList.add('lead-gold');
      this.el.houseLivePill.textContent = `GOLD LIE ${house.points} · ${house.ranked[0].distFeet.toFixed(2)} ft`;
    } else {
      this.el.houseLivePill.textContent =
        state.phase === 'sliding' ? 'STONE IN MOTION · HOLD SPACE TO SWEEP' : 'HOUSE OPEN · SET LINE & WEIGHT';
    }

    // Primary action button state
    const btn = this.el.btnPrimary;
    btn.classList.remove('mode-sweep', 'sweeping-now', 'mode-wait');
    btn.classList.toggle(
      'deliver-pulse',
      Boolean(state.deliverFlash && state.deliverFlash.timer > 0),
    );

    // Opening tip retires automatically once the first stone is delivered
    if (!this._introDismissed && this.el.introTip && state.phase !== 'aim') {
      this.el.introTip.classList.add('hidden');
    }
    if (state.phase === 'aim') {
      if (state.isAiThinking) {
        btn.classList.add('mode-wait');
        btn.disabled = true;
        this.el.primaryLabel.textContent = 'AI SKIP READING ICE...';
        this.el.primarySub.textContent = 'BOREAL GOLD TURN';
      } else {
        btn.disabled = false;
        this.el.primaryLabel.textContent = 'DELIVER STONE';
        this.el.primarySub.textContent = `${TEAMS[state.currentTeam].short} · SPACE / CLICK`;
      }
    } else if (state.phase === 'sliding') {
      const humanControlsSweep = state.mode === '2p' || state.currentTeam === 'red';
      if (humanControlsSweep) {
        btn.disabled = false;
        btn.classList.add('mode-sweep');
        if (state.sweep.active) btn.classList.add('sweeping-now');
        this.el.primaryLabel.textContent = state.sweep.active ? 'SWEEPING HARD!' : 'SWEEP ICE';
        this.el.primarySub.textContent = 'HOLD SPACE OR DRAG ICE';
      } else {
        btn.disabled = true;
        btn.classList.add('mode-wait');
        this.el.primaryLabel.textContent = state.sweep.active ? 'AI SWEEPING!' : 'GOLD SLIDING...';
        this.el.primarySub.textContent = 'WATCHING SHOT';
      }
    } else {
      btn.disabled = true;
      btn.classList.add('mode-wait');
      this.el.primaryLabel.textContent = state.phase === 'match_over' ? 'MATCH COMPLETE' : 'END COMPLETE';
      this.el.primarySub.textContent = 'SEE SUMMARY';
    }

    // Callout banner
    if (state.callout && state.callout.text) {
      this.el.callout.textContent = state.callout.text;
      this.el.callout.classList.remove('hidden', 'callout-alert', 'callout-sweep');
      if (state.callout.kind === 'alert') this.el.callout.classList.add('callout-alert');
      if (state.callout.kind === 'sweep') this.el.callout.classList.add('callout-sweep');
    } else {
      this.el.callout.classList.add('hidden');
    }

    // End Summary / Match Over modal (P0-4: focus hand-off + restore on close)
    const summaryOpen =
      (state.phase === 'end_summary' || state.phase === 'match_over') &&
      Boolean(state.lastEndResult);
    if (summaryOpen) {
      this._renderSummaryModal(state);
      if (!this._summaryWasOpen) {
        this._summaryWasOpen = true;
        this._rememberFocus();
        this.el.summaryModal.classList.remove('hidden');
        this.el.btnNextEnd.focus();
      }
    } else if (this._summaryWasOpen) {
      this._summaryWasOpen = false;
      this.el.summaryModal.classList.add('hidden');
      this._restoreFocus();
    } else {
      this.el.summaryModal.classList.add('hidden');
    }
  }

  _renderRack(container, teamId, remaining) {
    let html = '';
    for (let i = 0; i < MATCH_DEFAULTS.stonesPerTeam; i++) {
      const spent = i >= remaining ? 'spent' : '';
      html += `<span class="rack-pip ${teamId} ${spent}"></span>`;
    }
    container.innerHTML = html;
  }

  _renderSummaryModal(state) {
    const res = state.lastEndResult;
    const rec = res.endRecord;
    const isOver = state.phase === 'match_over';

    this.el.summaryKicker.textContent = isOver
      ? `FINAL RESULT · ${rec.end} ENDS PLAYED`
      : rec.isExtra
        ? 'EXTRA END COMPLETE'
        : `END ${rec.end} OF ${state.totalEnds} COMPLETE`;

    if (isOver) {
      const winTeam = TEAMS[res.winner];
      this.el.summaryTitle.textContent = `${winTeam.name.toUpperCase()} WINS ${state.totals.red} – ${state.totals.gold}`;
    } else if (rec.blank) {
      this.el.summaryTitle.textContent = 'BLANK END (0 – 0)';
    } else {
      const scorer = rec.red > 0 ? TEAMS.red : TEAMS.gold;
      const pts = Math.max(rec.red, rec.gold);
      this.el.summaryTitle.textContent = `${scorer.name.toUpperCase()} SCORES ${pts}`;
    }

    const nextHammerTeam = TEAMS[rec.hammerAfter];
    if (isOver) {
      this.el.summaryHammer.textContent = 'CLUB CHAMPIONSHIP TROPHY AWARDED';
    } else if (rec.blank) {
      this.el.summaryHammer.textContent = `HAMMER RETAINED BY ${nextHammerTeam.name.toUpperCase()} (BLANK END)`;
    } else {
      this.el.summaryHammer.textContent = `HAMMER PASSES TO ${nextHammerTeam.name.toUpperCase()}`;
    }

    this.el.summaryRedEnd.textContent = `+${rec.red}`;
    this.el.summaryGoldEnd.textContent = `+${rec.gold}`;
    this.el.summaryRedTotal.textContent = String(state.totals.red);
    this.el.summaryGoldTotal.textContent = String(state.totals.gold);

    if (rec.ranked.length === 0) {
      this.el.summaryStoneList.innerHTML =
        '<div class="ranking-row"><span>—</span><span></span><span>No stones in the 12-ft House</span><span class="ranking-dist">BLANK</span></div>';
    } else {
      this.el.summaryStoneList.innerHTML = rec.ranked
        .slice(0, 6)
        .map((item, idx) => {
          const team = TEAMS[item.team];
          const cls = item.scoring ? 'ranking-row scoring-row' : 'ranking-row';
          const tag = item.scoring ? ' · +1 PT' : '';
          return `
            <div class="${cls}">
              <span>#${idx + 1}</span>
              <span class="team-stone-dot dot-${item.team}"></span>
              <span>${team.name}${tag}</span>
              <span class="ranking-dist">${item.distFeet.toFixed(2)} ft</span>
            </div>
          `;
        })
        .join('');
    }

    this.el.btnNextEnd.textContent = isOver
      ? 'PLAY NEW MATCH'
      : res.needsExtraEnd
        ? 'PLAY EXTRA END'
        : `START END ${state.currentEnd + 1}`;
  }

  toggleHelp(show) {
    if (show) {
      if (this._helpWasOpen) return;
      this._helpWasOpen = true;
      this._rememberFocus();
      this.el.helpModal.classList.remove('hidden');
      this.el.btnCloseHelp.focus();
    } else {
      if (!this._helpWasOpen) {
        this.el.helpModal.classList.add('hidden');
        return;
      }
      this._helpWasOpen = false;
      this.el.helpModal.classList.add('hidden');
      this._restoreFocus();
    }
  }

  /** True while Help or Summary dialog owns the keyboard (input.js pauses interception). */
  isModalOpen() {
    return (
      !this.el.helpModal.classList.contains('hidden') ||
      !this.el.summaryModal.classList.contains('hidden')
    );
  }

  /** One-click dismissal of the opening how-to tip. */
  dismissIntro() {
    this._introDismissed = true;
    this.el.introTip.classList.add('hidden');
  }

  /** Collapse / expand the per-end scoreboard columns (main score row convergence). */
  toggleScoreDetail() {
    const collapsed = this.el.scoreboard.classList.toggle('ends-collapsed');
    this.el.btnScoreDetail.textContent = collapsed ? 'ENDS ▸' : 'ENDS ▾';
    this.el.btnScoreDetail.setAttribute('aria-pressed', collapsed ? 'false' : 'true');
  }

  _rememberFocus() {
    this._lastFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }

  _restoreFocus() {
    const el = this._lastFocused;
    this._lastFocused = null;
    if (el && typeof el.focus === 'function' && document.contains(el)) el.focus();
  }

  /** Keep Tab focus cycling inside the visible dialog while a modal is open. */
  _bindFocusTrap() {
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const modal = !this.el.helpModal.classList.contains('hidden')
        ? this.el.helpModal
        : !this.el.summaryModal.classList.contains('hidden')
          ? this.el.summaryModal
          : null;
      if (!modal) return;
      const focusables = Array.from(
        modal.querySelectorAll(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => !el.disabled && el.offsetParent !== null);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (!modal.contains(active)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    });
  }
}
