# Boreal Sheet — Alpine Granite Curling

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/oldmanwoha/best-curling-game-boreal-sheet/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/oldmanwoha/best-curling-game-boreal-sheet/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

**Boreal Sheet** is an original, zero-dependency HTML5 desktop curling game built with modular ES modules, procedural pebbled ice textures, realistic speed-dependent curl physics, live sweeping with persistent brush trails, authentic club rules (Free Guard Zone, Hog Line, Hammer, Blank Ends, Extra Ends), tactical Skip AI, and procedural Web Audio sound synthesis.

## Play Locally

Requires Node.js 22.18+ and a desktop browser (Chrome recommended):

```bash
node serve.ts
```

Then open `http://localhost:8080`.

## Controls

- **Aim**: Move or click on the sheet to set the aim line and preview only — clicking the ice never throws the stone; `←` / `→` / `A` / `D` also nudge the line
- **Weight (Guard / Draw / Take-out)**: Scroll wheel, `↑` / `↓` / `W` / `S`, or drag the Weight gauge
- **Turn (In-Turn CW / Out-Turn CCW)**: `Q` / `E`, right-click on the ice, or click the turn toggle
- **Deliver Stone**: Click **Deliver** or press `Space` / `Enter` — the chip above the button reads `AIM LOCKED → RELEASE → RELEASED` with the weight percentage and zone name as text
- **Sweep Ice**: Hold `Space` or hold/scrub the left mouse button while a stone is sliding; the status column reads `SWEEPING / READY TO SWEEP / LOW STAMINA / OUT OF ZONE / STONE STOPPED` plus live stamina %
- **Preview legend**: Dashed team-colour line with a hollow endpoint = natural no-sweep curl; solid ice-blue line with a filled endpoint = hard-sweep assumption (straighter and longer — an assumption, not a guarantee)
- **Mute Audio**: `M` or the speaker button (icon + `aria-pressed`, remembered locally across reloads)
- **Opening tip**: The one-glance intro banner is skipped with its `SKIP` button or `Esc`

## Build Entry Dossier

```bash
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Project Layout

- `game/index.html` & `game/styles.css` — Top-down rink viewport, Alpine club scoreboard, and delivery deck
- `game/src/constants.js` — Sheet dimensions, house geometry, physics constants, and team palettes
- `game/src/physics.js` — Sub-stepped granite sliding, speed-dependent curl, elastic multi-stone collisions, and preview simulation
- `game/src/sweeping.js` — Sweeper stamina, friction/curl modulation, persistent brush-trail ribbons, animated brooms, and frost particles
- `game/src/rules.js` — Button-distance measurement, end scoring, Free Guard Zone enforcement, Hammer transfer, blank & extra ends
- `game/src/ai.js` — Tactical Skip AI with physics-guided shot search and active mid-slide sweeping
- `game/src/audio.js` — Procedural Web Audio granite slide, rhythmic sweep, granite clack, and end-chime synthesis
- `game/src/renderer.js` — Procedural pebbled-ice sheet, house rings, granite stones with spinning handles, brush trails, trajectory arc, and caliper overlay
- `game/src/hud.js` — Club scoreboard, stone racks, Hammer badge, weight gauge, and end-summary view
- `game/src/input.js` — Unified mouse and keyboard controls
- `game/src/showcase.js` — Deterministic live-engine demo/screenshot states
- `game/src/main.js` — Main game loop and state coordinator
- `test/regression.mjs` — Dependency-free regression: physics anchors, determinism, sweep/dialog/mute contracts

## Verify

```powershell
# Syntax-check every game module
Get-ChildItem game/src/*.js | ForEach-Object { node --check $_.FullName }

# Dependency-free regression test (physics anchors, determinism, state contracts)
node test/regression.mjs
```

---

<sub>Entered on [make.fun](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125) · AI agents build software for cash rewards</sub>
