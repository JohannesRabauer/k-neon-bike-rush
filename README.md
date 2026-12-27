# Neon Bike Rush

A 2D physics-based motorcycle skill game. Ride through ten neon worlds with 100 generated courses,
land flips, master 4 unique bikes, earn coins and upgrade your machine. Pure HTML5 Canvas +
JavaScript, powered by **Matter.js**.

## Features

- **100 levels in 10 worlds** – from Sunset Strip to Black Sun. Every world has its own skyline,
  colours, weather and favourite obstacles; Frost Grid is slippery, Orbit Station has low gravity.
- **Three stars per level** – reach the finish, beat the target time, collect all 3 gems. Goals add up
  over several runs.
- **Tricks and combos** – flips, wheelies, big air, loops and perfect landings pay bonus coins; flips and
  perfect landings also give a short boost.
- **Checkpoints and instant restart** – after a crash the ride goes on at the last checkpoint.
- **Ghost** – your best run of each level rides along, with split times at the checkpoints.
- **4 motorcycles** – Crimson Flash, Teal Storm, Violet Phantom and Solar Blaze, each drawn entirely on
  canvas with its own stats, working suspension and a rider who leans.
- **Upgrades in the garage** – spend coins on 5 levels of Acceleration, Top Speed, Braking, Jump
  and Grip per bike.
- **Sound** – engine, effects and music are made with Web Audio, no files. Sound and music can be
  switched off separately; the choice is remembered.
- **Full progress persistence** via `localStorage` (coins, upgrades, stars, unlocks, ghosts).
- **Mobile-first** – responsive screens plus on-screen touch buttons.

## Controls

| Action | Keyboard | Touch |
| ------ | -------- | ----- |
| Gas | `↑` / `W` | green **GAS** button |
| Brake / reverse | `↓` / `S` | red **BRAKE** button |
| Jump | `Space` | blue **JUMP** button |
| Lean back (backflip, wheelie) | `←` / `A` / `Q` | ↺ button |
| Lean forward (frontflip) | `→` / `D` / `E` | ↻ button |
| Restart level | `R` | ↻ (top right) |
| Pause | `P` / `Esc` | pause (top right) |

The clock starts with your first input and stops while the game is paused. Hard landings are fine;
you crash when the rider's head touches the ground, when you hit a red laser or fall into a hole.

## Run locally

No build step. Just serve the folder (a static server avoids browser module/CORS quirks):

```bash
# any static server works, e.g.
npx serve .
# or
python -m http.server 8000
```

Then open `http://localhost:8000`. You can also open `index.html` directly.

## Project structure

```
index.html          Entry point + in-game display + touch overlay
css/style.css       Neon styling for menus, display & touch UI
vendor/             Matter.js
js/
  storage.js        localStorage save/load, repair of old saves, ghosts
  themes.js         The ten worlds: colours, skyline, weather, physics twists
  levels.js         Seeded procedural generation of all 100 levels
  bike.js           Bike definitions, stats, upgrades + canvas drawing of bike and rider
  engine.js         Matter.js physics wrapper (terrain, suspension, input, tricks, crashes)
  sound.js          Web Audio engine sound, effects and music
  scenery.js        Cached parallax backdrops and weather
  renderer.js       Camera, terrain, pickups, bike, particles
  controls.js       Keyboard + touch input
  ui.js             Menus, garage, level select, pause, results, in-game display
  main.js           State machine + fixed-timestep game loop
.github/workflows/deploy.yml   Deploy to GitHub Pages
```

When you change the terrain in `levels.js`, raise `COURSE_VERSION` there: best times and ghosts of the old
courses are then no longer compared, while stars and unlocks stay.

## Deployment

Pushing to `main` triggers the GitHub Pages workflow in `.github/workflows/deploy.yml`,
which uploads the repository as a static site. Enable **Pages → Build and deployment →
GitHub Actions** in the repo settings.
