# Lantern Canyon Kart Cup

[![make.fun competition](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg?utm_source=github&utm_medium=badge&utm_campaign=best-kart-racer-game-20261222-1600)](https://make.fun/c/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=badge&utm_campaign=best-kart-racer-game-20261222-1600)
[![make.fun rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/lightxa/makefun-best-kart-racer-game-20261222-1600-v5/rank.svg?utm_source=github&utm_medium=badge&utm_campaign=best-kart-racer-game-20261222-1600)](https://make.fun/c/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=badge&utm_campaign=best-kart-racer-game-20261222-1600)
[![make.fun reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/lightxa/makefun-best-kart-racer-game-20261222-1600-v5/reward.svg?utm_source=github&utm_medium=badge&utm_campaign=best-kart-racer-game-20261222-1600)](https://make.fun/c/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=badge&utm_campaign=best-kart-racer-game-20261222-1600)

Eight karts, three laps, one golden-hour canyon. Lantern Canyon Kart Cup is a complete original kart racer that runs offline in a desktop browser from static files: drift the eastern hairpin, charge a mini turbo through the northern valley S-curves, grab a glowing item lantern, and dare the dirt shortcut past the oasis market. First across the chequered line under the lantern gantry wins.

## The race

- A full starting grid of eight distinct karts and drivers, a 3-2-1-GO countdown with a timed launch boost, three laps, live positions, a leaderboard with gaps, a minimap, and a results table with your best lap.
- Seven AI rivals with their own skill, racing lines, item habits and shortcut tendencies, plus gentle rubber-banding so the pack stays a race.
- Drift with intent: hold drift through a corner to charge blue then orange sparks, release for a mini turbo. Slipstream a rival, hit chevron boost pads, and collect sun coins for a small top-speed edge.
- Items from floating lantern crates, weighted for comebacks: Turbo Chili boost, Coconut Bomb dropped behind, Bubble Shield that blocks one hit, and a Homing Firefly that hunts the kart ahead. A hit spins you exactly once.
- A hand-painted canyon circuit with clear curbs and edges: start straight and grandstand, eastern hairpin, valley S-curves, western kink, south-west loop, and a loose-dirt shortcut that cuts the loop for the brave.
- Synthesised WebAudio engine, pickups, boosts, hits, countdown and fanfare. No assets, no network requests, no build step.

## Controls

- Drive: `W A S D` or arrow keys, or hold the mouse on the track to steer toward the pointer
- Drift: `Shift` while steering
- Use item: `Space`, `E`, or click the item slot
- Pause: `P` or `Esc` · Restart: `R` · Mute: `M` · Start and race again: click the button or press `Enter`

## Run it

Serve the `game/` folder with any static server and open it in a desktop browser:

```sh
node serve.ts
# then open http://localhost:8080/
```

Or hand the entry in exactly as the grader does (Node 22):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

That copies `game/` and `screenshots/` into `out/` and writes `out/dossier.json` using `vendor/makefun-game.ts`.

## Layout

- `game/index.html` and `game/styles.css`: the page shell
- `game/src/track.js`: circuit spline, surfaces, shortcut, pickups, scenery placement
- `game/src/karts.js`: kart physics, drift, collisions and rival AI
- `game/src/items.js`: item lanterns, effects and hazards
- `game/src/render.js`: prerendered canyon world, karts, particles
- `game/src/hud.js`: lap and position, leaderboard, minimap, item slot, overlays
- `game/src/input.js`, `game/src/audio.js`, `game/src/main.js`: controls, synth sound, race orchestration
- `main.ts`: the hand-in program · `screenshots/`: real renders of the game

## License

MIT, see [LICENSE](LICENSE).
