# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

"Neon Cube Run": a browser auto-runner platformer (cube that jumps, ship mode that flies) in plain JavaScript on a single `<canvas>`. There is no build step, no package.json, no framework and no test suite.

## Running and checking

- Run: `open index.html` (works from `file://`; no server needed). The default browser is Chrome.
- Syntax check: `node --check <file>.js`. A PostToolUse hook in `.claude/settings.json` already runs this on every `.js` file written or edited, and blocks on failure.
- Headless sim: `sim.js` and `levels.js` load in Node (`require('./sim.js')` also pulls in `levels.js`), so physics and level beatability can be tested without a browser:
  ```js
  const NCR = require('./sim.js');
  const sim = NCR.createSim(NCR.LEVELS[0]);
  while (!sim.dead && !sim.won) sim.step(/* hold */ false);
  console.log(sim.dead ? 'died' : 'won', Math.round(sim.progress() * 100) + '%');
  ```
- Claude in Chrome cannot open `file://` URLs; to drive the game in the browser, serve it with `python3 -m http.server` on 127.0.0.1.

## Architecture

All modules are IIFEs that share one global namespace, `globalThis.NCR`, and are loaded as plain `<script>` tags in a fixed order in `index.html`: `levels.js` → `sim.js` → `sprites.js` → `effects.js` → `sounds-data.js` → `sounds.js` → `game.js`. Each file's header comment names its "Owner" area and its API; keep those headers accurate.

- **`levels.js`**: level data built with a tile-unit DSL (`spike`, `spikeDown`, `block`, `zone`, `portal`, `finish`; `T = 40` px per tile, `y` = height above ground). `buildLevel` converts to pixel coordinates; `NCR.LEVELS` is the level list (the HUD select is populated from it).
- **`sim.js`**: the deterministic simulation, with no DOM access. Fixed step `DT = 1/120`; `sim.step(hold)` advances one tick and sets `sim.events` (`jumped`, `landed`, `portal`) for that tick only. Two modes, `cube` and `ship`, switched by portals. Coordinates are world x and height-above-ground `h` (y up), not canvas y.
- **`sprites.js`**: drawing for sim-owned things (`NCR.drawPlayer`, `drawSpike`, `drawPortal`, `drawShipBounds`), in canvas pixels.
- **`effects.js`**: `NCR.Effects`, purely visual (particles, shake, squash/stretch, death hitstop and shatter). It must never mutate the sim. `FX.timeScale()` returns 0 during hitstop, and `game.js` multiplies the physics accumulator by it.
- **`game.js`**: browser layer, covering the fixed-timestep loop, input (Space/↑/W/click/touch, R to restart), HUD, level select, world rendering and the state machine (`ready | playing | dead | won`). `tick()` reads `sim.events` and dispatches to FX and SFX; that is the place to hook new reactions to game events.
- **Persistence**: `localStorage` keys `ncr-level` (selected level) and `ncr-best-<i>` (best % per level).

## Sound

- `sounds.js` exposes `SFX.play('jump' | 'death')` using Web Audio. Per-sound volume is in `GAIN`, and optional start/length trimming with a fade-out is in `TRIM`.
- The audio is **not** loaded from `sounds/*.mp3` at runtime. `sounds-data.js` holds base64 copies so decoding works from `file://`. After replacing a file in `sounds/`, regenerate it:
  ```sh
  python3 -I -c "
  import base64
  out='/* Generated from sounds/*.mp3 so audio decodes even from file:// */\nwindow.SFX_DATA = {\n'
  for k in ['jump','death']:
      out+='  %s: \"%s\",\n'%(k,base64.b64encode(open('sounds/%s.mp3'%k,'rb').read()).decode())
  open('sounds-data.js','w').write(out+'};\n')"
  ```
- Sounds were generated with ElevenLabs sound effects. The `-old`, `-v2` and `-v3` files in `sounds/` are rejected takes, kept for reference. The user prefers subtle, gentle sounds: the jump plays constantly and must stay soft (no coin- or chime-like tones). The death sound should be a soft, satisfying thump, a bit louder than the jump.
- `.mcp.json` configures a local `elevenlabs` MCP server that reads `ELEVENLABS_API_KEY` from the environment. That key was invalid as of 2026-12-20, so generation went through the claude.ai ElevenLabs connector instead.
