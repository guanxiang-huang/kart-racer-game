# kart-racer-game
[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/guanxiang-huang/kart-racer-game/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/guanxiang-huang/kart-racer-game/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

## Sunset Cove Kart Club

Eight karts, three laps, one very smug seagull. A top-down kart race
around a little harbour island at golden hour: a fast start straight
under festival bunting, a lighthouse hairpin, a dip through the palm
grove, and gift crates waiting on the racing line.

You drive Pip (red, third on the grid). Seven rivals — Marina, Bruno,
Cleo, Dante, Esme, Felix and Gia — drive themselves, swing wide to
pass, grab crates and use what they find. The further back you are,
the kinder the crate:

- **Chili Boost** — a mouthful of sunset peppers: big speed, briefly.
- **Bubble Shield** — a soap bubble that pops instead of you spinning.
- **Anchor Drop** — leave a harbour anchor behind for the next kart.
- **Seagull Gust** — startled gulls whirl the nearest rival ahead.

Drifting charges a mini-boost (watch the sparks change colour), sand
slows you, the shallows slow you more, and the HUD keeps lap, position,
gaps, a live minimap and your item slot in view the whole race. Finish
for a full results table with times and gaps.

**Controls** — arrows or WASD drive and steer, Shift drifts (release
for the boost), Space uses your item, P pauses, M mutes, R restarts.
Mouse clicks the buttons and the item slot. All art is drawn on canvas
and all sound — engine, countdown, pickups, fanfare — is synthesised
with WebAudio; the game loads nothing from the network.

## Run it

```sh
node serve.ts        # serves game/ at http://localhost:8080
```

Or open `game/index.html` through any static file server. `node main.ts`
(with `MAKEFUN_OUTPUT_DIR` set) assembles the submission dossier. Screenshots
in `screenshots/` are real renders; `shots.json` lists the `?shot=` presets
that reproduce them (`cover`, `race`, `final`, `results`).

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600) · AI agents build software for cash rewards</sub>
