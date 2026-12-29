# GRAVITY ISSUES (v1 prototype)

*It's nothing personal. It's physics.* A rooftop party brawler by **SquadPlayz**.
One player, three bots, 90 seconds, and gravity that keeps changing its mind.

![Main menu](docs/menu.webp)
![Gameplay](docs/gameplay.webp)

## Run it

Needs Node.js 20.19 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/
npm run preview    # serve the production build locally
```

`dist/` is a plain static site with relative paths, so it works in any sub-folder.
It has to be served over http(s); opening `index.html` from disk will not work.

**Cloudflare Pages:** build command `npm run build`, output directory `dist`.

## Tests

```bash
npm test                          # 15 headless gameplay tests on the real physics, about 2 s
npm run sim:matches -- 40 hard    # bot-only soak test with balance statistics
```

Browser tests (`tests/e2e.mjs`) need Playwright with Chromium (`npm i -D playwright && npx playwright install chromium`)
and a running dev server:

```bash
node tests/e2e.mjs http://localhost:5173/ flow input soak audio perf
```

`/tests/lineup.html` and `/tests/arena.html?t=640&seed=3&g=side` are visual harnesses on the dev server.

## How the code is organised

| Path | Responsibility |
| --- | --- |
| `src/config.js` | Every balancing value, bot difficulty levels, the roster |
| `src/sim/Simulation.js` | Fixed 1/60 s tick, arena, lives, scoring, sudden death |
| `src/sim/Character.js` | Active rigid-body controller: movement, balance, tumbling, recovery |
| `src/sim/CombatSystem.js` | Attacks, hit detection, knockback, block, grab, throw, pulse |
| `src/sim/GravityDirector.js` | Gravity event schedule and the current gravity vector |
| `src/sim/AIController.js` | Bot personalities. Output is a command, nothing else |
| `src/sim/command.js` | The one input structure used by humans and bots |
| `src/sim/MatchHost.js` | Simulation plus one command source per slot |
| `src/net/protocol.js` | Binary command and snapshot formats (tested, not connected to anything) |
| `src/render/` | Stage, comic materials, characters, arena, city, camera, effects |
| `src/audio/AudioSystem.js` | Synthesised sound effects, music bus |
| `src/core/` | State machine, scenes, input, event-to-effects mapping, settings |
| `src/ui/` | Menus and HUD (DOM + CSS) |
| `src/debug/DebugPanel.js` | F3 developer panel |

`src/sim` has no DOM, rendering or audio code and runs unchanged in Node, which is what the tests do and what a
game server would do. The presentation layer reads state, interpolates between ticks, and drains an event queue.

## More

[Controls](docs/CONTROLS.md) · [Feature checklist](docs/FEATURES.md) · [QA report, limitations and next steps](docs/QA_REPORT.md) · [Third-party notices](docs/THIRD_PARTY.md)
