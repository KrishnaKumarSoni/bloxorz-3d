# BLOXORZ — retro 3D rolling-block puzzle

A from-scratch, true-3D (Three.js/WebGL) rolling-block puzzle in the classic
Bloxorz style. 50 original hand-designed stages, every one machine-verified
solvable by BFS. No login, no network — everything runs and saves locally.

## Run

```bash
npm install
npm run dev        # dev server
npm run build      # production build -> dist/
npm run preview    # serve the production build
npm run verify     # BFS-verify all 50 levels + regenerate src/pars.json
```

## Controls

| Key | Action |
| --- | --- |
| Arrows / WASD | Roll the block |
| Space / Enter | Swap active cube when split · confirm menus |
| R | Restart stage |
| M | Toggle sound |
| Esc | Menu |

Keys are fully buffered: holding a direction chains rolls back-to-back with
zero re-press, including straight through a fall + respawn.

## Mechanics (full set)

- Standing / lying rolls with edge-pivot 3D animation
- Falls off the edge (stage resets, fall counted)
- **Orange fragile tiles** — collapse if the block stands upright on them
- **Soft switches (round)** — any contact triggers
- **Heavy switches (X)** — only a standing block triggers
- **Bridges** — toggled / opened / closed by switches, animated hinges
- **Teleport switches ( )( )** — split the block into two cubes; Space swaps
  control; cubes merge when adjacent; small cubes can rest on fragile tiles
  but cannot press heavy switches or enter the goal

## Scoring & saves

- Par for every stage = BFS-optimal move count (`src/pars.json`)
- Stage score: 1000 at par, −15 per extra move, −100 per fall, floor 100
- Ranks S / A / B / C; total score = sum of stage bests
- Progress, best scores, sound preference → `localStorage` only
- Cleared stages unlock in the Level Select grid; progress autosaves

## Architecture

- `src/engine.js` — pure game logic (no DOM/Three): move resolution, tile
  rules, switches, teleports, plus the BFS solver
- `verify.mjs` — runs the solver over all 50 levels; fails the build if any
  stage is unsolvable, writes par values
- `src/render.js` — Three.js scene: instanced floor tiles, procedural canvas
  textures, quaternion edge-pivot rolls, hinge bridges, effects
- `src/audio.js` — 100% procedural WebAudio SFX (no sample files)
- `src/input.js` — buffered + held-key input for instant response
- `src/main.js` — game state machine, HUD, menus, save

All art and level data are generated/authored in this repo; fonts are
bundled and everything works fully offline. Block-landing impacts use real
recorded metal hits from Kenney's "Impact Sounds" pack (CC0 / public domain,
see `public/sounds/LICENSE-kenney.txt`); every other sound is synthesized
with WebAudio at runtime, with the synth also serving as fallback while the
samples decode.
