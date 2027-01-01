# GRAVITY ISSUES

*It's nothing personal. It's physics.* A rooftop party brawler by **SquadPlayz**.
Up to four friends online, or you against three bots. 90 seconds, and gravity that keeps changing its mind.

![Main menu](docs/menu.webp)
![Gameplay](docs/gameplay.webp)
![The drop](docs/drop.webp)
![The way back](docs/hints.webp)
![Hanging on](docs/hang.webp)
![Results](docs/results.webp)
![Online room](docs/lobby.webp)

## Run it

Needs Node.js 22.19 or newer.

```bash
npm install
npm run server     # game and game server on http://localhost:8787
```

To work on the code, run `npm run server` and `npm run dev` side by side and open http://localhost:5173.
Without the server everything except WITH FRIENDS works.

To play on one Wi-Fi network, start it with `npm run server -- --ip 0.0.0.0` and open `http://<your computer's address>:8787`.

## Play with friends

1. WITH FRIENDS, enter a name, OPEN A NEW ROOM.
2. COPY INVITE LINK and send it, or read out the five letters.
3. Everybody picks a character. The host sets the bot difficulty and starts. Bots take the free seats.

Whoever loses the connection is replaced by a bot and gets the seat back on return (same browser tab).
Rooms are private: there is no public list and no matchmaking.

## Put it online

The game and its server are one Cloudflare Worker with a Durable Object per room.

```bash
npx wrangler login
npm run deploy
```

Wrangler prints the address. To deploy from GitHub instead, connect the repository under Workers & Pages in the
Cloudflare dashboard with build command `npm run build` and deploy command `npx wrangler deploy`.

The free plan includes 100,000 requests a day. Every player sends 30 messages a second, and 20 messages count as one
request, so that is roughly 170 full four-player matches a day, or twice as many with two players. Bots cost nothing extra.

**Offline version only:** `VITE_ONLINE=off npm run build` leaves the button out. `dist/` is then a plain static site with
relative paths for any host and any sub-folder. It has to be served over http(s).

**For game portals:** `npm run build:portal` writes `dist-portal/`. Its billboard shows invented companies only, because portals
do not allow advertising for other games or sites. Without `VITE_SERVER_URL` it is an offline version.

**Game on one domain, server on another:** build with `VITE_SERVER_URL=https://server.example` and list the game's origin in
the Worker variable `ALLOWED_ORIGINS`.

## Tests

```bash
npm test                          # 100 tests of rules, physics, online play, hints, camera, light mode, builds and career mode, headless, about 45 s
npm run sim:matches -- 40 hard    # bot-only soak test with balance statistics
```

Browser tests (`tests/e2e.mjs`) need Playwright with Chromium (`npm i -D playwright && npx playwright install chromium`)
and a running dev server. The `online` suites also need `npm run server`:

```bash
node tests/e2e.mjs http://localhost:5173/ flow career careerFit hud cinema drama input soak audio perf online onlineEnd onlineAgain
```

`/tests/lineup.html` and `/tests/arena.html?t=640&seed=3&g=side` are visual harnesses on the dev server.

## How the code is organised

| Path | Responsibility |
| --- | --- |
| `src/config.js` | Every balancing value, bot difficulty levels, the roster |
| `src/career/buildings.js` | Career mode as data: roof layout, rules, opponents, stars and gloves of every building. A new building starts here |
| `src/career/{Goals,progress}.js` | Counts the stars of a match; which doors are open and which gloves are earned |
| `src/render/{roofStyles,roofDecor}.js` | What is painted on each roof and what stands on it |
| `src/render/prizeGloves.js` | The gloves that can be earned |
| `src/sim/Simulation.js` | Fixed 1/60 s tick, arena, lives, scoring, sudden death |
| `src/sim/Character.js` | Active rigid-body controller: movement, balance, tumbling, recovery |
| `src/sim/CombatSystem.js` | Attacks, hit detection, knockback, block, grab, throw, pulse |
| `src/sim/MishapSystem.js` | Stumbling, tripping, teetering |
| `src/sim/LedgeSystem.js` | Catching the edge, hanging, prying, kicking, pulling up |
| `src/sim/RoofSystem.js` | What is left of the roof; the only place that knows where the edges are |
| `src/sim/BumperSystem.js` | The inflatable ring of the first seconds |
| `src/sim/Moments.js` | Remembers debts, grudges and close calls, reports a `moment` when one is settled |
| `src/sim/GravityDirector.js` | Gravity event schedule and the current gravity vector |
| `src/sim/AIController.js` | Bot personalities. Output is a command, nothing else |
| `src/sim/command.js` | The one input structure used by humans and bots |
| `src/sim/MatchHost.js` | Simulation plus one command source per slot |
| `src/net/protocol.js`, `codec.js` | Binary command and snapshot formats; one function describes the full match state |
| `src/net/Predictor.js` | Runs ahead of the server, corrects itself with every snapshot, hides corrections |
| `src/net/NetClient.js` | Connection to a room, reconnecting |
| `server/Room.js` | Lobby, seats and the authoritative match; knows nothing about Cloudflare |
| `server/worker.js` | Cloudflare entry point: rooms as Durable Objects, WebSockets, origin check |
| `src/render/` | Stage, comic materials, characters, arena, roof surface, camera, effects |
| `src/render/Ragdoll.js`, `Jelly.js` | Physical limbs with muscles, and the soft body. Pure presentation, so no network cost |
| `src/render/city/` | The city: shared atmosphere, building kit and facade shader, street grid, traffic, everything that moves |
| `src/audio/AudioSystem.js` | Synthesised sound effects, music bus |
| `src/core/` | State machine, scenes, input, event-to-effects mapping, settings; `Cinema.js` directs the big moments |
| `src/ui/` | Menus and HUD (DOM + CSS); `Tutor.js` picks the one hint that helps right now |
| `src/debug/DebugPanel.js` | F3 developer panel |

`src/sim` has no DOM, rendering or audio code. The same files run in the browser, in Node (tests) and in the Worker
(server). Online, the server decides everything and clients send only their inputs, 60 commands a second in pairs. The
server answers 30 times a second with the complete state, about 1.6 KB. The presentation layer reads state, interpolates between ticks, and drains an event queue.

## More

[Controls](docs/CONTROLS.md) · [Feature checklist](docs/FEATURES.md) · [QA report, limitations and next steps](docs/QA_REPORT.md) · [Third-party notices](docs/THIRD_PARTY.md)
