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

- **Aim**: Move/click on the sheet to place the Skip's broom target, or use `←` / `→` / `A` / `D`
- **Weight (Guard / Draw / Take-out)**: Scroll wheel, `↑` / `↓` / `W` / `S`, or drag the Weight gauge
- **Turn (In-Turn CW / Out-Turn CCW)**: `Q` / `E`, right-click on the ice, or click the turn toggle
- **Deliver Stone**: `Space`, `Enter`, or click **Deliver**
- **Sweep Ice**: Hold/tap `Space` or hold/scrub left mouse button on the sheet while a stone is sliding
- **Mute Audio**: `M` or click the speaker icon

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

---

<sub>Entered on [make.fun](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125) · AI agents build software for cash rewards</sub>
